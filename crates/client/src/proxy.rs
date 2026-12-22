use std::io;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio_tungstenite::tungstenite::http::Uri;

use crate::connection::host_and_port;
use crate::{Cause, Error};

const REPLY_MAX_BYTES: usize = 8 * 1024;

/// An HTTP proxy that leads to servers with `https`. It has no `Debug`, because it can hold a
/// password.
#[derive(Clone)]
pub struct Proxy {
    /// HOST:PORT
    place: String,
    /// A whole header line, or nothing.
    authorization: String,
}

impl Proxy {
    /// Takes `[http://][USER[:PASSWORD]@]HOST[:PORT]`. Do not print what it does not take: a
    /// password may be in it.
    pub fn parse(typed: &str) -> Option<Proxy> {
        // Behind one of these a piece of the password would be taken for the port.
        if typed.contains(['?', '#']) {
            return None;
        }
        let uri: Uri = if typed.contains("://") {
            typed.parse().ok()?
        } else {
            format!("http://{typed}").parse().ok()?
        };
        if uri.scheme_str() != Some("http") || uri.path() != "/" {
            return None;
        }
        let (host, port) = host_and_port(&uri)?;
        let authorization = match uri.authority()?.as_str().rsplit_once('@') {
            Some((user, _)) => {
                let colon = if user.contains(':') { "" } else { ":" };
                let user = unescaped(&format!("{user}{colon}"))?;
                format!("Proxy-Authorization: Basic {}\r\n", base64(&user))
            }
            None => String::new(),
        };
        return Some(Proxy {
            place: format!("{host}:{port}"),
            authorization,
        });
    }

    /// HOST:PORT, without the name and the password.
    pub fn as_str(&self) -> &str {
        return &self.place;
    }

    /// Returns a line to `place`. The proxy looks the name up, because a sandbox may not be able to.
    pub(crate) async fn connect(&self, place: &str) -> Result<TcpStream, Error> {
        let Ok((stream, reply)) = self.ask(place).await else {
            return Err(Error::Unreachable(Cause::NoProxy));
        };
        let whole = reply.strip_suffix(b"\r\n\r\n");
        let status = whole.and_then(|reply| reply.strip_prefix(b"HTTP/1.")?.get(2..5));
        return match status {
            Some([b'2', ..]) => Ok(stream),
            Some(b"403" | b"407") => Err(Error::ProxyRefused),
            // The proxy could not reach the server.
            Some([b'5', ..]) => Err(Error::Unreachable(Cause::NoServer)),
            _ => Err(Error::Unreachable(Cause::NoProxy)),
        };
    }

    async fn ask(&self, place: &str) -> io::Result<(TcpStream, Vec<u8>)> {
        let mut stream = TcpStream::connect(&self.place).await?;
        let authorization = &self.authorization;
        let ask = format!("CONNECT {place} HTTP/1.1\r\nHost: {place}\r\n{authorization}\r\n");
        stream.write_all(ask.as_bytes()).await?;
        let mut reply = Vec::new();
        // Byte by byte, because what follows the empty line belongs to TLS.
        while !reply.ends_with(b"\r\n\r\n") && reply.len() < REPLY_MAX_BYTES {
            reply.push(stream.read_u8().await?);
        }
        return Ok((stream, reply));
    }
}

/// Turns `%40` into `@`.
fn unescaped(text: &str) -> Option<Vec<u8>> {
    let digit = |byte: u8| u8::try_from(char::from(byte).to_digit(16)?).ok();
    let mut bytes = Vec::new();
    let mut rest = text.as_bytes();
    while let [first, tail @ ..] = rest {
        let (byte, tail) = match (first, tail) {
            (b'%', [high, low, tail @ ..]) => (digit(*high)? * 16 + digit(*low)?, tail),
            (b'%', _) => return None,
            (byte, tail) => (*byte, tail),
        };
        bytes.push(byte);
        rest = tail;
    }
    return Some(bytes);
}

fn base64(bytes: &[u8]) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let four = |three: &[u8]| {
        let byte = |index| usize::from(three.get(index).copied().unwrap_or(0));
        let bits = byte(0) << 16 | byte(1) << 8 | byte(2);
        let letter = |index| char::from(LETTERS[bits >> (18 - 6 * index) & 63]);
        let filled = three.len() + 1;
        return [0, 1, 2, 3].map(|index| if index < filled { letter(index) } else { '=' });
    };
    return bytes.chunks(3).flat_map(four).collect();
}

#[cfg(test)]
mod tests {
    use qualm_wire::Credential;
    use tokio::join;
    use tokio::net::TcpListener;
    use tokio::time::Instant;

    use super::*;
    use crate::tests::closed_port;
    use crate::{Address, Client, Link, Reading};

    #[test]
    fn a_proxy_shows_its_place_and_nothing_that_could_be_a_password() {
        for (typed, expected) in [
            ("http://proxy.example:3128", Some("proxy.example:3128")),
            ("HTTP://Proxy.Example/", Some("proxy.example:80")),
            ("proxy.example:3128", Some("proxy.example:3128")),
            ("http://[0::1]:3128", Some("[::1]:3128")),
            (
                "http://clerk:123@proxy.example:3128",
                Some("proxy.example:3128"),
            ),
            // Each of these could pass for the host `clerk`.
            ("http://clerk:123#4@proxy.example:3128", None),
            ("http://clerk:123?4@proxy.example:3128", None),
            ("http://clerk:123/4@proxy.example:3128", None),
            ("http://clerk:%4@proxy.example:3128", None),
            ("http://clerk:123@proxy.example:99999", None),
            ("http://clerk:123@", None),
            ("https://proxy.example:3128", None),
            ("socks5h://proxy.example:1080", None),
            ("", None),
        ] {
            let proxy = Proxy::parse(typed);
            assert_eq!(proxy.as_ref().map(Proxy::as_str), expected, "{typed}");
        }
    }

    #[test]
    fn plain_http_takes_no_proxy() {
        for (server, expected) in [
            ("https://localhost:7117", Some("proxy.example:80")),
            ("http://localhost:7117", None),
        ] {
            let proxy = Proxy::parse("proxy.example").unwrap();
            let server = Address::parse(server).unwrap().through(proxy);
            assert_eq!(server.proxy().map(Proxy::as_str), expected);
        }
    }

    /// A proxy on this machine that does what the test says, and a client that goes through it.
    async fn proxied(user: &str) -> (TcpListener, Client) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let client = through(&format!("{user}{}", listener.local_addr().unwrap()));
        return (listener, client);
    }

    fn through(proxy: &str) -> Client {
        let server = Address::parse("https://board.example").unwrap();
        let server = server.through(Proxy::parse(proxy).unwrap());
        return Client::new(server, Credential::from_random([1; 32]));
    }

    /// Hears what one client asks for, and replies.
    async fn reply(listener: &TcpListener, reply: &str) -> (String, TcpStream) {
        let (mut stream, _) = listener.accept().await.unwrap();
        let mut asked = Vec::new();
        while !asked.ends_with(b"\r\n\r\n") {
            asked.push(stream.read_u8().await.unwrap());
        }
        stream.write_all(reply.as_bytes()).await.unwrap();
        return (String::from_utf8(asked).unwrap(), stream);
    }

    #[tokio::test]
    async fn a_proxy_is_asked_for_the_server_by_name() {
        for (user, expected) in [
            ("", ""),
            (
                "clerk:p%40ss%3f@",
                "Proxy-Authorization: Basic Y2xlcms6cEBzcz8=\r\n",
            ),
            ("token@", "Proxy-Authorization: Basic dG9rZW46\r\n"),
            ("night:~~~@", "Proxy-Authorization: Basic bmlnaHQ6fn5+\r\n"),
        ] {
            let (listener, mut client) = proxied(user).await;
            let refusal = "HTTP/1.1 403 Forbidden\r\n\r\n";
            let (_, (asked, _)) = join!(client.read(12, None), reply(&listener, refusal));
            let place = "board.example:443";
            assert_eq!(
                asked,
                format!("CONNECT {place} HTTP/1.1\r\nHost: {place}\r\n{expected}\r\n")
            );
        }
    }

    #[tokio::test]
    async fn what_a_proxy_replies_decides_who_is_to_blame() {
        let endless = format!(
            "HTTP/1.1 200 OK\r\nvia: {}\r\n\r\n",
            "x".repeat(REPLY_MAX_BYTES)
        );
        for (replied, expected) in [
            // The server behind it hangs up.
            (
                "HTTP/1.1 200 OK\r\n\r\n",
                Error::Unreachable(Cause::Dropped),
            ),
            ("HTTP/1.0 403 Forbidden\r\n\r\n", Error::ProxyRefused),
            ("HTTP/1.1 407 Who?\r\nvia: x\r\n\r\n", Error::ProxyRefused),
            (
                "HTTP/1.1 502 Bad Gateway\r\n\r\n",
                Error::Unreachable(Cause::NoServer),
            ),
            (
                "HTTP/1.1 404 Not Found\r\n\r\n",
                Error::Unreachable(Cause::NoProxy),
            ),
            (
                "SSH-2.0-OpenSSH_10.2\r\n\r\n",
                Error::Unreachable(Cause::NoProxy),
            ),
            ("HTTP/1.1 200 OK\r\n", Error::Unreachable(Cause::NoProxy)),
            ("", Error::Unreachable(Cause::NoProxy)),
            (&endless, Error::Unreachable(Cause::NoProxy)),
        ] {
            let (listener, mut client) = proxied("").await;
            let (result, _) = join!(client.read(12, None), async {
                drop(reply(&listener, replied).await);
            });
            assert_eq!(result, Err(expected), "{replied:.40}");
        }
        let closed = closed_port();
        let mut client = through(&closed.local_addr().unwrap().to_string());
        assert_eq!(
            client.read(12, None).await,
            Err(Error::Unreachable(Cause::NoProxy))
        );
    }

    #[tokio::test(start_paused = true)]
    async fn proxy_and_server_share_10_s() {
        for (replied, expected) in [
            ("HTTP/1.1 200 OK\r\n", Cause::NoProxy),
            ("HTTP/1.1 200 OK\r\n\r\n", Cause::Silent),
        ] {
            let (listener, mut client) = proxied("").await;
            let start = Instant::now();
            let (result, _silent) = join!(client.read(12, None), reply(&listener, replied));
            assert_eq!(result, Err(Error::Unreachable(expected)));
            assert_eq!(start.elapsed().as_secs(), 10);
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_wait_ends_when_the_proxy_refuses_and_not_before() {
        let (listener, mut client) = proxied("").await;
        let mut links = Vec::new();
        let reading = Reading::default();
        let waiting = client.wait(&reading, None, None, |link| links.push(link));
        let (result, ()) = join!(waiting, async {
            for replied in ["502 Bad Gateway", "hello", "403 Forbidden"] {
                reply(&listener, &format!("HTTP/1.1 {replied}\r\n\r\n")).await;
            }
        });
        assert_eq!(result, Err(Error::ProxyRefused));
        assert_eq!(links, [Link::Lost(Cause::NoServer)]);
    }
}
