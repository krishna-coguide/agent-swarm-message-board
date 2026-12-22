//! QUALM's server: one process, one database, many swarms.

mod admin;
mod board;
mod calls;
mod file;
mod fill;
mod pull;
mod read;
mod socket;
mod store;
mod text;
mod writer;

use std::collections::HashMap;
use std::fs::File;
use std::net::SocketAddr;
use std::sync::Arc;

use axum::Router;
use axum::routing::any;
use sha2::{Digest, Sha256};
use tokio::net::TcpListener;
use tokio::sync::{broadcast, mpsc, oneshot};
use tokio::{join, select};
use tokio_util::sync::CancellationToken;
use tracing::error;

use admin::Admin;
pub use admin::{backup, restore};
pub use file::SwarmsFile;
use socket::{Context, Room, dispatch, upgrade};
use writer::write;

/// Writes, and new connections, that may wait their turn. Whoever brings one more waits for room.
const QUEUE: usize = 64;
/// News that a wait may fall behind by before it has to look for itself.
const NEWS_KEPT: usize = 256;

/// Serves until `stop` is cancelled. Sends its address to `ready` once it takes connections. An
/// error says why it stopped by itself.
pub async fn run(
    file: SwarmsFile,
    stop: CancellationToken,
    ready: oneshot::Sender<SocketAddr>,
) -> Result<(), String> {
    let admin = Admin::open(&file.database)?;
    let database = store::open(&file.database).await?;
    // Stays open to the end: closing any descriptor on it would end Turso's own lock on it.
    let log = File::open(store::with_suffix(&file.database, "-wal"))
        .map_err(|error| format!("cannot read the log of the database: {error}"))?;
    let log = Arc::new(log);
    let mut boards = HashMap::new();
    for swarm in &file.swarms {
        let board = store::board(&database, &swarm.id)
            .await
            .map_err(|error| format!("cannot start from {}: {error}", file.database.display()))?;
        boards.insert(swarm.id.clone(), board);
    }
    let listener = TcpListener::bind(file.listen)
        .await
        .map_err(|error| format!("cannot listen on {}: {error}", file.listen))?;
    let address = listener
        .local_addr()
        .map_err(|error| format!("cannot listen on {}: {error}", file.listen))?;
    let run = getrandom::u32().map_err(|error| format!("no random numbers: {error}"))?;

    let rooms: HashMap<String, Room> = file
        .swarms
        .into_iter()
        .map(|swarm| {
            let (news, _) = broadcast::channel(NEWS_KEPT);
            let room = Room {
                key_sha256: swarm.key_sha256,
                news,
            };
            return (swarm.id, room);
        })
        .collect();
    let (writes, queued) = mpsc::channel(QUEUE);
    let (sockets, opened) = mpsc::channel(QUEUE);
    let backups = writes.clone();
    let context = Context {
        database: database.clone(),
        run,
        rooms: Arc::new(rooms),
        writes,
    };
    let router = Router::new()
        .route("/socket", any(upgrade))
        .with_state(sockets);

    if ready.send(address).is_err() {
        error!("nobody asked for the address");
    }
    // Dropped when `stop` is cancelled, not joined: a request that never ends would hold it open.
    let accept = async {
        select! {
            () = stop.cancelled() => return Ok(()),
            ended = axum::serve(listener, router) => {
                stop.cancel();
                return Err(format!("stopped taking connections: {ended:?}"));
            }
        }
    };
    // Ends after the connections, because each of them holds a sender.
    let write = async {
        let result = write(database, boards, queued).await;
        stop.cancel();
        return result;
    };
    let (accepted, (), written, ()) = join!(
        accept,
        dispatch(opened, context, stop.clone()),
        write,
        admin.serve(&log, backups, &stop),
    );
    return written.and(accepted);
}

/// 64 lowercase hex characters, as the swarms file has them.
pub fn sha256_hex(text: &str) -> String {
    let digest = Sha256::digest(text);
    return digest.iter().map(|byte| format!("{byte:02x}")).collect();
}
