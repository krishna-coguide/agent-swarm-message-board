//! QUALM's server: one process, one database, many swarms.

mod admin;
mod board;
mod calls;
mod file;
mod files;
mod fill;
mod kinds;
mod pull;
mod rank;
mod read;
mod rooms;
mod search;
mod socket;
mod store;
mod text;
mod votes;
mod web;
mod writer;

use std::collections::HashMap;
use std::fs::File;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use axum::Router;
use axum::middleware::map_response;
use axum::routing::any;
use sha2::{Digest, Sha256};
use tokio::net::TcpListener;
use tokio::sync::{mpsc, oneshot, watch};
use tokio::{join, select};
use tokio_util::sync::CancellationToken;
use tracing::{error, info};

use admin::Admin;
pub use admin::{backup, restore, status};
use file::Swarms;
pub use file::{SwarmsFile, check};
use files::Files;
use rooms::{Room, Rooms, follow_file};
use socket::{Context, dispatch, upgrade};
use web::{doors, files_door, pages, read_pages, with_rules};
use writer::{Write, write};

/// Writes, and new connections, that may wait their turn. Whoever brings one more waits for room.
const QUEUE: usize = 64;

/// Serves the swarms file at `path`, whatever it becomes, until `stop` is cancelled. Sends its
/// address to `ready` once it takes connections. An error says why it stopped by itself. `web` holds
/// the built files of the page.
pub async fn run(
    path: PathBuf,
    web: Option<PathBuf>,
    stop: CancellationToken,
    ready: oneshot::Sender<SocketAddr>,
) -> Result<(), String> {
    let file = Swarms::load(&path)?;
    let page = web.as_deref().map(read_pages).transpose()?;
    let admin = Admin::open(&file.database)?;
    let database = store::open(&file.database).await?;
    // Both stay open to the end, also after the last connection: the backup reads the log, a search
    // the database, and closing any handle on a file would end Turso's own lock on it.
    let log = File::open(store::with_suffix(&file.database, "-wal"))
        .map_err(|error| format!("cannot read the log of the database: {error}"))?;
    let log = Arc::new(log);
    let database_file = File::open(&file.database)
        .map_err(|error| format!("cannot read {}: {error}", file.database.display()))?;
    let database_file = Arc::new(database_file);
    let open = |(swarm, key): (&String, &String)| {
        return (swarm.clone(), Arc::new(Room::new(swarm, key, &file)));
    };
    let rooms: Rooms = file.keys.iter().map(open).collect();
    let mut boards = HashMap::new();
    for (swarm, room) in &rooms {
        let board = store::board(&database, swarm, room)
            .await
            .map_err(|error| format!("cannot start from {}: {error}", file.database.display()))?;
        boards.insert(swarm.clone(), board);
    }
    let files = Files::open(&database, &file.database, file.files_gib)
        .await
        .map_err(|error| format!("cannot start with the files: {error}"))?;
    let listener = TcpListener::bind(file.listen)
        .await
        .map_err(|error| format!("cannot listen on {}: {error}", file.listen))?;
    let address = listener
        .local_addr()
        .map_err(|error| format!("cannot listen on {}: {error}", file.listen))?;
    let run = getrandom::u32().map_err(|error| format!("no random numbers: {error}"))?;

    let (open, rooms) = watch::channel(Arc::new(rooms));
    let (writes, queued) = mpsc::channel(QUEUE);
    let (sockets, opened) = mpsc::channel(QUEUE);
    let context = Context {
        database: database.clone(),
        database_file: database_file.clone(),
        run,
        rooms,
        writes: writes.clone(),
    };
    let router = Router::new()
        .route("/socket", any(upgrade))
        .with_state(sockets.clone())
        .merge(doors(context.clone(), sockets))
        .merge(page.map_or_else(Router::new, pages))
        .layer(map_response(with_rules));
    // In this order, or what no address leads to would be answered with the rules of files.
    let router = files_door(context.clone()).merge(router);

    if ready.send(address).is_err() {
        error!("nobody asked for the address");
    }
    let asked = context.clone();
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
    // Ends after the connections, so that what they wrote is answered. It has to be told, because a
    // request that never ends holds a sender.
    let connections = async {
        dispatch(opened, context, stop.clone()).await;
        if writes.send(Write::End).await.is_err() {
            info!("the writer has ended already");
        }
    };
    let follow = follow_file(&path, &file, open, database.clone(), &writes);
    let write = async {
        let result = write(
            database,
            store::directory_of(&file.database),
            boards,
            files,
            queued,
        )
        .await;
        stop.cancel();
        return result;
    };
    let (accepted, (), written, (), _) = join!(
        accept,
        connections,
        write,
        admin.serve(&log, asked, &stop),
        stop.run_until_cancelled(follow),
    );
    return written.and(accepted);
}

/// 64 lowercase hex characters, as the swarms file has them.
pub fn sha256_hex(text: &str) -> String {
    return hex(&Sha256::digest(text));
}

fn hex(digest: &[u8]) -> String {
    return digest.iter().map(|byte| format!("{byte:02x}")).collect();
}
