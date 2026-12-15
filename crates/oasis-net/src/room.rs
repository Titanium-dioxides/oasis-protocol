use crate::{
    Replica,
    replica::{Change, Hash},
    xr::Frame,
};
use anyhow::{Context, Result, bail, ensure};
use bytes::Bytes;
use oasis_core::Event;
use quinn::{
    ClientConfig, Connection, Endpoint, RecvStream, SendStream, ServerConfig, TransportConfig,
    rustls::{
        RootCertStore,
        pki_types::{CertificateDer, PrivatePkcs8KeyDer},
    },
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::{
    net::SocketAddr,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};
use tokio::sync::broadcast::error::RecvError;
use tokio::{
    sync::{Semaphore, broadcast, mpsc, watch},
    time::{self, timeout},
};

const VERSION: &str = "oasis-net/0.3.3";
const NAME: &str = "oasis.local";
const LIMIT: usize = 4096;
const WAIT: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Desktop,
    Observe,
    Xr,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Join {
    version: String,
    branch: String,
    rev: usize,
    digest: Hash,
    mode: Mode,
}

#[derive(Serialize, Deserialize)]
enum Answer {
    Ready { peer: u64, tip: usize },
    Refused(String),
}

fn transport() -> Arc<TransportConfig> {
    let mut t = TransportConfig::default();
    t.keep_alive_interval(Some(Duration::from_secs(4)));
    t.max_concurrent_bidi_streams(1u8.into())
        .max_concurrent_uni_streams(0u8.into());
    t.datagram_receive_buffer_size(Some(32 * 1024))
        .datagram_send_buffer_size(16 * 1024);
    Arc::new(t)
}
async fn send(tx: &mut SendStream, v: &impl Serialize) -> Result<()> {
    let data = serde_json::to_vec(v)?;
    ensure!(data.len() <= LIMIT, "message too large");
    tx.write_all(&(data.len() as u32).to_be_bytes()).await?;
    tx.write_all(&data).await?;
    Ok(())
}
async fn receive<T: DeserializeOwned>(rx: &mut RecvStream) -> Result<T> {
    let mut len = [0; 4];
    rx.read_exact(&mut len).await?;
    let n = u32::from_be_bytes(len) as usize;
    ensure!(n > 0 && n <= LIMIT, "bad message length");
    let mut data = vec![0; n];
    rx.read_exact(&mut data).await?;
    Ok(serde_json::from_slice(&data)?)
}

struct Room {
    replica: Mutex<Replica>,
    revision: watch::Sender<usize>,
    poses: broadcast::Sender<(u64, Bytes)>,
}

pub struct Host {
    endpoint: Endpoint,
    cert: Vec<u8>,
    room: Arc<Room>,
    capacity: Arc<Semaphore>,
    next_peer: AtomicU64,
}
impl Host {
    pub fn bind(addr: SocketAddr, replica: Replica) -> Result<Self> {
        let identity = rcgen::generate_simple_self_signed(vec![NAME.into()])?;
        let cert = identity.cert.der().to_vec();
        let key = PrivatePkcs8KeyDer::from(identity.key_pair.serialize_der());
        let mut config = ServerConfig::with_single_cert(vec![cert.clone().into()], key.into())?;
        config.transport_config(transport());
        let endpoint = Endpoint::server(config, addr)?;
        let room = Arc::new(Room {
            revision: watch::channel(replica.revision()).0,
            replica: Mutex::new(replica),
            poses: broadcast::channel(128).0,
        });
        Ok(Self {
            endpoint,
            cert,
            room,
            capacity: Arc::new(Semaphore::new(32)),
            next_peer: AtomicU64::new(1),
        })
    }

    pub fn address(&self) -> Result<SocketAddr> {
        Ok(self.endpoint.local_addr()?)
    }
    pub fn certificate(&self) -> &[u8] {
        &self.cert
    }
    pub fn append(&self, event: Event) -> Result<usize> {
        let mut world = self.room.replica.lock().unwrap();
        let old = world.revision();
        let rev = world.commit(event)?;
        if rev > old {
            self.room.revision.send_replace(rev);
        }
        Ok(rev)
    }
    pub fn export(&self) -> Result<Vec<u8>> {
        self.room.replica.lock().unwrap().export()
    }
    pub fn close(&self) {
        self.endpoint.close(0u8.into(), b"end");
    }

    pub async fn run(&self) {
        while let Some(incoming) = self.endpoint.accept().await {
            let Ok(slot) = self.capacity.clone().try_acquire_owned() else {
                incoming.refuse();
                continue;
            };
            let peer = self.next_peer.fetch_add(1, Ordering::Relaxed);
            let room = self.room.clone();
            tokio::spawn(async move {
                let _slot = slot;
                if let Ok(Ok(connection)) = timeout(WAIT, incoming).await {
                    let _ = serve(connection, peer, room).await;
                }
            });
        }
    }
}

async fn serve(conn: Connection, peer: u64, room: Arc<Room>) -> Result<()> {
    let (mut tx, join) = timeout(WAIT, async {
        let (tx, mut rx) = conn.accept_bi().await?;
        let q = receive::<Join>(&mut rx).await?;
        anyhow::Ok((tx, q))
    })
    .await??;
    let mut updates = room.revision.subscribe();
    let answer = {
        let r = room.replica.lock().unwrap();
        if join.version != VERSION {
            Answer::Refused("protocol version".into())
        } else if join.branch != r.branch() {
            Answer::Refused("different branch".into())
        } else if r.hash(join.rev) != Some(join.digest) {
            Answer::Refused("world or history mismatch".into())
        } else {
            Answer::Ready {
                peer,
                tip: r.revision(),
            }
        }
    };
    send(&mut tx, &answer).await?;
    if matches!(answer, Answer::Refused(_)) {
        tx.finish()?;
        let _ = timeout(WAIT, tx.stopped()).await;
        return Ok(());
    }
    let mut poses = room.poses.subscribe();

    // A slow history reader cannot stall the datagram relay or hold the room mutex.
    let reliable = async {
        let mut rev = join.rev;
        loop {
            let tip = *updates.borrow_and_update();
            while rev < tip {
                let change = room.replica.lock().unwrap().change(rev + 1)?;
                timeout(WAIT, send(&mut tx, &change)).await??;
                rev += 1;
            }
            if updates.changed().await.is_err() {
                break;
            }
        }
        anyhow::Ok(())
    };
    let ephemeral = async {
        let mut highest = None;
        let mut pending = None;
        let mut clock = time::interval(Duration::from_nanos(1_000_000_000 / 30));
        clock.set_missed_tick_behavior(time::MissedTickBehavior::Skip);
        loop {
            tokio::select! {
                data=conn.read_datagram(),if join.mode==Mode::Xr=>{
                    if let Ok((0,f))=Frame::decode(&data?)
                        && highest.is_none_or(|v| f.seq>v) {
                        highest=Some(f.seq);
                        pending=Some(f);
                    }
                }
                _=clock.tick(),if join.mode==Mode::Xr=>{
                    if let Some(frame)=pending.take(){
                        let _=room.poses.send((peer,Bytes::from(frame.encode(peer)?)));
                    }
                }
                packet=poses.recv(),if join.mode!=Mode::Desktop=>match packet {
                    Ok((id,data)) if id!=peer=>{let _=conn.send_datagram(data);}
                    Ok(_)|Err(RecvError::Lagged(_))=>{},
                    Err(RecvError::Closed)=>break,
                },
                _=conn.closed()=>break,
            }
        }
        anyhow::Ok(())
    };
    tokio::select! {r=reliable=>r,r=ephemeral=>r}
}

pub struct Peer {
    _endpoint: Endpoint,
    conn: Connection,
    id: u64,
    mode: Mode,
    replica: Replica,
    updates: mpsc::Receiver<Result<Change>>,
}
impl Peer {
    pub async fn join(
        addr: SocketAddr,
        certificate: &[u8],
        mut replica: Replica,
        mode: Mode,
    ) -> Result<Self> {
        let mut roots = RootCertStore::empty();
        roots.add(CertificateDer::from(certificate))?;
        let mut cfg = ClientConfig::with_root_certificates(Arc::new(roots))?;
        cfg.transport_config(transport());
        let mut endpoint = Endpoint::client(
            if addr.is_ipv4() {
                "0.0.0.0:0"
            } else {
                "[::]:0"
            }
            .parse()?,
        )?;
        endpoint.set_default_client_config(cfg);
        let (conn, id, tip, mut rx) = timeout(WAIT, async {
            let conn = endpoint.connect(addr, NAME)?.await?;
            let (mut tx, mut rx) = conn.open_bi().await?;
            send(
                &mut tx,
                &Join {
                    version: VERSION.into(),
                    branch: replica.branch().into(),
                    rev: replica.revision(),
                    digest: replica.head(),
                    mode,
                },
            )
            .await?;
            tx.finish()?;
            match receive(&mut rx).await? {
                Answer::Refused(why) => bail!("join rejected: {why}"),
                Answer::Ready { peer, tip } => anyhow::Ok((conn, peer, tip, rx)),
            }
        })
        .await??;
        ensure!(tip >= replica.revision(), "host behind replica");
        while replica.revision() < tip {
            replica.apply(timeout(WAIT, receive(&mut rx)).await??)?;
        }
        // A dedicated reader keeps partial stream frames intact when next_event is cancelled.
        let (tx, updates) = mpsc::channel(64);
        tokio::spawn(async move {
            loop {
                let frame = receive(&mut rx).await;
                let failed = frame.is_err();
                if tx.send(frame).await.is_err() || failed {
                    break;
                }
            }
        });
        Ok(Self {
            _endpoint: endpoint,
            conn,
            id,
            mode,
            replica,
            updates,
        })
    }

    pub fn id(&self) -> u64 {
        self.id
    }
    pub fn replica(&self) -> &Replica {
        &self.replica
    }
    pub async fn next_event(&mut self) -> Result<usize> {
        let frame = self.updates.recv().await.context("stream ended")??;
        self.replica.apply(frame)?;
        Ok(self.replica.revision())
    }
    pub fn poses(&self) -> PoseChannel {
        PoseChannel {
            conn: self.conn.clone(),
            mode: self.mode,
            id: self.id,
        }
    }
}

/// Independent handle so render/input tasks never have to borrow the history reader.
pub struct PoseChannel {
    conn: Connection,
    mode: Mode,
    id: u64,
}
impl PoseChannel {
    pub fn send_pose(&self, f: Frame) -> Result<()> {
        ensure!(self.mode == Mode::Xr, "XR publishing disabled");
        self.conn.send_datagram(Bytes::from(f.encode(0)?))?;
        Ok(())
    }
    pub async fn receive_pose(&self) -> Result<(u64, Frame)> {
        ensure!(self.mode != Mode::Desktop, "XR receiving disabled");
        let (id, f) = Frame::decode(&self.conn.read_datagram().await?)?;
        ensure!(id != 0 && id != self.id, "unexpected sender");
        Ok((id, f))
    }
}
impl Drop for Peer {
    fn drop(&mut self) {
        self.conn.close(0u8.into(), b"leave");
    }
}
