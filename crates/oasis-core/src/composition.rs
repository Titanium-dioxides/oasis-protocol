//! Scope-aware, host-owned component registry. Resolution runs only when loading a world.
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

pub const VERSION: &str = "oasis-components/2.0.0";
type Result<T> = std::result::Result<T, &'static str>;
type Values = BTreeMap<String, i64>;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Document {
    format: String,
    objects: Vec<Object>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Object {
    id: String,
    scope: String,
    components: Vec<String>,
    #[serde(default)]
    optional: Vec<String>,
    #[serde(default)]
    config: HashMap<String, Values>,
}

#[derive(Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct Definition {
    pub scope: String,
    pub label: String,
    pub owner: String,
    #[serde(default)]
    pub requires: Vec<String>,
    pub slot: Option<String>,
    #[serde(default)]
    pub fields: BTreeMap<String, [i64; 3]>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Binding {
    pub id: String,
    pub key: String,
    pub owner: String,
    pub params: Values,
    pub dependencies: Vec<String>,
    pub implicit: bool,
}
#[derive(Debug, Serialize)]
pub struct Skipped {
    pub id: String,
    pub key: String,
    pub code: &'static str,
}
#[derive(Default, Debug, Serialize)]
pub struct Plan {
    pub order: Vec<Binding>,
    pub skipped: Vec<Skipped>,
}

pub struct Registry(HashMap<String, Definition>);
impl Default for Registry {
    fn default() -> Self {
        Self(
            serde_json::from_str(include_str!("../../../sdk/component-catalog.json"))
                .expect("component catalog"),
        )
    }
}
fn scope(s: &str) -> bool {
    matches!(s, "world" | "entity" | "view" | "region" | "device")
}
fn name(s: &str) -> bool {
    (1..=48).contains(&s.len())
        && s.as_bytes()[0].is_ascii_lowercase()
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}
fn key(s: &str) -> bool {
    s.len() <= 96
        && s.contains('.')
        && s.split('.').all(|v| {
            !v.is_empty()
                && v.as_bytes()[0].is_ascii_lowercase()
                && v.bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        })
}
fn parameters(def: &Definition, values: Option<&Values>) -> Result<Values> {
    let mut out = Values::new();
    if values.is_some_and(|v| v.keys().any(|k| !def.fields.contains_key(k))) {
        return Err("INVALID_FIELDS");
    }
    for (k, [lo, hi, default]) in &def.fields {
        let value = values.and_then(|v| v.get(k)).unwrap_or(default);
        if value < lo || value > hi {
            return Err("INVALID_CONFIG");
        }
        out.insert(k.clone(), *value);
    }
    Ok(out)
}
impl Registry {
    pub fn register(&mut self, id: &str, def: Definition) -> Result<()> {
        if self.0.contains_key(id) || id.split('.').count() < 3 {
            return Err("RESERVED_COMPONENT");
        }
        if !scope(&def.scope)
            || !key(id)
            || !matches!(def.owner.as_str(), "host" | "client")
            || def.label.trim().is_empty()
            || def.slot.as_ref().is_some_and(|v| !name(v))
            || def.requires.iter().any(|d| {
                !d.split_once('/')
                    .map_or_else(|| key(d), |(i, k)| name(i) && key(k))
            })
            || def.fields.iter().any(|(n, [lo, hi, d])| {
                !name(n) || lo > d || d > hi || *lo < -9007199254740991 || *hi > 9007199254740991
            })
        {
            return Err("INVALID_DEFINITION");
        }
        self.0.insert(id.to_owned(), def);
        Ok(())
    }
    pub fn resolve(&self, doc: &Document, supports: impl Fn(&str, &str) -> bool) -> Result<Plan> {
        if doc.format != VERSION {
            return Err("COMPONENT_VERSION");
        }
        if !(1..=256).contains(&doc.objects.len()) {
            return Err("OBJECT_COUNT");
        }
        let mut objects = HashMap::new();
        for o in &doc.objects {
            if !name(&o.id)
                || !scope(&o.scope)
                || (o.id == "world") != (o.scope == "world")
                || o.id == "player" && o.scope != "entity"
            {
                return Err("OBJECT_SCOPE");
            }
            if objects.insert(o.id.as_str(), o).is_some() {
                return Err("DUPLICATE_OBJECT");
            }
            let mut unique = HashSet::new();
            if o.components.len() + o.optional.len() > 128
                || o.components
                    .iter()
                    .chain(&o.optional)
                    .any(|k| !key(k) || !unique.insert(k))
            {
                return Err("INVALID_COMPONENT_LIST");
            }
            for (k, values) in &o.config {
                if !unique.contains(k) {
                    return Err("UNBOUND_CONFIG");
                }
                if let Some(def) = self.0.get(k) {
                    parameters(def, Some(values))?;
                }
            }
        }
        if !objects.contains_key("world") {
            return Err("MISSING_WORLD");
        }
        let mut r = Resolver {
            registry: self,
            objects,
            supports: &supports,
            active: HashSet::new(),
            slots: HashSet::new(),
            pending: HashSet::new(),
            plan: Plan::default(),
        };
        for optional in [false, true] {
            for o in &doc.objects {
                for k in if optional { &o.optional } else { &o.components } {
                    let mark = r.plan.order.len();
                    if let Err(code) = r.bind(&o.id, k) {
                        if !optional
                            || !matches!(
                                code,
                                "MISSING_TARGET" | "UNSUPPORTED_COMPONENT" | "COMPONENT_CONFLICT"
                            )
                        {
                            return Err(code);
                        }
                        for row in r.plan.order.drain(mark..) {
                            r.active.remove(&format!("{}/{}", row.id, row.key));
                            if let Some(slot) = &self.0[&row.key].slot {
                                r.slots.remove(&format!("{}/{}", row.id, slot));
                            }
                        }
                        r.pending.clear();
                        r.plan.skipped.push(Skipped {
                            id: o.id.clone(),
                            key: k.clone(),
                            code,
                        });
                    }
                }
            }
        }
        Ok(r.plan)
    }
}
struct Resolver<'a> {
    registry: &'a Registry,
    objects: HashMap<&'a str, &'a Object>,
    supports: &'a dyn Fn(&str, &str) -> bool,
    active: HashSet<String>,
    slots: HashSet<String>,
    pending: HashSet<String>,
    plan: Plan,
}
impl Resolver<'_> {
    fn bind(&mut self, id: &str, k: &str) -> Result<()> {
        let address = format!("{id}/{k}");
        if self.active.contains(&address) {
            return Ok(());
        }
        if !self.pending.insert(address.clone()) {
            return Err("DEPENDENCY_CYCLE");
        }
        if self.pending.len() > 64 {
            return Err("DEPENDENCY_DEPTH");
        }
        let obj = *self.objects.get(id).ok_or("MISSING_TARGET")?;
        let def = self.registry.0.get(k).ok_or("UNSUPPORTED_COMPONENT")?;
        if !(self.supports)(id, k) {
            return Err("UNSUPPORTED_COMPONENT");
        }
        if def.scope != obj.scope {
            return Err("COMPONENT_SCOPE");
        }
        let params = parameters(def, obj.config.get(k))?;
        let mut dependencies = Vec::new();
        for d in &def.requires {
            let (target, key) = d.split_once('/').unwrap_or((id, d));
            self.bind(target, key)?;
            dependencies.push(format!("{target}/{key}"));
        }
        if let Some(slot) = &def.slot
            && !self.slots.insert(format!("{id}/{slot}"))
        {
            return Err("COMPONENT_CONFLICT");
        }
        self.pending.remove(&address);
        self.active.insert(address);
        self.plan.order.push(Binding {
            id: id.to_owned(),
            key: k.to_owned(),
            owner: def.owner.clone(),
            params,
            dependencies,
            implicit: !obj.components.iter().chain(&obj.optional).any(|v| v == k),
        });
        Ok(())
    }
}

/// Adapters are trusted engine code. On failure, already attached components unwind in reverse order.
pub trait ComponentHost {
    type Handle;
    type Error;
    fn attach(&mut self, binding: &Binding) -> std::result::Result<Self::Handle, Self::Error>;
    fn detach(&mut self, handle: Self::Handle);
}
pub struct Mounted<'a, H: ComponentHost> {
    host: &'a mut H,
    handles: Vec<H::Handle>,
}
impl<H: ComponentHost> Drop for Mounted<'_, H> {
    fn drop(&mut self) {
        while let Some(h) = self.handles.pop() {
            self.host.detach(h)
        }
    }
}
impl Plan {
    pub fn mount<'a, H: ComponentHost>(
        &self,
        host: &'a mut H,
    ) -> std::result::Result<Mounted<'a, H>, H::Error> {
        let mut guard = Mounted {
            host,
            handles: Vec::with_capacity(self.order.len()),
        };
        for b in &self.order {
            guard.handles.push(guard.host.attach(b)?);
        }
        Ok(guard)
    }
}
impl<H: ComponentHost> Mounted<'_, H> {
    pub fn host(&mut self) -> &mut H {
        self.host
    }
}
