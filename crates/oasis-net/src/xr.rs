//! Optional remote-avatar data. The local headset never waits on this path.
use anyhow::{Result, ensure};
use glam::{Quat, Vec3};
use std::time::{Duration, Instant};

pub const EXPIRE: Duration = Duration::from_millis(250);
pub const MAX_BYTES: usize = 24 + 3 * 28;

/// Right-handed, metres, +Y up, -Z forward. Quaternion layout is XYZW.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pose {
    pub position: Vec3,
    pub orientation: Quat,
}

impl Pose {
    fn validate(self) -> Result<()> {
        ensure!(
            self.position.is_finite() && self.position.abs().max_element() <= 100_000.0,
            "position out of range"
        );
        ensure!(
            self.orientation.is_finite() && (self.orientation.length_squared() - 1.0).abs() < 0.002,
            "invalid orientation"
        );
        Ok(())
    }

    /// Apply the calibrated tracking-space-to-room transform before transmission.
    pub fn to_room(self, anchor: Pose) -> Self {
        Self {
            position: anchor.position + anchor.orientation * self.position,
            orientation: anchor.orientation * self.orientation,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Frame {
    pub seq: u64,
    pub epoch: u32,
    pub head: Option<Pose>,
    pub left: Option<Pose>,
    pub right: Option<Pose>,
}

impl Frame {
    /// Publisher uses zero. Only the server assigns a nonzero peer ID.
    pub fn encode(&self, peer: u64) -> Result<Vec<u8>> {
        let mut data = Vec::with_capacity(MAX_BYTES);
        data.extend_from_slice(b"XR1");
        let slots = [self.head, self.left, self.right];
        data.push(
            slots
                .iter()
                .enumerate()
                .fold(0, |mask, (i, p)| mask | ((p.is_some() as u8) << i)),
        );
        data.extend_from_slice(&peer.to_le_bytes());
        data.extend_from_slice(&self.seq.to_le_bytes());
        data.extend_from_slice(&self.epoch.to_le_bytes());
        for p in slots.into_iter().flatten() {
            p.validate()?;
            for v in p
                .position
                .to_array()
                .into_iter()
                .chain(p.orientation.to_array())
            {
                data.extend_from_slice(&v.to_le_bytes());
            }
        }
        Ok(data)
    }

    pub fn decode(data: &[u8]) -> Result<(u64, Self)> {
        ensure!(
            data.len() >= 24 && &data[..3] == b"XR1",
            "invalid XR header"
        );
        let mask = data[3];
        ensure!(
            mask <= 7 && data.len() == 24 + 28 * mask.count_ones() as usize,
            "invalid XR payload"
        );
        let peer = u64::from_le_bytes(data[4..12].try_into()?);
        let seq = u64::from_le_bytes(data[12..20].try_into()?);
        let epoch = u32::from_le_bytes(data[20..24].try_into()?);
        let mut poses = [None; 3];
        let mut payload = data[24..].chunks_exact(28);
        for (i, slot) in poses.iter_mut().enumerate() {
            if mask & (1 << i) == 0 {
                continue;
            }
            let mut v = [0f32; 7];
            for (n, bytes) in v.iter_mut().zip(payload.next().unwrap().chunks_exact(4)) {
                *n = f32::from_le_bytes(bytes.try_into()?);
            }
            let mut pose = Pose {
                position: Vec3::from_slice(&v[..3]),
                orientation: Quat::from_slice(&v[3..]),
            };
            pose.validate()?;
            pose.orientation = pose.orientation.normalize();
            *slot = Some(pose);
        }
        Ok((
            peer,
            Self {
                seq,
                epoch,
                head: poses[0],
                left: poses[1],
                right: poses[2],
            },
        ))
    }
}

/// Receiver-local monotonic time avoids assuming synchronized device clocks.
#[derive(Default)]
pub struct Track {
    previous: Option<(Instant, Frame)>,
    last: Option<(Instant, Frame)>,
}

impl Track {
    pub fn push(&mut self, now: Instant, frame: Frame) -> bool {
        if let Some((t, f)) = self.last {
            if frame.seq <= f.seq || now < t {
                return false;
            }
            self.previous = (f.epoch == frame.epoch && now - t < EXPIRE).then_some((t, f));
        }
        self.last = Some((now, frame));
        true
    }

    /// Returns None on tracking loss. Does not extrapolate or blend across recentering.
    pub fn sample(&self, now: Instant, delay: Duration) -> Option<Frame> {
        let (end, mut f) = self.last?;
        if now.saturating_duration_since(end) >= EXPIRE {
            return None;
        }
        if let Some((start, a)) = self.previous
            && start < end
        {
            let elapsed = now.saturating_duration_since(start).saturating_sub(delay);
            let alpha = (elapsed.as_secs_f32() / (end - start).as_secs_f32()).min(1.0);
            fn blend(a: Option<Pose>, b: Option<Pose>, t: f32) -> Option<Pose> {
                match (a, b) {
                    (Some(p), Some(q)) => Some(Pose {
                        position: p.position.lerp(q.position, t),
                        orientation: p.orientation.slerp(q.orientation, t),
                    }),
                    _ => b,
                }
            }
            f.head = blend(a.head, f.head, alpha);
            f.left = blend(a.left, f.left, alpha);
            f.right = blend(a.right, f.right, alpha);
        }
        Some(f)
    }
}
