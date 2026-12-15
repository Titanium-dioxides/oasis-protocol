//! One bounded worker per host-selected model. The simulation never joins a model thread.
use crate::{Error, State, World};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::mpsc::{self, Receiver, SyncSender, TryRecvError};
use std::time::{Duration, Instant};

#[derive(Deserialize)]
pub(crate) struct Capability {
    pub id: String,
    pub by: String,
    pub reads: Vec<String>,
    pub timeout_ms: u64,
    pub fallback: Line,
}

#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct Input {
    pub character: String,
    pub facts: State,
    pub utterance: String,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Line {
    pub line: String,
    pub emotion: String,
}

#[derive(Debug, Serialize)]
pub struct Reply {
    pub output: Line,
    pub fallback: bool,
}

struct Job {
    input: Input,
    deadline: Instant,
    send: SyncSender<Line>,
}

pub struct Worker(SyncSender<Job>);

impl Worker {
    /// Pass a host-owned adapter; the second argument is the remaining time budget.
    pub fn start(
        capacity: usize,
        mut adapter: impl FnMut(Input, Duration) -> Value + Send + 'static,
    ) -> std::io::Result<Self> {
        let (tx, rx) = mpsc::sync_channel::<Job>(capacity);
        std::thread::Builder::new()
            .name("oasis-dialogue".into())
            .spawn(move || {
                while let Ok(job) = rx.recv() {
                    let Some(left) = job.deadline.checked_duration_since(Instant::now()) else {
                        continue;
                    };
                    let raw = adapter(job.input, left);
                    if let Ok(out) = serde_json::from_value::<Line>(raw)
                        && !out.line.is_empty()
                        && !out.emotion.is_empty()
                        && Instant::now() < job.deadline
                    {
                        let _ = job.send.try_send(out);
                    }
                }
            })?;
        Ok(Self(tx))
    }
}

pub struct Pending {
    rx: Receiver<Line>,
    deadline: Instant,
    fallback: Line,
    result: Option<Reply>,
}

impl Pending {
    /// Never blocks. Finished requests keep their first result, including any fallback.
    pub fn poll(&mut self) -> Option<&Reply> {
        if self.result.is_none() {
            self.result = match self.rx.try_recv() {
                Ok(output) => Some(Reply {
                    output,
                    fallback: false,
                }),
                Err(TryRecvError::Empty) if Instant::now() < self.deadline => None,
                _ => Some(Reply {
                    output: self.fallback.clone(),
                    fallback: true,
                }),
            };
        }
        self.result.as_ref()
    }
}

impl World {
    pub fn dialogue(
        &self,
        worker: &Worker,
        capability: &str,
        at: &str,
        character: &str,
        utterance: &str,
    ) -> Result<Pending, Error> {
        let cap = self
            .capabilities
            .get(capability)
            .ok_or_else(|| Error::Invalid("REFERENCE", capability.into()))?;
        if !self.characters.contains(character) {
            return Err(Error::Invalid("REFERENCE", character.into()));
        }
        if utterance.is_empty() {
            return Err(Error::Invalid("INPUT", "utterance".into()));
        }
        let mut state = self.state_at(at)?;
        let facts = cap
            .reads
            .iter()
            .map(|k| (k.clone(), state.remove(k).expect("validated projection")))
            .collect();
        let input = Input {
            character: character.into(),
            facts,
            utterance: utterance.into(),
        };
        let deadline = Instant::now() + Duration::from_millis(cap.timeout_ms);
        let (send, rx) = mpsc::sync_channel(1);
        // Dropping a rejected job disconnects its response channel; poll returns fallback.
        let _ = worker.0.try_send(Job {
            input,
            deadline,
            send,
        });
        Ok(Pending {
            rx,
            deadline,
            fallback: cap.fallback.clone(),
            result: None,
        })
    }
}
