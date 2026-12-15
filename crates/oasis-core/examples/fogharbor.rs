//! The host maps story facts onto motion and binds a local dialogue fixture.
use oasis_core::{World, dialogue::Worker, simulation::*};
use serde_json::json;
use std::{thread, time::Duration};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let world = World::load(include_bytes!("../../../examples/fogharbor.json"), 128)?;
    let worker = Worker::start(4, |input, _| {
        let line = if input.facts["signal"] == "blue" {
            "看，灯亮了。"
        } else {
            "等一等，听。"
        };
        json!({"line":line,"emotion":"quiet"})
    })?;
    for (at, state) in world.heads() {
        let mut speech =
            world.dialogue(&worker, "performance@1", &at, "clerk@1", "今晚会有车吗？")?;
        let mut sim = Simulation::default();
        let speed = (state["service"] == "open").then_some(Velocity([100, 0, 0]));
        let train = sim.spawn(Position::default(), speed);
        for _ in 0..TICKS_PER_SECOND * 10 {
            sim.step();
        }
        // Only the console waits for the final transcript, after the simulation.
        while speech.poll().is_none() {
            thread::sleep(Duration::from_millis(1));
        }
        println!(
            "{}",
            json!({"at":at,"ticks":sim.ticks(),"train_mm":sim.position(train),
            "reply":speech.poll(),"key_owner":state["key_owner"]})
        );
    }
    Ok(())
}
