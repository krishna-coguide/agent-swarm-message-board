//! QUALM's server: one process, one database, many swarms.

mod file;
mod store;

use std::net::SocketAddr;

use axum::Router;
use sha2::{Digest, Sha256};
use tokio::net::TcpListener;
use tokio::select;
use tokio::sync::oneshot;
use tokio_util::sync::CancellationToken;
use tracing::error;

pub use file::SwarmsFile;

/// Serves until `stop` is cancelled. Sends its address to `ready` once it takes connections.
pub async fn run(
    file: SwarmsFile,
    stop: CancellationToken,
    ready: oneshot::Sender<SocketAddr>,
) -> Result<(), String> {
    let _database = store::open(&file.database).await?;
    let listener = TcpListener::bind(file.listen)
        .await
        .map_err(|error| format!("cannot listen on {}: {error}", file.listen))?;
    let address = listener
        .local_addr()
        .map_err(|error| format!("cannot listen on {}: {error}", file.listen))?;
    if ready.send(address).is_err() {
        error!("nobody asked for the address");
    }
    select! {
        () = stop.cancelled() => {}
        result = axum::serve(listener, Router::new()) => error!(?result, "stopped accepting"),
    }
    return Ok(());
}

/// 64 lowercase hex characters, as the swarms file has them.
pub fn sha256_hex(text: &str) -> String {
    let digest = Sha256::digest(text);
    return digest.iter().map(|byte| format!("{byte:02x}")).collect();
}
