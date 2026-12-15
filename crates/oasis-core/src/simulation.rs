//! Fixed-step, integer motion. Only entities with velocity participate in the query.
pub use bevy_ecs::entity::Entity;
use bevy_ecs::prelude::*;
use serde::Serialize;

pub const TICKS_PER_SECOND: u32 = 30;
#[derive(Component, Copy, Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Position(pub [i64; 3]); // millimetres
#[derive(Component, Copy, Clone, Debug, PartialEq, Eq)]
pub struct Velocity(pub [i32; 3]); // millimetres per tick

pub struct Simulation {
    ecs: World,
    moving: QueryState<(&'static mut Position, &'static Velocity)>,
    ticks: u64,
}
impl Default for Simulation {
    fn default() -> Self {
        let mut ecs = World::new();
        let moving = ecs.query();
        Self {
            ecs,
            moving,
            ticks: 0,
        }
    }
}
impl Simulation {
    pub fn spawn(&mut self, p: Position, v: Option<Velocity>) -> Entity {
        let mut e = self.ecs.spawn(p);
        if let Some(v) = v {
            e.insert(v);
        }
        e.id()
    }

    pub fn set_velocity(&mut self, id: Entity, v: Option<Velocity>) -> bool {
        let Ok(mut e) = self.ecs.get_entity_mut(id) else {
            return false;
        };
        if let Some(v) = v {
            e.insert(v);
        } else {
            e.remove::<Velocity>();
        }
        true
    }

    pub fn position(&self, id: Entity) -> Option<Position> {
        self.ecs.get::<Position>(id).copied()
    }
    pub fn ticks(&self) -> u64 {
        self.ticks
    }
    pub fn despawn(&mut self, id: Entity) -> bool {
        self.ecs.despawn(id)
    }

    /// One 1/30 s step. Host controls wall-clock pacing. No network, disk or model calls.
    pub fn step(&mut self) -> usize {
        let mut updates = 0;
        for (mut p, v) in self.moving.iter_mut(&mut self.ecs) {
            for (axis, step) in p.0.iter_mut().zip(v.0) {
                *axis = axis.saturating_add(i64::from(step));
            }
            updates += 1;
        }
        self.ticks += 1;
        updates
    }
}
