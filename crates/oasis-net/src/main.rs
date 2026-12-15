#![forbid(unsafe_code)]
use anyhow::{Result, bail, ensure};
use oasis_net::{
    Host, Mode, Peer, Quat, Replica, Vec3,
    xr::{Frame, Pose, Track},
};
use serde_json::json;
use std::{
    collections::HashMap,
    env, fs,
    io::{self, BufRead, Write},
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::time::{interval, timeout};

const USAGE: &str = "OASIS Network 1.0.0
  oasis-net demo
  oasis-net serve FILE BRANCH IP:PORT CERT.der
  oasis-net join FILE BRANCH IP:PORT CERT.der [SECONDS [desktop|observe|sim-xr [OUTPUT.json]]]
Serve accepts an accepted event per line, save FILE or quit. Use trusted networks only.
New files only. Default join performs a single sync with XR disabled.";

fn write_new(path: &str, data: &[u8]) -> Result<()> {
    let mut out = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)?;
    out.write_all(data)?;
    Ok(())
}

fn simulated(seq: u64) -> Frame {
    let angle = (seq as f32 / 30.0).sin() * 0.25;
    let point = |x, y, z| {
        Some(Pose {
            position: Vec3::new(x, y, z),
            orientation: Quat::IDENTITY,
        })
    };
    Frame {
        seq,
        epoch: 0,
        head: Some(Pose {
            position: Vec3::new(0., 1.65, 0.),
            orientation: Quat::from_rotation_y(angle),
        }),
        left: point(-0.25, 1.2, -0.4),
        right: point(0.25, 1.3 + angle, -0.4),
    }
}

fn report(peer: &Peer, stage: &str) {
    let r = peer.replica();
    println!(
        "{}",
        json!({"stage":stage,"peer":peer.id(),"branch":r.branch(),"rev":r.revision(),"state":r.state()})
    );
}

async fn watch(peer: &mut Peer, mode: Mode, duration: Duration) -> Result<()> {
    let poses = peer.poses();
    let mut tracks = HashMap::<u64, Track>::new();
    let mut received = 0usize;
    let mut sent = 0u64;
    let mut ticker = interval(Duration::from_nanos(1_000_000_000 / 30));
    ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let deadline = tokio::time::sleep(duration);
    tokio::pin!(deadline);
    loop {
        tokio::select! {
            _=&mut deadline=>break,
            rev=peer.next_event()=>{rev?;report(peer,"update");}
            _=ticker.tick(),if mode==Mode::Xr=>{
                sent+=1;
                poses.send_pose(simulated(sent))?;
            }
            data=poses.receive_pose(),if mode!=Mode::Desktop=>{
                let (id,f)=data?;
                let now=Instant::now();
                tracks.retain(|_,t|t.sample(now,Duration::ZERO).is_some());
                let track=tracks.entry(id).or_default();
                if track.push(now,f){
                    received+=1;
                    if received==1 {println!("{}",json!({"stage":"first_pose","from":id,"seq":f.seq}));}
                }
            }
        }
    }
    println!(
        "{}",
        json!({"stage":"summary","sent":sent,"received":received,"rev":peer.replica().revision()})
    );
    Ok(())
}

async fn serve(args: &[String]) -> Result<()> {
    let replica = Replica::load(&fs::read(&args[1])?, &args[2])?;
    let host = Arc::new(Host::bind(args[3].parse()?, replica)?);
    write_new(&args[4], host.certificate())?;
    println!(
        "{}",
        json!({"stage":"ready","address":host.address()?.to_string(),"branch":args[2]})
    );
    io::stdout().flush()?;
    let writer = host.clone();
    std::thread::spawn(move || {
        for line in io::stdin().lock().lines().map_while(Result::ok) {
            if line.trim() == "quit" {
                writer.close();
                break;
            }
            if let Some(path) = line.trim().strip_prefix("save ") {
                match writer.export().and_then(|data| write_new(path, &data)) {
                    Ok(()) => println!("{}", json!({"stage":"saved","path":path})),
                    Err(e) => eprintln!("save failed: {e}"),
                }
                continue;
            }
            let result = serde_json::from_str(&line)
                .map_err(anyhow::Error::from)
                .and_then(|e| writer.append(e));
            match result {
                Ok(rev) => println!("{}", json!({"stage":"accepted","rev":rev})),
                Err(e) => eprintln!("rejected: {e}"),
            }
        }
    });
    host.run().await;
    Ok(())
}

async fn join(args: &[String]) -> Result<()> {
    let seconds = args.get(5).map_or(Ok(0), |s| s.parse::<u64>())?;
    ensure!(seconds <= 86400, "duration exceeds 24h");
    let mode = match args.get(6).map(String::as_str).unwrap_or("desktop") {
        "desktop" => Mode::Desktop,
        "sim-xr" => Mode::Xr,
        "observe" => Mode::Observe,
        _ => bail!(USAGE),
    };
    let mut peer = Peer::join(
        args[3].parse()?,
        &fs::read(&args[4])?,
        Replica::load(&fs::read(&args[1])?, &args[2])?,
        mode,
    )
    .await?;
    report(&peer, "joined");
    if seconds > 0 {
        watch(&mut peer, mode, Duration::from_secs(seconds)).await?;
    }
    if let Some(path) = args.get(7) {
        write_new(path, &peer.replica().export()?)?;
    }
    Ok(())
}

async fn demo() -> Result<()> {
    let seed = || {
        Replica::load(
            include_bytes!("../../../examples/fogharbor-start.json"),
            "reopened",
        )
    };
    let host = Arc::new(Host::bind("127.0.0.1:0".parse()?, seed()?)?);
    let h = host.clone();
    tokio::spawn(async move { h.run().await });
    let addr = host.address()?;
    let cert = host.certificate();
    let mut observer = Peer::join(addr, cert, seed()?, Mode::Observe).await?;
    let mut actor = Peer::join(addr, cert, seed()?, Mode::Xr).await?;
    report(&observer, "before");
    let send = actor.poses();
    let receive = observer.poses();
    host.append(serde_json::from_str(include_str!(
        "../../../examples/return-key.json"
    ))?)?;
    timeout(Duration::from_secs(3),async{
        observer.next_event().await?;
        actor.next_event().await?;
        let mut clock=interval(Duration::from_millis(33));
        let mut seq=0;
        loop{
            tokio::select!{
                _=clock.tick()=>{seq+=1;send.send_pose(simulated(seq))?;}
                result=receive.receive_pose()=>{
                    let (id,frame)=result?;
                    ensure!(id==actor.id() && frame.head.is_some() && frame.left.is_some() && frame.right.is_some(),"incomplete pose");
                    println!("{}",json!({"stage":"simulated_xr","peer":id,"seq":frame.seq,"bytes":frame.encode(id)?.len()}));
                    break;
                }
            }
        }
        anyhow::Ok(())
    }).await??;
    report(&observer, "after");
    ensure!(
        actor.replica().state() == observer.replica().state()
            && observer.replica().state()["service"] == "open",
        "state mismatch"
    );
    host.close();
    Ok(())
}

#[tokio::main(flavor = "multi_thread", worker_threads = 2)]
async fn main() -> Result<()> {
    let args: Vec<String> = env::args().skip(1).collect();
    match (args.first().map(String::as_str), args.len()) {
        (Some("demo"), 1) => demo().await,
        (Some("serve"), 5) => serve(&args).await,
        (Some("join"), 5..=8) => join(&args).await,
        (None, _) | (Some("--help" | "-h"), _) => {
            println!("{USAGE}");
            Ok(())
        }
        _ => bail!(USAGE),
    }
}
