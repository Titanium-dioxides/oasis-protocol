use oasis_net::{
    Host, Mode, Peer, Quat, Replica, Vec3,
    xr::{EXPIRE, Frame, MAX_BYTES, Pose, Track},
};
use serde_json::{Value, json};
use std::{
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::time::timeout;

const SEED: &[u8] = include_bytes!("../../../examples/fogharbor-start.json");
const FULL: &[u8] = include_bytes!("../../../examples/fogharbor.json");
const EVENT: &str = include_str!("../../../examples/return-key.json");

fn start(file: &[u8]) -> Arc<Host> {
    let h = Arc::new(
        Host::bind(
            "127.0.0.1:0".parse().unwrap(),
            Replica::load(file, "reopened").unwrap(),
        )
        .unwrap(),
    );
    let s = h.clone();
    tokio::spawn(async move {
        s.run().await;
    });
    h
}
async fn join(h: &Host, file: &[u8], mode: Mode) -> anyhow::Result<Peer> {
    Peer::join(
        h.address()?,
        h.certificate(),
        Replica::load(file, "reopened")?,
        mode,
    )
    .await
}
fn frame(seq: u64, x: f32) -> Frame {
    let pose = Some(Pose {
        position: Vec3::new(x, 1.7, -0.4),
        orientation: Quat::IDENTITY,
    });
    Frame {
        seq,
        epoch: 0,
        head: pose,
        left: pose,
        right: pose,
    }
}

#[test]
fn tracking_wire_round_trip_and_loss_flags() {
    for mask in 0u8..8 {
        let mut f = frame(5, 0.3);
        if mask & 1 == 0 {
            f.head = None
        }
        if mask & 2 == 0 {
            f.left = None
        }
        if mask & 4 == 0 {
            f.right = None
        }
        let bytes = f.encode(9).unwrap();
        assert_eq!(bytes.len(), 24 + 28 * mask.count_ones() as usize);
        assert_eq!(Frame::decode(&bytes).unwrap(), (9, f));
    }
}

#[test]
fn invalid_poses_do_not_enter_the_room() {
    let mut data = frame(1, 0.).encode(0).unwrap();
    assert_eq!(data.len(), MAX_BYTES);
    for n in 0..data.len() {
        assert!(Frame::decode(&data[..n]).is_err());
    }
    data[3] = 15;
    assert!(Frame::decode(&data).is_err());
    data[3] = 7;
    data[24..28].copy_from_slice(&f32::NAN.to_le_bytes());
    assert!(Frame::decode(&data).is_err());
    let mut f = frame(2, 1.);
    f.head.as_mut().unwrap().orientation = Quat::from_xyzw(0., 0., 0., 0.);
    assert!(f.encode(0).is_err());
}

#[test]
fn remote_interpolation_recenter_dropout_and_expiry() {
    let now = Instant::now();
    let later = now + Duration::from_millis(40);
    let mut t = Track::default();
    assert!(t.push(now, frame(1, 0.)));
    let mut next = frame(3, 2.);
    next.left = None;
    next.head.as_mut().unwrap().orientation = Quat::from_rotation_y(std::f32::consts::FRAC_PI_2);
    assert!(t.push(later, next));
    assert!(!t.push(later, frame(2, 100.)));
    assert!(!t.push(later, next));
    let halfway = t.sample(later, Duration::from_millis(20)).unwrap();
    assert_eq!(halfway.head.unwrap().position.x, 1.);
    assert!(
        (halfway
            .head
            .unwrap()
            .orientation
            .angle_between(Quat::from_rotation_y(std::f32::consts::FRAC_PI_4)))
        .abs()
            < 0.001
    );
    assert_eq!(halfway.left, None);
    let mut reset = frame(4, 20.);
    reset.epoch = 1;
    let reset_time = later + Duration::from_millis(32);
    assert!(t.push(reset_time, reset));
    assert_eq!(t.sample(reset_time, Duration::from_millis(20)), Some(reset));
    assert_eq!(t.sample(reset_time + EXPIRE, Duration::ZERO), None);
}

#[test]
fn local_space_to_room_uses_rotation_and_translation() {
    let anchor = Pose {
        position: Vec3::X * 5.,
        orientation: Quat::from_rotation_y(std::f32::consts::FRAC_PI_2),
    };
    let room = Pose {
        position: Vec3::NEG_Z,
        orientation: Quat::IDENTITY,
    }
    .to_room(anchor);
    assert!(room.position.distance(Vec3::X * 4.) < 0.00001);
}

#[tokio::test]
async fn history_burst_survives_bounded_queue_and_checkpoint_boundaries() {
    let mut w: Value = serde_json::from_slice(SEED).unwrap();
    w["rules"]["actions"]["dim"] =
        json!({"actor":"clerk","when":{"signal":"blue"},"set":{"signal":"off"}});
    w["rules"]["actions"]["light"] =
        json!({"actor":"clerk","when":{"signal":"off"},"set":{"signal":"blue"}});
    let data = serde_json::to_vec(&w).unwrap();
    let host = start(&data);
    let mut reader = join(&host, &data, Mode::Desktop).await.unwrap();
    for base in 0..513 {
        let event = json!({"id":format!("e{base}"),"actor":"clerk","base":base,
            "action":if base%2==0{"light"}else{"dim"},"status":"accepted","rule":"key-choice@1","accepted_by":"a"});
        assert_eq!(
            host.append(serde_json::from_value(event).unwrap()).unwrap(),
            base + 1
        );
    }
    timeout(Duration::from_secs(5), async {
        for rev in 1..=513 {
            assert_eq!(reader.next_event().await.unwrap(), rev);
        }
    })
    .await
    .unwrap();
    assert_eq!(reader.replica().state()["signal"], "blue");
    let copy = reader.replica().export().unwrap();
    assert_eq!(copy, host.export().unwrap());
    assert_eq!(Replica::load(&copy, "tide").unwrap().revision(), 1);
    let late = join(&host, &data, Mode::Desktop).await.unwrap();
    assert_eq!(late.replica().export().unwrap(), copy);
    host.close();
}

#[tokio::test]
async fn catch_up_then_resume_and_stay_idempotent() {
    let h = start(FULL);
    let p = join(&h, SEED, Mode::Desktop).await.unwrap();
    assert_eq!(p.replica().revision(), 1);
    assert_eq!(p.replica().state()["key_owner"], "clerk");
    let saved = p.replica().export().unwrap();
    drop(p);
    let mut resumed = join(&h, &saved, Mode::Desktop).await.unwrap();
    assert_eq!(h.append(serde_json::from_str(EVENT).unwrap()).unwrap(), 1);
    assert!(
        timeout(Duration::from_millis(80), resumed.next_event())
            .await
            .is_err()
    );
    assert_eq!(resumed.replica().revision(), 1);
    assert!(resumed.poses().send_pose(frame(1, 0.)).is_err());
    assert!(resumed.poses().receive_pose().await.is_err());
    h.close();
}

#[tokio::test]
async fn conflicting_history_manifest_or_branch_is_rejected() {
    let h = start(FULL);
    let mut w: Value = serde_json::from_slice(FULL).unwrap();
    w["branches"][0]["events"][0]["id"] = json!("another");
    assert!(
        join(&h, &serde_json::to_vec(&w).unwrap(), Mode::Desktop)
            .await
            .is_err()
    );
    let mut w: Value = serde_json::from_slice(SEED).unwrap();
    w["snapshot"]["state"]["service"] = json!("suspended");
    assert!(
        join(&h, &serde_json::to_vec(&w).unwrap(), Mode::Desktop)
            .await
            .is_err()
    );
    let other = Replica::load(SEED, "tide").unwrap();
    assert!(
        Peer::join(h.address().unwrap(), h.certificate(), other, Mode::Desktop)
            .await
            .is_err()
    );
    let behind = start(SEED);
    assert!(join(&behind, FULL, Mode::Desktop).await.is_err());
    h.close();
    behind.close();
}

#[tokio::test]
async fn live_commit_and_independent_ephemeral_poses() {
    let h = start(SEED);
    let mut observer = join(&h, SEED, Mode::Observe).await.unwrap();
    let sender = join(&h, SEED, Mode::Xr).await.unwrap();
    let rx = observer.poses();
    assert!(rx.send_pose(frame(1, 0.)).is_err());
    let tx = sender.poses();
    let mut e: Value = serde_json::from_str(EVENT).unwrap();
    e["accepted_by"] = json!("b");
    assert!(h.append(serde_json::from_value(e).unwrap()).is_err());
    h.append(serde_json::from_str(EVENT).unwrap()).unwrap();
    let rev = timeout(Duration::from_secs(3), observer.next_event())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(rev, 1);
    let before = h.export().unwrap();
    tx.send_pose(frame(3, 1.)).unwrap();
    let (id, pose) = timeout(Duration::from_secs(3), rx.receive_pose())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(id, sender.id());
    assert_eq!(pose.seq, 3);
    tx.send_pose(frame(2, 2.)).unwrap();
    assert!(
        timeout(Duration::from_millis(110), rx.receive_pose())
            .await
            .is_err()
    );
    assert_eq!(before, h.export().unwrap());
    assert_eq!(observer.replica().export().unwrap(), before);
    h.close();
}
