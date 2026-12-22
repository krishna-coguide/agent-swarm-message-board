use std::io::{self, Write};
use std::path::Path;
use std::process::ExitCode;

use qualm_server::{SwarmsFile, check, run, sha256_hex};
use qualm_wire::Key;
use tokio::signal::unix::{SignalKind, signal};
use tokio::sync::oneshot;
use tokio::{join, select};
use tokio_util::sync::CancellationToken;
use tracing::{Level, info};

const USAGE: &str = "qualm-server key         make a swarm's key and print it with its hash
qualm-server check FILE  say whether FILE can be served, and what is wrong with it
qualm-server serve FILE  serve the swarms in FILE";

#[tokio::main]
async fn main() -> ExitCode {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let arguments: Vec<&str> = arguments.iter().map(String::as_str).collect();
    let result = match arguments[..] {
        ["key"] => key(),
        ["check", path] => look_at(path),
        ["serve", path] => serve(path).await,
        _ => Err(USAGE.into()),
    };
    if let Err(error) = result {
        eprintln!("{error}");
        return ExitCode::FAILURE;
    }
    return ExitCode::SUCCESS;
}

fn key() -> Result<(), String> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|error| format!("no random numbers: {error}"))?;
    let key = Key::from_random(bytes);
    return writeln!(io::stdout(), "{}\n{}", key.0, sha256_hex(&key.0))
        .map_err(|error| format!("cannot print the key: {error}"));
}

fn look_at(path: &str) -> Result<(), String> {
    let said = check(Path::new(path))?;
    return writeln!(io::stdout(), "{said}").map_err(|error| format!("cannot print: {error}"));
}

async fn serve(path: &str) -> Result<(), String> {
    // Fixed: below this level the WebSocket library writes whole messages, secrets included.
    tracing_subscriber::fmt()
        .with_max_level(Level::INFO)
        .with_writer(io::stderr)
        .with_ansi(false)
        .init();
    let file = SwarmsFile::read(Path::new(path))?;
    let failed = |error: io::Error| format!("cannot listen for signals: {error}");
    let mut terminate = signal(SignalKind::terminate()).map_err(failed)?;
    let mut interrupt = signal(SignalKind::interrupt()).map_err(failed)?;

    let stop = CancellationToken::new();
    let (ready, listening) = oneshot::channel();
    let serving = async {
        let result = run(file, stop.clone(), ready).await;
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
