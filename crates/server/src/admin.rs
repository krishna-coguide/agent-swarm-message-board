// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! What whoever runs the server does with its database: copy it and replace a lost credential while
//! the server runs, and put a copy back while none does.

use std::fs::{self, DirBuilder, File, TryLockError};
use std::io::{self, BufRead, Read, Write as _};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt};
use std::os::unix::net::UnixStream;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use qualm_wire::{NAME_MAX_CHARS, Refusal, name_problem};
use rustix::process::geteuid;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::UnixListener;
use tokio::select;
use tokio::sync::{mpsc, oneshot};
use tokio::task::JoinSet;
use tokio::time::{sleep, timeout};
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};

use crate::socket::Context;
use crate::store::{
    Fault, MIB, Moment, Size, check, directory_of, free, remove, size, sync_directory, with_suffix,
};
use crate::writer::{Write, written};
use crate::{SwarmsFile, quoted};

/// Bytes that a backup leaves free on the disk it goes to, because the server may use it too.
const ROOM_LEFT: u64 = 1024 * MIB;
/// Bytes.
const QUESTION_MAX: u64 = 1024;
/// How long one question may take. Turso's log grows for as long as a backup is copying. In an hour
/// that is some tens of megabytes, and a board that takes longer is larger than any foreseen.
const ANSWER_MAX: Duration = Duration::from_secs(60 * 60);

/// One line of JSON on the admin socket.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Question {
    /// Answered with a line of JSON, a `Result<u64, String>`, and that many bytes: the log. Then
    /// the asker copies the database and sends a byte when it is done. A byte back tells it that
    /// the server held the database for it all that time. Without it the copy is worth
    /// nothing, also if a check finds no damage in it.
    Backup,
    /// Answered with a line of JSON, a `Result<Vec<Served>, String>`.
    Status,
    /// Answered with a line of JSON, a `Result<(), String>`. Without a line nobody knows whether
    /// the credential was replaced.
    Credential {
        swarm: String,
        name: String,
        /// Whoever asks made the credential, so the server never sees it.
        credential_sha256: String,
    },
}

/// A swarm as the server has it now.
#[derive(Serialize, Deserialize)]
struct Served {
    id: String,
    connections: usize,
    size: Size,
}

/// The right to use the files of a database. The kernel ends it with the process, however that dies.
/// The file stays, or two processes could each lock one of that name.
struct Claim(File);

impl Claim {
    fn new(database: &Path) -> Result<Claim, String> {
        let shown = database.display();
        // Turso looks for the log beside the link, and starts without the newest posts.
        if database.is_symlink() {
            return Err(format!(
                "{shown} is a link: name the file itself in `database`"
            ));
        }
        let file = File::options()
            .append(true)
            .create(true)
            .mode(0o600)
            .open(with_suffix(database, ".lock"))
            .map_err(|error| format!("cannot lock {shown}: {error}"))?;
        return match file.try_lock() {
            Ok(()) => Ok(Claim(file)),
            Err(TryLockError::WouldBlock) => {
                Err(format!("{shown} is in use by a server or by a restore"))
            }
            Err(TryLockError::Error(error)) => Err(format!("cannot lock {shown}: {error}")),
        };
    }
}

impl Drop for Claim {
    fn drop(&mut self) {
        // Closing is not enough: a program that is just being started has a copy of the descriptor.
        if let Err(error) = self.0.unlock() {
            error!(%error, "the database stays locked until this process ends");
        }
    }
}

/// A server's hold on its database, and the socket that only its owner can open.
pub struct Admin {
    listener: UnixListener,
    _claim: Claim,
}

impl Admin {
    /// Comes before anything else is done with the database.
    pub fn open(database: &Path) -> Result<Admin, String> {
        let claim = Claim::new(database)?;
        if with_suffix(database, ".restored").exists() {
            return Err(format!(
                "a restore of {} has not finished: run `qualm-server restore FILE BACKUP` again, then start the server",
                database.display()
            ));
        }
        // Whoever left it there is gone, or the claim would have failed.
        let path = with_suffix(database, ".admin");
        let listener = remove(&path)
            .and_then(|()| UnixListener::bind(&path).map_err(|error| error.to_string()))
            .map_err(|error| format!("cannot listen on {}: {error}", path.display()))?;
        return Ok(Admin {
            listener,
            _claim: claim,
        });
    }

    /// Answers questions until `stop` is cancelled.
    pub async fn serve(&self, log: &Arc<File>, context: Context, stop: &CancellationToken) {
        let mut asked = JoinSet::new();
        loop {
            select! {
                () = stop.cancelled() => break,
                accepted = self.listener.accept() => match accepted {
                    Ok((socket, _)) => {
                        asked.spawn(timeout(ANSWER_MAX, answer(socket, log.clone(), context.clone())));
                    }
                    Err(error) => {
                        error!(%error, "the admin socket took no question");
                        sleep(Duration::from_secs(1)).await;
                    }
                },
                Some(ended) = asked.join_next() => match ended {
                    Ok(Ok(Ok(()))) => {}
                    Ok(Ok(Err(error))) => warn!(%error, "whoever asked on the admin socket is gone"),
                    Ok(Err(_)) => warn!("a question on the admin socket took too long"),
                    Err(error) => error!(%error, "a question on the admin socket ended badly"),
                }
            }
        }
        if !asked.is_empty() {
            warn!("the stop cut off a question on the admin socket: a backup, if it was for one");
        }
        // Until they have ended, they may still read what the claim is for.
        asked.shutdown().await;
    }
}

async fn answer(
    socket: tokio::net::UnixStream,
    log: Arc<File>,
    context: Context,
) -> io::Result<()> {
    let mut socket = BufReader::new(socket);
    let mut line = String::new();
    (&mut socket)
        .take(QUESTION_MAX)
        .read_line(&mut line)
        .await?;
    let moment = match serde_json::from_str(&line) {
        Ok(Question::Backup) => moment(log, context.writes).await,
        Ok(Question::Status) => {
            let served = served(&context).await;
            return socket.write_all(line_of(&served).as_bytes()).await;
        }
        Ok(Question::Credential {
            swarm,
            name,
            credential_sha256,
        }) => {
            let replaced = replace(&context, swarm, name, credential_sha256).await;
            let Some(replaced) = replaced else {
                return Ok(());
            };
            return socket.write_all(line_of(&replaced).as_bytes()).await;
        }
        Err(_) => Err("this server does not know that question".into()),
    };
    let length = moment.as_ref().map(|moment| moment.log.len());
    socket.write_all(line_of(&length).as_bytes()).await?;
    let Ok(Moment { held, log }) = moment else {
        return Ok(());
    };
    socket.write_all(&log).await?;
    drop(log);
    socket.read_exact(&mut [0]).await?;
    socket.write_all(b"\n").await?;
    drop(held);
    info!("a backup has its copy");
    return Ok(());
}

fn line_of(message: &impl Serialize) -> String {
    let mut line = serde_json::to_string(message).expect("numbers and texts are always JSON");
    line.push('\n');
    return line;
}

// ponytail: reads every text, once for each question. Keep a sum in memory if that gets slow.
async fn served(context: &Context) -> Result<Vec<Served>, String> {
    let mut served = Vec::new();
    let rooms = context.rooms.borrow().clone();
    for (id, room) in &*rooms {
        let size = size(&context.database, id).await;
        served.push(Served {
            id: id.clone(),
            // Without the one in `rooms`. A write in the queue has one too, for some milliseconds.
            connections: Arc::strong_count(room) - 1,
            size: size.map_err(|_| format!("the items of swarm {id} cannot be read"))?,
        });
    }
    served.sort_by(|one, other| one.id.cmp(&other.id));
    return Ok(served);
}

/// None if it may have been replaced or not.
async fn replace(
    context: &Context,
    swarm: String,
    name: String,
    credential_sha256: String,
) -> Option<Result<(), String>> {
    let rooms = context.rooms.borrow().clone();
    let Some(room) = rooms.get(&swarm).cloned() else {
        let mut present: Vec<&str> = rooms.keys().map(String::as_str).collect();
        present.sort();
        return Some(Err(format!(
            "There is no swarm {swarm} here. There are: {}. Nothing was changed.",
            present.join(", ")
        )));
    };
    let nobody = format!(
        "Nobody in {swarm} is called {name}. Nothing was changed.
Write the name as it stands on its posts."
    );
    let replaced = written(&context.writes, |reply| Write::Credential {
        swarm,
        room,
        name,
        credential_sha256,
        reply,
    });
    return match replaced.await {
        Ok(()) => Some(Ok(())),
        Err(Fault::Refused(Refusal::NotFound)) => Some(Err(nobody)),
        Err(Fault::Refused(_)) => Some(Err(
            "The server cannot store it. Its log says why. Nothing was changed.".into(),
        )),
        Err(Fault::Unanswered | Fault::Unknown) => None,
    };
}

async fn moment(log: Arc<File>, writes: mpsc::Sender<Write>) -> Result<Moment, String> {
    let (reply, answered) = oneshot::channel();
    let stopping = "the server is stopping";
    if writes.send(Write::Moment { log, reply }).await.is_err() {
        return Err(stopping.into());
    }
    return answered.await.unwrap_or_else(|_| Err(stopping.into()));
}

/// Asks the running server. Whatever follows its first line is still to be read.
fn ask<T: DeserializeOwned>(
    database: &Path,
    question: &Question,
) -> Result<(T, io::BufReader<UnixStream>), String> {
    let path = with_suffix(database, ".admin");
    let socket = UnixStream::connect(&path)
        .map_err(|error| format!("no server answers at {}: {error}", path.display()))?;
    let (answer, answers) = ask_on::<Result<T, String>>(socket, question).map_err(ended)?;
    return Ok((answer?, answers));
}

fn ask_on<T: DeserializeOwned>(
    mut socket: UnixStream,
    question: &Question,
) -> io::Result<(T, io::BufReader<UnixStream>)> {
    socket.write_all(line_of(question).as_bytes())?;
    let mut answers = io::BufReader::new(socket);
    let mut line = String::new();
    answers.read_line(&mut line)?;
    return Ok((serde_json::from_str(&line)?, answers));
}

fn ended(error: io::Error) -> String {
    return format!("the server ended or gave up waiting: {error}");
}

/// What the running server serves, a line for each swarm, and the room on its disk.
pub fn status(file: &SwarmsFile) -> Result<String, String> {
    let database = &file.database;
    let (served, _) = ask::<Vec<Served>>(database, &Question::Status)?;
    let free = free(directory_of(database))
        .map_err(|error| format!("cannot ask the disk of {}: {error}", database.display()))?;
    let mut said = String::new();
    for swarm in served {
        let Size {
            names,
            last_item,
            text,
        } = swarm.size;
        said += &format!(
            "{}: names {names}, open connections {}, last item {last_item}, text {} MiB\n",
            swarm.id,
            swarm.connections,
            text.div_ceil(MIB)
        );
    }
    return Ok(format!("{said}free on the disk: {} MiB", free / MIB));
}

/// Ends the credential of a name for a new one with this hash. The running server does it.
pub fn replace_credential(
    path: &Path,
    swarm: &str,
    name: &str,
    credential_sha256: String,
) -> Result<(), String> {
    // Without showing it, because it could be a secret in the wrong place.
    if name_problem(swarm).or(name_problem(name)).is_some() {
        return Err(format!(
            "A swarm and a name are each 1 to {NAME_MAX_CHARS} of a-z, 0-9 and -. Nothing was changed."
        ));
    }
    let shown = quoted(&path.display().to_string());
    let database = SwarmsFile::read(path)?.database;
    let connected = UnixStream::connect(with_suffix(&database, ".admin"));
    let socket = connected.map_err(|error| match error.kind() {
        io::ErrorKind::NotFound | io::ErrorKind::ConnectionRefused => format!(
            "No server is running for {shown}. Nothing was changed.
Start it first: qualm-server serve {shown}"
        ),
        io::ErrorKind::PermissionDenied => {
            "Only the user who runs the server can do this. Nothing was changed.".into()
        }
        _ => format!("The server cannot be asked: {error}. Nothing was changed."),
    })?;
    let question = Question::Credential {
        swarm: swarm.into(),
        name: name.into(),
        credential_sha256,
    };
    let Ok((answer, _)) = ask_on(socket, &question) else {
        return Err(
            "The server gave no answer. The old credential may no longer work.
Run this again; only the last one counts."
                .into(),
        );
    };
    return answer;
}

/// Copies the database of the running server. `target` appears last, so it is whole or not there.
pub async fn backup(file: &SwarmsFile, target: &Path) -> Result<(), String> {
    let shown = target.display();
    if target.symlink_metadata().is_ok() {
        return Err(format!(
            "{shown} is there already, and a backup replaces nothing"
        ));
    }
    let database = &file.database;
    let made = async {
        let from = File::open(database)
            .map_err(|error| format!("cannot read {}: {error}", database.display()))?;
        // Two that go to the same place would write into one file.
        from.try_lock().map_err(|error| match error {
            TryLockError::WouldBlock => "another backup of this board is being made".into(),
            TryLockError::Error(error) => format!("cannot lock {}: {error}", database.display()),
        })?;
        enough_room(database, target).map_err(|error| error.to_string())??;
        return make(&with_suffix(target, ".unfinished"), target, async |new| {
            copy(database, &from, new)?;
            return check(new).await.map_err(|error| {
                format!("{error}. The board itself may be damaged: keep every older backup")
            });
        })
        .await;
    };
    let made: Result<(), String> = made.await;
    return made.map_err(|error| format!("cannot make {shown}: {error}"));
}

/// Copies the database and its log as the server holds them. See `Moment` for why this is whole.
fn copy(database: &Path, mut from: &File, new: &Path) -> Result<(), String> {
    let (length, mut answers) = ask(database, &Question::Backup)?;
    let (mut log, mut copy) = (create(&with_suffix(new, "-wal"))?, create(new)?);
    let full = |error: io::Error| error.to_string();
    let copied = io::copy(&mut (&mut answers).take(length), &mut log).map_err(full)?;
    if copied < length {
        return Err(ended(io::ErrorKind::UnexpectedEof.into()));
    }
    io::copy(&mut from, &mut copy).map_err(full)?;
    answers.get_mut().write_all(b"\n").map_err(ended)?;
    return answers.read_exact(&mut [0]).map_err(ended);
}

fn create(path: &Path) -> Result<File, String> {
    let mut options = File::options();
    // Not `fs::copy`, which also takes over who may read the file.
    let options = options.write(true).create_new(true).mode(0o600);
    return options
        .open(path)
        .map_err(|error| format!("cannot make {}: {error}", path.display()));
}

/// Has a database built under the name `new` and gives it its own name once it is whole and on
/// disk. What an interrupted try left is replaced.
async fn make(
    new: &Path,
    name: &Path,
    build: impl AsyncFnOnce(&Path) -> Result<(), String>,
) -> Result<(), String> {
    let log = with_suffix(new, "-wal");
    let clear = || remove(new).and_then(|()| remove(&log));
    clear()?;
    let made = match build(new).await {
        Ok(()) => finish(new, &log, name),
        Err(error) => Err(error),
    };
    return made.map_err(|error| match clear() {
        Ok(()) => error,
        Err(left) => format!("{error}. {} is still there: {left}", new.display()),
    });
}

fn finish(new: &Path, log: &Path, name: &Path) -> Result<(), String> {
    if fs::metadata(log).is_ok_and(|log| log.len() > 0) {
        return Err("a part of it is still in its log".into());
    }
    remove(log)?;
    File::open(new)
        .and_then(|file| file.sync_all())
        .map_err(|error| format!("cannot sync it: {error}"))?;
    return rename(new, name);
}

/// Replaces nothing, and is on disk when it returns.
fn rename(from: &Path, to: &Path) -> Result<(), String> {
    if to.symlink_metadata().is_ok() {
        return Err(format!("{} is there already", to.display()));
    }
    fs::rename(from, to).map_err(|error| format!("cannot rename {}: {error}", from.display()))?;
    sync_directory(to)?;
    return sync_directory(from);
}

fn enough_room(database: &Path, target: &Path) -> io::Result<Result<(), String>> {
    let log = with_suffix(database, "-wal");
    let size = fs::metadata(database)?.len() + fs::metadata(log).map_or(0, |log| log.len());
    return Ok(fits(size, free(directory_of(target))?));
}

fn fits(size: u64, free: u64) -> Result<(), String> {
    let needed = size + ROOM_LEFT;
    if free < needed {
        let [free, needed] = [free / MIB, needed.div_ceil(MIB)];
        return Err(format!(
            "its disk has {free} MiB free, and it needs {needed}"
        ));
    }
    return Ok(());
}

/// Puts a backup in the place of the database and says what it did. Only names change after the
/// copy is known to be whole, one after the other, and each is on disk before the next: whatever
/// interrupts it, the old board is still there or the server refuses to start.
pub async fn restore(file: &SwarmsFile, backup: &Path) -> Result<String, String> {
    let database = &file.database;
    not_for_another(directory_of(database))?;
    let _claim = Claim::new(database)?;
    let restored = with_suffix(database, ".restored");
    let old = with_suffix(database, ".old");
    let goes_on = restored.exists();
    if !goes_on {
        if old.exists() {
            return Err(format!(
                "{} holds the board from before an earlier restore: move it away first",
                old.display()
            ));
        }
        prepare(backup, database, &restored)
            .await
            .map_err(|error| {
                let shown = backup.display();
                return format!("cannot restore {shown}: {error}. The board is as it was");
            })?;
    }
    put_in_place(database, &restored, &old)
        .map_err(|error| format!("cannot finish: {error}. Run it again once that is repaired"))?;

    let mut said = match goes_on {
        true => "Finished the restore that was interrupted, with the backup named then.".into(),
        false => format!("Restored {} to {}.", backup.display(), database.display()),
    };
    if old.exists() {
        said += &format!(" The board from before is in {}.", old.display());
    }
    said += "\nThe credentials of that backup count again. If a name has replaced its own since, the old one works and the new one does not: start the server, then run `qualm-server credential` for it.";
    return Ok(said);
}

/// What root makes is root's, and a server with a user of its own could not open it.
fn not_for_another(directory: &Path) -> Result<(), String> {
    let shown = directory.display();
    let owner = fs::metadata(directory).map_err(|error| format!("cannot read {shown}: {error}"))?;
    if geteuid().is_root() && owner.uid() != 0 {
        return Err(format!(
            "{shown} belongs to user {0}, and root's files would keep the server out: run this as that user, with `sudo -u '#{0}'`",
            owner.uid()
        ));
    }
    return Ok(());
}

/// Leaves a whole copy of the backup under the name `restored`. The old board is not touched.
async fn prepare(backup: &Path, database: &Path, restored: &Path) -> Result<(), String> {
    let log = with_suffix(backup, "-wal");
    if fs::metadata(&log).is_ok_and(|log| log.len() > 0) {
        return Err(format!(
            "a server has used it since, and its last posts are in {}. To go back to that board, put both files in the place of the database by hand",
            log.display()
        ));
    }
    return make(
        &with_suffix(database, ".copying"),
        restored,
        async |copying| {
            let mut from = File::open(backup).map_err(|error| error.to_string())?;
            io::copy(&mut from, &mut create(copying)?).map_err(|error| error.to_string())?;
            return check(copying).await;
        },
    )
    .await;
}

/// The old log goes before the new database gets its name: beside it, it would destroy it.
fn put_in_place(database: &Path, restored: &Path, old: &Path) -> Result<(), String> {
    for file in [&with_suffix(database, "-wal"), database] {
        if file.exists() {
            // An interrupted restore may have made it.
            let mut directory = DirBuilder::new();
            let made = directory.recursive(true).mode(0o700).create(old);
            made.map_err(|error| format!("cannot make {}: {error}", old.display()))?;
            rename(file, &old.join(file.file_name().unwrap_or_default()))?;
        }
    }
    return rename(restored, database);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_backup_leaves_room_on_its_disk() {
        for (size, free, expected) in [
            (0, ROOM_LEFT, true),
            (0, ROOM_LEFT - 1, false),
            (5_000, ROOM_LEFT + 5_000, true),
            (5_001, ROOM_LEFT + 5_000, false),
        ] {
            assert_eq!(fits(size, free).is_ok(), expected, "{size} {free}");
        }
    }
}
