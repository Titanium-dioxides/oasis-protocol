//! Local microbenchmarks. Setup, disk I/O and JSON printing are outside timed sections.
use oasis_core::{Event, World, simulation::*};
use serde_json::{Value, json};
use std::{hint::black_box, time::Instant};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args = std::env::args()
        .skip(1)
        .map(|n| n.parse::<usize>())
        .collect::<Result<Vec<_>, _>>()?;
    let (total, active, ticks, events, interval) = match args[..] {
        [] => (1_000_000, 10_000, 1000, 100_000, 128),
        [n, a, t, e, i]
            if n >= a
                && a > 0
                && t >= 100
                && e >= 2
                && i > 0
                && t <= 10_000_000
                && e <= 1_000_000
                && n <= 10_000_000 =>
        {
            (n, a, t, e, i)
        }
        _ => return Err("bench TOTAL ACTIVE TICKS EVENTS INTERVAL".into()),
    };
    let mut sim = Simulation::default();
    let start = Instant::now();
    for _ in active..total {
        sim.spawn(Position::default(), None);
    }
    let mut last = None;
    for _ in 0..active {
        last = Some(sim.spawn(Position::default(), Some(Velocity([1, 2, -1]))));
    }
    let spawn_ms = start.elapsed().as_secs_f64() * 1e3;
    for _ in 0..100 {
        sim.step();
    }
    let mut samples = Vec::with_capacity(ticks);
    for _ in 0..ticks {
        let now = Instant::now();
        let count = black_box(sim.step());
        samples.push(now.elapsed().as_secs_f64());
        assert_eq!(count, active);
    }
    assert_eq!(
        sim.position(last.unwrap()).unwrap().0[0],
        (ticks + 100) as i64
    );
    samples.sort_by(f64::total_cmp);

    let mut base: Value = serde_json::from_str(include_str!("../../../examples/fogharbor.json"))?;
    base["snapshot"]["state"] =
        Value::Object((0..256).map(|i| (format!("f{i}"), json!(0))).collect());
    base["capabilities"] = json!([]);
    base["films"] = json!([]);
    base["branches"] = json!([{"id":"test","from":"common@0","events":[]}]);
    base["rules"]["actions"] = json!({
        "on":{"actor":"traveler","when":{"f0":0},"set":{"f0":1}},
        "off":{"actor":"traveler","when":{"f0":1},"set":{"f0":0}}
    });
    let mut world = World::load(&serde_json::to_vec(&base)?, interval)?;
    let log: Vec<_> = (0..events)
        .map(|i| Event {
            id: format!("e{i}"),
            base: i,
            action: if i % 2 == 0 {
                "on".into()
            } else {
                "off".into()
            },
            actor: "traveler".into(),
            status: "accepted".into(),
            accepted_by: "a".into(),
            rule: "key-choice@1".into(),
        })
        .collect();
    let start = Instant::now();
    for event in log {
        world.append("test", event)?;
    }
    let replay = start.elapsed().as_secs_f64();
    let reads: Vec<_> = (0..2000)
        .map(|i| {
            let rev = i * 7919 % events;
            (format!("test@{rev}"), rev % 2)
        })
        .collect();
    let start = Instant::now();
    for (at, v) in &reads {
        assert_eq!(black_box(world.state_at(at)?)["f0"], *v);
    }
    let read_us = start.elapsed().as_secs_f64() * 1e6 / reads.len() as f64;

    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "release":!cfg!(debug_assertions),"entities":total,"active":active,"ticks":ticks,
            "spawn_ms":spawn_ms,"motion_p50_ms":samples[ticks.div_ceil(2)-1]*1e3,
            "motion_p99_ms":samples[(ticks*99).div_ceil(100)-1]*1e3,
            "position_updates_per_s":(active*ticks) as f64/samples.iter().sum::<f64>(),
            "events":events,"fields":256,"interval":interval,"checkpoints":events/interval,
            "append_events_per_s":events as f64/replay,"mean_history_read_us":read_us
        }))?
    );
    Ok(())
}
