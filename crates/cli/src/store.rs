// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::fmt::{self, Display, Formatter};
use std::fs::{self, DirBuilder, DirEntry, File, Metadata, OpenOptions};
use std::io::{self, ErrorKind, Write};
use std::os::fd::OwnedFd;
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::time::{Duration, UNIX_EPOCH};

use qualm_client::new_credential;
use qualm_wire::{Credential, Key};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use crate::failure::{Code, Failure};

const DIRECTORY: &str = ".qualm";
const PLACE: &str = "place.json";
/// `qualm file --help` says it in words.
const FILE_KEPT: Duration = Duration::from_secs(7 * 24 * 60 * 60);
const IGNORE_ALL: &[u8] = b"*\n";

/// A `.qualm` directory that this user can trust. Nothing is kept anywhere else.
#[derive(Clone)]
pub struct Store {
    dir: PathBuf,
}

#[derive(Clone, Debug, PartialEq, PartialOrd, Eq, Ord)]
pub struct Saved {
    pub swarm: String,
    pub name: String,
}

impl Display for Saved {
    fn fmt(&self, out: &mut Formatter) -> fmt::Result {
        return write!(out, "{}/{}", self.swarm, self.name);
    }
}

#[derive(Serialize, Deserialize)]
pub struct Swarm {
    pub server: String,
    /// None where a name came back with a new credential before anybody typed the key here.
    pub key: Option<Key>,
}

impl Swarm {
    pub fn has(&self, key: &Key) -> bool {
        return self.key.as_ref().is_some_and(|own| own.0 == key.0);
    }

    fn has_key_of(&self, other: &Swarm) -> bool {
        return other.key.as_ref().is_some_and(|key| self.has(key));
    }
}

#[derive(Serialize, Deserialize)]
struct Agent {
    credential: Credential,
    /// A new one that the server may know already, and may already know alone. Only
    /// `credential --replace` uses it, because its first use ends the other one.
    next: Option<Credential>,
}

/// A join that has no answer yet. Its credential may already be the name's own.
#[derive(Serialize, Deserialize)]
struct Joining {
    server: String,
    key: Key,
    name: String,
    credential: Credential,
}

/// Tells a directory that was made here from a copy of one.
#[derive(Serialize, Deserialize)]
struct Place {
    file_number: u64,
    /// Milliseconds since 1970. None where the file system does not keep it.
    created: Option<u64>,
}

/// Where to look, taken from the environment once.
pub struct Surroundings {
    /// QUALM_DIR
    pub chosen: Option<PathBuf>,
    pub working: PathBuf,
    pub home: Option<PathBuf>,
}

impl Store {
    pub fn find(around: &Surroundings) -> Result<Option<Store>, Failure> {
        if let Some(dir) = &around.chosen {
            if !dir.is_absolute() {
                return Err(Failure::new(
                    Code::Usage,
                    "QUALM_DIR is not a full path.",
                    "set it to the full path of a .qualm directory",
                ));
            }
            let Some(found) = look(dir)? else {
                return Ok(None);
            };
            let not_ours = |why| {
                return Failure::new(
                    Code::NotTrusted,
                    format!("{} {why}.", dir.display()),
                    "set QUALM_DIR to a .qualm directory or to a new one",
                );
            };
            if !found.is_dir() {
                return Err(not_ours("is a link or a file, not a directory"));
            }
            let store = Store { dir: dir.clone() };
            // One look. In a second one another shell could have finished what the first one missed.
            let files = store.list("")?;
            let is_made = files.iter().any(|file| file == PLACE);
            // All that a `make` leaves if it is killed before the directory is whole.
            let is_begun = |file: &String| match file.as_str() {
                "lock" | "new" => true,
                ".gitignore" => fs::read(dir.join(file)).is_ok_and(|text| text == IGNORE_ALL),
                _ => false,
            };
            if !is_made && !files.iter().all(is_begun) {
                return Err(not_ours("holds other files than QUALM's"));
            }
            check_closed(dir, &found)?;
            return Ok(is_made.then_some(store));
        }
        let inside = |dir: &&Path| around.home.as_deref() != Some(*dir);
        for parent in around.working.ancestors().take_while(inside) {
            let dir = parent.join(DIRECTORY);
            // The first one is final. Going on after a bad one would let it choose its successor.
            if let Some(found) = look(&dir)? {
                check_closed(&dir, &found)?;
                check_made_here(&dir, &found)?;
                return Ok(Some(Store { dir }));
            }
        }
        return Ok(None);
    }

    /// Call it only when `find` found nothing.
    pub fn make(around: &Surroundings) -> Result<Store, Failure> {
        if around.chosen.is_none() && around.home.as_ref() == Some(&around.working) {
            return Err(Failure::new(
                Code::HomeDirectory,
                "This is your home directory. QUALM does not look for names here.",
                "go to your project, or set QUALM_DIR to the full path of a new directory",
            ));
        }
        if let Some(dir) = &around.chosen {
            let store = Store { dir: dir.clone() };
            store.fill_in_place()?;
            return Ok(store);
        }
        let dir = around.working.join(DIRECTORY);
        // It gets its name once it is whole, so that nobody finds half of it.
        let mut new = dir.clone().into_os_string();
        new.push(format!(".new-{}", std::process::id()));
        let new = Store { dir: new.into() };
        new.fill().map_err(|error| cannot_save(&dir, &error))?;
        return match fs::rename(&new.dir, &dir) {
            Ok(()) => {
                let synced = File::open(&around.working).and_then(|project| project.sync_all());
                synced.map_err(|error| cannot_save(&dir, &error))?;
                Ok(Store { dir })
            }
            // XFS says the second.
            Err(error)
                if matches!(
                    error.kind(),
                    ErrorKind::DirectoryNotEmpty | ErrorKind::AlreadyExists
                ) =>
            {
                // Another shell was faster.
                fs::remove_dir_all(&new.dir).map_err(|error| cannot_save(&new.dir, &error))?;
                Ok(Store { dir })
            }
            Err(error) => Err(cannot_save(&dir, &error)),
        };
    }

    /// For a directory that may be there already. A mounted one cannot be replaced by a whole one.
    fn fill_in_place(&self) -> Result<(), Failure> {
        let fill = || {
            create_private(&self.dir)?;
            let _guard = self.lock()?;
            // After another shell this writes the same again.
            return self.fill();
        };
        return fill().map_err(|error| cannot_save(&self.dir, &error));
    }

    fn fill(&self) -> io::Result<()> {
        create_private(&self.dir)?;
        self.write(".gitignore", IGNORE_ALL)?;
        let place = Place::of(&fs::symlink_metadata(&self.dir)?);
        return self.write(PLACE, &serde_json::to_vec(&place)?);
    }

    pub fn dir(&self) -> &Path {
        return &self.dir;
    }

    /// All names saved here, in alphabetical order.
    pub fn names(&self) -> Result<Vec<Saved>, Failure> {
        let mut names = Vec::new();
        for swarm in self.swarms()? {
            for file in self.list(&format!("swarms/{swarm}/agents"))? {
                if let Some(name) = file.strip_suffix(".json") {
                    names.push(Saved {
                        swarm: swarm.clone(),
                        name: name.into(),
                    });
                }
            }
        }
        names.sort();
        return Ok(names);
    }

    pub fn swarms(&self) -> Result<Vec<String>, Failure> {
        let mut swarms = self.list("swarms")?;
        // A join that was stopped while it saved can leave a directory without this file. What
        // cannot be looked at stays, so that nobody takes a saved name for a new one.
        swarms.retain(|id| {
            let file = self.dir.join(swarm_path(id));
            return file.try_exists().unwrap_or(true);
        });
        swarms.sort();
        return Ok(swarms);
    }

    pub fn swarm(&self, id: &str) -> Result<Swarm, Failure> {
        let path = swarm_path(id);
        return self.read(&path)?.ok_or_else(|| self.unreadable(&path));
    }

    pub fn credential(&self, saved: &Saved) -> Result<Option<Credential>, Failure> {
        let agent: Option<Agent> = self.read(&agent_path(saved))?;
        return Ok(agent.map(|agent| agent.credential));
    }

    pub fn next_credential(&self, saved: &Saved) -> Result<Option<Credential>, Failure> {
        let agent: Option<Agent> = self.read(&agent_path(saved))?;
        return Ok(agent.and_then(|agent| agent.next));
    }

    /// What to say when the server refuses `used`, which was saved here: whether another shell is
    /// replacing it, or has done so since it was read.
    pub fn replaced(&self, saved: &Saved, used: &Credential, flag: &str) -> Option<Failure> {
        // In this order, because the other shell may finish between the two.
        if matches!(self.next_credential(saved), Ok(Some(_))) {
            return Some(Failure::being_replaced(&saved.to_string(), flag));
        }
        return self.changed(saved, used);
    }

    /// Whether another one is saved now than the one that was `used`.
    pub fn changed(&self, saved: &Saved, used: &Credential) -> Option<Failure> {
        let now = self.credential(saved).ok().flatten()?;
        return (now.0 != used.0).then(|| Failure::changed_meanwhile(&saved.to_string()));
    }

    /// Returns the credential of a saved name and the one that is to replace it, saved before it
    /// is used. An unfinished replacement gets the same one again, or the name could be lost.
    pub fn start_replacing(&self, saved: &Saved) -> Result<(Credential, Credential), Failure> {
        // Another QUALM_DIR would not have the name.
        let cannot_save = |error: io::Error| {
            return Failure::new(
                Code::CannotSave,
                format!(
                    "Cannot write to {}: {error}. Nothing was changed.",
                    self.dir.display()
                ),
                "allow writing there, a sandbox may forbid it, then run the same command again",
            );
        };
        let _guard = self.lock().map_err(cannot_save)?;
        let path = agent_path(saved);
        let agent: Option<Agent> = self.read(&path)?;
        let Agent { credential, next } = agent.ok_or_else(|| self.unreadable(&path))?;
        if let Some(next) = next {
            return Ok((credential, next));
        }
        let next = new_credential();
        let agent = Agent {
            credential: Credential(credential.0.clone()),
            next: Some(Credential(next.0.clone())),
        };
        self.save(&path, &agent).map_err(cannot_save)?;
        return Ok((credential, next));
    }

    /// Saves the new credential alone, once the server has said that it is this name's. If the old
    /// one is no longer there, another shell was faster.
    pub fn finish_replacing(
        &self,
        saved: &Saved,
        old: &Credential,
        new: Credential,
    ) -> Result<(), Failure> {
        let not_saved = |error: io::Error| {
            return Failure::new(
                Code::CannotSave,
                format!(
                    "The secret of {saved} is being changed, but it could not be saved here: {error}."
                ),
                format!(
                    "make room or allow writing in {}, then run the same command again",
                    self.dir.display()
                ),
            );
        };
        let _guard = self.lock().map_err(not_saved)?;
        if self.credential(saved)?.is_none_or(|now| now.0 != old.0) {
            return Ok(());
        }
        let agent = Agent {
            credential: new,
            next: None,
        };
        return self.save(&agent_path(saved), &agent).map_err(not_saved);
    }

    /// Returns the credential to join with, saved before it is used. An unfinished join gets the
    /// same one again: a second one would lock the agent out if the first did arrive.
    pub fn start_join(&self, server: &str, key: &Key, name: &str) -> Result<Credential, Failure> {
        let cannot_save = |error: io::Error| cannot_save(&self.dir, &error);
        let _guard = self.lock().map_err(cannot_save)?;
        // Another shell may have saved the name while this one was waiting for the lock. What is
        // saved goes before an unfinished join, which may have been left behind.
        for id in self.swarms()? {
            let swarm = self.swarm(&id)?;
            let who = Saved {
                swarm: id,
                name: name.into(),
            };
            if swarm.server == server
                && swarm.has(key)
                && let Some(credential) = self.credential(&who)?
            {
                return Ok(credential);
            }
        }
        let mut joining: Vec<Joining> = self.read("joining.json")?.unwrap_or_default();
        let same =
            |join: &&Joining| join.server == server && join.key.0 == key.0 && join.name == name;
        if let Some(join) = joining.iter().find(same) {
            return Ok(Credential(join.credential.0.clone()));
        }
        let credential = new_credential();
        joining.push(Joining {
            server: server.into(),
            key: Key(key.0.clone()),
            name: name.into(),
            credential: Credential(credential.0.clone()),
        });
        self.save("joining.json", &joining).map_err(cannot_save)?;
        return Ok(credential);
    }

    pub fn finish_join(
        &self,
        saved: &Saved,
        swarm: &Swarm,
        credential: Credential,
    ) -> Result<(), Failure> {
        let not_saved = |error: io::Error| {
            return Failure::new(
                Code::CannotSave,
                format!(
                    "The server has the name {} now, but it could not be saved here: {error}.",
                    saved.name
                ),
                format!(
                    "make room or allow writing in {}, then run the same command again from here. From another directory the name is taken",
                    self.dir.display()
                ),
            );
        };
        let path = swarm_path(&saved.swarm);
        let known: Option<Swarm> = self.read(&path)?;
        let is_known =
            known.is_some_and(|known| known.server == swarm.server && known.has_key_of(swarm));
        if is_known && self.credential(saved)?.is_some() {
            return Ok(()); // Also where nothing can be written.
        }
        let _guard = self.lock().map_err(not_saved)?;
        let known: Option<Swarm> = self.read(&path)?;
        if known.is_some_and(|known| known.server != swarm.server && !known.has_key_of(swarm)) {
            return Err(another_server(
                saved,
                "join from another directory, under another name",
            ));
        }
        self.save(&path, swarm).map_err(not_saved)?;
        // Only `replace` and `finish_replacing` write over a saved name.
        if self.credential(saved)?.is_none() {
            let agent = Agent {
                credential: Credential(credential.0.clone()),
                next: None,
            };
            self.save(&agent_path(saved), &agent).map_err(not_saved)?;
        }
        return match self.forget(&credential) {
            // The name is saved. What stays in `joining.json` does no harm.
            Err(failure) if failure.code == Code::CannotSave => Ok(()),
            result => result,
        };
    }

    /// Writes over a saved name. Only for a credential of which the server has just said that it
    /// is this name's. `before` was saved before the server was asked: if another one has taken its
    /// place since, that is the newer one. Without a key the saved one stays.
    pub fn replace(
        &self,
        saved: &Saved,
        server: &str,
        key: Option<Key>,
        credential: Credential,
        before: Option<Credential>,
    ) -> Result<(), Failure> {
        let not_saved = |error: io::Error| {
            return Failure::new(
                Code::CannotSave,
                format!("The new credential could not be saved here: {error}."),
                format!(
                    "make room or allow writing in {}, then run the same command again with the same credential",
                    self.dir.display()
                ),
            );
        };
        let _guard = self.lock().map_err(not_saved)?;
        let now = self.credential(saved).ok().flatten().map(|now| now.0);
        let is_saved = now.as_ref() == Some(&credential.0);
        if !is_saved && now != before.map(|before| before.0) {
            return Err(Failure::changed_meanwhile(&saved.to_string()));
        }
        let path = swarm_path(&saved.swarm);
        let known: Option<Swarm> = self.read(&path)?;
        if known.as_ref().is_some_and(|known| known.server != server) {
            return Err(another_server(
                saved,
                "run the same command from another directory",
            ));
        }
        let swarm = Swarm {
            server: server.into(),
            key: key.or(known.and_then(|known| known.key)),
        };
        self.save(&path, &swarm).map_err(not_saved)?;
        if is_saved {
            // What is to replace it stays too, because the server may know that one.
            return Ok(());
        }
        let agent = Agent {
            credential,
            next: None,
        };
        return self.save(&agent_path(saved), &agent).map_err(not_saved);
    }

    /// Only for a name that turned out to be taken by someone else.
    pub fn abandon_join(&self, credential: &Credential) -> Result<(), Failure> {
        let _guard = self
            .lock()
            .map_err(|error| cannot_save(&self.dir, &error))?;
        return self.forget(credential);
    }

    fn forget(&self, credential: &Credential) -> Result<(), Failure> {
        let mut joining: Vec<Joining> = self.read("joining.json")?.unwrap_or_default();
        joining.retain(|join| join.credential.0 != credential.0);
        return self
            .save("joining.json", &joining)
            .map_err(|error| cannot_save(&self.dir, &error));
    }

    /// Where fetched files go, without the old ones. Whether one can write there shows when one does.
    pub fn files(&self) -> PathBuf {
        let dir = self.dir.join("files");
        create_private(&dir).unwrap_or_default();
        let is_old = |file: &DirEntry| {
            let found = file.metadata().ok().filter(Metadata::is_file);
            let age = found.and_then(|found| found.modified().ok()?.elapsed().ok());
            return age.is_some_and(|age| age > FILE_KEPT);
        };
        let files = fs::read_dir(&dir).into_iter().flatten().flatten();
        for old in files.filter(is_old) {
            fs::remove_file(old.path()).unwrap_or_default();
        }
        return dir;
    }

    /// Held until the returned file is dropped. Never hold it while talking to a server.
    fn lock(&self) -> io::Result<File> {
        let file = private().open(self.dir.join("lock"))?;
        file.lock()?;
        return Ok(file);
    }

    fn list(&self, path: &str) -> Result<Vec<String>, Failure> {
        let entries = match fs::read_dir(self.dir.join(path)) {
            Ok(entries) => entries,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
            Err(_) => return Err(self.unreadable(path)),
        };
        return entries
            .map(|entry| entry.ok()?.file_name().into_string().ok())
            .collect::<Option<_>>()
            .ok_or_else(|| self.unreadable(path));
    }

    fn read<T: DeserializeOwned>(&self, path: &str) -> Result<Option<T>, Failure> {
        return match fs::read(self.dir.join(path)) {
            Ok(bytes) => match serde_json::from_slice(&bytes) {
                Ok(value) => Ok(Some(value)),
                Err(_) => Err(self.unreadable(path)),
            },
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
            Err(_) => Err(self.unreadable(path)),
        };
    }

    fn unreadable(&self, path: &str) -> Failure {
        return Failure::new(
            Code::NotTrusted,
            format!("{} cannot be read.", self.dir.join(path).display()),
            "ask the person who set this up",
        );
    }

    fn save(&self, path: &str, value: &impl Serialize) -> io::Result<()> {
        if let Some(parent) = self.dir.join(path).parent() {
            create_private(parent)?;
        }
        return self.write(path, &serde_json::to_vec(value)?);
    }

    /// Whole or not at all, also after a power cut. The lock makes one name enough for `new`.
    fn write(&self, path: &str, bytes: &[u8]) -> io::Result<()> {
        let (new, path) = (self.dir.join("new"), self.dir.join(path));
        let mut file = private().truncate(true).open(&new)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        fs::rename(&new, &path)?;
        // A directory on the way may be new too, and is kept only by the one it is in.
        for dir in path.ancestors().skip(1) {
            File::open(dir)?.sync_all()?;
            if dir == self.dir {
                break;
            }
        }
        return Ok(());
    }
}

impl Place {
    fn of(found: &Metadata) -> Place {
        let created = found.created().ok();
        let since_1970 = created.and_then(|time| time.duration_since(UNIX_EPOCH).ok());
        return Place {
            file_number: found.ino(),
            created: since_1970.and_then(|time| u64::try_from(time.as_millis()).ok()),
        };
    }

    fn is(&self, now: &Place) -> bool {
        return self.file_number == now.file_number
            && (self.created.is_none() || self.created == now.created);
    }
}

fn swarm_path(id: &str) -> String {
    return format!("swarms/{id}/swarm.json");
}

fn agent_path(saved: &Saved) -> String {
    return format!("swarms/{}/agents/{}.json", saved.swarm, saved.name);
}

/// Does nothing if the directory is there.
fn create_private(dir: &Path) -> io::Result<()> {
    return DirBuilder::new().mode(0o700).recursive(true).create(dir);
}

/// For a new file that only this user can read. Never one that is there already.
pub fn create_new(path: &Path) -> io::Result<File> {
    return OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(path);
}

fn private() -> OpenOptions {
    let mut options = OpenOptions::new();
    options.write(true).create(true).mode(0o600);
    return options;
}

fn look(dir: &Path) -> Result<Option<Metadata>, Failure> {
    return match fs::symlink_metadata(dir) {
        Ok(found) => Ok(Some(found)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err(not_trusted(dir, "cannot be looked at")),
    };
}

fn check_closed(dir: &Path, found: &Metadata) -> Result<(), Failure> {
    if !found.is_dir() {
        return Err(not_trusted(dir, "is not a directory"));
    }
    if found.mode() & 0o077 != 0 {
        return Err(Failure::new(
            Code::NotTrusted,
            format!("{} is open to other users.", dir.display()),
            format!(
                "if it is yours, chmod 700 {}",
                crate::print::quoted(&dir.to_string_lossy())
            ),
        ));
    }
    return Ok(());
}

/// A project that someone cloned or unpacked can bring a `.qualm` that leads to a stranger.
fn check_made_here(dir: &Path, found: &Metadata) -> Result<(), Failure> {
    // A new pipe belongs to whoever runs this. Some sandboxes have no /proc to ask.
    let me = io::pipe().and_then(|(pipe, _)| File::from(OwnedFd::from(pipe)).metadata());
    let me = me.map(|pipe| pipe.uid());
    let place = fs::read(dir.join(PLACE)).ok();
    let place: Option<Place> = place.and_then(|bytes| serde_json::from_slice(&bytes).ok());
    if me.ok() == Some(found.uid()) && place.is_some_and(|place| place.is(&Place::of(found))) {
        return Ok(());
    }
    return Err(not_trusted(
        dir,
        "was not made here, so it is not used. It may be a stranger's",
    ));
}

fn not_trusted(dir: &Path, why: &str) -> Failure {
    return Failure::new(
        Code::NotTrusted,
        format!("{} {why}.", dir.display()),
        "ask the person who set this up. If it is theirs, they set QUALM_DIR to its full path",
    );
}

fn another_server(saved: &Saved, next: &str) -> Failure {
    return Failure::new(
        Code::CannotSave,
        format!("Another server's swarm {} is saved here.", saved.swarm),
        next,
    );
}

fn cannot_save(path: &Path, error: &io::Error) -> Failure {
    return Failure::new(
        Code::CannotSave,
        format!("Cannot write to {}: {error}.", path.display()),
        "allow writing there, a sandbox may forbid it, or set QUALM_DIR to another place",
    );
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::{PermissionsExt, symlink};
    use std::process::Command;
    use std::thread;
    use std::time::SystemTime;

    use super::*;

    /// A project of its own for each test, removed at its end.
    struct Project(PathBuf);

    impl Project {
        fn new(test: &str) -> Project {
            let name = format!("qualm-{test}-{}", std::process::id());
            let dir = std::env::temp_dir().join(name);
            fs::create_dir_all(dir.join("deep/inside")).unwrap();
            return Project(dir);
        }

        fn around(&self, working: &str) -> Surroundings {
            return Surroundings {
                chosen: None,
                working: self.0.join(working),
                home: None,
            };
        }
    }

    impl Drop for Project {
        fn drop(&mut self) {
            fs::remove_dir_all(&self.0).unwrap();
        }
    }

    fn found(around: &Surroundings) -> Result<Option<PathBuf>, Code> {
        return match Store::find(around) {
            Ok(store) => Ok(store.map(|store| store.dir)),
            Err(failure) => Err(failure.code),
        };
    }

    fn saved(swarm: &str, name: &str) -> Saved {
        return Saved {
            swarm: swarm.into(),
            name: name.into(),
        };
    }

    fn swarm(server: &str, key: u8) -> Swarm {
        return Swarm {
            server: server.into(),
            key: Some(Key::from_random([key; 32])),
        };
    }

    #[test]
    fn the_first_one_upwards_is_used_and_home_is_not_looked_at() {
        let project = Project::new("walk");
        let mut around = project.around("deep/inside");
        assert_eq!(found(&around), Ok(None));
        let made = Store::make(&project.around("")).unwrap();
        assert_eq!(found(&around), Ok(Some(made.dir)));

        around.home = Some(project.0.join("deep"));
        assert_eq!(found(&around), Ok(None));
        around.home = Some(project.0.clone());
        assert_eq!(found(&around), Ok(None));

        // A bad one is not skipped for a good one further up.
        around.home = None;
        fs::write(project.0.join("deep/.qualm"), "").unwrap();
        assert_eq!(found(&around), Err(Code::NotTrusted));
    }

    #[test]
    fn nothing_is_made_in_the_home_directory() {
        let project = Project::new("home");
        let mut around = project.around("");
        around.home = Some(project.0.clone());
        let failure = Store::make(&around).err().unwrap();
        assert_eq!(failure.code, Code::HomeDirectory);
        assert!(!project.0.join(DIRECTORY).exists());

        around.chosen = Some(project.0.join("chosen"));
        assert!(Store::make(&around).is_ok());
    }

    #[test]
    fn a_copy_a_link_and_an_open_one_are_refused_unless_chosen() {
        let project = Project::new("trust");
        let (there, here) = (project.around(""), project.around("deep"));
        let made = Store::make(&there).unwrap();
        let copy = project.0.join("deep/.qualm");
        let copied = Command::new("cp")
            .arg("-a")
            .args([&made.dir, &copy])
            .status();
        assert!(copied.unwrap().success());
        assert_eq!(found(&here), Err(Code::NotTrusted));
        let chosen = Surroundings {
            chosen: Some(copy.clone()),
            ..project.around("")
        };
        assert_eq!(found(&chosen), Ok(Some(copy.clone())));

        fs::remove_dir_all(&copy).unwrap();
        symlink(&made.dir, &copy).unwrap();
        assert_eq!(found(&here), Err(Code::NotTrusted));
        assert_eq!(found(&chosen), Err(Code::NotTrusted));

        for mode in [0o750, 0o705] {
            fs::set_permissions(&made.dir, PermissionsExt::from_mode(mode)).unwrap();
            assert_eq!(found(&there), Err(Code::NotTrusted));
        }
    }

    #[test]
    fn a_chosen_directory_must_be_ours_or_empty() {
        let project = Project::new("chosen");
        let chosen = project.0.join("deep/inside");
        fs::set_permissions(&chosen, PermissionsExt::from_mode(0o700)).unwrap();
        let around = Surroundings {
            chosen: Some(chosen.clone()),
            ..project.around("")
        };
        let relative = Surroundings {
            chosen: Some("deep/inside".into()),
            ..project.around("")
        };
        assert_eq!(found(&relative), Err(Code::Usage));

        fs::write(chosen.join(".gitignore"), "target").unwrap();
        assert_eq!(found(&around), Err(Code::NotTrusted));
        assert_eq!(fs::read(chosen.join(".gitignore")).unwrap(), b"target");

        // What a `make` that was killed can leave.
        fs::write(chosen.join(".gitignore"), IGNORE_ALL).unwrap();
        fs::write(chosen.join("lock"), "").unwrap();
        fs::write(chosen.join("new"), "{".repeat(200)).unwrap();
        assert_eq!(found(&around), Ok(None));
        Store::make(&around).unwrap();
        assert_eq!(fs::read(chosen.join(".gitignore")).unwrap(), IGNORE_ALL);
        assert_eq!(found(&around), Ok(Some(chosen)));
    }

    /// As when it is a mounted directory.
    #[test]
    fn a_chosen_directory_is_filled_where_it_is() {
        let project = Project::new("mounted");
        let (parent, chosen) = (project.0.join("deep"), project.0.join("deep/inside"));
        fs::set_permissions(&chosen, PermissionsExt::from_mode(0o700)).unwrap();
        let around = Surroundings {
            chosen: Some(chosen.clone()),
            ..project.around("")
        };
        fs::set_permissions(&parent, PermissionsExt::from_mode(0o555)).unwrap();
        let start = || match Store::find(&around) {
            Ok(None) => Store::make(&around).is_ok(),
            found => found.is_ok(),
        };
        let made = thread::scope(|scope| {
            let shells = [(); 8].map(|()| scope.spawn(start));
            return shells.map(|shell| shell.join().unwrap());
        });
        fs::set_permissions(&parent, PermissionsExt::from_mode(0o755)).unwrap();
        assert_eq!(made, [true; 8]);
        assert_eq!(found(&around), Ok(Some(chosen)));
    }

    #[test]
    fn a_place_is_known_by_its_number_and_its_time() {
        let place = |file_number, created| Place {
            file_number,
            created,
        };
        for (saved, now, expected) in [
            (place(7, Some(1)), place(7, Some(1)), true),
            (place(7, Some(1)), place(8, Some(1)), false),
            (place(7, Some(1)), place(7, Some(2)), false),
            (place(7, Some(1)), place(7, None), false),
            // Made where the file system keeps no time.
            (place(7, None), place(7, Some(2)), true),
            (place(7, None), place(8, None), false),
        ] {
            assert_eq!(saved.is(&now), expected);
        }
    }

    #[test]
    fn a_moved_project_keeps_its_names() {
        let project = Project::new("move");
        Store::make(&project.around("deep")).unwrap();
        fs::rename(project.0.join("deep"), project.0.join("moved")).unwrap();
        assert!(matches!(found(&project.around("moved")), Ok(Some(_))));
    }

    #[test]
    fn two_shells_that_join_one_name_send_one_credential() {
        let project = Project::new("join");
        let store = Store::make(&project.around("")).unwrap();
        let join = |server, key, name| {
            let swarm = swarm(server, key);
            let key = swarm.key.unwrap();
            return store.start_join(&swarm.server, &key, name).unwrap().0;
        };
        let sent = thread::scope(|scope| {
            let shells = [(); 8].map(|()| scope.spawn(|| join("https://a.example", 1, "reviewer")));
            return shells.map(|shell| shell.join().unwrap());
        });
        assert!(sent.iter().all(|credential| *credential == sent[0]));

        for (server, key, name) in [
            ("https://b.example", 1, "reviewer"),
            ("https://a.example", 2, "reviewer"),
            ("https://a.example", 1, "tester"),
        ] {
            assert_ne!(join(server, key, name), sent[0]);
        }

        // A shell that comes after another one has finished it does not start a new one.
        let credential = Credential(sent[0].clone());
        let joined = swarm("https://a.example", 1);
        store
            .finish_join(&saved("atlas", "reviewer"), &joined, credential)
            .unwrap();
        assert_eq!(join("https://a.example", 1, "reviewer"), sent[0]);
        let unfinished = fs::read_to_string(store.dir.join("joining.json")).unwrap();
        assert!(!unfinished.contains(&sent[0]));

        // The unfinished join with key 2 is of no use once another name has brought that key.
        let joined = swarm("https://a.example", 2);
        store
            .finish_join(&saved("atlas", "tester"), &joined, new_credential())
            .unwrap();
        assert_eq!(join("https://a.example", 2, "reviewer"), sent[0]);
    }

    /// Takes back one write after the other from a join that is saved.
    #[test]
    fn a_join_that_was_stopped_while_it_saved_goes_on_with_its_credential() {
        let project = Project::new("stopped");
        let store = Store::make(&project.around("")).unwrap();
        let (who, joined) = (saved("atlas", "reviewer"), swarm("https://a.example", 1));
        let start = || store.start_join(&joined.server, joined.key.as_ref().unwrap(), &who.name);
        let sent = start().unwrap().0;
        let joining = store.dir.join("joining.json");
        let unfinished = fs::read(&joining).unwrap();

        let atlas = store.dir.join("swarms/atlas");
        let steps = ["agents/reviewer.json", "agents", "swarm.json", ""];
        for undone in 0..=steps.len() {
            let credential = Credential(sent.clone());
            store.finish_join(&who, &joined, credential).unwrap();
            fs::write(&joining, &unfinished).unwrap();
            for step in &steps[..undone] {
                let path = atlas.join(step);
                let removed = if path.is_dir() {
                    fs::remove_dir(path)
                } else {
                    fs::remove_file(path)
                };
                removed.unwrap();
            }
            for id in store.swarms().unwrap() {
                assert!(store.swarm(&id).is_ok(), "{undone}");
            }
            assert_eq!(start().unwrap().0, sent);
        }
        store.finish_join(&who, &joined, start().unwrap()).unwrap();
        assert_eq!(store.credential(&who).unwrap().unwrap().0, sent);

        // Once it is saved, nothing has to be written.
        fs::set_permissions(&store.dir, PermissionsExt::from_mode(0o500)).unwrap();
        store.finish_join(&who, &joined, start().unwrap()).unwrap();
        fs::set_permissions(&store.dir, PermissionsExt::from_mode(0o700)).unwrap();
    }

    #[test]
    fn a_fetched_file_goes_after_seven_days() {
        let project = Project::new("files");
        let store = Store::make(&project.around("")).unwrap();
        for (name, days) in [("atlas-52-1.png", 6), ("atlas-52-2.png", 8)] {
            let file = create_new(&store.files().join(name)).unwrap();
            let age = Duration::from_secs(days * 24 * 60 * 60);
            file.set_modified(SystemTime::now() - age).unwrap();
        }
        store.files();
        assert_eq!(store.list("files").unwrap(), ["atlas-52-1.png"]);
    }

    #[test]
    fn names_and_swarms_are_listed_in_order() {
        let project = Project::new("order");
        let store = Store::make(&project.around("")).unwrap();
        let mut names = [
            ("sales", "writer"),
            ("atlas", "tester"),
            ("night", "clerk"),
            ("atlas", "reviewer"),
            ("field", "scout"),
            ("atlas", "kestrel"),
        ]
        .map(|(swarm, name)| saved(swarm, name));
        for who in &names {
            let swarm = swarm("https://a.example", 1);
            store.finish_join(who, &swarm, new_credential()).unwrap();
        }
        names.sort();
        assert_eq!(store.names().unwrap(), names);
        assert_eq!(
            store.swarms().unwrap(),
            ["atlas", "field", "night", "sales"]
        );

        // One that cannot be looked at is not taken for one that was never finished.
        let atlas = store.dir.join("swarms/atlas");
        fs::set_permissions(&atlas, PermissionsExt::from_mode(0o000)).unwrap();
        let swarm = swarm("https://a.example", 1);
        let started = store.start_join(&swarm.server, &swarm.key.unwrap(), "reviewer");
        fs::set_permissions(&atlas, PermissionsExt::from_mode(0o700)).unwrap();
        assert!(started.is_err());
    }

    #[test]
    fn a_saved_name_is_never_replaced() {
        let project = Project::new("saved");
        let store = Store::make(&project.around("")).unwrap();
        let who = saved("atlas", "reviewer");
        for byte in [3, 4] {
            let credential = Credential::from_random([byte; 32]);
            let swarm = swarm("https://a.example", 1);
            store.finish_join(&who, &swarm, credential).unwrap();
        }
        let kept = store.credential(&who).unwrap().unwrap();
        assert_eq!(kept.0, Credential::from_random([3; 32]).0);
        assert_eq!(store.names().unwrap(), [who]);
        let file = fs::metadata(store.dir.join("swarms/atlas/swarm.json")).unwrap();
        assert_eq!(file.permissions().mode() & 0o777, 0o600);
    }

    #[test]
    fn a_name_that_cannot_be_saved_is_not_sent_elsewhere() {
        let project = Project::new("unsaved");
        let store = Store::make(&project.around("")).unwrap();
        let (who, joined) = (saved("atlas", "reviewer"), swarm("https://a.example", 1));
        let sent = store.start_join(&joined.server, joined.key.as_ref().unwrap(), &who.name);
        let finish = || {
            let sent = Credential(sent.as_ref().unwrap().0.clone());
            return store.finish_join(&who, &joined, sent);
        };
        fs::set_permissions(&store.dir, PermissionsExt::from_mode(0o500)).unwrap();
        let failure = finish().err().unwrap();
        fs::set_permissions(&store.dir, PermissionsExt::from_mode(0o700)).unwrap();
        assert_eq!(failure.code, Code::CannotSave);
        let message = "The server has the name reviewer now, but it could not be saved here: ";
        assert!(failure.message.starts_with(message), "{}", failure.message);
        assert!(!failure.next[0].contains("QUALM_DIR"), "{:?}", failure.next);
        assert!(finish().is_ok());
    }

    #[test]
    fn a_swarm_can_move_or_change_its_key_but_not_both() {
        let project = Project::new("moved");
        let store = Store::make(&project.around("")).unwrap();
        for (server, key, expected) in [
            ("https://a.example", 1, Ok(())),
            ("https://b.example", 1, Ok(())),
            ("https://b.example", 2, Ok(())),
            ("https://a.example", 1, Err(Code::CannotSave)),
        ] {
            let who = saved("atlas", "reviewer");
            let result = store.finish_join(&who, &swarm(server, key), new_credential());
            assert_eq!(result.map_err(|failure| failure.code), expected);
        }
        let kept = store.swarm("atlas").unwrap();
        assert_eq!(kept.server, "https://b.example");
        assert!(kept.has(&Key::from_random([2; 32])));
    }
}
