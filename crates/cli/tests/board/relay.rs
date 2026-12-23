// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::io::{Read, Write, copy, sink};
use std::net::{Shutdown, SocketAddr, TcpListener, TcpStream};
use std::sync::Arc;
use std::sync::mpsc::SyncSender;
use std::thread;

use qualm_client::{Address, Cause, Client, Error, new_credential};
use rustls::crypto::CryptoProvider;
use rustls::pki_types::{CertificateDer, PrivateKeyDer};
use rustls::{ServerConfig, ServerConnection, StreamOwned};
use tokio::runtime::Runtime;

/// What becomes of the next connection.
pub enum Line {
    Through(SocketAddr),
    /// The server gets everything, but the line ends instead of its answer number `kept`. Number 0
    /// is `welcome`.
    Cut {
        server: SocketAddr,
        kept: usize,
    },
    /// The first answer that a cut would lose waits instead. A test hears on `held` that the server
    /// has given it, and lets it go by listening once more.
    Held {
        server: SocketAddr,
        kept: usize,
        held: SyncSender<()>,
    },
    /// The server seems to say this in place of `atlas`.
    Forged(SocketAddr, &'static [u8; 5]),
    /// Speaks TLS with `qualm`, like a web server in front of ours.
    Encrypted(SocketAddr),
    /// An HTTP proxy that lets through whoever sends this in `Proxy-Authorization`.
    Proxy(&'static str),
}

/// Stands between `qualm` and its server and treats each connection as the next `Line` says.
pub fn relay(lines: Vec<Line>) -> SocketAddr {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    thread::spawn(move || {
        for line in lines {
            let (client, _) = listener.accept().unwrap();
            thread::spawn(move || match line {
                Line::Through(server) => carry(client, server, usize::MAX, None),
                Line::Cut { server, kept } => carry(client, server, kept, None),
                Line::Held { server, kept, held } => carry(client, server, kept, Some(held)),
                Line::Forged(server, swarm) => {
                    take_turns(client, server, |answer| forged(answer, swarm))
                }
                Line::Encrypted(server) => take_turns(encrypted(client), server, <[u8]>::to_vec),
                Line::Proxy(authorization) => lead_through(client, authorization),
            });
        }
    });
    return address;
}

fn carry(mut client: TcpStream, server: SocketAddr, kept: usize, held: Option<SyncSender<()>>) {
    // A test may have stopped the server.
    let Ok(mut server) = TcpStream::connect(server) else {
        return;
    };
    let (mut from, mut to) = (client.try_clone().unwrap(), server.try_clone().unwrap());
    // Either side may hang up at any moment, and that ends the line.
    thread::spawn(move || copy(&mut from, &mut to).and_then(|_| to.shutdown(Shutdown::Write)));
    let mut bytes = [0; 65_536];
    // The server sends its HTTP answer first, then one message at a time, each when it is asked.
    for number in 0.. {
        let Ok(length @ 1..) = server.read(&mut bytes) else {
            break;
        };
        if number == kept.saturating_add(1) {
            let Some(held) = &held else {
                break;
            };
            // A test that has ended listens no more.
            held.send(()).and_then(|()| held.send(())).ok();
        }
        if client.write_all(&bytes[..length]).is_err() {
            break;
        }
    }
    client.shutdown(Shutdown::Both).ok();
    server.shutdown(Shutdown::Both).ok();
}

fn lead_through(mut client: TcpStream, authorization: &str) {
    let mut asked = Vec::new();
    while !asked.ends_with(b"\r\n\r\n") {
        let mut byte = [0];
        client.read_exact(&mut byte).unwrap();
        asked.extend(byte);
    }
    let asked = String::from_utf8(asked).unwrap();
    if !asked.contains(&format!("\r\nProxy-Authorization: {authorization}\r\n")) {
        client
            .write_all(b"HTTP/1.1 407 Who are you\r\n\r\n")
            .unwrap();
        return;
    }
    let place = asked.split(' ').nth(1).unwrap().parse().unwrap();
    client.write_all(b"HTTP/1.1 200 OK\r\n\r\n").unwrap();
    carry(client, place, usize::MAX, None);
}

/// Enough for a join, in which each side waits for the other.
fn take_turns(
    mut client: impl Read + Write,
    server: SocketAddr,
    changed: impl Fn(&[u8]) -> Vec<u8>,
) {
    let mut server = TcpStream::connect(server).unwrap();
    let mut bytes = [0; 65_536];
    while let Ok(length @ 1..) = client.read(&mut bytes) {
        server.write_all(&bytes[..length]).unwrap();
        let length = server.read(&mut bytes).unwrap();
        client.write_all(&changed(&bytes[..length])).unwrap();
    }
}

fn forged(answer: &[u8], swarm: &[u8; 5]) -> Vec<u8> {
    let mut answer = answer.to_vec();
    if let Some(start) = answer.windows(5).position(|part| part == b"atlas") {
        answer[start..start + 5].copy_from_slice(swarm);
    }
    return answer;
}

fn encrypted(client: TcpStream) -> StreamOwned<ServerConnection, TcpStream> {
    return StreamOwned::new(ServerConnection::new(certified()).unwrap(), client);
}

/// The certificate and its key are public and for this test only. Only
/// `test-only-authority.crt` vouches for them.
fn certified() -> Arc<ServerConfig> {
    let certificate = &include_bytes!("testdata/test-only-certificate.der")[..];
    let key = &include_bytes!("testdata/test-only-private-key.der")[..];
    let config = ServerConfig::builder_with_provider(provider())
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(
            vec![CertificateDer::from(certificate)],
            PrivateKeyDer::try_from(key).unwrap(),
        );
    return Arc::new(config.unwrap());
}

/// The one our client uses. It sets it for its whole process when it first speaks TLS.
fn provider() -> Arc<CryptoProvider> {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("https://{}", listener.local_addr().unwrap());
    // A client that is hung up on calls again later. By then the port can belong to the relay of
    // another test, and the call would use up one of its lines.
    let answer = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        stream.write_all(b"no TLS").unwrap();
        copy(&mut stream, &mut sink()).ok();
    });
    let mut client = Client::new(Address::parse(&url).unwrap(), new_credential());
    let read = Runtime::new().unwrap().block_on(client.read(1, None));
    assert_eq!(read.err(), Some(Error::Unreachable(Cause::NotQualm)));
    answer.join().unwrap();
    return CryptoProvider::get_default().unwrap().clone();
}
