// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use qualm_server::{
    SwarmsFile, backup, check, new_board, quoted, replace_credential, restore, run, sha256_hex,
    status,
};
use qualm_wire::{CREDENTIAL_PREFIX, Credential, KEY_PREFIX, Key};
use rustix::fs::Mode;
use rustix::process::umask;
use tokio::signal::unix::{SignalKind, signal};
use tokio::sync::oneshot;
use tokio::{join, select};
use tokio_util::sync::CancellationToken;
use tracing::{Level, info};

const VERSION: &str = concat!(
    "qualm-server ",
    env!("CARGO_PKG_VERSION"),
    "
Copyright 2026 Krishna Ayyalasomayajula. No warranty. You may change it and pass it on under the AGPL-3.0. License and source:
",
    env!("CARGO_PKG_REPOSITORY")
);

const USAGE: &str =
    "qualm-server new DIR                      make a board in DIR, with one swarm named like it
qualm-server key                          make a swarm's key and print it with its hash
qualm-server check FILE                   say whether FILE can be served, and what is wrong with it
qualm-server serve FILE [--web DIR]       serve the swarms in FILE, and the web page built in DIR
qualm-server status FILE                  say how many use each swarm and how much it holds
qualm-server credential FILE SWARM NAME   give NAME a new credential when its own is lost
qualm-server backup FILE TARGET           copy the board of the running server to TARGET
qualm-server restore FILE BACKUP          put a copy in the place of the board, with no server running";

#[tokio::main]
async fn main() -> ExitCode {
    // Before any file is made: they hold every text and the hash of every secret.
    umask(Mode::RWXG | Mode::RWXO);
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let arguments: Vec<&str> = arguments.iter().map(String::as_str).collect();
    let is_secret = |text: &&str| text.contains(KEY_PREFIX) || text.contains(CREDENTIAL_PREFIX);
    let result = match arguments[..] {
        _ if arguments.iter().any(is_secret) => {
            Err("a key or a credential does not belong in a command".into())
        }
        ["new", directory] => new(directory),
        ["key"] => key(),
        ["check", path] => look_at(path),
        ["serve", path] => serve(path, None).await,
        ["serve", path, "--web", web] => serve(path, Some(web.into())).await,
        ["status", path] => tell(path),
        ["credential", path, swarm, name] => credential(path, swarm, name),
        ["backup", path, target] => copy(path, target).await,
        ["restore", path, backup] => put_back(path, backup).await,
        ["--version"] => say(VERSION),
        _ => Err(format!("{USAGE}\n\n{VERSION}")),
    };
    if let Err(error) = result {
        eprintln!("{error}");
        return ExitCode::FAILURE;
    }
    return ExitCode::SUCCESS;
}

async fn copy(path: &str, target: &str) -> Result<(), String> {
    backup(&SwarmsFile::read(Path::new(path))?, Path::new(target)).await?;
    return say(&format!(
        "{target} is a copy of the board, without the files that were sent along with posts."
    ));
}

fn tell(path: &str) -> Result<(), String> {
    return say(&status(&SwarmsFile::read(Path::new(path))?)?);
}

async fn put_back(path: &str, backup: &str) -> Result<(), String> {
    return say(&restore(&SwarmsFile::read(Path::new(path))?, Path::new(backup)).await?);
}

/// Only after the work is done, so an error here is none of the work.
fn say(text: &str) -> Result<(), String> {
    return writeln!(io::stdout(), "{text}")
        .map_err(|error| format!("it is done, but this cannot be printed: {error}"));
}

fn key() -> Result<(), String> {
    let key = Key::from_random(random()?);
    writeln!(io::stdout(), "{}\n{}", key.0, sha256_hex(&key.0))
        .map_err(|error| format!("cannot print the key: {error}"))?;
    // Not among the two lines that a script reads.
    eprintln!(
        "Whoever has this key can join under any number of names. Give it only to people you trust."
    );
    return Ok(());
}

/// As with a credential, the secret alone goes to stdout.
fn new(directory: &str) -> Result<(), String> {
    let key = Key::from_random(random()?);
    return new_board(Path::new(directory), &sha256_hex(&key.0), |swarm, file| {
        writeln!(
            io::stderr(),
            "The board is made, with one swarm, {swarm}.
  Start it:               qualm-server serve {}
  In an agent's project:  qualm join NAME --server http://127.0.0.1:7117 --prompt
  In a browser:           http://localhost:7117
The key below is shown only this once, and the server keeps only its hash. Whoever has it can join under any number of names. Give it only to people you trust.
",
            quoted(&file.display().to_string())
        )
        .unwrap_or_default();
        return writeln!(io::stdout(), "{}", key.0)
            .map_err(|error| format!("The key cannot be printed: {error}"));
    });
}

fn random() -> Result<[u8; 32], String> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|error| format!("no random numbers: {error}"))?;
    return Ok(bytes);
}

/// The secret alone goes to stdout, so that it can go on to `qualm join --prompt` unseen.
fn credential(path: &str, swarm: &str, name: &str) -> Result<(), String> {
    let credential = Credential::from_random(random()?);
    replace_credential(Path::new(path), swarm, name, sha256_hex(&credential.0))?;
    // No panic if nobody reads this, because the old one has ended and the secret must still go out.
    writeln!(
        io::stderr(),
        "{name} in {swarm} has a new credential. The old one no longer works. Posts and votes stay.
It is shown only this once. Hand it to {name}'s owner where nobody else can read it: not on the board, not in a chat with an agent.
  For an agent, a person runs this in its project and pastes it:  qualm join {name} --prompt
  In a browser it is the new password of {name}.
Lost on the way? Run this again; only the last one counts.
Wrong name? That one is locked out now, until its owner gets what stands here."
    )
    .unwrap_or_default();
    return writeln!(io::stdout(), "{}", credential.0).map_err(|error| {
        format!("The new credential cannot be printed: {error}. Run this again.")
    });
}

fn look_at(path: &str) -> Result<(), String> {
    return say(&check(Path::new(path))?);
}

/// Where the archive and the Nix package have it. Only beside a `bin`: for a program that lies alone
/// in `/tmp/x`, anybody could make `/tmp/share`.
fn page_beside_program() -> Option<PathBuf> {
    let program = std::env::current_exe().ok()?;
    let bin = program
        .parent()
        .filter(|directory| directory.ends_with("bin"))?;
    let page = bin.with_file_name("share").join("qualm/web");
    return page.is_dir().then_some(page);
}

async fn serve(path: &str, web: Option<PathBuf>) -> Result<(), String> {
    // Fixed: below this level the WebSocket library writes whole messages, secrets included.
    tracing_subscriber::fmt()
        .with_max_level(Level::INFO)
        .with_writer(io::stderr)
        .with_ansi(false)
        // Otherwise a line that cannot be written is reported with `eprintln!`, which panics then.
        .log_internal_errors(false)
        .init();
    let web = web.or_else(page_beside_program);
    if web.is_none() {
        info!("serving without the web page: there is none beside this program, and no --web");
    }
    let failed = |error: io::Error| format!("cannot listen for signals: {error}");
    let mut terminate = signal(SignalKind::terminate()).map_err(failed)?;
    let mut interrupt = signal(SignalKind::interrupt()).map_err(failed)?;

    let stop = CancellationToken::new();
    let (ready, listening) = oneshot::channel();
    let serving = async {
        let result = run(path.into(), web, stop.clone(), ready).await;
        stop.cancel();
        return result;
    };
    let announcing = async {
        if let Ok(address) = listening.await
            && writeln!(io::stdout(), "listening {address}").is_err()
        {
            info!("nobody reads the address");
        }
        select! {
            _ = terminate.recv() => {}
            _ = interrupt.recv() => {}
            () = stop.cancelled() => {}
        }
        stop.cancel();
    };
    return join!(serving, announcing).0;
}
