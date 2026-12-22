// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs::metadata;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use tokio::sync::{broadcast, mpsc, watch};
use tokio::time::sleep;
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};
use turso::Database;

use crate::file::{Keys, Swarms};
use crate::files::directory;
use crate::store::board;
use crate::votes::Standing;
use crate::writer::{News, Write};

/// News that a wait may fall behind by before it has to look for itself.
const NEWS_KEPT: usize = 256;
const READ_AGAIN_EVERY: Duration = Duration::from_secs(5);

/// The open swarms, by ID.
pub type Rooms = HashMap<String, Arc<Room>>;

/// A swarm for as long as it has one key. With another key, or after it was away, it is a new one.
pub struct Room {
    pub key_sha256: String,
    pub news: broadcast::Sender<News>,
    /// What the votes said when they were last worked out.
    pub standing: watch::Sender<Arc<Standing>>,
    /// Cancelled once nobody who came in with this key may be there any more.
    pub closed: CancellationToken,
    /// Where the files of its posts are, each under its hash.
    pub files: PathBuf,
    pub takes_files: bool,
}

impl Room {
    pub fn new(swarm: &str, key_sha256: &str, served: &Swarms) -> Room {
        return Room {
            key_sha256: key_sha256.into(),
            news: broadcast::channel(NEWS_KEPT).0,
            standing: watch::Sender::default(),
            closed: CancellationToken::new(),
            files: directory(&served.database).join(swarm),
            takes_files: served.files_gib.is_some(),
        };
    }
}

#[derive(Debug, PartialEq)]
enum Change {
    Added,
    KeyChanged,
    Removed,
}

fn changes(old: &Keys, new: &Keys) -> BTreeMap<String, Change> {
    let gone = old.keys().filter(|swarm| !new.contains_key(*swarm));
    let gone = gone.map(|swarm| (swarm.clone(), Change::Removed));
    let come = new.iter().filter_map(|(swarm, key)| {
        let change = match old.get(swarm) {
            None => Change::Added,
            Some(old) if old != key => Change::KeyChanged,
            Some(_) => return None,
        };
        return Some((swarm.clone(), change));
    });
    return gone.chain(come).collect();
}

/// To be asked after the file was read. A time in the future is no sign of it.
fn is_being_written(path: &Path) -> bool {
    let changed = metadata(path).and_then(|file| file.modified());
    return changed.is_ok_and(|at| at.elapsed().is_ok_and(|age| age < Duration::from_secs(1)));
}

/// Reads the swarms file again and again, and opens and closes rooms as it says. `started` is what
/// the server runs with, and the writer has a board for each swarm in it.
pub async fn follow_file(
    path: &Path,
    started: &Swarms,
    rooms: watch::Sender<Arc<Rooms>>,
    database: Database,
    writes: &mpsc::Sender<Write>,
) {
    let mut keys = started.keys.clone();
    // The writer keeps a board for good, so a swarm that comes back is as it was.
    let mut with_board: BTreeSet<String> = keys.keys().cloned().collect();
    let mut last = Ok(started.clone());
    loop {
        sleep(READ_AGAIN_EVERY).await;
        let read = Swarms::load(path);
        // Cut off between two swarms it would be good, and the later ones would be closed.
        if read == last || is_being_written(path) {
            continue;
        }
        last = read;
        let new = match &last {
            Ok(new) => new,
            Err(error) => {
                error!(%error, "the swarms file is broken, so the last good one stays in force");
                continue;
            }
        };
        info!("the swarms file is good and has been read again");
        let fixed = |file: &Swarms| (file.listen, file.database.clone(), file.files_gib);
        if fixed(new) != fixed(started) {
            warn!("another `listen`, `database` or `files_gib` counts only after a restart");
        }

        let mut open = Rooms::clone(&rooms.borrow());
        let (mut closed, mut opened, mut without_board) = (Vec::new(), Vec::new(), Vec::new());
        for (swarm, change) in changes(&keys, &new.keys) {
            info!(swarm, ?change, "a swarm has changed");
            closed.extend(open.remove(&swarm));
            match new.keys.get(&swarm) {
                Some(key) if with_board.contains(&swarm) => {
                    let room = Arc::new(Room::new(&swarm, key, started));
                    open.insert(swarm.clone(), room.clone());
                    opened.push(Write::Room { swarm, room });
                }
                Some(key) => without_board.push((swarm, key)),
                None => {}
            }
        }
        // First, so that whoever is sent away finds the new state when it comes back.
        rooms.send_replace(open.into());
        for room in closed {
            room.closed.cancel();
        }
        for write in opened {
            if writes.send(write).await.is_err() {
                return;
            }
        }
        // Afterwards, because a large one takes seconds, and closing has to be immediate.
        for (swarm, key) in without_board {
            let room = Arc::new(Room::new(&swarm, key, started));
            let board = match board(&database, &swarm, &room).await {
                Ok(board) => board,
                Err(error) => {
                    error!(
                        swarm, %error,
                        "its board cannot be loaded, so this swarm stays closed until a restart"
                    );
                    continue;
                }
            };
            let write = Write::Board {
                swarm: swarm.clone(),
                board: Box::new(board),
            };
            // Before the room is open, so that the writer has it before anybody's first call.
            if writes.send(write).await.is_err() {
                return;
            }
            with_board.insert(swarm.clone());
            rooms.send_modify(|open| {
                Arc::make_mut(open).insert(swarm, room);
            });
        }
        keys = new.keys.clone();
    }
}

#[cfg(test)]
pub mod tests {
    use std::fs::File;
    use std::time::SystemTime;

    use super::*;
    use crate::store::tests::place;

    /// Of `atlas`, without room for files.
    pub fn room(key_sha256: &str) -> Room {
        let served = Swarms {
            listen: ([127, 0, 0, 1], 0).into(),
            database: "/nowhere/qualm.db".into(),
            files_gib: None,
            keys: Keys::new(),
        };
        return Room::new("atlas", key_sha256, &served);
    }

    #[test]
    fn a_file_that_has_just_changed_is_left_alone() {
        let (_place, path) = place();
        let file = File::create(&path).unwrap();
        assert!(is_being_written(&path));
        let hour = Duration::from_secs(60 * 60);
        for old in [SystemTime::now() - hour, SystemTime::now() + hour] {
            file.set_modified(old).unwrap();
            assert!(!is_being_written(&path), "{old:?}");
        }
    }

    #[test]
    fn only_swarms_that_changed_are_touched() {
        let keys = |keys: &[(&str, &str)]| -> Keys {
            let keys = keys.iter();
            return keys
                .map(|(id, key)| ((*id).into(), (*key).into()))
                .collect();
        };
        let old = keys(&[("atlas", "1"), ("sales", "2")]);
        for (new, expected) in [
            (old.clone(), vec![]),
            (
                keys(&[("atlas", "1"), ("sales", "2"), ("till", "3")]),
                vec![("till", Change::Added)],
            ),
            (
                keys(&[("atlas", "3"), ("sales", "2")]),
                vec![("atlas", Change::KeyChanged)],
            ),
            (keys(&[("sales", "2")]), vec![("atlas", Change::Removed)]),
            (
                keys(&[("atlas", "2"), ("sales", "1")]),
                vec![("atlas", Change::KeyChanged), ("sales", Change::KeyChanged)],
            ),
            // Another ID is another swarm, whatever its key.
            (
                keys(&[("orders", "1"), ("sales", "2")]),
                vec![("atlas", Change::Removed), ("orders", Change::Added)],
            ),
        ] {
            let found = changes(&old, &new);
            let expected = expected.into_iter().map(|(id, change)| (id.into(), change));
            assert_eq!(found, expected.collect(), "{new:?}");
        }
    }
}
