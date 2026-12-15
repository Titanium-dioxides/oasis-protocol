//! Convert a host OpenXR session's VIEW and grip spaces to the XR1 pose channel.
use crate::{
    Quat, Vec3,
    xr::{Frame, Pose},
};
use openxr::{Space, SpaceLocation, SpaceLocationFlags as Flags, Time};

pub struct Rig<'a> {
    pub base: &'a Space,
    pub view: &'a Space,
    pub left_grip: Option<&'a Space>,
    pub right_grip: Option<&'a Space>,
    pub room_from_base: Pose,
}

fn convert(location: SpaceLocation, anchor: Pose) -> Option<Pose> {
    let required = Flags::ORIENTATION_VALID
        | Flags::POSITION_VALID
        | Flags::ORIENTATION_TRACKED
        | Flags::POSITION_TRACKED;
    if !location.location_flags.contains(required) {
        return None;
    }
    let p = location.pose.position;
    let q = location.pose.orientation;
    Some(
        Pose {
            position: Vec3::new(p.x, p.y, p.z),
            orientation: Quat::from_xyzw(q.x, q.y, q.z, q.w),
        }
        .to_room(anchor),
    )
}

impl Rig<'_> {
    /// Spaces must belong to the same session. Supply the predicted display time.
    /// Omit inactive grips and change epoch after a reference-space reset.
    pub fn sample(&self, time: Time, seq: u64, epoch: u32) -> openxr::Result<Frame> {
        let locate = |space: Option<&Space>| -> openxr::Result<Option<Pose>> {
            Ok(space
                .map(|s| s.locate(self.base, time))
                .transpose()?
                .and_then(|p| convert(p, self.room_from_base)))
        };
        Ok(Frame {
            seq,
            epoch,
            head: locate(Some(self.view))?,
            left: locate(self.left_grip)?,
            right: locate(self.right_grip)?,
        })
    }
}

#[test]
fn skips_invalid_tracking_and_transforms_to_room() {
    let anchor = Pose {
        position: Vec3::Y,
        orientation: Quat::IDENTITY,
    };
    let mut location = SpaceLocation::default();
    assert!(convert(location, anchor).is_none());
    location.location_flags = Flags::ORIENTATION_VALID
        | Flags::POSITION_VALID
        | Flags::ORIENTATION_TRACKED
        | Flags::POSITION_TRACKED;
    location.pose.orientation.w = 1.;
    location.pose.position.x = 2.;
    assert_eq!(
        convert(location, anchor).unwrap().position,
        Vec3::new(2., 1., 0.)
    );
}
