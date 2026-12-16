use oasis_core::{
    components::{Act, Ai, Jump, Manifest, Move, Plan},
    spatial::Input,
};
use serde_json::{Value, json};

fn compile(v: Value) -> Result<Plan, &'static str> {
    serde_json::from_value::<Manifest>(v).unwrap().compile()
}

#[test]
fn actor_without_dialogue_can_perform_but_cannot_use_the_model() {
    use oasis_core::{World, dialogue::Worker};
    let mut data: Value =
        serde_json::from_str(include_str!("../../../layers/starport/world.json")).unwrap();
    data["rules"]["actions"]["fold"]["actor"] = json!("sailor");
    let bytes = serde_json::to_vec(&data).unwrap();
    let mut manifest = json!({"format":"oasis-components/1.0.0","player":["action.choose"],
      "npcs":[{"ref":"sailor@1","components":["npc.action"]}]});
    let plan = compile(manifest.clone()).unwrap();
    let world = World::load(&bytes, 8)
        .unwrap()
        .with_components(&plan)
        .unwrap();
    let worker = Worker::start(1, |_, _| panic!("no model invocation")).unwrap();
    assert!(
        world
            .dialogue(&worker, "listen@1", "main@0", "sailor@1", "hello")
            .is_err()
    );
    manifest["player"] = json!(["action.talk"]);
    manifest["npcs"][0]["components"] = json!(["npc.dialogue"]);
    assert!(
        World::load(&bytes, 8)
            .unwrap()
            .with_components(&compile(manifest).unwrap())
            .is_err()
    );
}

#[test]
fn same_plans_as_engine_sdk() {
    let cases: Vec<Value> =
        serde_json::from_str(include_str!("../../../examples/component-plans.json")).unwrap();
    let plans: Vec<_> = cases
        .into_iter()
        .map(|mut v| {
            v.as_object_mut().unwrap().remove("title");
            compile(v).unwrap()
        })
        .collect();
    let intent = Input {
        x: 0.4,
        z: -0.6,
        jump: true,
        ..Input::default()
    };
    assert_eq!(plans[0].player.action::<Move>(&intent), [0., 0.]);
    assert_eq!(plans[1].player.action::<Move>(&intent), [0.4, -0.6]);
    assert!(!plans[1].player.action::<Jump>(&intent));
    assert!(plans[2].npcs["keeper@1"].has::<Act>());
    assert!(!plans[2].can_talk("keeper@1"));
    assert!(plans[3].player.action::<Jump>(&intent));
    assert!(!plans[3].can_talk("keeper@1"));
    assert!(plans[3].can_talk("post@1"));
    assert!(plans[3].npcs["guide@1"].has::<Ai>());
}

#[test]
fn reject_invalid_combinations() {
    let base = json!({"format":"oasis-components/1.0.0","player":[],"npcs":[]});
    for player in [
        json!(["action.sprint"]),
        json!(["action.talk"]),
        json!(["npc.dialogue"]),
        json!(["action.jump", "action.jump"]),
    ] {
        let mut v = base.clone();
        v["player"] = player;
        assert!(compile(v).is_err());
    }
    let mut v = base;
    v["npcs"] = json!([{"ref":"keeper@1","components":["npc.ai"]}]);
    assert_eq!(compile(v).unwrap_err(), "AI_NEEDS_DIALOGUE");
}
