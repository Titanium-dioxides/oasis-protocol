//! OASIS headless runtime.
#![forbid(unsafe_code)]

pub mod dialogue;
pub mod simulation;
mod timeline;

pub use timeline::{Error, Event, State, World};
