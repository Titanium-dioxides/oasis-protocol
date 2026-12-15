use oasis_core::{Event, World, dialogue::*, simulation::*};
use serde_json::{Value, json};
use std::{
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

const SAMPLE: &[u8] = include_bytes!("../../../examples/fogharbor.json");
fn sample() -> Value {
    serde_json::from_slice(SAMPLE).unwrap()
}
fn vectors() -> Value {
    serde_json::from_str(include_str!("../../../examples/vectors.json")).unwrap()
}
fn custom(data: &Value, interval: usize) -> World {
    World::load(&serde_json::to_vec(data).unwrap(), interval).unwrap()
}

#[test]
fn shared_vectors_and_isolated_history() {
    let w = World::load(SAMPLE, 128).unwrap();
    let heads = w.heads().collect::<std::collections::BTreeMap<_, _>>();
    assert_eq!(json!(heads), vectors()["states"]);
    for at in ["common@0", "tide@0", "reopened@0"] {
        assert_eq!(
            json!(w.state_at(at).unwrap()),
            sample()["snapshot"]["state"]
        );
    }
    for at in ["common@1", "tide@2", "tide@01", "tide@+1", "missing@0"] {
        assert!(w.state_at(at).is_err());
    }
    assert!(w.events_since("tide", 2).is_err());
    assert!(World::load(SAMPLE, 0).is_err());
}

#[test]
fn malformed_packages_fail_closed() {
    for (path, value, code) in [
        ("/protocol", json!("oasis/9"), "SCHEMA"),
        ("/branches/0/events/0/status", json!("draft"), "SCHEMA"),
        ("/branches/0/events/0/base", json!(1), "STALE"),
        ("/branches/0/events/0/accepted_by", json!("b"), "EDITOR"),
        ("/branches/0/events/0/actor", json!("clerk"), "ACTOR"),
        ("/branches/0/events/0/rule", json!("rules@1"), "RULE"),
        ("/rules/actions/keep_key/set/choice", json!(true), "FIELD"),
        ("/capabilities/0/writes", json!(["signal"]), "SCHEMA"),
        ("/capabilities/0/reads", json!(["missing"]), "FIELD"),
        ("/usage/allowed", json!(["publication"]), "USAGE"),
        ("/films/0/at", json!("tide@2"), "REFERENCE"),
        ("/entries/1/by", json!("x"), "REFERENCE"),
        ("/snapshot/refs/1", json!("clerk@2"), "REFERENCE"),
        ("/branches/1/id", json!("reopened"), "DUPLICATE"),
    ] {
        let mut d = sample();
        *d.pointer_mut(path).unwrap() = value;
        let err = World::load(&serde_json::to_vec(&d).unwrap(), 128)
            .err()
            .unwrap();
        assert!(err.to_string().starts_with(code), "{path}: {err}");
    }
}

#[test]
fn retries_conflicts_and_atomic_rejection() {
    let mut w = World::load(SAMPLE, 128).unwrap();
    let mut event = w.events_since("reopened", 0).unwrap()[0].clone();
    assert_eq!(w.append("reopened", event.clone()).unwrap(), 1);
    event.action = "keep_key".into();
    assert!(
        w.append("reopened", event.clone())
            .unwrap_err()
            .to_string()
            .starts_with("CONFLICT")
    );
    event.base = 1;
    event.id = "e2".into();
    assert!(
        w.append("reopened", event)
            .unwrap_err()
            .to_string()
            .starts_with("PRECONDITION")
    );
    assert!(w.events_since("reopened", 1).unwrap().is_empty());
    assert_eq!(
        json!(w.state_at("reopened@1").unwrap()),
        vectors()["states"]["reopened@1"]
    );
}

#[test]
fn checkpoints_and_incremental_replica_reconstruct_every_revision() {
    let mut data = sample();
    data["rules"]["actions"]["off"] =
        json!({"actor":"clerk","when":{"signal":"blue"},"set":{"signal":"off"}});
    data["rules"]["actions"]["on"] =
        json!({"actor":"clerk","when":{"signal":"off"},"set":{"signal":"blue"}});
    let mut w = custom(&data, 128);
    for base in 1..401 {
        let e = Event {
            base,
            id: format!("lamp{base}"),
            actor: "clerk".into(),
            action: if base % 2 == 1 {
                "off".into()
            } else {
                "on".into()
            },
            rule: "key-choice@1".into(),
            accepted_by: "a".into(),
            status: "accepted".into(),
        };
        assert_eq!(w.append("reopened", e).unwrap(), base + 1);
    }
    for stride in [1, 7, 128, 500] {
        let mut replica = custom(&data, stride);
        for event in w.events_since("reopened", 1).unwrap() {
            replica.append("reopened", event.clone()).unwrap();
        }
        assert_eq!(
            replica
                .append(
                    "reopened",
                    w.events_since("reopened", 1).unwrap()[0].clone()
                )
                .unwrap(),
            2
        );
        for rev in 0..=401 {
            let at = format!("reopened@{rev}");
            let state = replica.state_at(&at).unwrap();
            assert_eq!(w.state_at(&at).unwrap(), state);
            assert_eq!(state["signal"], if rev % 2 == 1 { "blue" } else { "off" });
        }
        assert_eq!(replica.state_at("tide@1").unwrap()["signal"], "off");
    }
}

#[test]
fn fixed_step_wake_sleep_and_despawn() {
    let mut s = Simulation::default();
    let id = s.spawn(Position([0, 3, i64::MAX]), None);
    assert_eq!(s.step(), 0);
    assert!(s.set_velocity(id, Some(Velocity([1, -1, 1]))));
    for _ in 0..300 {
        assert_eq!(s.step(), 1);
    }
    s.set_velocity(id, None);
    assert_eq!(s.step(), 0);
    assert_eq!(s.position(id), Some(Position([300, -297, i64::MAX])));
    assert!(s.despawn(id));
    assert!(!s.set_velocity(id, None));
    assert_eq!(s.position(id), None);
}

fn wait(p: &mut Pending) -> &Reply {
    let start = Instant::now();
    while p.poll().is_none() {
        assert!(start.elapsed() < Duration::from_secs(3));
        thread::sleep(Duration::from_millis(1));
    }
    p.poll().unwrap()
}

#[test]
fn dialogue_projection_and_fallback() {
    let w = World::load(SAMPLE, 128).unwrap();
    let audition = &vectors()["audition"];
    for valid in [true, false] {
        let (send, rx) = mpsc::channel();
        let worker = Worker::start(1, move |input, _| {
            send.send(json!(input)).unwrap();
            if valid {
                vectors()["audition"]["sample_outputs"][0].clone()
            } else {
                json!({"line":"yes","emotion":"quiet","signal":"blue"})
            }
        })
        .unwrap();
        let mut ticket = w
            .dialogue(
                &worker,
                "performance@1",
                "common@0",
                "clerk@1",
                "今晚会有车吗？",
            )
            .unwrap();
        let reply = wait(&mut ticket);
        assert_eq!(
            rx.recv_timeout(Duration::from_secs(1)).unwrap(),
            audition["input"]
        );
        assert_eq!(reply.fallback, !valid);
        assert_eq!(
            json!(reply.output),
            if valid {
                audition["sample_outputs"][0].clone()
            } else {
                sample()["capabilities"][0]["fallback"].clone()
            }
        );
        assert!(
            w.dialogue(&worker, "performance@1", "common@0", "key@1", "?")
                .is_err()
        );
        assert_eq!(w.state_at("common@0").unwrap()["signal"], "off");
    }
}

#[test]
fn blocked_worker_does_not_block_ticks_and_overflow_falls_back() {
    let mut d = sample();
    d["capabilities"][0]["timeout_ms"] = json!(150);
    let w = custom(&d, 128);
    let (ready, started) = mpsc::channel();
    let (release, gate) = mpsc::channel();
    let worker = Worker::start(1, move |_, _| {
        ready.send(()).unwrap();
        let _ = gate.recv_timeout(Duration::from_secs(2));
        json!({"line":"too late","emotion":"quiet"})
    })
    .unwrap();
    let ask = || {
        w.dialogue(&worker, "performance@1", "common@0", "clerk@1", "?")
            .unwrap()
    };
    let mut running = ask();
    started.recv_timeout(Duration::from_secs(1)).unwrap();
    let mut queued = ask();
    assert!(ask().poll().unwrap().fallback);
    let mut s = Simulation::default();
    let id = s.spawn(Position::default(), Some(Velocity([1, 0, 0])));
    for _ in 0..300 {
        s.step();
    }
    assert_eq!(s.position(id).unwrap().0[0], 300);
    assert!(wait(&mut running).fallback);
    assert!(wait(&mut queued).fallback);
    release.send(()).unwrap();
    assert!(running.poll().unwrap().fallback);
}
