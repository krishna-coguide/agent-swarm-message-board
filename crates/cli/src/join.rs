use std::io::{self, BufRead, IsTerminal};
use std::process::{Command as Program, Stdio};

use qualm_client::{Address, Client, Error};
use qualm_wire::{Credential, Field, KEY_PREFIX, Key, Refusal, is_hex_64, name_problem};

use crate::failure::{Code, Failure};
use crate::print;
use crate::proxy;
use crate::run::{say, surroundings};
use crate::store::{Saved, Store, Swarm};

pub async fn join(
    json: bool,
    typed: &str,
    server: Option<&str>,
    prompt: bool,
) -> Result<u8, Failure> {
    let (swarm, name) = match typed.split_once('/') {
        Some((swarm, name)) => (Some(swarm), name),
        None => (None, typed),
    };
    if let Some(problem) = name_problem(name) {
        let field = Field::Name;
        let refusal = Refusal::Invalid { field, problem };
        return Err(Failure::from_refusal(refusal, name, ""));
    }
    if swarm.is_some() && server.is_some() {
        return Err(Failure::new(
            Code::Usage,
            "With --server, the key says which swarm it is.",
            format!("qualm join {name} --server URL"),
        ));
    }
    let around = surroundings()?;
    let found = Store::find(&around)?;
    let (store, who, is_new) = match (server, found) {
        (Some(server), found) => {
            let server = proxy::server(server)?;
            let key = given_key(prompt)?;
            let store = match found {
                Some(store) => store,
                None if key.is_none() => return Err(no_key()),
                None => Store::make(&around)?,
            };
            let (who, is_new) = join_server(&store, &server, key, name).await?;
            (store, who, is_new)
        }
        (None, Some(store)) => {
            let (who, is_new) = join_saved(&store, swarm, name, prompt).await?;
            (store, who, is_new)
        }
        (None, None) => {
            return Err(Failure::new(
                Code::NotJoined,
                "No swarm is saved here yet, so the server is needed.",
                format!("qualm join {name} --server URL"),
            ));
        }
    };
    let names = store.names()?;
    let saved_in = store.dir().display().to_string();
    return say(&if json {
        print::json(&print::Joined {
            swarm: who.swarm,
            name: who.name,
            saved_in,
        })
    } else {
        let reach = match around.chosen {
            Some(_) => "for every command with this QUALM_DIR",
            None => "for this directory and everything below it",
        };
        print::joined(&who, &format!("{saved_in}, {reach}"), &names, is_new)
    });
}

/// The key given now decides which swarm it is. A name saved for this server sends its credential
/// first, which keeps the name when this is a repeat or when the key is a new one.
async fn join_server(
    store: &Store,
    server: &Address,
    key: Option<Key>,
    name: &str,
) -> Result<(Saved, bool), Failure> {
    let mut swarms = Vec::new();
    for id in store.swarms()? {
        swarms.push((store.swarm(&id)?, id));
    }
    let key = match key {
        Some(key) => key,
        None => {
            let mut here = swarms
                .iter()
                .filter(|(swarm, _)| swarm.server == server.as_str());
            match (here.next(), here.next()) {
                (Some((only, _)), None) => Key(only.key.0.clone()),
                _ => return Err(no_key()),
            }
        }
    };
    for (saved, id) in swarms {
        // The same key at another address is a server that has moved.
        if saved.server != server.as_str() && saved.key.0 != key.0 {
            continue;
        }
        let who = Saved {
            swarm: id,
            name: name.into(),
        };
        let Some(credential) = store.credential(&who)? else {
            continue;
        };
        match enter(store, server, &key, name, credential).await {
            Err(failure) if failure.code == Code::OtherSwarm => {}
            result => return Ok((result?, false)),
        }
    }
    return join_anew(store, server, &key, name).await;
}

/// The saved key goes first, and only a name that is saved here is sent with another one. So a key
/// in the environment that belongs to another swarm cannot put a new name in the wrong room, which
/// nobody could undo.
async fn join_saved(
    store: &Store,
    swarm: Option<&str>,
    name: &str,
    prompt: bool,
) -> Result<(Saved, bool), Failure> {
    let swarms = store.swarms()?;
    let id = match (swarm, swarms.as_slice()) {
        (Some(id), saved) if saved.iter().any(|saved| saved == id) => id.into(),
        (None, [only]) => only.clone(),
        (None, [first, _, ..]) => {
            return Err(Failure::new(
                Code::AmbiguousName,
                format!("Several swarms are saved here: {}.", swarms.join(", ")),
                format!("say which one, such as qualm join {first}/{name}"),
            ));
        }
        (Some(_), _) | (None, []) => {
            return Err(Failure::new(
                Code::NotJoined,
                "That swarm is not saved here, so the server is needed.",
                format!("qualm join {name} --server URL"),
            ));
        }
    };
    let swarm = store.swarm(&id)?;
    let server = proxy::server(&swarm.server)?;
    let who = Saved {
        swarm: id,
        name: name.into(),
    };
    let Some(credential) = store.credential(&who)? else {
        return match join_anew(store, &server, &swarm.key, name).await {
            Err(failure) if failure.code == Code::BadKey => Err(Failure::new(
                Code::BadKey,
                format!("The key saved here no longer opens {}.", who.swarm),
                format!(
                    "ask for the present key, set QUALM_KEY to it, then qualm join {name} --server {}",
                    print::quoted(&swarm.server)
                ),
            )),
            result => result,
        };
    };
    let copy = Credential(credential.0.clone());
    match enter(store, &server, &swarm.key, name, copy).await {
        Err(failure) if failure.code == Code::BadKey => {}
        result => return Ok((result?, false)),
    }
    let Some(key) = given_key(prompt)? else {
        let who = who.to_string();
        return Err(Failure::from_refusal(Refusal::KeyChanged, &who, ""));
    };
    let who = enter(store, &server, &key, name, credential).await?;
    return Ok((who, false));
}

async fn join_anew(
    store: &Store,
    server: &Address,
    key: &Key,
    name: &str,
) -> Result<(Saved, bool), Failure> {
    let credential = store.start_join(server.as_str(), key, name)?;
    let copy = Credential(credential.0.clone());
    let result = enter(store, server, key, name, credential).await;
    if matches!(&result, Err(failure) if failure.code == Code::NameTaken) {
        store.abandon_join(&copy)?;
    }
    return Ok((result?, true));
}

/// Joins and saves the result.
async fn enter(
    store: &Store,
    server: &Address,
    key: &Key,
    name: &str,
    credential: Credential,
) -> Result<Saved, Failure> {
    let sent = Credential(credential.0.clone());
    let swarm = Client::join(server, Key(key.0.clone()), name.into(), sent)
        .await
        .map_err(|error| join_failed(error, name, server))?;
    // It becomes the name of a directory.
    if name_problem(&swarm).is_some() {
        return Err(join_failed(Error::Unexpected, name, server));
    }
    let who = Saved {
        swarm,
        name: name.into(),
    };
    let swarm = Swarm {
        server: server.as_str().into(),
        key: Key(key.0.clone()),
    };
    store.finish_join(&who, &swarm, credential)?;
    return Ok(who);
}

fn join_failed(error: Error, name: &str, server: &Address) -> Failure {
    return match error {
        Error::Unconfirmed(refusal) => {
            let again = "run the same command again, word for word. Nothing is stored twice";
            Failure::unconfirmed("The name", refusal, name, "", again)
        }
        error => Failure::from_client(error, name, "", server),
    };
}

fn no_key() -> Failure {
    return Failure::new(
        Code::NoKey,
        "No key. QUALM_KEY is not set here; some harnesses remove variables with KEY in the name.",
        "ask a person to run it with --prompt",
    );
}

fn given_key(prompt: bool) -> Result<Option<Key>, Failure> {
    let typed = if prompt {
        let read = if io::stdin().is_terminal() {
            read_hidden()
        } else {
            let mut line = String::new();
            io::stdin().lock().read_line(&mut line).map(|_| line)
        };
        read.ok()
    } else {
        std::env::var_os("QUALM_KEY").map(|key| key.to_string_lossy().into_owned())
    };
    let key = typed.unwrap_or_default().trim().to_string();
    if prompt && key.is_empty() {
        return Err(Failure::new(
            Code::NoKey,
            "No key was typed.",
            "run the same command again and paste the key",
        ));
    }
    if key.is_empty() {
        return Ok(None);
    }
    // It may be another secret, so it is not saved, sent or printed.
    if !key.strip_prefix(KEY_PREFIX).is_some_and(is_hex_64) {
        let typed = if prompt {
            "What was typed"
        } else {
            "What QUALM_KEY holds"
        };
        return Err(Failure::new(
            Code::BadKey,
            format!(
                "{typed} is not a key. A key is {KEY_PREFIX} and 64 characters of 0-9 and a-f."
            ),
            "ask whoever runs the server for the key, then run the same command with it",
        ));
    }
    return Ok(Some(Key(key)));
}

/// A shell turns the echo off before it asks, and on again when it ends. After Ctrl-C the
/// interactive shell around may have done that already, and then this one is not allowed to.
fn read_hidden() -> io::Result<String> {
    let script = r#"trap 'stty echo 2>/dev/null' EXIT; trap 'exit 1' INT TERM
stty -echo || exit 1
printf 'Key: ' >&2; IFS= read -r key; echo >&2
printf %s "$key""#;
    let output = Program::new("sh")
        .args(["-c", script])
        .stdin(Stdio::inherit())
        .stderr(Stdio::inherit())
        .output()?;
    return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
}
