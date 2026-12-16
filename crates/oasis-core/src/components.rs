//! Engine-neutral component manifest. Compile once when a world or actor is installed.
use bevy_ecs::prelude::Component;
use serde::Deserialize;
use std::collections::HashMap;

pub const FORMAT: &str = "oasis-components/1.0.0";

/// Stable names cross the wire. Only local bit indices participate in the hot path.
pub trait Ability {
    const NAME: &'static str;
    const BIT: u32;
}
macro_rules! abilities {
    ($lookup:ident, $($name:ident: $index:literal => $id:literal),+ $(,)?) => {
        $(
            pub struct $name;
            impl Ability for $name {
                const NAME: &'static str = $id;
                const BIT: u32 = 1 << $index;
            }
        )+
        fn $lookup(key: &str) -> Option<u32> {
            match key { $($id => Some($name::BIT),)+ _ => None }
        }
    };
}
abilities!(player_bit,
    Move: 0 => "action.move", Look: 1 => "action.look", Jump: 2 => "action.jump",
    Sprint: 3 => "action.sprint", Crouch: 4 => "action.crouch", Dive: 5 => "action.dive",
    Activate: 6 => "action.activate", Choose: 7 => "action.choose", Talk: 8 => "action.talk",
    Settings: 9 => "action.settings", Cycle: 10 => "action.cycle", Outline: 11 => "action.outline",
);
abilities!(npc_bit,
    Act: 12 => "npc.action", Dialogue: 13 => "npc.dialogue", Ai: 14 => "npc.ai",
);

#[derive(Component, Debug, Default, Clone, Copy)]
pub struct Abilities(u32);

impl Abilities {
    #[inline]
    pub fn has<A: Ability>(&self) -> bool {
        self.0 & A::BIT != 0
    }

    /// Old settings profiles may also carry camera, audio and vendor capabilities.
    pub fn from_caps(names: &[String]) -> Self {
        Self(
            names
                .iter()
                .filter_map(|k| player_bit(k))
                .fold(0, |a, b| a | b),
        )
    }

    fn strict(names: &[String], lookup: fn(&str) -> Option<u32>) -> Result<Self, &'static str> {
        let mut bits = 0;
        for name in names {
            let bit = lookup(name).ok_or("UNKNOWN_COMPONENT")?;
            if bits & bit != 0 {
                return Err("DUPLICATE_COMPONENT");
            }
            bits |= bit;
        }
        Ok(Self(bits))
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Manifest {
    format: String,
    player: Vec<String>,
    npcs: Vec<Actor>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Actor {
    #[serde(rename = "ref")]
    reference: String,
    components: Vec<String>,
}
#[derive(Debug)]
pub struct Plan {
    pub player: Abilities,
    pub npcs: HashMap<String, Abilities>,
}
impl Manifest {
    pub fn compile(self) -> Result<Plan, &'static str> {
        if self.format != FORMAT {
            return Err("COMPONENT_VERSION");
        }
        let player = Abilities::strict(&self.player, player_bit)?;
        if player.has::<Sprint>() && !player.has::<Move>() {
            return Err("SPRINT_NEEDS_MOVE");
        }
        let mut npcs = HashMap::new();
        for actor in self.npcs {
            let (id, ver) = actor.reference.split_once('@').ok_or("NPC_REFERENCE")?;
            if id.is_empty()
                || id.len() > 64
                || id == "traveler"
                || !id.as_bytes()[0].is_ascii_lowercase()
                || !id
                    .bytes()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'_' || c == b'-')
                || ver.is_empty()
                || ver.len() > 9
                || ver.starts_with('0')
                || !ver.bytes().all(|c| c.is_ascii_digit())
            {
                return Err("NPC_REFERENCE");
            }
            let caps = Abilities::strict(&actor.components, npc_bit)?;
            if caps.has::<Ai>() && !caps.has::<Dialogue>() {
                return Err("AI_NEEDS_DIALOGUE");
            }
            if !caps.has::<Act>() && !caps.has::<Dialogue>() {
                return Err("EMPTY_NPC");
            }
            if npcs.insert(actor.reference, caps).is_some() {
                return Err("DUPLICATE_NPC");
            }
        }
        if player.has::<Talk>() != npcs.values().any(|n| n.has::<Dialogue>()) {
            return Err("DIALOGUE_MISMATCH");
        }
        Ok(Plan { player, npcs })
    }
}
impl Plan {
    pub fn can_talk(&self, reference: &str) -> bool {
        self.player.has::<Talk>()
            && self
                .npcs
                .get(reference)
                .is_some_and(|n| n.has::<Dialogue>())
    }
}
