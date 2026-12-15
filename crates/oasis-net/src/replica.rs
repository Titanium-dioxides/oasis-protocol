use anyhow::{Result, ensure};
use oasis_core::{Event, State, World};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

pub(crate) type Hash = [u8; 32];

fn advance(hash: Hash, event: &Event) -> Result<Hash> {
    Ok(Sha256::new()
        .chain_update(hash)
        .chain_update(serde_json::to_vec(event)?)
        .finalize()
        .into())
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Change {
    event: Event,
    hash: Hash,
}

/// One branch of a validated package. All peers start from the same definition.
pub struct Replica {
    world: World,
    branch: String,
    hashes: Vec<Hash>,
    source: Value,
}

impl Replica {
    pub fn load(bytes: &[u8], branch: &str) -> Result<Self> {
        let world = World::load(bytes, 128)?;
        let mut source: Value = serde_json::from_slice(bytes)?;
        let events = world.events_since(branch, 0)?;
        // The replay contract excludes film drafts and event logs. They vary by replica.
        let mut films = serde_json::json!([]);
        std::mem::swap(&mut source["films"], &mut films);
        let branches = source["branches"].as_array_mut().unwrap();
        let mut logs = Vec::with_capacity(branches.len());
        for b in branches {
            let log = std::mem::replace(&mut b["events"], serde_json::json!([]));
            // The selected branch already lives in World. Retain other branches for export.
            logs.push((b["id"] != branch).then_some(log));
        }
        let mut hashes = vec![
            Sha256::new()
                .chain_update(b"oasis-net/0.3.3\0")
                .chain_update(branch.as_bytes())
                .chain_update([0])
                .chain_update(serde_json::to_vec(&source)?)
                .finalize()
                .into(),
        ];
        for event in events {
            hashes.push(advance(*hashes.last().unwrap(), event)?);
        }
        source["films"] = films;
        for (b, log) in source["branches"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .zip(logs)
        {
            if let Some(log) = log {
                b["events"] = log;
            }
        }
        Ok(Self {
            world,
            branch: branch.into(),
            hashes,
            source,
        })
    }

    pub fn branch(&self) -> &str {
        &self.branch
    }
    pub fn revision(&self) -> usize {
        self.hashes.len() - 1
    }
    pub fn state(&self) -> State {
        self.world
            .state_at(&format!("{}@{}", self.branch, self.revision()))
            .expect("known head")
    }
    pub fn export(&self) -> Result<Vec<u8>> {
        let mut pkg = self.source.clone();
        let b = pkg["branches"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .find(|b| b["id"] == self.branch)
            .unwrap();
        b["events"] = serde_json::to_value(self.world.events_since(&self.branch, 0)?)?;
        Ok(serde_json::to_vec_pretty(&pkg)?)
    }

    pub(crate) fn hash(&self, rev: usize) -> Option<Hash> {
        self.hashes.get(rev).copied()
    }
    pub(crate) fn head(&self) -> Hash {
        *self.hashes.last().unwrap()
    }

    pub(crate) fn change(&self, rev: usize) -> Result<Change> {
        ensure!(rev > 0 && rev <= self.revision(), "bad revision");
        let event = self.world.events_since(&self.branch, rev - 1)?[0].clone();
        Ok(Change {
            event,
            hash: self.hashes[rev],
        })
    }

    /// The only actor allowed to originate an event is the local room host.
    pub(crate) fn commit(&mut self, event: Event) -> Result<usize> {
        let hash = advance(self.head(), &event)?;
        let rev = self.world.append(&self.branch, event)?;
        if rev > self.revision() {
            self.hashes.push(hash);
        }
        Ok(rev)
    }

    pub(crate) fn apply(&mut self, c: Change) -> Result<()> {
        ensure!(c.event.base == self.revision(), "non-contiguous event");
        ensure!(
            advance(self.head(), &c.event)? == c.hash,
            "history digest mismatch"
        );
        let expected = self.revision() + 1;
        ensure!(
            self.world.append(&self.branch, c.event)? == expected,
            "unexpected duplicate"
        );
        self.hashes.push(c.hash);
        Ok(())
    }
}
