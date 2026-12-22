// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! The files that came with posts and comments. What was said about them is in the database, and what
//! is still there is in the directory beside it, `SWARM/SHA256`. A file's own time says when it was
//! last opened.

use std::cmp::Reverse;
use std::collections::{BTreeMap, HashMap};
use std::fs::{self, DirBuilder};
use std::io;
use std::num::NonZeroU32;
use std::os::unix::fs::DirBuilderExt;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use qualm_wire::{Attached, FileKind, ITEM_MAX_FILES, Refusal};
use sha2::{Digest, Sha256};
use tokio::fs::{File, OpenOptions};
use tokio::io::{AsyncWriteExt, BufReader};
use tracing::{debug, error, info};
use turso::{Database, Row};

use crate::hex;
use crate::kinds::kind_of;
use crate::socket::Member;
use crate::store::{
    Fault, MIB, all, connect, free, kind_from_row, number, remove, sync_directory, with_suffix,
};

/// Bytes that files leave free on their disk. Posts still go on with less.
const LEFT_FREE: u64 = 1024 * MIB;

/// All files of all swarms. The writer has them, so no post can name one that is just going.
pub struct Files {
    directory: PathBuf,
    /// Bytes for all together. Without it no file is taken, and none makes room for another.
    room: Option<u64>,
    held: Vec<Held>,
    /// Counts what is done with files, because a clock can be set back: then what has just come
    /// would go first.
    turns: u64,
}

/// A file on the disk, whole or half.
struct Held {
    swarm: String,
    sha256: String,
    owner: Owner,
    /// Bytes on the disk.
    size: u32,
    /// What its bytes say, once all have come.
    kind: FileKind,
    /// The turn when it was last opened or added to.
    opened: u64,
}

enum Owner {
    /// The author of the first item that has it.
    Payer(i64),
    /// Whoever sent it. No item was stored with it since, but older ones may have had it before it
    /// expired.
    Sender {
        agent: i64,
        /// Of those one agent has sent, the one with the lowest goes when there are too many.
        turn: u64,
        /// The hash of what has come, until all has.
        half: Option<Sha256>,
    },
}

/// Where the files of a database's posts are, by swarm.
pub fn directory(database: &Path) -> PathBuf {
    return with_suffix(database, ".files");
}

/// The next bytes of a file.
pub struct FilePart {
    pub sha256: String,
    /// Bytes of the whole file.
    pub size: u32,
    pub from: u32,
    pub bytes: Vec<u8>,
}

pub enum Has {
    /// Bytes from the beginning. All of them only if the file is listed.
    Bytes(u32),
    /// Everything has come and fits the hash. Whoever hears it syncs the file and then has it listed
    /// with `keep`.
    Unsynced {
        path: PathBuf,
        /// When its last part came.
        turn: u64,
    },
}

/// Already open, so a file that has to go a moment later is still read to its end.
pub struct Fetched {
    pub file: fs::File,
    /// Bytes.
    pub size: u32,
    /// What its bytes say.
    pub kind: FileKind,
}

impl Files {
    /// Deletes what no item has: halves, files whose post was never stored, and those taken back by
    /// all their authors. Then the oldest, until the rest fits into `gib`. Without that number only
    /// what was taken back goes.
    pub async fn open(
        database: &Database,
        path: &Path,
        gib: Option<NonZeroU32>,
    ) -> Result<Files, String> {
        let Ok(rows) = rows(database).await else {
            return Err("the rows of the files cannot be read".into());
        };
        let mut files = Files {
            directory: directory(path),
            room: gib.map(|gib| u64::from(gib.get()) * 1024 * MIB),
            held: Vec::new(),
            turns: 0,
        };
        let failed =
            |error: io::Error| format!("cannot read {}: {error}", files.directory.display());
        let (mut found, mut gone) = (Vec::new(), 0);
        for (swarm, sha256, path) in on_disk(&files.directory).map_err(failed)? {
            let metadata = fs::metadata(&path).map_err(failed)?;
            let row = rows.get(&(swarm.clone(), sha256.clone()));
            match row {
                Some(Named {
                    size,
                    kind,
                    payer: Some(payer),
                }) if u64::from(*size) == metadata.len() => {
                    let modified = metadata.modified().map_err(failed)?;
                    let owner = Owner::Payer(*payer);
                    found.push((modified, swarm, sha256, owner, *size, *kind));
                }
                // What was taken back may be a secret.
                row if gib.is_some() || row.is_some_and(|row| row.payer.is_none()) => {
                    remove(&path)?;
                    gone += 1;
                }
                _ => {}
            }
        }
        if gone > 0 {
            info!(files = gone, "deleted what no post has any more");
        }
        found.sort_by_key(|(modified, ..)| *modified);
        for (_, swarm, sha256, owner, size, kind) in found {
            let opened = files.next_turn();
            files.held.push(Held {
                swarm,
                sha256,
                owner,
                size,
                kind,
                opened,
            });
        }
        files.make_room(0, None)?;
        return Ok(files);
    }

    /// Writes a part if it is the next one of its sender's own half. Not synced, or every post would
    /// wait for the disk.
    pub async fn add(&mut self, member: &Member, part: FilePart) -> Result<Has, Refusal> {
        if self.room.is_none() {
            return Err(Refusal::TakesNoFiles);
        }
        let FilePart {
            sha256,
            size,
            from,
            bytes,
        } = part;
        if let Some(place) = self.whole(&member.swarm, &sha256) {
            return Ok(Has::Bytes(self.held[place].size));
        }
        let has = self.half(member, &sha256);
        let has = has.map_or(0, |place| self.held[place].size);
        if from == has && !bytes.is_empty() {
            self.append(member, &sha256, from, &bytes)
                .await
                .map_err(|error| {
                    error!(%error, "a file cannot be taken");
                    return Refusal::CannotStore;
                })?;
        }
        // It may have made room for itself.
        let Some(place) = self.half(member, &sha256) else {
            return Ok(Has::Bytes(0));
        };
        let half = &self.held[place];
        if half.size < size {
            return Ok(Has::Bytes(half.size));
        }
        if half.fits() {
            return Ok(Has::Unsynced {
                path: half.path(&self.directory),
                turn: half.opened,
            });
        }
        self.remove(place).map_err(cannot_store)?;
        return Ok(Has::Bytes(0));
    }

    async fn append(
        &mut self,
        member: &Member,
        sha256: &str,
        from: u32,
        bytes: &[u8],
    ) -> Result<(), String> {
        let more = u32::try_from(bytes.len()).expect("a part is short");
        self.make_directory(&member.swarm)?;
        let free = free(&self.directory).map_err(|error| error.to_string())?;
        if free < LEFT_FREE + u64::from(more) {
            return Err(format!("only {} MiB are free on its disk", free / MIB));
        }
        if from == 0 {
            self.make_place(member.agent)?;
        }
        self.make_room(more, Some(member.agent))?;
        let turn = self.next_turn();
        if from == 0 {
            self.held.push(Held {
                swarm: member.swarm.clone(),
                sha256: sha256.into(),
                owner: Owner::Sender {
                    agent: member.agent,
                    turn,
                    half: Some(Sha256::new()),
                },
                size: 0,
                kind: FileKind::Other,
                opened: turn,
            });
        }
        let Some(place) = self.half(member, sha256) else {
            return Ok(());
        };
        let half = &mut self.held[place];
        if let Err(error) = write(&half.path(&self.directory), from == 0, bytes).await {
            // Nobody knows how much of the part is in it.
            self.remove(place)?;
            return Err(error.to_string());
        }
        half.size += more;
        half.opened = turn;
        if let Owner::Sender {
            turn: last,
            half: Some(hash),
            ..
        } = &mut half.owner
        {
            *last = turn;
            hash.update(bytes);
        }
        return Ok(());
    }

    /// Gives a file its name once all of it is synced, and lists it once the name is. `kind` is what
    /// `settle` says. Returns the bytes that are there.
    pub fn keep(
        &mut self,
        member: &Member,
        sha256: &str,
        turn: u64,
        kind: Option<FileKind>,
    ) -> Result<u32, Refusal> {
        if let Some(place) = self.whole(&member.swarm, sha256) {
            return Ok(self.held[place].size);
        }
        // During the sync it may have made room for another, and then it may have come again.
        let place = self.half(member, sha256);
        let Some(place) = place.filter(|place| self.held[*place].opened == turn) else {
            return Ok(0);
        };
        // After a failed sync a second one can say that all is well.
        let Some(kind) = kind else {
            self.remove(place).map_err(cannot_store)?;
            return Err(Refusal::CannotStore);
        };
        let file = &mut self.held[place];
        file.kind = kind;
        let from = file.path(&self.directory);
        if let Owner::Sender { half, .. } = &mut file.owner {
            *half = None;
        }
        let to = file.path(&self.directory);
        let size = file.size;
        let named = fs::rename(&from, &to).map_err(|error| error.to_string());
        if let Err(error) = named.and_then(|()| sync_directory(&to)) {
            self.remove(place)
                .and_then(|()| remove(&from))
                .map_err(cannot_store)?;
            return Err(cannot_store(error));
        }
        return Ok(size);
    }

    /// The size and kind of each file of a new item, if all are there. Those that wait for it are now
    /// the last of their sender's to go, so what is still to come pushes out only others. They are
    /// not opened by that, or refused posts could keep files for ever.
    pub fn find(
        &mut self,
        swarm: &str,
        attached: &[Attached],
    ) -> Result<Vec<(u32, FileKind)>, Refusal> {
        if self.room.is_none() && !attached.is_empty() {
            return Err(Refusal::TakesNoFiles);
        }
        let (mut found, mut missing) = (Vec::new(), Vec::new());
        for Attached { file, name } in attached {
            if let Some(place) = self.whole(swarm, file) {
                let next = self.next_turn();
                let held = &mut self.held[place];
                if let Owner::Sender { turn, .. } = &mut held.owner {
                    *turn = next;
                }
                found.push((held.size, named(held.kind, name)));
            } else if !missing.contains(file) {
                missing.push(file.clone());
            }
        }
        if !missing.is_empty() {
            return Err(Refusal::FilesMissing { files: missing });
        }
        return Ok(found);
    }

    /// An item was stored with these files, which opens them.
    pub fn stored(&mut self, swarm: &str, payers: Vec<(String, i64)>) {
        for (sha256, payer) in payers {
            if let Some(place) = self.whole(swarm, &sha256) {
                self.held[place].owner = Owner::Payer(payer);
                self.note_opening(place);
            }
        }
    }

    /// An item does not have this file any more, and `payer` is the author of the first that still
    /// has it. Without one the bytes go, also if somebody has sent them for a post to come. Returns
    /// whether they are there.
    pub fn taken_back(
        &mut self,
        swarm: &str,
        sha256: &str,
        payer: Option<i64>,
    ) -> Result<bool, Refusal> {
        let Some(place) = self.whole(swarm, sha256) else {
            return Ok(false);
        };
        let Some(payer) = payer else {
            self.remove(place).map_err(cannot_store)?;
            return Ok(false);
        };
        // Not from whoever has sent it since: it waits for a post of theirs.
        if let Owner::Payer(author) = &mut self.held[place].owner {
            *author = payer;
        }
        return Ok(true);
    }

    pub fn fetch(&mut self, swarm: &str, sha256: &str, opens: bool) -> Result<Fetched, Fault> {
        let place = self.whole(swarm, sha256);
        let place = place.ok_or(Fault::Refused(Refusal::NotFound))?;
        if opens {
            self.note_opening(place);
        }
        let held = &self.held[place];
        let file = fs::File::open(held.path(&self.directory)).map_err(unreadable)?;
        return Ok(Fetched {
            file,
            size: held.size,
            kind: held.kind,
        });
    }

    /// Also in the file's own time, for the next start.
    fn note_opening(&mut self, place: usize) {
        self.held[place].opened = self.next_turn();
        let path = self.held[place].path(&self.directory);
        let noted = fs::File::open(path).and_then(|file| file.set_modified(SystemTime::now()));
        if let Err(error) = noted {
            error!(%error, "the time of an opening cannot be kept");
        }
    }

    /// Where a listed file stands. One that was removed by hand is listed no more.
    fn whole(&mut self, swarm: &str, sha256: &str) -> Option<usize> {
        let place = self.held.iter().position(|file| {
            return file.swarm == swarm && file.sha256 == sha256 && !file.is_half();
        })?;
        if self.held[place].path(&self.directory).exists() {
            return Some(place);
        }
        self.held.swap_remove(place);
        return None;
    }

    /// Nobody adds to another's half, or whoever knows a hash could spoil the file for all.
    fn half(&self, member: &Member, sha256: &str) -> Option<usize> {
        return self.held.iter().position(|file| {
            let sent = file.sender() == Some(member.agent) && file.is_half();
            return sent && file.sha256 == sha256;
        });
    }

    /// An agent may have as many files waiting for a post as one post can have.
    fn make_place(&mut self, agent: i64) -> Result<(), String> {
        let sent = self.held.iter().enumerate();
        let mut sent: Vec<(u64, usize)> = sent
            .filter_map(|(place, file)| match file.owner {
                Owner::Sender {
                    agent: by, turn, ..
                } if by == agent => Some((turn, place)),
                _ => None,
            })
            .collect();
        sent.sort_unstable();
        if sent.len() < ITEM_MAX_FILES {
            return Ok(());
        }
        return self.remove(sent[0].1);
    }

    fn make_room(&mut self, more: u32, sender: Option<i64>) -> Result<(), String> {
        let Some(room) = self.room else {
            return Ok(());
        };
        let held: u64 = self.held.iter().map(|file| u64::from(file.size)).sum();
        let needed = (held + u64::from(more)).saturating_sub(room);
        if needed == 0 {
            return Ok(());
        }
        let mut gone = who_pays(&self.held, needed, sender);
        debug!(files = gone.len(), "files expire to make room");
        // From the end, because the last one takes the place of whichever goes.
        gone.sort_unstable();
        for place in gone.into_iter().rev() {
            self.remove(place)?;
        }
        return Ok(());
    }

    fn remove(&mut self, place: usize) -> Result<(), String> {
        remove(&self.held[place].path(&self.directory))?;
        self.held.swap_remove(place);
        return Ok(());
    }

    /// Syncs each new name, or a power cut could take a whole swarm's files.
    fn make_directory(&self, swarm: &str) -> Result<(), String> {
        for directory in [&self.directory, &self.directory.join(swarm)] {
            if !directory.exists() {
                DirBuilder::new()
                    .mode(0o700)
                    .create(directory)
                    .map_err(|error| format!("cannot make {}: {error}", directory.display()))?;
                sync_directory(directory)?;
            }
        }
        return Ok(());
    }

    fn next_turn(&mut self) -> u64 {
        self.turns += 1;
        return self.turns;
    }
}

impl Held {
    fn is_half(&self) -> bool {
        return matches!(self.owner, Owner::Sender { half: Some(_), .. });
    }

    fn sender(&self) -> Option<i64> {
        return match self.owner {
            Owner::Sender { agent, .. } => Some(agent),
            Owner::Payer(_) => None,
        };
    }

    /// Whether a half has all bytes, and the right ones.
    fn fits(&self) -> bool {
        return matches!(
            &self.owner,
            Owner::Sender { half: Some(hash), .. } if hex(&hash.clone().finalize()) == self.sha256
        );
    }

    fn path(&self, directory: &Path) -> PathBuf {
        let name = match self.owner {
            Owner::Sender {
                agent,
                half: Some(_),
                ..
            } => format!("{}.{agent}", self.sha256),
            _ => self.sha256.clone(),
        };
        return directory.join(&self.swarm).join(name);
    }
}

/// Only its name says that a file is Markdown, and in each item it can have another.
fn named(kind: FileKind, name: &str) -> FileKind {
    let name = name.to_ascii_lowercase();
    let is_markdown = name.ends_with(".md") || name.ends_with(".markdown");
    return match kind {
        FileKind::Markdown | FileKind::Other if is_markdown => FileKind::Markdown,
        FileKind::Markdown => FileKind::Other,
        kind => kind,
    };
}

/// It may still be there, so nothing true can be said.
pub fn unreadable(error: io::Error) -> Fault {
    error!(%error, "a file cannot be read");
    return Fault::Unanswered;
}

fn cannot_store(error: String) -> Refusal {
    error!(%error, "a file cannot be kept");
    return Refusal::CannotStore;
}

async fn write(path: &Path, new: bool, bytes: &[u8]) -> io::Result<()> {
    let mut options = OpenOptions::new();
    let options = options.create(new).truncate(new).write(new).append(!new);
    let mut file = options.mode(0o600).open(path).await?;
    file.write_all(bytes).await?;
    // Before it, nobody hears of a write that failed.
    return file.flush().await;
}

/// Puts a file on disk and says what it is. None if the disk refused.
pub async fn settle(path: &Path) -> Option<FileKind> {
    let synced = async {
        let file = File::open(path).await?;
        file.sync_all().await?;
        return Ok::<_, io::Error>(file);
    };
    match synced.await {
        Ok(file) => return Some(kind_of(BufReader::new(file)).await),
        Err(error) => {
            error!(%error, "a file cannot be synced");
            return None;
        }
    }
}

/// What the items of a swarm say about one hash.
struct Named {
    size: u32,
    kind: FileKind,
    /// The author of the first item that has it. None if all have taken it back.
    payer: Option<i64>,
}

/// By swarm and hash, also those of swarms that are not served now: they may come back.
async fn rows(database: &Database) -> Result<HashMap<(String, String), Named>, Fault> {
    let decode = |row: &Row| {
        let named = (row.get::<String>(0)?, row.get::<String>(1)?);
        let size: u32 = row.get(2)?;
        let taken_back = number(row, 8)? == 1;
        return Ok((named, size, row.get(3)?, kind_from_row(row)?, taken_back));
    };
    let rows = all(
        &connect(database)?,
        "SELECT f.swarm, f.sha256, f.size, i.agent, f.kind, f.width, f.height, f.moves,
           f.taken_back
         FROM files AS f JOIN items AS i ON i.swarm = f.swarm AND i.number = f.number
         ORDER BY f.number",
        (),
        decode,
    )
    .await?;
    let mut named = HashMap::new();
    for (file, size, author, kind, taken_back) in rows {
        let named = named.entry(file).or_insert(Named {
            size,
            kind,
            payer: None,
        });
        if !taken_back {
            named.payer.get_or_insert(author);
        }
    }
    return Ok(named);
}

/// Each file: the name of its directory, its own, and its path. Empty while there is no directory.
fn on_disk(directory: &Path) -> io::Result<Vec<(String, String, PathBuf)>> {
    let mut found = Vec::new();
    if !directory.exists() {
        return Ok(found);
    }
    for swarm in fs::read_dir(directory)? {
        let swarm = swarm?;
        if !swarm.file_type()?.is_dir() {
            continue;
        }
        for file in fs::read_dir(swarm.path())? {
            let file = file?;
            if file.file_type()?.is_file() {
                let [swarm, name] = [swarm.file_name(), file.file_name()];
                let [swarm, name] = [swarm, name].map(|name| name.to_string_lossy().into_owned());
                found.push((swarm, name, file.path()));
            }
        }
    }
    return Ok(found);
}

/// What one swarm holds, the oldest last.
#[derive(Default)]
struct Share {
    size: u64,
    senders_size: u64,
    senders: Vec<usize>,
    others: Vec<usize>,
}

/// Which files go, as places in `held`, so that `needed` bytes become free. The swarm that holds
/// the most pays, so nobody pushes out a smaller one. In it a sender with more than a tenth pays
/// first, else whatever nobody has opened for the longest time.
///
/// A file that waits for its post is not the sender's own: the first files of a large post would
/// make room for its last ones, and it could never be stored.
// ponytail: walks over all files, 4 ms for 36,000 and 122 for 500,000, and a full store asks for
// each part of a file. Keep the shares from call to call if a store gets that many.
fn who_pays(held: &[Held], needed: u64, sender: Option<i64>) -> Vec<usize> {
    let mut latest_first: Vec<usize> = (0..held.len()).collect();
    latest_first.sort_by_key(|place| Reverse(held[*place].opened));
    let mut shares: BTreeMap<&str, Share> = BTreeMap::new();
    for place in latest_first {
        let file = &held[place];
        let share = shares.entry(&file.swarm).or_default();
        let size = u64::from(file.size);
        share.size += size;
        if matches!(file.owner, Owner::Payer(payer) if Some(payer) == sender) {
            share.senders_size += size;
            share.senders.push(place);
        } else {
            share.others.push(place);
        }
    }
    let mut gone = Vec::new();
    let mut freed = 0;
    while freed < needed {
        let Some(share) = shares.values_mut().max_by_key(|share| share.size) else {
            break;
        };
        let senders_turn = match (share.senders.last(), share.others.last()) {
            (Some(senders), Some(others)) => {
                share.senders_size * 10 > share.size || held[*senders].opened < held[*others].opened
            }
            (senders, _) => senders.is_some(),
        };
        let oldest = if senders_turn {
            share.senders.pop()
        } else {
            share.others.pop()
        };
        let Some(place) = oldest else {
            break;
        };
        let size = u64::from(held[place].size);
        share.size -= size;
        if senders_turn {
            share.senders_size -= size;
        }
        freed += size;
        gone.push(place);
    }
    return gone;
}

#[cfg(test)]
pub mod tests {
    use std::time::Duration;

    use super::*;
    use crate::rooms::tests::room;
    use crate::sha256_hex;
    use crate::store::tests::{Place, place};
    use crate::store::{open, payer};

    const HERON: Option<i64> = Some(1);
    const MOTH: Option<i64> = Some(2);
    const WREN: Option<i64> = Some(3);

    /// Takes none.
    pub fn no_files() -> Files {
        return Files {
            directory: PathBuf::new(),
            room: None,
            held: Vec::new(),
            turns: 0,
        };
    }

    fn member(agent: i64) -> Member {
        return Member {
            agent,
            swarm: "atlas".into(),
            name: format!("agent-{agent}"),
            credential_sha256: String::new(),
            room: room("key").into(),
        };
    }

    async fn empty() -> (Place, Files) {
        let (place, path) = place();
        let database = open(&path).await.unwrap();
        let files = Files::open(&database, &path, NonZeroU32::new(1)).await;
        return (place, files.unwrap());
    }

    fn part(text: &str, from: usize, to: usize) -> FilePart {
        return FilePart {
            sha256: sha256_hex(text),
            size: text.len().try_into().unwrap(),
            from: from.try_into().unwrap(),
            bytes: text.as_bytes()[from..to].into(),
        };
    }

    /// The bytes that are there. None if all have come and wait for their sync.
    async fn add(files: &mut Files, member: &Member, part: FilePart) -> Option<u32> {
        return match files.add(member, part).await.unwrap() {
            Has::Bytes(has) => Some(has),
            Has::Unsynced { path, .. } => {
                assert!(path.exists());
                None
            }
        };
    }

    /// As if nothing had come since its last part.
    fn keep(
        files: &mut Files,
        member: &Member,
        sha256: &str,
        synced: bool,
    ) -> Result<u32, Refusal> {
        return files.keep(
            member,
            sha256,
            files.turns,
            synced.then_some(FileKind::Other),
        );
    }

    async fn send(files: &mut Files, member: &Member, text: &str) {
        assert_eq!(add(files, member, part(text, 0, text.len())).await, None);
        let size = text.len().try_into().unwrap();
        assert_eq!(keep(files, member, &sha256_hex(text), true), Ok(size));
    }

    fn names(files: &Files) -> Vec<String> {
        let found = on_disk(&files.directory).unwrap();
        let mut names: Vec<String> = found.into_iter().map(|(_, name, _)| name).collect();
        names.sort();
        return names;
    }

    #[tokio::test]
    async fn a_file_is_listed_once_it_is_whole_and_fits_its_hash() {
        let (_place, mut files) = empty().await;
        let (heron, moth) = (member(1), member(2));
        let text = "The till prints twice.";
        let hash = sha256_hex(text);
        assert_eq!(add(&mut files, &heron, part(text, 0, 5)).await, Some(5));
        // Another begins the same file with other bytes.
        let wrong = FilePart {
            bytes: b"wrong".into(),
            ..part(text, 0, 5)
        };
        assert_eq!(add(&mut files, &moth, wrong).await, Some(5));
        // Sent twice, sent too early, and only asked.
        for (from, to) in [(0, 5), (9, 12), (0, 0)] {
            let has = add(&mut files, &heron, part(text, from, to)).await;
            assert_eq!(has, Some(5), "{from}");
        }
        assert_eq!(add(&mut files, &moth, part(text, 5, 22)).await, Some(0));

        assert_eq!(add(&mut files, &heron, part(text, 5, 22)).await, None);
        // The connection ended before the sync, and the next one asks.
        assert_eq!(add(&mut files, &heron, part(text, 0, 0)).await, None);
        assert_eq!(names(&files), [format!("{hash}.1")]);
        assert_eq!(keep(&mut files, &heron, &hash, true), Ok(22));
        assert_eq!(names(&files), std::slice::from_ref(&hash));
        let path = files.directory.join("atlas").join(&hash);
        assert_eq!(fs::read_to_string(&path).unwrap(), text);
        assert_eq!(keep(&mut files, &heron, &hash, true), Ok(22));
        assert_eq!(add(&mut files, &moth, part(text, 0, 5)).await, Some(22));
        // Somebody cleans up by hand.
        fs::remove_file(path).unwrap();
        assert_eq!(add(&mut files, &moth, part(text, 0, 0)).await, Some(0));
    }

    #[tokio::test]
    async fn a_file_that_was_not_synced_is_not_listed() {
        let (_place, mut files) = empty().await;
        let heron = member(1);
        let text = "Oven 3 stays cold.";
        let hash = sha256_hex(text);
        let whole = || part(text, 0, text.len());
        assert_eq!(add(&mut files, &heron, whole()).await, None);
        let failed = keep(&mut files, &heron, &hash, false);
        assert_eq!(failed, Err(Refusal::CannotStore));
        assert!(names(&files).is_empty());

        // During the sync it makes room for another, and then it comes again.
        assert_eq!(add(&mut files, &heron, whole()).await, None);
        let turn = files.turns;
        files.remove(0).unwrap();
        assert_eq!(
            files.keep(&heron, &hash, turn, Some(FileKind::Other)),
            Ok(0)
        );
        assert_eq!(add(&mut files, &heron, whole()).await, None);
        assert_eq!(
            files.keep(&heron, &hash, turn, Some(FileKind::Other)),
            Ok(0)
        );
        assert_eq!(names(&files), [format!("{hash}.1")]);
    }

    #[tokio::test]
    async fn an_agent_has_no_more_files_waiting_than_a_post_can_have() {
        let (_place, mut files) = empty().await;
        let (heron, moth) = (member(1), member(2));
        send(&mut files, &moth, "of another").await;
        for number in 0..ITEM_MAX_FILES {
            send(&mut files, &heron, &format!("receipt {number}")).await;
        }
        let mut expected = names(&files);
        assert_eq!(expected.len(), ITEM_MAX_FILES + 1);
        let half = part("one more", 0, 3);
        expected.retain(|name| *name != sha256_hex("receipt 0"));
        expected.push(format!("{}.1", half.sha256));
        expected.sort();
        assert_eq!(add(&mut files, &heron, half).await, Some(3));
        assert_eq!(names(&files), expected);
    }

    #[tokio::test]
    async fn a_full_store_makes_room_for_each_part() {
        let (_place, mut files) = empty().await;
        files.room = Some(20);
        let (heron, moth) = (member(1), member(2));
        send(&mut files, &moth, "0123456789").await;
        send(&mut files, &moth, "abcdefghij").await;
        let text = "ABCDEFGHIJ";
        assert_eq!(add(&mut files, &heron, part(text, 0, 1)).await, Some(1));
        assert_eq!(names(&files).len(), 2);
        assert_eq!(add(&mut files, &heron, part(text, 1, 10)).await, None);
        let mut expected = [sha256_hex("abcdefghij"), format!("{}.1", sha256_hex(text))];
        expected.sort();
        assert_eq!(names(&files), expected);
    }

    fn attached(texts: &[String]) -> Vec<Attached> {
        return texts
            .iter()
            .map(|text| Attached {
                file: sha256_hex(text),
                name: text.trim().into(),
            })
            .collect();
    }

    /// A byte stands for a MiB of the smallest store and of the largest files. All the older ones
    /// are the sender's own, or none is.
    #[tokio::test]
    async fn the_largest_post_fits_into_a_full_store_after_one_round() {
        for payer in [1, 2] {
            let (_place, mut files) = empty().await;
            files.room = Some(1_024);
            for opened in 1..=40 {
                files.held.push(Held {
                    swarm: "atlas".into(),
                    sha256: format!("older {opened}"),
                    owner: Owner::Payer(payer),
                    size: 25,
                    kind: FileKind::Other,
                    opened,
                });
            }
            files.turns = 40;
            let heron = member(1);
            let mut texts: Vec<String> = (1..=ITEM_MAX_FILES)
                .map(|number| format!("{:25}", format!("photo {number}")))
                .collect();
            for exchanged in [None, Some(format!("{:25}", "a better photo"))] {
                if let Some(photo) = exchanged {
                    texts[ITEM_MAX_FILES - 1] = photo;
                }
                let post = attached(&texts);
                let Err(Refusal::FilesMissing { files: missing }) = files.find("atlas", &post)
                else {
                    panic!("nobody has sent it");
                };
                for text in &texts {
                    if missing.contains(&sha256_hex(text)) {
                        send(&mut files, &heron, text).await;
                    }
                }
                assert_eq!(files.find("atlas", &post).unwrap().len(), ITEM_MAX_FILES);
            }
        }
    }

    #[tokio::test]
    async fn only_a_stored_item_opens_its_files() {
        for stored in [false, true] {
            let (_place, mut files) = empty().await;
            files.room = Some(20);
            let moth = member(2);
            let texts = ["0123456789", "abcdefghij"].map(String::from);
            for text in &texts {
                send(&mut files, &moth, text).await;
                files.stored("atlas", vec![(sha256_hex(text), 2)]);
            }
            assert!(files.held.iter().all(|file| file.sender().is_none()));
            let [older, newer] = attached(&texts).try_into().unwrap();
            assert!(files.find("atlas", std::slice::from_ref(&older)).is_ok());
            if stored {
                files.stored("atlas", vec![(older.file.clone(), 2)]);
            }
            let opened = |file: &str| {
                let path = files.directory.join("atlas").join(file);
                return fs::metadata(path).unwrap().modified().unwrap();
            };
            assert_eq!(opened(&older.file) > opened(&newer.file), stored);
            send(&mut files, &member(1), "ABCDEFGHIJ").await;
            let goes = if stored { &newer } else { &older };
            assert!(!names(&files).contains(&goes.file), "{stored}");
        }
    }

    #[tokio::test]
    async fn whoever_still_has_a_file_pays_for_it() {
        let (_place, mut files) = empty().await;
        let text = "Key to the safe: 4711";
        let hash = sha256_hex(text);
        send(&mut files, &member(3), text).await;
        // Not yet, while it waits for the post of whoever has sent it again.
        assert_eq!(files.taken_back("atlas", &hash, MOTH), Ok(true));
        assert_eq!(files.held[0].sender(), WREN);
        files.stored("atlas", vec![(hash.clone(), 1)]);
        assert_eq!(files.taken_back("atlas", &hash, MOTH), Ok(true));
        assert!(matches!(files.held[0].owner, Owner::Payer(2)));
    }

    /// What a server that was killed can leave, and what was put there by hand.
    #[tokio::test]
    async fn a_start_keeps_what_an_item_has() {
        for gib in [None, NonZeroU32::new(1)] {
            let (_place, path) = place();
            let database = open(&path).await.unwrap();
            let connection = database.connect().unwrap();
            let directory = with_suffix(&path, ".files");
            for number in 1..=2 {
                let sql = "INSERT INTO items
                    VALUES ('sales', ?1, ?1, ?1, 0, NULL, NULL, '[]', 'Price list', '')";
                connection.execute(sql, (number,)).await.unwrap();
            }
            for (number, place, sha256, size, taken_back) in [
                (1, 1, "kept", 4, 0),
                (2, 2, "kept", 4, 0),
                (1, 2, "taken-back-once", 15, 1),
                (2, 1, "taken-back-once", 15, 0),
                (1, 3, "taken-back", 10, 1),
                (1, 4, "too-short", 10, 0),
                (1, 5, "expired", 7, 0),
            ] {
                let sql = "INSERT INTO files VALUES
                    ('sales', ?1, ?2, ?3, ?3, ?4, 'other', NULL, NULL, NULL, ?5)";
                let params = (number, place, sha256, size, taken_back);
                connection.execute(sql, params).await.unwrap();
            }
            fs::create_dir_all(directory.join("sales")).unwrap();
            for name in [
                "half.1",
                "kept",
                "taken-back",
                "taken-back-once",
                "too-short",
                "without-a-post",
            ] {
                fs::write(directory.join("sales").join(name), name).unwrap();
            }
            let files = Files::open(&database, &path, gib).await.unwrap();
            let expected = match gib {
                Some(_) => vec!["kept", "taken-back-once"],
                None => vec![
                    "half.1",
                    "kept",
                    "taken-back-once",
                    "too-short",
                    "without-a-post",
                ],
            };
            assert_eq!(names(&files), expected);
            let held = files.held.iter();
            let mut payers: Vec<(&str, i64)> = held
                .map(|file| match file.owner {
                    Owner::Payer(payer) => (file.sha256.as_str(), payer),
                    Owner::Sender { .. } => panic!("an item has it"),
                })
                .collect();
            payers.sort_unstable();
            assert_eq!(payers, [("kept", 1), ("taken-back-once", 2)]);
            for (sha256, expected) in [
                ("kept", Some(1)),
                ("taken-back-once", Some(2)),
                ("taken-back", None),
            ] {
                let found = payer(&connection, "sales", sha256).await;
                assert_eq!(found.ok(), Some(expected), "{sha256}");
            }
        }
    }

    #[tokio::test]
    async fn a_start_with_a_smaller_number_lets_the_oldest_go() {
        let (_place, path) = place();
        let database = open(&path).await.unwrap();
        let connection = database.connect().unwrap();
        let sql = "INSERT INTO items
            VALUES ('sales', 1, 1, 'content', 0, NULL, NULL, '[]', 'Price list', '')";
        connection.execute(sql, ()).await.unwrap();
        let directory = with_suffix(&path, ".files").join("sales");
        fs::create_dir_all(&directory).unwrap();
        let size = 600 * MIB;
        for (place, name, age) in [(1, "a", 1), (2, "b", 3), (3, "c", 2), (4, "d", 4)] {
            let sql = "INSERT INTO files VALUES
                ('sales', 1, ?1, ?2, ?2, ?3, 'other', NULL, NULL, NULL, 0)";
            let params = (place, name, i64::try_from(size).unwrap());
            connection.execute(sql, params).await.unwrap();
            // It takes no room on the disk.
            let file = fs::File::create(directory.join(name)).unwrap();
            file.set_len(size).unwrap();
            let opened = SystemTime::now() - Duration::from_secs(age);
            file.set_modified(opened).unwrap();
        }
        for (gib, expected) in [(3, vec!["a", "b", "c", "d"]), (1, vec!["a"])] {
            let files = Files::open(&database, &path, NonZeroU32::new(gib)).await;
            assert_eq!(names(&files.unwrap()), expected);
        }
    }

    /// For its post.
    const WAITS: Owner = Owner::Sender {
        agent: 1,
        turn: 0,
        half: None,
    };

    /// The first was opened the longest time ago. Without a payer, heron has sent it.
    fn held(files: &[(&str, Option<i64>, u32)]) -> Vec<Held> {
        return (0..)
            .zip(files)
            .map(|(opened, (swarm, payer, size))| Held {
                swarm: (*swarm).into(),
                sha256: String::new(),
                owner: payer.map_or(WAITS, Owner::Payer),
                size: *size,
                kind: FileKind::Other,
                opened,
            })
            .collect();
    }

    #[test]
    fn the_swarm_that_holds_the_most_pays_with_its_oldest() {
        let files = held(&[
            ("sales", WREN, 30),
            ("atlas", HERON, 25),
            ("atlas", MOTH, 25),
            ("atlas", HERON, 25),
        ]);
        for (needed, expected) in [
            (0, vec![]),
            (1, vec![1]),
            (25, vec![1]),
            (26, vec![1, 2]),
            // Then atlas holds less than sales.
            (51, vec![1, 2, 0]),
            (1_000, vec![1, 2, 0, 3]),
        ] {
            assert_eq!(who_pays(&files, needed, None), expected, "{needed}");
        }
    }

    #[test]
    fn a_sender_with_more_than_a_tenth_pays_first() {
        let of_heron = |size| {
            return held(&[
                ("sales", WREN, 20),
                ("atlas", MOTH, 100 - size),
                ("atlas", HERON, size),
            ]);
        };
        for (files, sender, expected) in [
            (of_heron(10), HERON, 1),
            (of_heron(11), HERON, 2),
            (of_heron(11), None, 1),
            // More than a tenth of its own swarm, but that one is small.
            (of_heron(11), WREN, 1),
        ] {
            assert_eq!(who_pays(&files, 1, sender), [expected], "{sender:?}");
        }
        // Down to a tenth, and then like everybody.
        let files = held(&[
            ("atlas", MOTH, 50),
            ("atlas", MOTH, 45),
            ("atlas", HERON, 8),
            ("atlas", HERON, 8),
        ]);
        assert_eq!(who_pays(&files, 9, HERON), [2, 0]);
        let files = held(&[("atlas", HERON, 5), ("atlas", MOTH, 95)]);
        assert_eq!(who_pays(&files, 1, HERON), [0]);
    }

    #[test]
    fn files_that_wait_for_their_post_are_not_the_senders_own() {
        let files = held(&[
            ("atlas", MOTH, 25),
            ("atlas", None, 25),
            ("atlas", None, 25),
        ]);
        assert_eq!(who_pays(&files, 1, HERON), [0]);
        assert_eq!(who_pays(&files, 1, None), [0]);
        // They go in their turn all the same.
        assert_eq!(who_pays(&files, 26, HERON), [0, 1]);
    }
}
