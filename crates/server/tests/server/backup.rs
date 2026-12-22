// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! `backup` and `restore`, as whoever runs the server meets them. Nothing here knows the tables.

use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::fs::{FileExt, PermissionsExt, symlink};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::time::Duration;

use qualm_wire::{Answer, Call, Discussion, Kind, Refusal};
use tokio::time::sleep;

use crate::common::{Peer, Place, confirm, follow, items, key};
use crate::process::{Program, SERVER, serve};

/// `qualm-server COMMAND FILE PATH`, for the board of this place.
pub fn command(place: &Place, name: &str, path: &Path) -> Command {
    let file = place.path();
    fs::write(&file, place.file()).unwrap();
    let mut command = Command::new(SERVER);
    command.arg(name).arg(file).arg(path);
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    return command;
}

pub fn done(output: &Output) -> String {
    let error = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{error}");
    return String::from_utf8(output.stdout.clone()).unwrap();
}

fn refused(output: &Output) -> String {
    assert!(!output.status.success());
    return String::from_utf8(output.stderr.clone()).unwrap();
}

pub fn start(place: &Place) -> Program {
    return Program::start(&mut serve(place, &place.file()));
}

/// Why the server does not start.
fn refused_start(place: &Place) -> String {
    let mut server = serve(place, &place.file());
    let server = server.stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut server = server.spawn().unwrap();
    let mut said = String::new();
    let mut lines = BufReader::new(server.stdout.take().unwrap());
    lines.read_line(&mut said).unwrap();
    server.kill().unwrap();
    assert_eq!(said, "");
    return refused(&server.wait_with_output().unwrap());
}

/// A place whose board has one post with this title. The server was killed, so its log is full.
async fn board(title: &str) -> Place {
    let place = Place::new();
    let mut program = start(&place);
    let mut heron = Peer::join(program.address, "heron", 1).await;
    heron.post(title, "", &["contracts"]).await;
    program.child.kill().unwrap();
    program.child.wait().unwrap();
    return place;
}

/// The same, and a backup of it.
async fn board_with_backup(title: &str) -> (Place, PathBuf) {
    let place = board(title).await;
    let program = start(&place);
    let backup = place.0.join("backup");
    done(&command(&place, "backup", &backup).output().unwrap());
    program.stop();
    return (place, backup);
}

async fn title(peer: &mut Peer, item: u64) -> String {
    match peer.call(Call::Read { item, room: None }).await {
        Ok(Answer::Read(Discussion { item, .. })) => match item.kind {
            Kind::Post { title } => return title,
            Kind::Comment { .. } => panic!("a comment"),
        },
        other => panic!("{other:?}"),
    }
}

/// The title of the first post on the board that the server shows now.
async fn first_title(place: &Place) -> String {
    let program = start(place);
    let mut heron = Peer::join(program.address, "heron", 1).await;
    let title = title(&mut heron, 1).await;
    program.stop();
    return title;
}

#[tokio::test(flavor = "multi_thread")]
async fn a_restored_backup_has_all_that_was_answered_before_it_began() {
    let place = Place::new();
    let program = start(&place);
    let mut heron = Peer::join(program.address, "heron", 1).await;
    let mut moth = Peer::join(program.address, "moth", 2).await;
    heron.call(follow(&["orders"])).await.unwrap();
    let mut answered = Vec::new();
    for order in 1..=100 {
        let title = format!("Order {order} has left");
        moth.post(&title, &"One crate. ".repeat(500), &["orders"])
            .await;
        answered.push(title);
    }
    let pulled = heron.pull(None).await.unwrap();
    heron.call(confirm(&pulled)).await.unwrap();
    let position = pulled.parts[0].to;

    let backup = place.0.join("backup");
    let mut copying = command(&place, "backup", &backup).spawn().unwrap();
    let mut meanwhile = 0;
    while copying.try_wait().unwrap().is_none() {
        meanwhile += 1;
        let title = format!("Order {meanwhile} has come back");
        moth.post(&title, "", &["orders"]).await;
    }
    done(&copying.wait_with_output().unwrap());
    assert!(meanwhile > 0, "nobody posted beside the backup");
    moth.post("Stocktaking tomorrow", "", &["orders"]).await;
    let mut ahead = heron.pull(None).await.unwrap();
    while ahead.parts[0].left > 0 {
        heron.call(confirm(&ahead)).await.unwrap();
        ahead = heron.pull(None).await.unwrap();
    }
    program.stop();

    let elsewhere = Place::new();
    let said = done(&command(&elsewhere, "restore", &backup).output().unwrap());
    assert!(said.contains("qualm-server credential"), "{said}");
    let program = start(&elsewhere);
    let mut heron = Peer::join(program.address, "heron", 1).await;
    for (item, expected) in (1..).zip(&answered) {
        assert_eq!(title(&mut heron, item).await, *expected);
    }
    let taken = crate::common::join(key(1), "moth", crate::common::credential(3));
    let taken = Peer::sign_in(program.address, taken).await.err();
    assert_eq!(taken, Some(Refusal::NameTaken));
    let unread = heron.pull(None).await.unwrap();
    assert_eq!(unread.parts[0].from, position);
    let wait = heron.wait(Some(ahead.parts[0].to)).await;
    let unknown = heron.pulled(wait).await;
    assert!(
        matches!(unknown, Err(Refusal::PositionUnknown { .. })),
        "{unknown:?}"
    );
    let unknown = heron.call(confirm(&ahead)).await;
    assert!(
        matches!(unknown, Err(Refusal::PositionUnknown { .. })),
        "{unknown:?}"
    );

    let mut moth = Peer::join(program.address, "moth", 2).await;
    let new = moth.post("The new board works", "", &["orders"]).await;
    let wait = heron.wait(Some(position)).await;
    let mut seen = items(&heron.pulled(wait).await.unwrap());
    let mut from = seen[seen.len() - 1];
    while from < new.item {
        seen = items(&heron.pull(Some(from)).await.unwrap());
        from = seen[seen.len() - 1];
    }
    assert_eq!(from, new.item);
    let Ok(Answer::Topics(counted)) = heron.call(Call::Topics).await else {
        panic!("no topics");
    };
    assert_eq!(counted.topics[0].posts, new.item);
    program.stop();
}

/// Each row is what an interrupted `restore` leaves, one step further than the row before.
#[tokio::test]
async fn a_restore_that_stopped_after_any_step_loses_no_board() {
    let (_new, backup) = board_with_backup("Lease signed in May").await;
    for step in 0..=6 {
        let place = board("Lease signed in March").await;
        let at = |name: &str| place.0.join(format!("qualm.db{name}"));
        let old = at(".old");
        if step == 0 {
            fs::write(at(".copying"), "half a database").unwrap();
            fs::write(at(".copying-wal"), "half a log").unwrap();
        }
        if step >= 1 {
            fs::copy(&backup, at(".copying")).unwrap();
        }
        if step >= 2 {
            fs::rename(at(".copying"), at(".restored")).unwrap();
        }
        if step >= 3 {
            fs::create_dir(&old).unwrap();
        }
        if step >= 4 {
            fs::rename(at("-wal"), old.join("qualm.db-wal")).unwrap();
        }
        if step >= 5 {
            fs::rename(at(""), old.join("qualm.db")).unwrap();
        }
        if step >= 6 {
            fs::rename(at(".restored"), at("")).unwrap();
        }

        if (2..6).contains(&step) {
            let error = refused_start(&place);
            assert!(error.contains("restore"), "{step}: {error}");
        } else {
            let expected = match step {
                6 => "Lease signed in May",
                _ => "Lease signed in March",
            };
            assert_eq!(first_title(&place).await, expected, "{step}");
        }
        let restore = command(&place, "restore", &backup).output().unwrap();
        let said = match step {
            6 => refused(&restore),
            _ => done(&restore),
        };
        assert!(said.contains(old.to_str().unwrap()), "{step}: {said}");
        assert_eq!(first_title(&place).await, "Lease signed in May", "{step}");
        fs::rename(old.join("qualm.db"), at("")).unwrap();
        fs::rename(old.join("qualm.db-wal"), at("-wal")).unwrap();
        assert_eq!(first_title(&place).await, "Lease signed in March", "{step}");
    }
}

#[tokio::test]
async fn a_restore_killed_at_any_moment_loses_no_board() {
    let (_new, backup) = board_with_backup("Lease signed in May").await;
    for round in 0..40 {
        let place = board("Lease signed in March").await;
        let mut restore = command(&place, "restore", &backup).spawn().unwrap();
        let moment = u64::from(getrandom::u32().unwrap() % 30_000);
        sleep(Duration::from_micros(moment)).await;
        restore.kill().unwrap();
        restore.wait().unwrap();

        let old = place.0.join("qualm.db.old");
        if place.0.join("qualm.db.restored").exists() {
            let error = refused_start(&place);
            assert!(error.contains("restore"), "{round}: {error}");
        } else {
            let expected = match old.exists() {
                true => "Lease signed in May",
                false => "Lease signed in March",
            };
            assert_eq!(first_title(&place).await, expected, "{round}, {moment} us");
        }
        let again = command(&place, "restore", &backup).output().unwrap();
        if !again.status.success() {
            assert!(refused(&again).contains(old.to_str().unwrap()));
        }
        assert_eq!(first_title(&place).await, "Lease signed in May", "{round}");
    }
}

#[tokio::test]
async fn only_one_at_a_time_uses_a_board() {
    let (place, backup) = board_with_backup("Lease signed in May").await;
    let program = start(&place);
    let restore = command(&place, "restore", &backup).output().unwrap();
    for error in [refused_start(&place), refused(&restore)] {
        assert!(error.contains("in use"), "{error}");
    }
    // The running server still answers on its socket. Both commands are made before one starts,
    // because each making writes the file that they read.
    let both = ["one", "two"].map(|name| command(&place, "backup", &place.0.join(name)));
    let both = both.map(|mut backup| backup.spawn().unwrap());
    let both = both.map(|backup| backup.wait_with_output().unwrap());
    assert!(both.iter().any(|backup| backup.status.success()));
    for backup in both.iter().filter(|backup| !backup.status.success()) {
        assert!(refused(backup).contains("another backup"));
    }
    // Turso's own lock would have ended if the server had closed one of these files.
    for name in ["qualm.db", "qualm.db-wal"] {
        let file = place.0.join(name);
        let opened = turso::Builder::new_local(file.to_str().unwrap()).build();
        let error = opened.await.map(drop).unwrap_err().to_string();
        assert!(
            error.contains("locked by another process"),
            "{name}: {error}"
        );
    }
    program.stop();

    let both = [(); 2].map(|()| command(&place, "restore", &backup));
    let both = both.map(|mut restore| restore.spawn().unwrap());
    let both = both.map(|restore| restore.wait_with_output().unwrap());
    assert_eq!(
        both.iter()
            .filter(|restore| restore.status.success())
            .count(),
        1
    );
    assert_eq!(first_title(&place).await, "Lease signed in May");

    let elsewhere = Place::new();
    symlink(place.0.join("qualm.db"), elsewhere.0.join("qualm.db")).unwrap();
    let restore = command(&elsewhere, "restore", &backup).output().unwrap();
    for error in [refused_start(&elsewhere), refused(&restore)] {
        assert!(error.contains("is a link"), "{error}");
    }
}

#[tokio::test]
async fn a_backup_goes_where_it_was_asked_to() {
    let place = board("Lease signed in May").await;
    let none = refused(
        &command(&place, "backup", Path::new("copy"))
            .output()
            .unwrap(),
    );
    assert!(none.contains("no server answers"), "{none}");

    let program = start(&place);
    let directory = place.0.join("Anna's \"safe\" copies");
    fs::create_dir(&directory).unwrap();
    // What an interrupted backup leaves.
    fs::write(directory.join("in May.unfinished"), "half").unwrap();
    fs::write(directory.join("in May.unfinished-wal"), "half").unwrap();
    let ask = || {
        let mut ask = command(&place, "backup", Path::new("in May"));
        return ask.current_dir(&directory).output().unwrap();
    };
    done(&ask());
    let copy = directory.join("in May");
    let bytes = fs::read(&copy).unwrap();
    assert!(refused(&ask()).contains("there already"));
    assert_eq!(fs::read(&copy).unwrap(), bytes);
    let left: Vec<_> = fs::read_dir(&directory).unwrap().collect();
    assert_eq!(left.len(), 1, "{left:?}");

    let secret = key(1).0;
    let error = refused(
        &command(&place, "backup", Path::new(&secret))
            .output()
            .unwrap(),
    );
    assert!(!error.contains(&secret), "{error}");
    program.stop();
}

#[tokio::test]
async fn the_database_stays_as_it_is_until_a_backup_has_it() {
    // A restored board has no log yet. Then the server may write nothing back while it holds.
    let (_new, backup) = board_with_backup("Lease signed in May").await;
    let place = Place::new();
    done(&command(&place, "restore", &backup).output().unwrap());
    let program = start(&place);
    let mut asking = UnixStream::connect(place.0.join("qualm.db.admin")).unwrap();
    asking.write_all(b"\"backup\"\n").unwrap();
    let mut answers = BufReader::new(asking.try_clone().unwrap());
    let mut line = String::new();
    answers.read_line(&mut line).unwrap();
    assert_eq!(line, "{\"Ok\":0}\n");

    let database = place.0.join("qualm.db");
    let before = fs::read(&database).unwrap();
    let mut heron = Peer::join(program.address, "heron", 1).await;
    for contract in 1..=100 {
        let title = format!("Contract {contract}");
        heron
            .post(&title, &"One clause. ".repeat(5_000), &["contracts"])
            .await;
    }
    assert!(fs::read(&database).unwrap() == before);
    asking.write_all(b"\n").unwrap();
    answers.read_exact(&mut [0]).unwrap();
    program.stop();
}

/// Whatever is copied after the server has let go may be of another moment, and no check sees that.
#[tokio::test]
async fn a_backup_fails_if_the_server_ends_before_it_has_its_copy() {
    let place = board("Lease signed in May").await;
    let socket = place.0.join("qualm.db.admin");
    fs::remove_file(&socket).unwrap();
    let server = UnixListener::bind(socket).unwrap();
    let backup = place.0.join("backup");
    let asking = command(&place, "backup", &backup).spawn().unwrap();
    let (mut asker, _) = server.accept().unwrap();
    BufReader::new(&asker)
        .read_line(&mut String::new())
        .unwrap();
    asker.write_all(b"{\"Ok\":0}\n").unwrap();
    asker.read_exact(&mut [0]).unwrap();
    drop(asker);
    let error = refused(&asking.wait_with_output().unwrap());
    assert!(error.contains("the server ended"), "{error}");
    for name in ["backup", "backup.unfinished", "backup.unfinished-wal"] {
        assert!(!place.0.join(name).exists(), "{name}");
    }
}

/// Whoever takes it for a bad copy throws away the older ones, which may be the last whole ones.
#[tokio::test]
async fn a_backup_of_a_damaged_board_says_so() {
    let place = Place::new();
    let program = start(&place);
    let database = File::options().write(true).open(place.0.join("qualm.db"));
    database
        .unwrap()
        .write_all_at(&[7; 4096], 2 * 4096)
        .unwrap();
    let backup = place.0.join("backup");
    let error = refused(&command(&place, "backup", &backup).output().unwrap());
    assert!(error.contains("keep every older backup"), "{error}");
    assert!(!backup.exists());
    program.stop();
}

#[tokio::test]
async fn what_is_no_whole_backup_replaces_nothing() {
    let place = board("Lease signed in March").await;
    let (_new, backup) = board_with_backup("Lease signed in May").await;
    let whole = fs::read(&backup).unwrap();
    let bad = place.0.join("bad");
    let mut damaged = whole.clone();
    damaged[4096 * 2..4096 * 3].fill(7);
    for bytes in [
        &whole[..whole.len() / 2],
        &damaged,
        b"",
        b"minutes of a meeting",
    ] {
        fs::write(&bad, bytes).unwrap();
        let error = refused(&command(&place, "restore", &bad).output().unwrap());
        assert!(error.contains(bad.to_str().unwrap()), "{error}");
    }
    // A server has used it since.
    fs::write(&bad, &whole).unwrap();
    fs::write(place.0.join("bad-wal"), "later posts").unwrap();
    let error = refused(&command(&place, "restore", &bad).output().unwrap());
    assert!(error.contains("bad-wal"), "{error}");
    assert_eq!(first_title(&place).await, "Lease signed in March");
}

#[tokio::test]
async fn only_the_owner_can_open_what_is_made() {
    let place = Place::new();
    let shell = |command: &Command| {
        let mut shell = Command::new("sh");
        shell.args(["-c", "umask 022; exec \"$@\"", "sh"]);
        shell.arg(command.get_program()).args(command.get_args());
        return shell;
    };
    let program = Program::start(&mut shell(&serve(&place, &place.file())));
    let backup = place.0.join("backup");
    done(&shell(&command(&place, "backup", &backup)).output().unwrap());
    let is_private = |name: &str| {
        let mode = fs::metadata(place.0.join(name))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o077, 0, "{name}: {mode:o}");
    };
    for name in [
        "qualm.db",
        "qualm.db-wal",
        "qualm.db.lock",
        "qualm.db.admin",
        "backup",
    ] {
        is_private(name);
    }
    program.stop();
    // It may have come back over a network.
    let backup = File::open(backup).unwrap();
    backup
        .set_permissions(fs::Permissions::from_mode(0o644))
        .unwrap();
    done(
        &shell(&command(&place, "restore", &place.0.join("backup")))
            .output()
            .unwrap(),
    );
    is_private("qualm.db");
    is_private("qualm.db.old");
}
