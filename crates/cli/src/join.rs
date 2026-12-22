// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::io::{self, BufRead, IsTerminal};
use std::process::{Command as Program, Stdio};

use qualm_client::{Address, Client, Error, Identity};
use qualm_wire::{
    CREDENTIAL_PREFIX, Credential, Field, KEY_PREFIX, Key, Problem, Refusal, is_hex_64,
    name_problem,
};

use crate::failure::{Code, Failure};
use crate::print::{self, Entered};
use crate::proxy;
use crate::run::{say, surroundings};
use crate::store::{Saved, Store, Swarm};

/// What a person can type for `--prompt`.
enum Secret {
    Key(Key),
    /// A new one, which whoever runs the server made because the name's own is lost.
    Credential(Credential),
}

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
    let (store, (who, entered)) = match (server, found) {
        (Some(server), found) => {
            let server = proxy::server(server)?;
            let secret = if prompt {
                Some(typed_secret()?)
            } else {
                key_in_environment()?.map(Secret::Key)
            };
            let store = match found {
                Some(store) => store,
                None if secret.is_none() => return Err(no_key()),
                None => Store::make(&around)?,
            };
            let entered = match secret {
                Some(Secret::Credential(credential)) => {
                    come_back(&store, &server, None, name, credential).await?
                }
                Some(Secret::Key(key)) => join_server(&store, &server, Some(key), name).await?,
                None => join_server(&store, &server, None, name).await?,
            };
            (store, entered)
        }
        (None, Some(store)) => {
            let entered = join_saved(&store, swarm, name, prompt).await?;
            (store, entered)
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
        print::joined(&who, &saved_in, reach, &names, entered)
    });
}

/// The key given now decides which swarm it is. A name saved for this server sends its credential
/// first, which keeps the name when this is a repeat or when the key is a new one.
async fn join_server(
    store: &Store,
    server: &Address,
    key: Option<Key>,
    name: &str,
) -> Result<(Saved, Entered), Failure> {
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
            match (here.next().map(|(only, _)| &only.key), here.next()) {
                (Some(Some(key)), None) => Key(key.0.clone()),
                _ => {
                    // A name that is saved for this server may not need one.
                    let is_here = |who: &Saved| {
                        let mut swarms = swarms.iter();
                        return swarms.any(|(swarm, id)| {
                            return *id == who.swarm && swarm.server == server.as_str();
                        });
                    };
                    let mut known = store.names()?;
                    known.retain(|who| who.name == name && is_here(who));
                    let [only] = known.as_slice() else {
                        return Err(no_key());
                    };
                    return join_saved(store, Some(&only.swarm), name, false).await;
                }
            }
        }
    };
    for (saved, id) in swarms {
        // The same key at another address is a server that has moved.
        if saved.server != server.as_str() && !saved.has(&key) {
            continue;
        }
        let who = Saved {
            swarm: id,
            name: name.into(),
        };
        let Some(credential) = store.credential(&who)? else {
            continue;
        };
        let entered = if saved.has(&key) {
            Entered::Already
        } else {
            Entered::NewKey
        };
        match enter_again(store, server, &key, &who, credential).await {
            Err(failure) if failure.code == Code::OtherSwarm => {}
            result => return Ok((result?, entered)),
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
) -> Result<(Saved, Entered), Failure> {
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
    let typed = match prompt.then(typed_secret).transpose()? {
        Some(Secret::Credential(credential)) => {
            return come_back(store, &server, Some(&id), name, credential).await;
        }
        Some(Secret::Key(key)) => Some(key),
        None => None,
    };
    let who = Saved {
        swarm: id,
        name: name.into(),
    };
    let Some(credential) = store.credential(&who)? else {
        let Some(key) = &swarm.key else {
            return Err(Failure::new(
                Code::NoKey,
                format!("The key of {} is not saved here.", who.swarm),
                format!(
                    "ask for it, set QUALM_KEY to it, then qualm join {name} --server {}",
                    print::quoted(&swarm.server)
                ),
            ));
        };
        return match join_anew(store, &server, key, name).await {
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
    if let Some(key) = &swarm.key {
        let copy = Credential(credential.0.clone());
        match enter_again(store, &server, key, &who, copy).await {
            Err(failure) if failure.code == Code::BadKey => {}
            result => return Ok((result?, Entered::Already)),
        }
    }
    let key = match typed {
        Some(key) => Some(key),
        None => key_in_environment()?,
    };
    let Some(key) = key else {
        let meant = who.to_string();
        if swarm.key.is_some() {
            return Err(Failure::from_refusal(Refusal::KeyChanged, &meant, ""));
        }
        // The name came back here without a key, and may not need one.
        let used = Credential(credential.0.clone());
        return match Client::who(&server, credential).await {
            Ok(_) => Ok((who, Entered::Already)),
            Err(Error::Refused(Refusal::BadCredential)) => Err(locked_out(store, &who, &used)),
            Err(error) => Err(Failure::from_client(error, &meant, "", &server)),
        };
    };
    let who = enter_again(store, &server, &key, &who, credential).await?;
    return Ok((who, Entered::NewKey));
}

async fn join_anew(
    store: &Store,
    server: &Address,
    key: &Key,
    name: &str,
) -> Result<(Saved, Entered), Failure> {
    let credential = store.start_join(server.as_str(), key, name)?;
    let copy = Credential(credential.0.clone());
    let result = enter(store, server, key, name, credential).await;
    if matches!(&result, Err(failure) if failure.code == Code::NameTaken) {
        store.abandon_join(&copy)?;
    }
    return Ok((result?, Entered::New));
}

/// Saves the new credential of a name over the one that is lost, once the server has said whose it
/// is. `swarm` is the saved one that it has to be in.
async fn come_back(
    store: &Store,
    server: &Address,
    swarm: Option<&str>,
    name: &str,
    credential: Credential,
) -> Result<(Saved, Entered), Failure> {
    // Read before the server is asked, because another shell can change the secret meanwhile.
    let mut names = store.names()?;
    names.retain(|saved| saved.name == name);
    let before = names
        .iter()
        .map(|saved| store.credential(saved).ok().flatten());
    let before: Vec<Option<Credential>> = before.collect();
    let copy = Credential(credential.0.clone());
    let (who, new_key) = whose(server, name, copy).await?;
    // Both are printed, and one becomes the name of a directory.
    if name_problem(&who.swarm)
        .or(name_problem(&who.name))
        .is_some()
    {
        return Err(Failure::from_client(Error::Unexpected, name, "", server));
    }
    let other_swarm = swarm.filter(|swarm| *swarm != who.swarm);
    if other_swarm.is_some() || who.name != name {
        let (found, meant) = match other_swarm {
            Some(swarm) => (who.to_string(), format!("{swarm}/{name}")),
            None => (who.name.clone(), name.into()),
        };
        let there = match swarm {
            Some(_) if other_swarm.is_none() => who.to_string(),
            _ => format!("{} --server {}", who.name, print::quoted(server.as_str())),
        };
        return Err(Failure::new(
            Code::Usage,
            format!("That is the credential of {found}, not of {meant}."),
            format!("qualm join {there} --prompt"),
        ));
    }
    let before = names.iter().zip(before).find(|(saved, _)| **saved == who);
    let before = before.and_then(|(_, credential)| credential);
    store.replace(&who, server.as_str(), new_key, credential, before)?;
    return Ok((who, Entered::Back));
}

/// Also returns the swarm's key if that has changed as well.
async fn whose(
    server: &Address,
    name: &str,
    credential: Credential,
) -> Result<(Saved, Option<Key>), Failure> {
    let copy = Credential(credential.0.clone());
    match Client::who(server, copy).await {
        Ok(Identity { swarm, name }) => return Ok((Saved { swarm, name }, None)),
        Err(Error::Refused(Refusal::KeyChanged)) => {}
        Err(Error::Refused(Refusal::BadCredential)) => {
            return Err(Failure::new(
                Code::BadCredential,
                "The server does not accept that credential.",
                "check that all of it was pasted. If a newer one was made, only that one counts",
            ));
        }
        Err(error) => return Err(Failure::from_client(error, name, "", server)),
    }
    let Some(key) = key_in_environment()? else {
        return Err(Failure::new(
            Code::KeyChanged,
            "The key of this swarm has changed too.",
            "ask for the present key, set QUALM_KEY to it, then run the same command again",
        ));
    };
    // The credential is somebody's, so this can bring a name back but not make one.
    let joined = Client::join(server, Key(key.0.clone()), name.into(), credential).await;
    let swarm = joined.map_err(|error| match error {
        Error::Refused(Refusal::Invalid {
            field: Field::Credential,
            problem: Problem::InUse,
        }) => Failure::new(
            Code::Usage,
            format!("That is not the credential of {name}, or QUALM_KEY opens another swarm."),
            "check both, then run the same command again",
        ),
        error => Failure::from_client(error, name, "", server),
    })?;
    let name = name.into();
    return Ok((Saved { swarm, name }, Some(key)));
}

/// `enter` with the credential that is saved for this name. If the name is taken all the same, it
/// has another credential now.
async fn enter_again(
    store: &Store,
    server: &Address,
    key: &Key,
    who: &Saved,
    credential: Credential,
) -> Result<Saved, Failure> {
    let used = Credential(credential.0.clone());
    let entered = enter(store, server, key, &who.name, credential).await;
    return entered.map_err(|failure| match failure.code {
        Code::NameTaken => locked_out(store, who, &used),
        _ => failure,
    });
}

fn locked_out(store: &Store, who: &Saved, used: &Credential) -> Failure {
    let replaced = store.replaced(who, used, &format!(" --as {who}"));
    return replaced.unwrap_or_else(|| has_another(who));
}

pub fn has_another(who: &Saved) -> Failure {
    return Failure::new(
        Code::BadCredential,
        format!("The name {} has another credential now.", who.name),
        format!(
            "do not take another name. Ask whoever runs the server for the new credential; a person then runs qualm join {who} --prompt here"
        ),
    );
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
        .map_err(|error| Failure::from_client(error, name, "", server))?;
    // It becomes the name of a directory.
    if name_problem(&swarm).is_some() {
        return Err(Failure::from_client(Error::Unexpected, name, "", server));
    }
    let who = Saved {
        swarm,
        name: name.into(),
    };
    let swarm = Swarm {
        server: server.as_str().into(),
        key: Some(Key(key.0.clone())),
    };
    store.finish_join(&who, &swarm, credential)?;
    return Ok(who);
}

fn no_key() -> Failure {
    return Failure::new(
        Code::NoKey,
        "No key. QUALM_KEY is not set here; some harnesses remove variables with KEY in the name.",
        "ask a person to run it with --prompt",
    );
}

fn typed_secret() -> Result<Secret, Failure> {
    let read = if io::stdin().is_terminal() {
        read_hidden()
    } else {
        let mut line = String::new();
        io::stdin().lock().read_line(&mut line).map(|_| line)
    };
    let typed = read.unwrap_or_default().trim().to_string();
    if typed.is_empty() {
        return Err(Failure::new(
            Code::NoKey,
            "No key was typed.",
            "run the same command again and paste the key",
        ));
    }
    // Also a part of one: what the server answers then says what to do.
    if typed.starts_with(CREDENTIAL_PREFIX) {
        return Ok(Secret::Credential(Credential(typed)));
    }
    return Ok(Secret::Key(key(typed, "What was typed")?));
}

fn key_in_environment() -> Result<Option<Key>, Failure> {
    let set = std::env::var_os("QUALM_KEY").map(|key| key.to_string_lossy().trim().to_string());
    let set = set.filter(|key| !key.is_empty());
    return set.map(|set| key(set, "What QUALM_KEY holds")).transpose();
}

/// What is no key may be another secret, so it is not saved, sent or printed.
fn key(text: String, what: &str) -> Result<Key, Failure> {
    if !text.strip_prefix(KEY_PREFIX).is_some_and(is_hex_64) {
        return Err(Failure::new(
            Code::BadKey,
            format!("{what} is not a key. A key is {KEY_PREFIX} and 64 characters of 0-9 and a-f."),
            "ask whoever runs the server for the key, then run the same command with it",
        ));
    }
    return Ok(Key(text));
}

/// A shell turns the echo off before it asks, and on again when it ends. After Ctrl-C the
/// interactive shell around may have done that already, and then this one is not allowed to.
fn read_hidden() -> io::Result<String> {
    let script = r#"trap 'stty echo 2>/dev/null' EXIT; trap 'exit 1' INT TERM
stty -echo || exit 1
printf 'Key, or a credential if you have one: ' >&2; IFS= read -r key; echo >&2
printf %s "$key""#;
    let output = Program::new("sh")
        .args(["-c", script])
        .stdin(Stdio::inherit())
        .stderr(Stdio::inherit())
        .output()?;
    return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
}
