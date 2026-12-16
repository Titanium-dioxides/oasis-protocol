use oasis_core::composition::{Binding, ComponentHost, Document, Registry};
use serde_json::{Value, json};
fn doc(v: Value) -> Document {
    serde_json::from_value(v).unwrap()
}
fn presets() -> Vec<Value> {
    serde_json::from_str(include_str!("../../../sdk/component-presets.json")).unwrap()
}
#[test]
fn resolve_all_presets_and_check_dependency_order() {
    let registry = Registry::default();
    let cases = presets();
    let counts = [17, 23, 13, 26, 9, 13, 13, 20];
    assert_eq!(cases.len(), counts.len());
    for (case, count) in cases.iter().zip(counts) {
        let manifest = doc(case["manifest"].clone());
        let plan = registry.resolve(&manifest, |_, _| true).unwrap();
        assert_eq!(plan.order.len(), count);
        let mut loaded = std::collections::HashSet::new();
        for b in plan.order {
            assert!(b.dependencies.iter().all(|k| loaded.contains(k)));
            assert!(loaded.insert(format!("{}/{}", b.id, b.key)));
        }
    }
}
fn world(components: Value, optional: Value) -> Value {
    json!({"format":"oasis-components/2.0.0","objects":[{"id":"world","scope":"world","components":components,"optional":optional}]})
}
#[test]
fn conflicts_parameters_and_extensions() {
    let mut registry = Registry::default();
    let a = doc(world(json!(["space.finite", "space.generated"]), json!([])));
    assert_eq!(
        registry.resolve(&a, |_, _| true).unwrap_err(),
        "COMPONENT_CONFLICT"
    );
    let mut b = world(json!(["net.room"]), json!([]));
    b["objects"][0]["config"] = json!({"net.room":{"capacity":0}});
    assert_eq!(
        registry.resolve(&doc(b), |_, _| true).unwrap_err(),
        "INVALID_CONFIG"
    );
    registry.register("demo.city.power",serde_json::from_value(json!({"scope":"world","label":"Power","owner":"host","requires":["world.clock","demo.city.grid"]})).unwrap()).unwrap();
    let optional = doc(world(json!(["net.room"]), json!(["demo.city.power"])));
    let plan = registry.resolve(&optional, |_, _| true).unwrap();
    assert_eq!(plan.order.len(), 2);
    assert_eq!(plan.skipped.len(), 1);
    assert_eq!(plan.order[1].params["capacity"], 12);
    registry.register("demo.city.grid",serde_json::from_value(json!({"scope":"world","label":"Grid","owner":"host","requires":["demo.city.power"]})).unwrap()).unwrap();
    assert_eq!(
        registry.resolve(&optional, |_, _| true).unwrap_err(),
        "DEPENDENCY_CYCLE"
    );
}
#[derive(Default)]
struct Fake {
    events: Vec<String>,
    fail: bool,
}
impl ComponentHost for Fake {
    type Handle = String;
    type Error = ();
    fn attach(&mut self, row: &Binding) -> Result<String, ()> {
        if self.fail && row.key == "net.room" {
            return Err(());
        }
        self.events.push(row.key.clone());
        Ok(row.key.clone())
    }
    fn detach(&mut self, key: String) {
        self.events.push(format!("-{key}"))
    }
}
#[test]
fn unwind_on_setup_failure_and_normal_exit() {
    let w = doc(world(json!(["net.room"]), json!([])));
    let plan = Registry::default().resolve(&w, |_, _| true).unwrap();
    let mut h = Fake {
        fail: true,
        ..Default::default()
    };
    assert!(plan.mount(&mut h).is_err());
    assert_eq!(h.events, ["net.presence", "-net.presence"]);
    h.fail = false;
    h.events.clear();
    drop(plan.mount(&mut h).unwrap());
    assert_eq!(
        h.events,
        ["net.presence", "net.room", "-net.room", "-net.presence"]
    );
}
