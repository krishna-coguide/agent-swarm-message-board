use std::collections::HashMap;
use std::net::IpAddr;
use std::path::Path;
use std::sync::Arc;

use axum::body::{Body, Bytes, to_bytes};
use axum::extract::ws::WebSocketUpgrade;
use axum::extract::{Path as Address, Request, State};
use axum::http::header::{
    CACHE_CONTROL, CONTENT_SECURITY_POLICY, CONTENT_TYPE, COOKIE, HOST, HeaderName, ORIGIN,
    REFERRER_POLICY, SET_COOKIE, X_CONTENT_TYPE_OPTIONS, X_DNS_PREFETCH_CONTROL,
};
use axum::http::uri::Authority;
use axum::http::{HeaderMap, HeaderValue, StatusCode, Uri};
use axum::middleware::{Next, from_fn, map_response};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, get, post};
use axum::{Extension, Json, Router};
use qualm_wire::{Credential, Refusal, Return, ServerMessage, SignIn, SignInAs, name_problem};
use serde::de::DeserializeOwned;
use tokio::sync::mpsc;
use tokio::time::timeout;
use tracing::warn;

use crate::accept::{Place, REQUEST_MAX};
use crate::socket::{Browser, Context, Member, Opened, hand_over, join, known, sign_in};
use crate::store::Fault;

/// Bytes. The longest body, a join, takes about 250.
const BODY_MAX: usize = 4 * 1024;
/// 400 days. Browsers keep no cookie longer.
const COOKIE_MAX_SECONDS: u32 = 400 * 24 * 60 * 60;

/// The built files of the page, by address.
pub type Pages = HashMap<String, Bytes>;

#[derive(Clone)]
struct Doors {
    context: Context,
    sockets: mpsc::Sender<Opened>,
}

/// Where a browser signs in and out. Any page can send a request here, and the browser adds the
/// cookie for every page on the same host, whatever its port. So each door is behind `own_page`.
pub fn doors(context: Context, sockets: mpsc::Sender<Opened>) -> Router {
    return Router::new()
        .route("/join", post(join_door))
        .route("/sign-in", post(sign_in_door))
        .route("/s/{swarm}/join", post(join_door))
        .route("/s/{swarm}/sign-in", post(sign_in_door))
        .route("/s/{swarm}/return", post(return_door))
        .route("/s/{swarm}/sign-out", post(sign_out_door))
        .route("/s/{swarm}/socket", any(socket_door))
        .route_layer(from_fn(whole_body))
        .route_layer(from_fn(own_page))
        .layer(map_response(never_kept))
        .with_state(Doors { context, sockets });
}

/// What a door says is about one person and one moment.
async fn never_kept(response: Response) -> impl IntoResponse {
    return ([(CACHE_CONTROL, "no-store")], response);
}

/// Before the door itself, so that the time limit never cuts off a join that is being written.
async fn whole_body(request: Request, next: Next) -> Response {
    let (head, body) = request.into_parts();
    return match timeout(REQUEST_MAX, to_bytes(body, BODY_MAX)).await {
        Ok(Ok(body)) => next.run(Request::from_parts(head, Body::from(body))).await,
        Ok(Err(_)) => StatusCode::PAYLOAD_TOO_LARGE.into_response(),
        Err(_) => StatusCode::REQUEST_TIMEOUT.into_response(),
    };
}

/// How the page came to the browser. Its cookie goes the same way.
#[derive(Clone, Copy)]
enum Way {
    Https,
    /// Only on this machine. WebKit keeps no `Secure` cookie from there.
    Http,
}

async fn own_page(mut request: Request, next: Next) -> Response {
    let headers = request.headers();
    if let Some(way) = way(headers) {
        request.extensions_mut().insert(way);
        return next.run(request).await;
    }
    let (origin, host) = (headers.get(ORIGIN), headers.get(HOST));
    warn!(
        ?origin,
        ?host,
        "refused a page: it has to come from this address, over https, or over http on this machine. A proxy has to pass `Host` on"
    );
    return StatusCode::FORBIDDEN.into_response();
}

/// None unless a page of this very address sent the request. A proxy in front makes every
/// connection come from this machine, so only the names count, never where the connection is from.
fn way(headers: &HeaderMap) -> Option<Way> {
    let (origin, host) = (single(headers, ORIGIN)?, single(headers, HOST)?);
    return match origin.split_once("://")? {
        ("https", page) if page == host => Some(Way::Https),
        ("http", page) if page == host && is_this_machine(host) => Some(Way::Http),
        _ => None,
    };
}

fn single(headers: &HeaderMap, name: HeaderName) -> Option<&str> {
    let mut values = headers.get_all(name).iter();
    let value = values.next()?;
    return values.next().is_none().then(|| value.to_str().ok())?;
}

/// Read as an address, because `127.evil.example` is a name that anybody can own.
fn is_this_machine(host: &str) -> bool {
    let Ok(host) = host.parse::<Authority>() else {
        return false;
    };
    let name = host.host();
    let address = name.trim_start_matches('[').trim_end_matches(']');
    return name == "localhost"
        || address
            .parse::<IpAddr>()
            .is_ok_and(|address| address.is_loopback());
}

/// The same as the socket would say. When nobody knows whether something was stored, there is
/// nothing true to say.
impl IntoResponse for Fault {
    fn into_response(self) -> Response {
        return match self {
            Fault::Refused(refusal) => {
                Json(ServerMessage::Refused { id: None, refusal }).into_response()
            }
            Fault::Unanswered | Fault::Unknown => StatusCode::SERVICE_UNAVAILABLE.into_response(),
        };
    }
}

fn welcome(member: Member) -> Json<ServerMessage> {
    return Json(ServerMessage::Welcome {
        swarm: member.swarm,
        name: member.name,
        takes_files: member.room.takes_files,
    });
}

/// Only for a yes: a refusal never touches the cookie that is there.
fn welcome_and_remember(
    member: Member,
    credential: &Credential,
    way: Way,
) -> impl IntoResponse + use<> {
    let cookie = set_cookie(&member.swarm, &credential.0, COOKIE_MAX_SECONDS, way);
    return ([(SET_COOKIE, cookie)], welcome(member));
}

fn set_cookie(swarm: &str, value: &str, seconds: u32, way: Way) -> String {
    let secure = match way {
        Way::Https => "; Secure",
        Way::Http => "",
    };
    return format!(
        "qualm={value}; Path=/s/{swarm}/; Max-Age={seconds}; HttpOnly; SameSite=Strict{secure}"
    );
}

/// None also if there are two: a page on another port of this host can add one of its own, and
/// whoever writes under it writes under somebody else's name.
fn cookie(headers: &HeaderMap) -> Option<Credential> {
    let mut found = headers
        .get_all(COOKIE)
        .iter()
        // As bytes, because the cookies of other programs on this host can hold anything.
        .flat_map(|header| header.as_bytes().split(|byte| *byte == b';'))
        .filter_map(|pair| pair.trim_ascii().strip_prefix(b"qualm="));
    let (Some(value), None) = (found.next(), found.next()) else {
        return None;
    };
    return Some(Credential(String::from_utf8(value.to_vec()).ok()?));
}

fn decode<T: DeserializeOwned>(body: &Bytes) -> Result<T, Fault> {
    return serde_json::from_slice(body).map_err(|_| Fault::Refused(Refusal::Malformed));
}

async fn join_door(
    State(doors): State<Doors>,
    Extension(way): Extension<Way>,
    at: Option<Address<String>>,
    body: Bytes,
) -> Result<impl IntoResponse, Fault> {
    let body: SignIn = decode(&body)?;
    let SignIn::Join {
        key,
        name,
        credential,
    } = body.validate().map_err(Fault::Refused)?
    else {
        return Err(Fault::Refused(Refusal::Malformed));
    };
    let at = at.as_ref().map(|Address(swarm)| swarm.as_str());
    let member = join(&doors.context, &key, name, &credential, at).await?;
    return Ok(welcome_and_remember(member, &credential, way));
}

async fn sign_in_door(
    State(doors): State<Doors>,
    Extension(way): Extension<Way>,
    at: Option<Address<String>>,
    body: Bytes,
) -> Result<impl IntoResponse, Fault> {
    let body: SignInAs = decode(&body)?;
    let SignInAs { name, credential } = body.validate().map_err(Fault::Refused)?;
    let at = at.as_ref().map(|Address(swarm)| swarm.as_str());
    let member = sign_in(&doors.context, &credential, at, Some(&name)).await?;
    return Ok(welcome_and_remember(member, &credential, way));
}

/// Back in with the swarm's new key. The cookie stays as it is, and its 400 days run on.
async fn return_door(
    State(doors): State<Doors>,
    Address(swarm): Address<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<impl IntoResponse, Fault> {
    let Return { key } = decode(&body)?;
    let at = Some(swarm.as_str());
    let credential = cookie(&headers).ok_or(Fault::Refused(Refusal::BadCredential))?;
    let name = known(&doors.context, &credential, at).await?.name;
    let member = join(&doors.context, &key, name, &credential, at).await?;
    return Ok(welcome(member));
}

/// Also for a swarm that was removed. The address goes into a header, so it has to be an ID.
async fn sign_out_door(
    Extension(way): Extension<Way>,
    Address(swarm): Address<String>,
) -> Result<impl IntoResponse, StatusCode> {
    if name_problem(&swarm).is_some() {
        return Err(StatusCode::NOT_FOUND);
    }
    let forgotten = set_cookie(&swarm, "", 0, way);
    return Ok((StatusCode::NO_CONTENT, [(SET_COOKIE, forgotten)]));
}

async fn socket_door(
    State(doors): State<Doors>,
    Address(swarm): Address<String>,
    Extension(place): Extension<Arc<Place>>,
    headers: HeaderMap,
    request: WebSocketUpgrade,
) -> Response {
    let cookie = cookie(&headers);
    return hand_over(
        request,
        doors.sockets,
        Some(Browser { swarm, cookie }),
        place,
    );
}

/// Reads all files once, so no address can reach the disk later.
pub fn read_pages(directory: &Path) -> Result<Pages, String> {
    let mut pages = Pages::new();
    let mut directories = vec![(directory.to_owned(), String::new())];
    while let Some((directory, address)) = directories.pop() {
        let failed = |error| format!("cannot read {}: {error}", directory.display());
        for entry in std::fs::read_dir(&directory).map_err(failed)? {
            let entry = entry.map_err(failed)?;
            let path = entry.path();
            let address = format!("{address}/{}", entry.file_name().display());
            if path.is_dir() {
                directories.push((path, address));
                continue;
            }
            let bytes = std::fs::read(&path)
                .map_err(|error| format!("cannot read {}: {error}", path.display()))?;
            pages.insert(address, bytes.into());
        }
    }
    if !pages.contains_key(INDEX) {
        return Err(format!("{} has no index.html", directory.display()));
    }
    return Ok(pages);
}

const INDEX: &str = "/index.html";

/// The page finds its own way from any address. Only a missing file has to be missing, or a script
/// would arrive as HTML.
pub fn pages(pages: Pages) -> Router {
    return Router::new()
        .fallback(get(page))
        .with_state(Arc::new(pages));
}

async fn page(State(pages): State<Arc<Pages>>, uri: Uri) -> Result<impl IntoResponse, StatusCode> {
    let is_file = uri
        .path()
        .rsplit('/')
        .next()
        .is_some_and(|last| last.contains('.'));
    let address = if is_file { uri.path() } else { INDEX };
    let bytes = pages.get(address).ok_or(StatusCode::NOT_FOUND)?.clone();
    // The build puts a hash of the content into each name there. A file without one must never be
    // put there: whoever has seen it would keep the old one for a year.
    let kept = match address.starts_with("/assets/") {
        true => "public, max-age=31536000, immutable",
        false => "no-cache",
    };
    let headers = [(CONTENT_TYPE, content_type(address)), (CACHE_CONTROL, kept)];
    return Ok((headers, bytes));
}

fn content_type(address: &str) -> &'static str {
    return match address.rsplit('.').next() {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        _ => "application/octet-stream",
    };
}

/// On every answer. `https:` for pictures, because somebody can ask to see one from another site.
/// An address names a swarm, so no other site gets to know it. Not `no-referrer`: with it Firefox and
/// WebKit can send `Origin: null` from our own page.
pub async fn with_rules(mut response: Response) -> Response {
    for (name, value) in [
        (
            CONTENT_SECURITY_POLICY,
            "default-src 'self'; img-src 'self' https:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        ),
        (REFERRER_POLICY, "same-origin"),
        (X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (X_DNS_PREFETCH_CONTROL, "off"),
    ] {
        response
            .headers_mut()
            .insert(name, HeaderValue::from_static(value));
    }
    return response;
}
