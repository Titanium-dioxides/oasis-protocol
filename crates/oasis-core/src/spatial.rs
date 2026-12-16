//! Authority for one host. ECS ids never cross the process boundary.
//! Coordinates are metres, Y up. The host supplies elapsed time, frame ids and terrain.
use crate::components::{Abilities, Ability, Crouch, Dive, Jump, Move, Sprint};
use bevy_ecs::prelude::*;
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, sync::Arc};

#[derive(Debug, Deserialize)]
pub struct Block {
    x: f64,
    z: f64,
    w: f64,
    d: f64,
    #[serde(default)]
    base: f64,
    h: Option<f64>,
}
impl Block {
    fn contains(&self, x: f64, z: f64) -> bool {
        (x - self.x).abs() < self.w * 0.5 + 0.32 && (z - self.z).abs() < self.d * 0.5 + 0.32
    }
    fn top(&self) -> f64 {
        self.base + self.h.unwrap_or(f64::INFINITY)
    }
}

#[derive(Debug, Deserialize)]
pub struct Terrain {
    width: f64,
    depth: f64,
    height: f64,
    bounded: bool,
    #[serde(default)]
    dive: f64,
    blocks: Vec<Block>,
}
#[derive(Component)]
struct Surface(Arc<Terrain>);
#[derive(Component, Default)]
struct Location {
    x: f64,
    z: f64,
    y: f64,
}
#[derive(Component, Default)]
struct Motor {
    vx: f64,
    vz: f64,
    vy: f64,
    tx: f64,
    tz: f64,
    low: f64,
    run: f64,
    air: bool,
    covered: bool,
    crouch: bool,
    sprinting: bool,
}
#[derive(Deserialize, Default, Clone, Copy)]
#[serde(default)]
pub struct Input {
    pub x: f64,
    pub z: f64,
    pub yaw: f64,
    pub pitch: f64,
    pub crouch: bool,
    pub sprint: bool,
    pub jump: bool,
    pub stop: bool,
    pub dive: bool,
}

/// A device adapter supplies intent. The installed components decide what the motor receives.
pub trait PlayerAction: Ability {
    type Value: Default;
    fn read(input: &Input) -> Self::Value;
}
impl PlayerAction for Move {
    type Value = [f64; 2];
    fn read(input: &Input) -> Self::Value {
        [input.x, input.z]
    }
}
macro_rules! button {
    ($ty:ty, $field:ident) => {
        impl PlayerAction for $ty {
            type Value = bool;
            fn read(input: &Input) -> bool {
                input.$field
            }
        }
    };
}
button!(Jump, jump);
button!(Crouch, crouch);
button!(Sprint, sprint);
button!(Dive, dive);

impl Abilities {
    #[inline]
    pub fn action<A: PlayerAction>(&self, input: &Input) -> A::Value {
        if self.has::<A>() {
            A::read(input)
        } else {
            A::Value::default()
        }
    }
}
#[derive(Component, Default)]
struct Intent(Input);
#[derive(Serialize, Debug)]
pub struct Pose {
    pub x: f64,
    pub z: f64,
    pub y: f64,
    pub vy: f64,
    pub air: bool,
    pub low: f64,
    pub run: f64,
    pub pitch: f64,
    pub speed: f64,
    pub forward: f64,
    pub side: f64,
    pub depth: f64,
}
impl Terrain {
    fn open(&self, x: f64, z: f64, feet: f64, head: f64) -> bool {
        (!self.bounded || (x.abs() <= self.width - 0.32 && z.abs() <= self.depth - 0.32))
            && !self
                .blocks
                .iter()
                .any(|o| o.contains(x, z) && (self.dive > 0. || feet < o.top() && head > o.base))
    }
}
fn advance(p: &mut Location, b: &mut Motor, map: &Terrain, dt: f64) {
    let n = (dt * 90.).ceil() as usize;
    if n == 0 {
        return;
    }
    let h = dt / n as f64;
    let low_mix = 1. - (-14. * h).exp();
    let run_mix = 1. - (-9. * h).exp();
    for _ in 0..n {
        let (dx, dz) = (b.tx - b.vx, b.tz - b.vz);
        let accel = if map.dive > 0. {
            12.
        } else if b.air {
            10.
        } else if dx * b.vx + dz * b.vz < 0. {
            44.
        } else {
            32.
        };
        let k = (accel * h / (dx * dx + dz * dz).sqrt().max(0.0001)).min(1.);
        b.vx += dx * k;
        b.vz += dz * k;
        let height = 1.8 - 0.6 * b.low;
        let (x, z) = (p.x + b.vx * h, p.z + b.vz * h);
        if b.vx != 0. {
            if map.open(x, p.z, p.y, p.y + height) {
                p.x = x
            } else {
                b.vx = 0.
            }
        }
        if b.vz != 0. {
            if map.open(p.x, z, p.y, p.y + height) {
                p.z = z
            } else {
                b.vz = 0.
            }
        }
        let mut floor: f64 = 0.;
        let mut roof = map.height;
        if map.dive == 0. {
            for o in &map.blocks {
                if !o.contains(p.x, p.z) {
                    continue;
                }
                if o.top() <= p.y {
                    floor = floor.max(o.top())
                }
                if o.base >= p.y + height {
                    roof = roof.min(o.base)
                }
            }
        }
        if b.vy != 0. || p.y > floor {
            p.y += b.vy * h - 8.6 * h * h;
            b.vy -= 17.2 * h;
            if p.y + height > roof {
                p.y = roof - height;
                b.vy = b.vy.min(0.)
            }
            if p.y <= floor {
                p.y = floor;
                b.vy = 0.
            }
        }
        b.air = p.y > floor || b.vy != 0.;
        b.covered = roof - p.y < 1.8;
        b.low += ((if b.covered || b.crouch { 1. } else { 0. }) - b.low) * low_mix;
        let running = b.sprinting && b.vx * b.vx + b.vz * b.vz > 4.25 * 4.25;
        b.run += ((if running { 1. } else { 0. }) - b.run) * run_mix;
    }
}

fn drive(b: &mut Motor, a: &Abilities, map: &Terrain, i: Input) {
    let water = map.dive > 0.;
    let [x, z] = a.action::<Move>(&i);
    let scale = (x * x + z * z).sqrt().max(1.);
    b.crouch = !water && (b.covered || a.action::<Crouch>(&i));
    b.sprinting =
        !b.crouch && a.action::<Sprint>(&i) && (x * i.yaw.sin() - z * i.yaw.cos()) / scale > 0.32;
    let speed = if water {
        if b.sprinting { 4.2 } else { 2.9 }
    } else if b.crouch {
        1.85
    } else if b.sprinting {
        6.55
    } else {
        4.2
    };
    b.tx = x * speed / scale;
    b.tz = z * speed / scale;
    if !water && a.action::<Jump>(&i) && !b.crouch && !b.air && b.vy == 0. {
        b.vy = 4.1;
        b.air = true
    }
    if i.stop {
        b.vx = 0.;
        b.vz = 0.;
        b.tx = 0.;
        b.tz = 0.;
    }
}

#[derive(Deserialize)]
pub struct Install {
    pub x: f64,
    pub z: f64,
    pub map: Terrain,
    pub capabilities: Vec<String>,
}
#[derive(Deserialize)]
pub struct Command {
    pub frame: String,
    #[serde(default)]
    pub remove: bool,
    pub install: Option<Install>,
    #[serde(default)]
    pub dt: f64,
    #[serde(default)]
    pub input: Input,
}
type Actor = (
    &'static mut Location,
    &'static mut Motor,
    &'static mut Intent,
    &'static Abilities,
    &'static Surface,
);
pub struct Runtime {
    world: World,
    query: QueryState<Actor>,
    entities: HashMap<String, Entity>,
}
impl Default for Runtime {
    fn default() -> Self {
        let mut world = World::new();
        let query = world.query();
        Self {
            world,
            query,
            entities: HashMap::new(),
        }
    }
}
impl Runtime {
    pub fn count(&self) -> usize {
        self.entities.len()
    }
    pub fn apply(&mut self, cmd: Command) -> Result<Option<Pose>, &'static str> {
        if cmd.remove {
            if let Some(id) = self.entities.remove(&cmd.frame) {
                self.world.despawn(id);
            }
            return Ok(None);
        }
        if let Some(load) = cmd.install {
            // A window shift replaces the terrain and local origin but carries momentum.
            let surface = Surface(Arc::new(load.map));
            if let Some(&id) = self.entities.get(&cmd.frame) {
                let mut entity = self.world.entity_mut(id);
                entity.insert(surface);
                let mut pos = entity.get_mut::<Location>().unwrap();
                pos.x = load.x;
                pos.z = load.z;
            } else {
                let id = self
                    .world
                    .spawn((
                        Location {
                            x: load.x,
                            z: load.z,
                            y: 0.,
                        },
                        Motor::default(),
                        Intent::default(),
                        Abilities::from_caps(&load.capabilities),
                        surface,
                    ))
                    .id();
                self.entities.insert(cmd.frame.clone(), id);
            }
        }
        let id = *self.entities.get(&cmd.frame).ok_or("UNKNOWN_ENTITY")?;
        let (mut p, mut b, mut intent, a, map) = self
            .query
            .get_mut(&mut self.world, id)
            .map_err(|_| "UNKNOWN_ENTITY")?;
        // Integrate only the previous input; no backdating a fresh jump.
        advance(&mut p, &mut b, &map.0, cmd.dt.clamp(0., 0.35));
        let i = cmd.input;
        drive(&mut b, a, &map.0, i);
        intent.0 = i;
        let speed = (b.vx * b.vx + b.vz * b.vz).sqrt();
        let (s, c) = i.yaw.sin_cos();
        Ok(Some(Pose {
            x: p.x,
            z: p.z,
            y: p.y,
            vy: b.vy,
            air: b.air,
            low: b.low,
            run: b.run,
            pitch: i.pitch.clamp(-1.48, 1.48),
            speed,
            forward: (b.vx * s - b.vz * c) / speed.max(0.01),
            side: (b.vx * c + b.vz * s) / speed.max(0.01),
            depth: if a.action::<Dive>(&i) { map.0.dive } else { 0. },
        }))
    }
    // Fixed-step batch path for dedicated simulation hosts. Input edges are consumed once.
    pub fn tick(&mut self) {
        for (mut p, mut b, mut i, a, map) in self.query.iter_mut(&mut self.world) {
            drive(&mut b, a, &map.0, i.0);
            i.0.jump = false;
            advance(&mut p, &mut b, &map.0, 1. / 30.);
        }
    }
}
