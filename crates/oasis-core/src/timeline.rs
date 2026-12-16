use crate::dialogue::Capability;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::LazyLock;

pub type State = BTreeMap<String, Value>;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("SCHEMA: {0}")]
    Schema(String),
    #[error("{0}: {1}")]
    Invalid(&'static str, String),
}

type Result<T> = std::result::Result<T, Error>;

static SCHEMA: LazyLock<jsonschema::Validator> = LazyLock::new(|| {
    let source = include_str!("../../../schema/world.schema.json");
    jsonschema::validator_for(&serde_json::from_str(source).expect("bundled schema JSON"))
        .expect("bundled schema")
});

#[derive(Debug, Deserialize, Serialize, Clone, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Event {
    pub id: String,
    pub base: usize,
    pub actor: String,
    pub action: String,
    pub rule: String,
    pub status: String,
    pub accepted_by: String,
}

#[derive(Deserialize)]
struct Entry {
    id: String,
    version: u32,
    by: String,
    kind: String,
}
#[derive(Deserialize)]
struct Snapshot {
    id: String,
    by: String,
    refs: Vec<String>,
    state: State,
}
#[derive(Deserialize)]
struct Rules {
    id: String,
    by: String,
    actions: HashMap<String, Action>,
}
#[derive(Deserialize)]
struct Action {
    actor: String,
    when: State,
    set: State,
}
#[derive(Deserialize)]
struct Branch {
    id: String,
    from: String,
    events: Vec<Event>,
}
#[derive(Deserialize)]
struct Credit {
    id: String,
}
#[derive(Deserialize)]
struct Film {
    id: String,
    by: String,
    at: String,
}
#[derive(Deserialize)]
struct Usage {
    allowed: Vec<String>,
    requires_review: Vec<String>,
}
#[derive(Deserialize)]
struct Package {
    world: String,
    credits: Vec<Credit>,
    usage: Usage,
    entries: Vec<Entry>,
    snapshot: Snapshot,
    rules: Rules,
    branches: Vec<Branch>,
    editors: HashSet<String>,
    capabilities: Vec<Capability>,
    films: Vec<Film>,
    portals: Option<Portals>,
}

#[derive(Deserialize)]
struct Portals {
    exits: Vec<Route>,
    arrivals: Vec<Route>,
}

#[derive(Deserialize)]
struct Route {
    branch: String,
    remote: String,
    action: String,
    subject: String,
    souvenir: String,
}

struct History {
    head: State,
    events: Vec<Event>,
    seen: HashMap<String, usize>,
    // Checkpoint zero is shared by all branches.
    checkpoints: Vec<State>,
}

/// Accepted events are scoped to one immutable world package and one branch.
pub struct World {
    id: String,
    root: Snapshot,
    interval: usize,
    rules: Rules,
    editors: HashSet<String>,
    histories: BTreeMap<String, History>,
    pub(crate) characters: HashSet<String>,
    pub(crate) capabilities: HashMap<String, Capability>,
}

fn ensure(ok: bool, code: &'static str, detail: &str) -> Result<()> {
    if ok {
        Ok(())
    } else {
        Err(Error::Invalid(code, detail.to_owned()))
    }
}

fn valid_id(id: &str) -> bool {
    id.len() <= 64
        && id.starts_with(|c: char| c.is_ascii_lowercase())
        && id
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, b'-' | b'_'))
}

fn normalize(n: &mut Value) {
    // JSON Schema's integer also allows integral JSON floats (e.g. 1.0).
    if n.is_f64() {
        *n = Value::from(n.as_f64().unwrap() as i64);
    }
}

impl World {
    /// Validate the entire package before exposing any branch.
    pub fn load(bytes: &[u8], interval: usize) -> Result<Self> {
        ensure(
            interval > 0,
            "INPUT",
            "checkpoint interval must be positive",
        )?;
        let mut raw: Value =
            serde_json::from_slice(bytes).map_err(|e| Error::Schema(e.to_string()))?;
        SCHEMA
            .validate(&raw)
            .map_err(|e| Error::Schema(format!("{}: {}", e.instance_path, e)))?;
        // Normalize revision numbers too, before typed deserialization.
        for branch in raw["branches"].as_array_mut().unwrap() {
            for event in branch["events"].as_array_mut().unwrap() {
                normalize(&mut event["base"]);
            }
        }
        for entry in raw["entries"].as_array_mut().unwrap() {
            normalize(&mut entry["version"]);
        }
        for cap in raw["capabilities"].as_array_mut().unwrap() {
            normalize(&mut cap["timeout_ms"]);
        }
        let mut p: Package =
            serde_json::from_value(raw).map_err(|e| Error::Schema(e.to_string()))?;
        let mut authors = HashSet::new();
        for c in p.credits {
            ensure(authors.insert(c.id.clone()), "DUPLICATE", &c.id)?;
        }
        let author = |id: &str| ensure(authors.contains(id), "REFERENCE", id);
        author(&p.snapshot.by)?;
        author(&p.rules.by)?;
        for id in &p.editors {
            author(id)?;
        }
        for purpose in &p.usage.allowed {
            ensure(!p.usage.requires_review.contains(purpose), "USAGE", purpose)?;
        }
        let mut entries = HashMap::new();
        for entry in p.entries {
            author(&entry.by)?;
            let key = format!("{}@{}", entry.id, entry.version);
            ensure(
                entries.insert(key.clone(), entry).is_none(),
                "DUPLICATE",
                &key,
            )?;
        }
        let mut active = HashSet::new();
        let mut characters = HashSet::new();
        for key in &p.snapshot.refs {
            let e = entries
                .get(key)
                .ok_or_else(|| Error::Invalid("REFERENCE", key.clone()))?;
            ensure(active.insert(&e.id), "DUPLICATE", &e.id)?;
            if e.kind == "character" {
                characters.insert(key.clone());
            }
        }
        if let Some(portals) = &p.portals {
            for routes in [&portals.exits, &portals.arrivals] {
                let mut seen = HashSet::new();
                for r in routes {
                    ensure(
                        seen.insert((&r.branch, &r.remote, &r.subject)),
                        "DUPLICATE",
                        &r.remote,
                    )?;
                    ensure(
                        r.remote != p.world && p.branches.iter().any(|b| b.id == r.branch),
                        "ROUTE",
                        &r.remote,
                    )?;
                    ensure(
                        characters.contains(&r.subject)
                            && p.snapshot.refs.contains(&r.souvenir)
                            && entries[&r.souvenir].kind == "prop",
                        "ROUTE",
                        &r.subject,
                    )?;
                    ensure(
                        p.rules
                            .actions
                            .get(&r.action)
                            .is_some_and(|a| a.actor == entries[&r.subject].id),
                        "ROUTE",
                        &r.action,
                    )?;
                }
            }
        }
        p.snapshot.state.values_mut().for_each(normalize);
        for action in p.rules.actions.values_mut() {
            ensure(active.contains(&action.actor), "REFERENCE", &action.actor)?;
            for (k, v) in action.when.iter_mut().chain(&mut action.set) {
                normalize(v);
                ensure(
                    p.snapshot.state.get(k).is_some_and(|initial| {
                        std::mem::discriminant(v) == std::mem::discriminant(initial)
                    }),
                    "FIELD",
                    k,
                )?;
            }
        }
        let mut capabilities = HashMap::new();
        for cap in p.capabilities {
            author(&cap.by)?;
            for k in &cap.reads {
                ensure(p.snapshot.state.contains_key(k), "FIELD", k)?;
            }
            let id = cap.id.clone();
            ensure(
                capabilities.insert(id.clone(), cap).is_none(),
                "DUPLICATE",
                &id,
            )?;
        }
        let mut world = Self {
            id: p.world,
            root: p.snapshot,
            interval,
            rules: p.rules,
            editors: p.editors,
            histories: BTreeMap::new(),
            characters,
            capabilities,
        };
        for branch in p.branches {
            ensure(branch.from == world.root.id, "REFERENCE", &branch.from)?;
            ensure(
                format!("{}@0", branch.id) != world.root.id
                    && !world.histories.contains_key(&branch.id),
                "DUPLICATE",
                &branch.id,
            )?;
            world.histories.insert(
                branch.id.clone(),
                History {
                    head: world.root.state.clone(),
                    events: Vec::with_capacity(branch.events.len()),
                    seen: HashMap::with_capacity(branch.events.len()),
                    checkpoints: Vec::new(),
                },
            );
            for event in branch.events {
                world.append(&branch.id, event)?;
            }
        }
        let mut films = HashSet::new();
        for film in p.films {
            author(&film.by)?;
            ensure(films.insert(film.id.clone()), "DUPLICATE", &film.id)?;
            world.resolve(&film.at)?;
        }
        Ok(world)
    }

    /// Opt in after loading a Creator world. Bind its cast before accepting any requests.
    /// Portal admission and player choices remain separate host operations.
    pub fn with_components(mut self, plan: &crate::components::Plan) -> Result<Self> {
        use crate::components::{Act, Talk};
        ensure(
            self.characters
                .iter()
                .filter(|r| !r.starts_with("traveler@"))
                .count()
                == plan.npcs.len()
                && plan.npcs.keys().all(|r| self.characters.contains(r)),
            "COMPONENT_CAST",
            &self.id,
        )?;
        ensure(
            !plan.player.has::<Talk>() || !self.capabilities.is_empty(),
            "DIALOGUE_DISABLED",
            &self.id,
        )?;
        for action in self.rules.actions.values() {
            if action.actor != "traveler" {
                ensure(
                    plan.npcs.iter().any(|(r, a)| {
                        r.split_once('@').is_some_and(|(id, _)| id == action.actor)
                            && a.has::<Act>()
                    }),
                    "NPC_ACTION_DISABLED",
                    &action.actor,
                )?;
            }
        }
        // This set is the whitelist used by World::dialogue, independent from replay.
        self.characters.retain(|r| plan.can_talk(r));
        Ok(self)
    }

    pub fn id(&self) -> &str {
        &self.id
    }
    pub fn heads(&self) -> impl Iterator<Item = (String, &State)> {
        self.histories
            .iter()
            .map(|(id, h)| (format!("{}@{}", id, h.events.len()), &h.head))
    }

    /// Return the original revision on an exact retry, even after subsequent events.
    pub fn append(&mut self, branch: &str, event: Event) -> Result<usize> {
        let h = self
            .histories
            .get_mut(branch)
            .ok_or_else(|| Error::Invalid("REFERENCE", branch.into()))?;
        ensure(
            valid_id(&event.id) && event.status == "accepted" && event.base <= 999_999_999,
            "SCHEMA",
            &event.id,
        )?;
        if let Some(&index) = h.seen.get(&event.id) {
            ensure(h.events[index] == event, "CONFLICT", &event.id)?;
            return Ok(index + 1);
        }
        ensure(
            self.editors.contains(&event.accepted_by),
            "EDITOR",
            &event.accepted_by,
        )?;
        ensure(event.rule == self.rules.id, "RULE", &event.rule)?;
        let action = self
            .rules
            .actions
            .get(&event.action)
            .ok_or_else(|| Error::Invalid("RULE", event.action.clone()))?;
        ensure(
            event.base == h.events.len() && event.base < 999_999_999,
            "STALE",
            &event.id,
        )?;
        ensure(event.actor == action.actor, "ACTOR", &event.actor)?;
        for (k, v) in &action.when {
            ensure(h.head.get(k) == Some(v), "PRECONDITION", k)?;
        }
        // All fallible checks happen before modifying the branch.
        apply(&mut h.head, action);
        h.seen.insert(event.id.clone(), h.events.len());
        h.events.push(event);
        let rev = h.events.len();
        if rev % self.interval == 0 {
            h.checkpoints.push(h.head.clone());
        }
        Ok(rev)
    }

    /// Events strictly newer than a known revision, in authoritative order.
    pub fn events_since(&self, branch: &str, rev: usize) -> Result<&[Event]> {
        self.histories
            .get(branch)
            .and_then(|h| h.events.get(rev..))
            .ok_or_else(|| Error::Invalid("REFERENCE", format!("{branch}@{rev}")))
    }

    fn resolve(&self, at: &str) -> Result<Option<(&History, usize)>> {
        if at == self.root.id {
            return Ok(None);
        }
        let unknown = || Error::Invalid("REFERENCE", at.into());
        let (branch, number) = at.split_once('@').ok_or_else(unknown)?;
        let rev = number.parse::<usize>().map_err(|_| unknown())?;
        let h = self.histories.get(branch).ok_or_else(unknown)?;
        ensure(
            number == rev.to_string() && rev <= h.events.len(),
            "REFERENCE",
            at,
        )?;
        Ok(Some((h, rev)))
    }

    pub fn state_at(&self, at: &str) -> Result<State> {
        let Some((h, rev)) = self.resolve(at)? else {
            return Ok(self.root.state.clone());
        };
        if rev == h.events.len() {
            return Ok(h.head.clone());
        }
        let idx = rev / self.interval;
        let mut state = if idx == 0 {
            self.root.state.clone()
        } else {
            h.checkpoints[idx - 1].clone()
        };
        for event in &h.events[idx * self.interval..rev] {
            apply(&mut state, &self.rules.actions[&event.action]);
        }
        Ok(state)
    }
}

fn apply(state: &mut State, action: &Action) {
    for (k, v) in &action.set {
        state.get_mut(k).expect("validated field").clone_from(v);
    }
}
