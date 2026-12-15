use oasis_core::World;
use serde_json::json;
use std::{collections::BTreeMap, env, fs, process::ExitCode};

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<_> = env::args().skip(1).collect();
    let usage =
        "oasis-core FILE [state BRANCH@REV | since BRANCH REV | pack]   (OASIS_CHECKPOINT=128)";
    if matches!(args.first().map(String::as_str), Some("-h" | "--help")) {
        println!("OASIS Core {}\n{usage}", env!("CARGO_PKG_VERSION"));
        return Ok(());
    }
    let file = args.first().ok_or(usage)?;
    let interval = env::var("OASIS_CHECKPOINT")
        .unwrap_or_else(|_| "128".into())
        .parse()?;
    let bytes = fs::read(file)?;
    let world = World::load(&bytes, interval)?;
    let output = match &args[1..] {
        [] => json!(world.heads().collect::<BTreeMap<_, _>>()),
        [op] if op == "pack" => {
            let mut pkg: serde_json::Value = serde_json::from_slice(&bytes)?;
            for branch in pkg["branches"].as_array_mut().expect("validated branches") {
                let id = branch["id"].as_str().expect("validated branch id");
                branch["events"] = serde_json::to_value(world.events_since(id, 0)?)?;
            }
            pkg
        }
        [op, at] if op == "state" => json!(world.state_at(at)?),
        [op, branch, rev] if op == "since" => json!(world.events_since(branch, rev.parse()?)?),
        _ => return Err(usage.into()),
    };
    println!("{}", serde_json::to_string_pretty(&output)?);
    Ok(())
}
fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}
