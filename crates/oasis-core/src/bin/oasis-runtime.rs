#![forbid(unsafe_code)]
use oasis_core::spatial::{Command, Runtime};
use serde_json::json;
use std::io::{self, BufRead, Write};
use std::time::Instant;

fn bench() {
    let mut rt = Runtime::default();
    let blocks: Vec<_> = (0..16)
        .map(|j| json!({"x":(j%4)*6-9,"z":(j/4)*6-9,"w":1,"d":1,"h":3}))
        .collect();
    let count = 10000;
    for n in 0..count {
        rt.apply(serde_json::from_value(json!({"frame":n.to_string(),"install":{"x":(n%39) as f64*0.03,"z":0,
   "capabilities":["action.move","action.sprint","action.jump"],"map":{"bounded":true,"width":15,"depth":15,"height":4,"blocks":blocks}},
   "input":{"z":-1,"sprint":n%2==0,"jump":n%5==0}})).unwrap()).unwrap();
    }
    let mut times = vec![];
    for _ in 0..45 {
        let start = Instant::now();
        rt.tick();
        times.push(start.elapsed().as_secs_f64() * 1000.);
    }
    times.sort_by(f64::total_cmp);
    println!(
        "{}",
        json!({"entities":rt.count(),"ticks":times.len(),"substeps":3,"colliders":16,"p50_ms":times[22],"p95_ms":times[42],
   "entity_ticks_per_second":(count as f64*45000./times.iter().sum::<f64>()) as u64})
    );
}
fn main() -> io::Result<()> {
    if std::env::args().nth(1).as_deref() == Some("--bench") {
        bench();
        return Ok(());
    }
    let mut rt = Runtime::default();
    let mut out = io::BufWriter::new(io::stdout().lock());
    writeln!(out, "oasis-ecs/2.0.0")?;
    out.flush()?;
    for line in io::stdin().lock().lines() {
        let line = line?;
        let Ok(batch) = serde_json::from_str::<Vec<Command>>(&line) else {
            writeln!(out, "null")?;
            out.flush()?;
            continue;
        };
        let results: Vec<_> = batch.into_iter().map(|c| rt.apply(c)).collect();
        serde_json::to_writer(&mut out, &(rt.count(), results))?;
        writeln!(out)?;
        out.flush()?;
    }
    Ok(())
}
