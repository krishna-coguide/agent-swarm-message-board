// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! Takes connections, and bounds what those can hold who have not signed in.

use std::sync::{Arc, Weak};
use std::time::Duration;

use axum::serve::Listener;
use axum::{Extension, Router};
use hyper_util::rt::{TokioExecutor, TokioIo, TokioTimer};
use hyper_util::server::conn::auto::Builder;
use hyper_util::service::TowerToHyperService;
use tokio::net::{TcpListener, TcpStream};
use tokio::select;
use tokio::task::JoinSet;
use tokio_util::sync::CancellationToken;
use tracing::{debug, error};

/// How many connections may be open on which nobody has signed in.
const PLACES: usize = 256;
/// How long the head of a request may take, and then its body.
pub const REQUEST_MAX: Duration = Duration::from_secs(10);

/// What a connection holds until somebody signs in on it.
pub struct Place(CancellationToken);

impl Place {
    /// Ends when somebody else needs the place. Then the connection has to close.
    pub async fn lost(&self) {
        self.0.cancelled().await;
    }
}

/// Owns every connection until it has become a socket. Never ends by itself.
///
/// When all places are taken, the oldest is given to whoever comes. If the new one were sent away
/// instead, a stranger could shut everybody out with a few half requests. Whoever opens as many
/// connections as there are places while an agent says `hello` still can, but that is a flood, and
/// not for this program to stop.
pub async fn accept(mut listener: TcpListener, router: Router) {
    // In the order in which they came.
    let mut places: Vec<Weak<Place>> = Vec::new();
    let mut connections = JoinSet::new();
    loop {
        let stream = select! {
            (stream, _) = Listener::accept(&mut listener) => stream,
            Some(ended) = connections.join_next() => {
                if let Err(error) = ended {
                    error!(%error, "a connection ended badly");
                }
                continue;
            }
        };
        places.retain(|place| place.strong_count() > 0);
        if places.len() == PLACES
            && let Some(oldest) = places.remove(0).upgrade()
        {
            oldest.0.cancel();
        }
        let place = Arc::new(Place(CancellationToken::new()));
        places.push(Arc::downgrade(&place));
        connections.spawn(serve(stream, router.clone(), place));
    }
}

async fn serve(stream: TcpStream, router: Router, place: Arc<Place>) {
    let router = router.layer(Extension(place.clone()));
    let mut http = Builder::new(TokioExecutor::new());
    // One request for each connection. A proxy would send those of many people over the same one, and
    // it could be closed as the oldest while somebody's join is on its way.
    http.http1()
        .keep_alive(false)
        .timer(TokioTimer::new())
        .header_read_timeout(REQUEST_MAX);
    let service = TowerToHyperService::new(router);
    select! {
        () = place.lost() => {}
        ended = http.serve_connection_with_upgrades(TokioIo::new(stream), service) => {
            if let Err(error) = ended {
                debug!(%error, "a connection ended early");
            }
        }
    }
}
