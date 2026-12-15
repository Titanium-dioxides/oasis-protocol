//! OASIS Network v1.0.0, compatible with the 0.3.3 room wire format.
#![forbid(unsafe_code)]
#[cfg(feature = "openxr")]
pub mod openxr_bridge;
mod replica;
mod room;
pub mod xr;

pub use glam::{Quat, Vec3};
pub use replica::Replica;
pub use room::{Host, Mode, Peer, PoseChannel};
