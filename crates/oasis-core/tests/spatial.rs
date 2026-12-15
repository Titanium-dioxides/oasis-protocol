use oasis_core::spatial::{Command, Runtime};
use serde_json::json;

fn spawn(frame: &str, capabilities: &[&str]) -> Command {
    serde_json::from_value(
        json!({"frame":frame,"input":{"jump":true,"z":-1},"install":{"x":0,"z":0,
 "map":{"height":4,"width":6,"depth":6,"bounded":true,"blocks":[]},
 "capabilities":capabilities}}),
    )
    .unwrap()
}
#[test]
fn fixed_tick_keeps_actor_permissions_separate_and_consumes_jump_once() {
    let mut rt = Runtime::default();
    let a = rt
        .apply(spawn("a", &["action.move", "action.jump"]))
        .unwrap()
        .unwrap();
    let b = rt.apply(spawn("b", &[])).unwrap().unwrap();
    assert!(a.air && !b.air);
    for _ in 0..5 {
        rt.tick()
    }
    let pose = |rt: &mut Runtime, id: &str| {
        rt.apply(serde_json::from_value(json!({"frame":id})).unwrap())
            .unwrap()
            .unwrap()
    };
    let a = pose(&mut rt, "a");
    assert!(a.y > 0.3 && a.z < 0.);
    assert_eq!(pose(&mut rt, "b").z, 0.);
    for _ in 0..35 {
        rt.tick()
    }
    assert!(!pose(&mut rt, "a").air);
    rt.apply(serde_json::from_value(json!({"frame":"a","remove":true})).unwrap())
        .unwrap();
    assert_eq!(rt.count(), 1);
    assert!(
        rt.apply(serde_json::from_value(json!({"frame":"a"})).unwrap())
            .is_err()
    );
}
#[test]
fn relocation_keeps_velocity_and_cannot_grant_new_abilities() {
    let mut rt = Runtime::default();
    rt.apply(spawn("a", &["action.move"])).unwrap();
    for _ in 0..6 {
        rt.tick()
    }
    let mut cmd = spawn("a", &["action.move", "action.jump"]);
    cmd.install.as_mut().unwrap().x = 1.;
    let p = rt.apply(cmd).unwrap().unwrap();
    assert_eq!(p.x, 1.);
    assert!(!p.air && p.speed > 4.);
    assert_eq!(rt.count(), 1);
}
