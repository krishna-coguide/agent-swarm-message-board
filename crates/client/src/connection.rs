// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: Apache-2.0

use std::io::ErrorKind;
use std::net::{IpAddr, Ipv6Addr};

use futures_util::{SinkExt, StreamExt};
use qualm_wire::{
    Answer, ClientMessage, OPENING_MAX, Refusal, SERVER_MESSAGE_MAX_BYTES, SILENCE_MAX,
    ServerMessage,
};
use tokio::net::TcpStream;
use tokio::time::{Instant, timeout, timeout_at};
use tokio_tungstenite::tungstenite::error::ProtocolError;
use tokio_tungstenite::tungstenite::http::Uri;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::{Error as SocketError, Message};
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream, client_async_tls_with_config};

use crate::proxy::Proxy;
use crate::{Cause, Error, Identity};

const HTTP_PORT: u16 = 80;
const HTTPS_PORT: u16 = 443;

/// A server, in the one spelling that all ways to type it share.
#[derive(Clone)]
pub struct Address {
    text: String,
    host: String,
    port: u16,
    proxy: Option<Proxy>,
}

impl Address {
    /// Takes `https://HOST[:PORT]`, and `http://` only for this machine.
    pub fn parse(typed: &str) -> Result<Address, Error> {
        return parse(typed).ok_or(Error::BadAddress);
    }

    pub fn as_str(&self) -> &str {
        return &self.text;
    }

    /// An IPv6 address has its brackets.
    pub fn host(&self) -> &str {
        return &self.host;
    }

    pub fn is_here(&self) -> bool {
        return is_here(&self.host);
    }

    /// Changes nothing for plain `http`, which would show the proxy every key.
    pub fn through(mut self, proxy: Proxy) -> Address {
        if self.text.starts_with("https://") {
            self.proxy = Some(proxy);
        }
        return self;
    }

    pub fn proxy(&self) -> Option<&Proxy> {
        return self.proxy.as_ref();
    }
}

fn parse(typed: &str) -> Option<Address> {
    let uri: Uri = typed.parse().ok()?;
    if uri.path() != "/" || typed.contains(['@', '?', '#']) {
        return None;
    }
    let (host, port) = host_and_port(&uri)?;
    let (scheme, usual) = match uri.scheme_str()? {
        "https" => ("https", HTTPS_PORT),
        "http" if is_here(&host) => ("http", HTTP_PORT),
        _ => return None,
    };
    let text = if port == usual {
        format!("{scheme}://{host}")
    } else {
        format!("{scheme}://{host}:{port}")
    };
    return Some(Address {
        text,
        host,
        port,
        proxy: None,
    });
}

/// An IPv6 address keeps its brackets.
pub fn host_and_port(uri: &Uri) -> Option<(String, u16)> {
    let typed_host = uri.host().filter(|host| !host.is_empty())?;
    let authority = uri.authority()?.as_str();
    let place = authority
        .rsplit_once('@')
        .map_or(authority, |(_, place)| place);
    let typed_port = place.strip_prefix(typed_host)?;
    let host = match typed_host.strip_prefix('[') {
        Some(rest) => {
            let ip: Ipv6Addr = rest.strip_suffix(']')?.parse().ok()?;
            format!("[{ip}]")
        }
        None => typed_host.to_ascii_lowercase(),
    };
    let port = match typed_port.strip_prefix(':') {
        Some(port) => port.parse().ok()?,
        None if !typed_port.is_empty() => return None,
        None if uri.scheme_str()? == "https" => HTTPS_PORT,
        None => HTTP_PORT,
    };
    return Some((host, port));
}

fn is_here(host: &str) -> bool {
    let ip = host.trim_matches(['[', ']']).parse();
    return host == "localhost" || ip.is_ok_and(|ip: IpAddr| ip.is_loopback());
}

pub struct Connection {
    socket: WebSocketStream<MaybeTlsStream<TcpStream>>,
    heard: Instant,
}

impl Connection {
    /// Also returns who signed in. `unanswered` is set just before `hello` leaves.
    pub async fn open(
        address: &Address,
        hello: &Message,
        unanswered: &mut Option<Cause>,
    ) -> Result<(Connection, Identity), Error> {
        let mut late = Cause::Silent;
        let opening = async {
            let socket = connect(address, &mut late).await?;
            let mut connection = Connection {
                socket,
                heard: Instant::now(),
            };
            *unanswered = Some(Cause::Silent);
            connection.send(hello).await?;
            return match connection.receive().await? {
                ServerMessage::Welcome { swarm, name, .. } => {
                    Ok((connection, Identity { swarm, name }))
                }
                ServerMessage::Refused { id: None, refusal } => Err(Error::Refused(refusal)),
                _ => Err(Error::Unexpected),
            };
        };
        let result = timeout(OPENING_MAX, opening).await;
        return result.unwrap_or(Err(Error::Unreachable(late)));
    }

    /// False after `SILENCE_MAX` without a message: the server may have hung up, and this machine
    /// may not have heard of it. Time asleep is not counted, because `Instant` stands still then.
    pub fn is_fresh(&self) -> bool {
        return self.heard.elapsed() < SILENCE_MAX;
    }

    /// Sends a call and reads until its answer. Any error leaves the connection unusable.
    pub async fn exchange(&mut self, call: u32, message: &Message) -> Result<Answer, Error> {
        self.send(message).await?;
        loop {
            match self.receive().await? {
                ServerMessage::Answer { id, answer } if id == call => return Ok(answer),
                // It ends the connection and says nothing about the call. The next `hello` is told
                // what is true then.
                ServerMessage::Refused { id: None, refusal } if refusal != Refusal::Malformed => {
                    return Err(Error::Unreachable(Cause::Dropped));
                }
                // Without an `id` it is `malformed`, which only this call can have been.
                ServerMessage::Refused { id, refusal } if id.is_none_or(|id| id == call) => {
                    return Err(Error::Refused(refusal));
                }
                ServerMessage::Beat => self.send(&encode(&ClientMessage::Beat)).await?,
                _ => return Err(Error::Unexpected),
            }
        }
    }

    async fn send(&mut self, message: &Message) -> Result<(), Error> {
        let sending = self.socket.send(message.clone());
        return match timeout_at(self.heard + SILENCE_MAX, sending).await {
            Ok(Ok(())) => Ok(()),
            Ok(Err(_)) => Err(Error::Unreachable(Cause::Dropped)),
            Err(_) => Err(Error::Unreachable(Cause::Silent)),
        };
    }

    async fn receive(&mut self) -> Result<ServerMessage, Error> {
        loop {
            let message = match timeout_at(self.heard + SILENCE_MAX, self.socket.next()).await {
                Ok(Some(Ok(message))) => message,
                Ok(Some(Err(SocketError::Capacity(_) | SocketError::Utf8(_)))) => {
                    return Err(Error::Unexpected);
                }
                Ok(Some(Err(_)) | None) => return Err(Error::Unreachable(Cause::Dropped)),
                Err(_) => return Err(Error::Unreachable(Cause::Silent)),
            };
            self.heard = Instant::now();
            match message {
                // The decoder's own text quotes the message, so it goes no further.
                Message::Text(text) => {
                    return serde_json::from_str(&text).map_err(|_| Error::Unexpected);
                }
                Message::Close(_) => return Err(Error::Unreachable(Cause::Dropped)),
                Message::Ping(_) | Message::Pong(_) => {}
                Message::Binary(_) | Message::Frame(_) => return Err(Error::Unexpected),
            }
        }
    }
}

pub fn encode(message: &ClientMessage) -> Message {
    let text = serde_json::to_string(message).expect("strings and numbers always encode");
    return Message::text(text);
}

/// `late` is always what it means if the time runs out now.
async fn connect(
    address: &Address,
    late: &mut Cause,
) -> Result<WebSocketStream<MaybeTlsStream<TcpStream>>, Error> {
    let place = format!("{}:{}", address.host, address.port);
    let stream = if let Some(proxy) = &address.proxy {
        *late = Cause::NoProxy;
        let stream = proxy.connect(&place).await?;
        *late = Cause::Silent;
        stream
    } else if let Ok(stream) = TcpStream::connect(place).await {
        stream
    } else {
        return Err(Error::Unreachable(Cause::NoServer));
    };
    // `http` becomes `ws`, and `https` becomes `wss`.
    let url = format!("{}/socket", address.text.replacen("http", "ws", 1));
    let limits = WebSocketConfig::default()
        .max_message_size(Some(SERVER_MESSAGE_MAX_BYTES))
        .max_frame_size(Some(SERVER_MESSAGE_MAX_BYTES));
    return match client_async_tls_with_config(url, stream, Some(limits), None).await {
        Ok((socket, _)) => Ok(socket),
        Err(error) => Err(Error::Unreachable(cause(&error))),
    };
}

/// Why a server that took the connection did not open a WebSocket.
fn cause(error: &SocketError) -> Cause {
    return match error {
        SocketError::Http(response) if response.status().is_server_error() => Cause::NoServer,
        SocketError::Io(io) => {
            let tls = io.get_ref().and_then(|inner| inner.downcast_ref());
            match tls {
                Some(rustls::Error::InvalidCertificate(_)) => Cause::Certificate,
                Some(_) => Cause::NotQualm,
                None if io.kind() == ErrorKind::NotFound => Cause::NoCertificates,
                None => Cause::Dropped,
            }
        }
        SocketError::Protocol(ProtocolError::HandshakeIncomplete) => Cause::Dropped,
        _ => Cause::NotQualm,
    };
}

#[cfg(test)]
pub mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::Arc;
    use std::thread;

    use rustls::crypto::CryptoProvider;
    use rustls::pki_types::{CertificateDer, PrivateKeyDer};
    use rustls::{ServerConfig, ServerConnection};

    use super::*;
    use crate::tests::closed_port;

    #[test]
    fn an_address_has_one_spelling_and_plain_http_stays_here() {
        for (typed, expected) in [
            ("https://board.example", Some("https://board.example")),
            ("HTTPS://Board.Example:443/", Some("https://board.example")),
            (
                "https://board.example:8443",
                Some("https://board.example:8443"),
            ),
            ("https://[2001:DB8:0::1]", Some("https://[2001:db8::1]")),
            ("http://localhost:7117", Some("http://localhost:7117")),
            ("http://127.9.0.1:80", Some("http://127.9.0.1")),
            ("http://[::1]:7117/", Some("http://[::1]:7117")),
            ("http://board.example", None),
            ("http://192.168.1.5:7117", None),
            ("http://localhost.evil.example", None),
            ("http://localhost@evil.example", None),
            ("https://user:password@board.example", None),
            ("https://board.example/room", None),
            ("https://board.example?key=1", None),
            ("https://board.example#key", None),
            ("https://board.example:99999", None),
            ("https://:443", None),
            ("https://[::1]x:8443", None),
            ("wss://board.example", None),
            ("board.example", None),
            ("", None),
        ] {
            let address = Address::parse(typed).ok();
            assert_eq!(address.as_ref().map(Address::as_str), expected, "{typed}");
        }
    }

    /// Takes one connection, reads one request and hangs up after the reply.
    fn replying(scheme: &str, reply: &'static str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            assert!(stream.read(&mut [0; 4096]).unwrap() > 0);
            stream.write_all(reply.as_bytes()).unwrap();
        });
        return format!("{scheme}://127.0.0.1:{port}");
    }

    /// The certificate and its key are public and for this test only. Nothing trusts them.
    pub fn with_an_unknown_certificate() -> String {
        let certificate = &include_bytes!("testdata/test-only-certificate.der")[..];
        let key = &include_bytes!("testdata/test-only-private-key.der")[..];
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            // Once the client has spoken, it has set the provider for the whole process.
            stream.peek(&mut [0]).unwrap();
            let provider = CryptoProvider::get_default().unwrap().clone();
            let config = ServerConfig::builder_with_provider(provider)
                .with_safe_default_protocol_versions()
                .unwrap()
                .with_no_client_auth()
                .with_single_cert(
                    vec![CertificateDer::from(certificate)],
                    PrivateKeyDer::try_from(key).unwrap(),
                )
                .unwrap();
            let mut session = ServerConnection::new(Arc::new(config)).unwrap();
            // The client refuses the certificate, so this ends with an error.
            session.complete_io(&mut stream).ok();
        });
        return format!("https://127.0.0.1:{port}");
    }

    #[tokio::test]
    async fn a_failed_opening_says_why() {
        let closed = closed_port();
        let bad_gateway = "HTTP/1.1 502 Bad Gateway\r\ncontent-length: 0\r\n\r\n";
        let not_found = "HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\n\r\n";
        for (address, expected) in [
            ("https://no-such-host.invalid".into(), Cause::NoServer),
            (
                format!("http://{}", closed.local_addr().unwrap()),
                Cause::NoServer,
            ),
            (replying("http", bad_gateway), Cause::NoServer),
            (replying("http", not_found), Cause::NotQualm),
            (
                replying("http", "SSH-2.0-OpenSSH_10.2\r\n"),
                Cause::NotQualm,
            ),
            (replying("https", not_found), Cause::NotQualm),
            (replying("http", ""), Cause::Dropped),
            (replying("https", ""), Cause::Dropped),
            (with_an_unknown_certificate(), Cause::Certificate),
        ] {
            let server = Address::parse(&address).unwrap();
            let error = connect(&server, &mut Cause::Silent).await.err();
            assert_eq!(error, Some(Error::Unreachable(expected)), "{address}");
        }
    }
}
