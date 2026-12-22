// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::ffi::OsString;
use std::net::IpAddr;

use qualm_client::{Address, Proxy};

use crate::failure::{Code, Failure};

/// As in curl, the small one wins.
const PROXY: [&str; 2] = ["https_proxy", "HTTPS_PROXY"];
const NO_PROXY: [&str; 2] = ["no_proxy", "NO_PROXY"];

/// The first that is set. An empty one is as good as none, also as in curl.
fn read(names: [&'static str; 2]) -> Option<(&'static str, OsString)> {
    return names.into_iter().find_map(|name| {
        let value = std::env::var_os(name)?;
        return (!value.is_empty()).then_some((name, value));
    });
}

/// Where the proxy was read from, for whoever has to change it.
pub fn variable() -> &'static str {
    return read(PROXY).map_or("HTTPS_PROXY", |(name, _)| name);
}

/// The server at `typed`, by the way that the environment says. What is wrong with a proxy does not
/// matter to a server that needs none.
pub fn server(typed: &str) -> Result<Address, Failure> {
    let server = Address::parse(typed).map_err(|_| Failure::bad_address())?;
    if server.as_str().starts_with("http://") {
        return Ok(server);
    }
    let Some((name, value)) = read(PROXY) else {
        return Ok(server);
    };
    if let Some((_, list)) = read(NO_PROXY)
        && needs_none(server.host(), &list.to_string_lossy())
    {
        return Ok(server);
    }
    // It can hold a password, so it is not quoted.
    let proxy = value.to_str().and_then(Proxy::parse).ok_or_else(|| {
        return Failure::new(
            Code::BadProxy,
            format!("{name} is not a proxy that qualm can use."),
            "set it to http://HOST:PORT or http://USER:PASSWORD@HOST:PORT, with special characters in the password as %XX, such as %40 for @. Or name the server's host in NO_PROXY",
        );
    })?;
    return Ok(server.through(proxy));
}

/// `list` is NO_PROXY: `*`, or hosts with all below them, and IP addresses. As in curl, an entry
/// with a port matches nothing. Unlike in curl, so does a range of IP addresses.
fn needs_none(host: &str, list: &str) -> bool {
    let host = host.trim_matches(['[', ']']);
    let host = host.strip_suffix('.').unwrap_or(host);
    let ip: Option<IpAddr> = host.parse().ok();
    let list = list.trim().to_ascii_lowercase();
    let names_it = |entry: &str| {
        let entry = entry.trim();
        if ip.is_some() {
            return entry.parse().ok() == ip;
        }
        let entry = entry.strip_prefix('.').unwrap_or(entry);
        let entry = entry.strip_suffix('.').unwrap_or(entry);
        let above = host.strip_suffix(entry);
        return !entry.is_empty()
            && above.is_some_and(|rest| rest.is_empty() || rest.ends_with('.'));
    };
    return list == "*" || list.split(',').any(names_it);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_proxy_is_read_as_curl_reads_it() {
        let name = "board.example";
        for (host, list, expected) in [
            (name, "board.example", true),
            (name, "Board.Example.", true),
            (name, "example", true),
            (name, "localhost, .example", true),
            (name, "*", true),
            (name, "ard.example", false),
            (name, "shop.board.example", false),
            (name, "*.example", false),
            (name, "localhost,*", false),
            (name, "board.example:443", false),
            (name, ",", false),
            ("10.1.2.3", "10.1.2.3", true),
            ("10.1.2.3", "2.3", false),
            ("10.1.2.3", "10.0.0.0/8", false),
            ("[2001:db8::1]", "2001:DB8:0::1", true),
        ] {
            assert_eq!(needs_none(host, list), expected, "{host} {list}");
        }
    }
}
