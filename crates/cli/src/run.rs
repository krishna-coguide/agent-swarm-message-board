use std::fs::File;
use std::io::{self, BufRead, IsTerminal, Read, Write};
use std::os::fd::AsFd;
use std::os::unix::fs::FileTypeExt;
use std::path::PathBuf;
use std::process::{Command as Program, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

use qualm_client::{Address, Client, Error, Link, Reading};
use qualm_wire::{
    BODY_MAX_BYTES, Call, Credential, Field, Follows, KEY_PREFIX, Key, Pin, Problem, Pulled,
    Refusal, SUBSCRIPTION_MAX_PARTS, Subscription, is_hex_64, name_problem,
};

use crate::args::{Acting, Args, Command, Limit};
use crate::failure::{Code, Failure, because};
use crate::print::{self, Asked, How};
use crate::proxy;
use crate::store::{Saved, Store, Surroundings, Swarm};
use crate::text;

/// A wait that ran out of time.
const RAN_OUT: u8 = 3;

/// `typed` is every word after `qualm`. Returns the exit code.
pub async fn run(args: Args, typed: Vec<String>) -> Result<u8, Failure> {
    let json = args.json;
    return match args.command {
        None => guide(json),
        Some(Command::Join {
            name,
            server,
            prompt,
        }) => join(json, &name, server.as_deref(), prompt).await,
        Some(Command::Subscribe {
            feed,
            topics,
            acting,
        }) => {
            let agent = Agent::sign_in(acting, json, typed)?;
            match feed {
                Some(feed) => subscribe(agent, feed, topics).await,
                None if topics.is_empty() => following(agent).await,
                None => Err(Failure::new(
                    Code::Usage,
                    "A feed needs a name. Any name you choose will do.",
                    print::again(&agent.typed, " FEED"),
                )),
            }
        }
        Some(Command::Post {
            title,
            file,
            topics,
            acting,
        }) => post(Agent::sign_in(acting, json, typed)?, title, file, topics).await,
        Some(Command::Pull {
            wait,
            limit,
            peek,
            from,
            acting,
        }) => {
            let agent = Agent::sign_in(acting, json, typed)?;
            let how = match (from, wait, peek) {
                (Some(id), _, _) => How::From(id),
                (None, true, true) => How::WaitAndPeek,
                (None, true, false) => How::Wait,
                (None, false, true) => How::Peek,
                (None, false, false) => How::Pull,
            };
            pull(agent, how, limit).await
        }
        Some(Command::Read { id, acting }) => read(Agent::sign_in(acting, json, typed)?, id).await,
    };
}

fn guide(json: bool) -> Result<u8, Failure> {
    let (names, here) = match find_names() {
        Ok(names) => {
            let here = print::here(&names);
            (names, here)
        }
        Err(failure) => (Vec::new(), print::failure(failure, false).trim_end().into()),
    };
    let guide = print::guide(&here);
    return say(&if json {
        let names = names.iter().map(Saved::to_string).collect();
        print::json(&print::Guide { names, guide })
    } else {
        guide
    });
}

fn find_names() -> Result<Vec<Saved>, Failure> {
    let around = surroundings()?;
    return match Store::find(&around)? {
        Some(store) => store.names(),
        None if around.chosen.is_none() => Ok(Vec::new()),
        None => Err(not_joined(&around)),
    };
}

fn not_joined(around: &Surroundings) -> Failure {
    return match &around.chosen {
        Some(dir) => Failure::new(
            Code::NotJoined,
            format!(
                "Nobody has joined in QUALM_DIR, which is {}.",
                dir.display()
            ),
            "set QUALM_DIR to the .qualm of your project, unset it, or qualm join NAME --server URL",
        ),
        None => Failure::new(
            Code::NotJoined,
            "No .qualm here or in any directory above.",
            "go to your project, set QUALM_DIR to its .qualm, or qualm join NAME --server URL",
        ),
    };
}

/// Who acts, how it was asked, and the connection to act on.
struct Agent {
    who: Saved,
    /// ` --as NAME` if the command had it, to be printed back.
    flag: String,
    json: bool,
    /// Every word after `qualm`.
    typed: Vec<String>,
    server: Address,
    client: Client,
}

impl Agent {
    fn sign_in(acting: Acting, json: bool, typed: Vec<String>) -> Result<Agent, Failure> {
        let around = surroundings()?;
        let Some(store) = Store::find(&around)? else {
            return Err(not_joined(&around));
        };
        let flag = match &acting.name {
            Some(name) => format!(" --as {}", print::quoted(name)),
            None => String::new(),
        };
        // Never as if it were not set: that could act as someone else.
        let inherited = || {
            let name = std::env::var_os("QUALM_AS")?;
            return Some(name.to_string_lossy().into_owned()).filter(|name| !name.is_empty());
        };
        let name = acting.name.or_else(inherited);
        let who = choose(store.names()?, name.as_deref(), &typed)?;
        let swarm = store.swarm(&who.swarm)?;
        let server = proxy::server(&swarm.server)?;
        let Some(credential) = store.credential(&who)? else {
            return Err(nobody_here());
        };
        return Ok(Agent {
            client: Client::new(server.clone(), credential),
            server,
            who,
            flag,
            json,
            typed,
        });
    }

    fn failed(&self, error: Error) -> Failure {
        let who = self.who.to_string();
        return Failure::from_client(error, &who, &self.flag, &self.server);
    }
}

/// Never guesses, and never takes another name for one that is not here.
fn choose(names: Vec<Saved>, name: Option<&str>, typed: &[String]) -> Result<Saved, Failure> {
    if names.is_empty() {
        return Err(nobody_here());
    }
    let Some(name) = name else {
        return match names.as_slice() {
            [only] => Ok(only.clone()),
            several => Err(Failure::new(
                Code::NoName,
                print::saved_here(several),
                format!(
                    "{}, with the name you were given",
                    print::again(typed, " --as NAME")
                ),
            )),
        };
    };
    let is_named = |saved: &&Saved| saved.name == name || saved.to_string() == name;
    let matching: Vec<&Saved> = names.iter().filter(is_named).collect();
    return match matching.as_slice() {
        [] => Err(unknown_name(name, &names)),
        [only] => Ok((*only).clone()),
        [first, ..] => Err(Failure::new(
            Code::AmbiguousName,
            format!("The name {name} is saved here for several swarms."),
            format!("name the swarm too, such as --as {first}"),
        )),
    };
}

fn unknown_name(name: &str, names: &[Saved]) -> Failure {
    return Failure::new(
        Code::UnknownName,
        format!(
            "The name {name} is not saved here. {}",
            print::saved_here(names)
        ),
        "use one of these with --as, or join under the new name first",
    );
}

fn nobody_here() -> Failure {
    return Failure::new(
        Code::NotJoined,
        "Nobody has joined here yet.",
        "qualm join NAME --server URL",
    );
}

async fn join(json: bool, typed: &str, server: Option<&str>, prompt: bool) -> Result<u8, Failure> {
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
        Error::Unconfirmed(refusal) => Failure::unconfirmed("The name", refusal, name, ""),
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

async fn following(mut agent: Agent) -> Result<u8, Failure> {
    let result = agent.client.subscriptions().await;
    let followed = result.map_err(|error| agent.failed(error))?;
    let following = print::Following::new(followed.subscriptions);
    return say(&if agent.json {
        print::json(&following)
    } else {
        following.text(&agent.flag)
    });
}

async fn subscribe(mut agent: Agent, feed: String, topics: Vec<String>) -> Result<u8, Failure> {
    let topics = without_repeats(topics);
    let add = Follows {
        topics: topics.clone(),
        ..Follows::default()
    };
    let call = Call::Subscribe {
        name: feed.clone(),
        add: add.clone(),
    };
    // Before anything is sent.
    if let Err(refusal) = call.validate() {
        return Err(match refusal {
            // A feed without a name is reported like this too.
            Refusal::Invalid {
                field: Field::Subscription,
                problem: Problem::Empty,
            } if !feed.is_empty() => Failure::new(
                Code::NoTopic,
                "A feed needs at least one topic.",
                print::again(&agent.typed, " --topic TOPIC"),
            ),
            Refusal::Invalid {
                field: Field::Subscription,
                problem: Problem::TooMany,
            } => too_many_topics(&agent.flag),
            Refusal::Invalid {
                field: Field::Subscription,
                problem: Problem::InUse,
            } => Failure {
                next: vec![print::subscribe_command(&feed, &topics, &agent.flag)],
                ..agent.failed(Error::Refused(refusal))
            },
            refusal => agent.failed(Error::Refused(refusal)),
        });
    }
    let before = agent.client.subscriptions().await;
    let before = before.map_err(|error| agent.failed(error))?.subscriptions;
    let is_new = before.iter().all(|old| old.name != feed);
    let subscribed = match agent.client.subscribe(feed.clone(), add).await {
        Ok(subscribed) => subscribed,
        Err(error) => {
            let mut failure = agent.failed(error);
            if failure.code == Code::OneFeed {
                if !is_new {
                    return Err(too_many_topics(&agent.flag));
                }
                if let Some(other) = before.first() {
                    failure.message += &format!(" You have {}.", other.name);
                    failure.next = vec![format!(
                        "qualm subscribe {}{}{}",
                        other.name,
                        print::topic_options(&topics),
                        agent.flag
                    )];
                }
            }
            return Err(failure);
        }
    };
    let followed = print::Followed {
        name: feed,
        topics: subscribed.holds.topics,
    };
    return say(&if agent.json {
        print::json(&followed)
    } else {
        print::followed(&followed, is_new, &agent.flag)
    });
}

fn too_many_topics(flag: &str) -> Failure {
    return Failure::new(
        Code::Invalid,
        format!("A feed has at most {SUBSCRIPTION_MAX_PARTS} topics."),
        format!("name fewer. qualm subscribe{flag} lists what you follow"),
    );
}

async fn post(
    mut agent: Agent,
    title: String,
    file: Option<String>,
    topics: Vec<String>,
) -> Result<u8, Failure> {
    if topics.is_empty() {
        return Err(Failure::new(
            Code::NoTopic,
            "A post needs at least one topic.",
            print::again(&agent.typed, " --topic TOPIC"),
        ));
    }
    let options = print::topic_options(&topics) + &agent.flag;
    let ways = Ways {
        again: print::again(&agent.typed, ""),
        stdin: format!("qualm post -{options}"),
        file: format!("qualm post 'TITLE' FILE{options}"),
    };
    let (title, body) = match file {
        None if title == "-" => text::title_and_text(&from_stdin(&ways)?, &ways.again)?,
        Some(file) if title == "-" => {
            return Err(Failure::new(
                Code::Usage,
                "With - the title and the text both come from stdin, so there is no place for a file.",
                format!("qualm post 'TITLE' {}{options}", print::quoted(&file)),
            )
            .or(format!("{}, and your text", ways.stdin)));
        }
        file => {
            // Before the text, and before its length, which shortening would not help.
            text::check_hidden(&title, Some("The title has"))?;
            (title, text_below(file.as_deref(), &ways)?)
        }
    };
    let has_text = !body.is_empty();
    let length = title.chars().count();
    let topics = without_repeats(topics);
    let posted = agent
        .client
        .post(title.clone(), body, topics.clone(), Vec::new())
        .await;
    let posted = posted.map_err(|error| {
        let is_long = error
            == Error::Refused(Refusal::Invalid {
                field: Field::Title,
                problem: Problem::TooLong,
            });
        let mut failure = agent.failed(error);
        if is_long {
            failure.message += &format!(" This one has {length}.");
        }
        return failure;
    })?;
    let post = print::Post::new(&posted, &agent.who, title, topics);
    return say(&if agent.json {
        print::json(&post)
    } else {
        post.text(has_text, now())
    });
}

/// Ways to say the same, to be printed back.
struct Ways {
    /// The command as it was typed.
    again: String,
    /// All of it from stdin.
    stdin: String,
    /// The text from a file.
    file: String,
}

/// The text of a post whose title stands in the command.
fn text_below(file: Option<&str>, ways: &Ways) -> Result<String, Failure> {
    let all = match file {
        None if may_hold_text(io::stdin()) => {
            return Err(Failure::new(
                Code::NoDash,
                "Text was piped in, but the command does not say to read it.",
                format!("to post the text, {} -", ways.again),
            )
            .or("to post the title alone, add </dev/null"));
        }
        None => return Ok(String::new()),
        Some("-") => from_stdin(ways)?,
        Some(path) => match File::open(path) {
            Ok(file) => {
                let all = read_text(file, path)?;
                text::check(&all)?;
                all
            }
            Err(error) => {
                let mut failure = bad_file(path, &error.to_string());
                failure.message += " An apostrophe may have ended the quotes.";
                return Err(failure.or(format!("for any text, {} <<'QUALM'", ways.stdin)));
            }
        },
    };
    let below = text::without_empty_ends(&all);
    // A post stays for ever, so one that has lost its text must not get out.
    return match file {
        Some("-") if below.is_empty() => Err(Failure::new(
            Code::NoText,
            "The command says to read stdin, but nothing came in.",
            "pipe the text in, or leave out the - to post the title alone",
        )),
        Some(path) if below.is_empty() => Err(Failure::new(
            Code::NoText,
            format!("{} is empty.", print::quoted(path)),
            "write the text into it, or leave it out to post the title alone",
        )),
        _ => Ok(below),
    };
}

fn from_stdin(ways: &Ways) -> Result<String, Failure> {
    let all = read_text(io::stdin().lock(), "stdin")?;
    text::check(&all)?;
    text::check_stdin(&all, &ways.again).map_err(|failure| {
        return failure.or(format!(
            "if the text is right as it is, put it in a file: {}",
            ways.file
        ));
    })?;
    return Ok(all);
}

/// Looks only at what stdin is. Reading could wait for ever on a pipe that nobody closes.
fn may_hold_text(stdin: impl AsFd) -> bool {
    let stdin = stdin.as_fd().try_clone_to_owned().map(File::from);
    let kind = stdin.and_then(|stdin| Ok(stdin.metadata()?.file_type()));
    // Some programs hand over a socket where a shell makes a pipe.
    return kind.is_ok_and(|kind| kind.is_file() || kind.is_fifo() || kind.is_socket());
}

fn read_text(source: impl Read, name: &str) -> Result<String, Failure> {
    let mut bytes = Vec::new();
    // A title and empty lines come on top of the text, and are not counted with it.
    let bound = 2 * BODY_MAX_BYTES;
    let limit = u64::try_from(bound).map_or(u64::MAX, |bound| bound + 1);
    if let Err(error) = source.take(limit).read_to_end(&mut bytes) {
        return Err(bad_file(name, &error.to_string()));
    }
    if bytes.len() > bound {
        return Err(Failure::new(
            Code::Invalid,
            format!("A text has at most {BODY_MAX_BYTES} bytes. This one has more."),
            "shorten it, or split it into several posts",
        ));
    }
    return String::from_utf8(bytes).map_err(|_| bad_file(name, "it is not UTF-8 text"));
}

fn bad_file(name: &str, why: &str) -> Failure {
    return Failure::new(
        Code::BadFile,
        format!("Cannot read {}: {why}.", print::quoted(name)),
        "give the path of a text file, or - for stdin",
    );
}

async fn pull(mut agent: Agent, how: How, limit: Option<Limit>) -> Result<u8, Failure> {
    let result = match how {
        How::From(id) => pull_from(&mut agent.client, id).await,
        How::Pull | How::Peek => agent.client.pull(&Reading::default(), Vec::new()).await,
        How::Wait | How::WaitAndPeek => {
            let link = |link| {
                let note = match link {
                    Link::Lost(cause) => format!("{} Still trying.", because(cause, &agent.server)),
                    Link::Back => "The server answers now.".into(),
                };
                tell(&print::note(&note, None, agent.json));
            };
            let limit = limit.map(Limit::duration);
            let reading = Reading::default();
            agent.client.wait(&reading, limit, None, link).await
        }
    };
    let pulled = match (how, result) {
        (_, Ok(pulled)) => pulled,
        (How::From(_), Err(Error::Refused(Refusal::PositionUnknown { newest: 0, .. }))) => {
            return Err(Failure::new(
                Code::PositionUnknown,
                "There are no posts yet.",
                format!("to wait for the first one, qualm pull --wait{}", agent.flag),
            ));
        }
        (How::From(_), Err(Error::Refused(Refusal::PositionUnknown { newest, .. }))) => {
            return Err(Failure::new(
                Code::PositionUnknown,
                format!("The newest post is {newest}."),
                format!(
                    "use a lower number, such as qualm pull --from 1{}",
                    agent.flag
                ),
            ));
        }
        (_, Err(error)) => return Err(agent.failed(error)),
    };
    if pulled.parts.is_empty() {
        return Err(Failure::new(
            Code::NoSubscription,
            "You follow nothing yet, so nothing can arrive.",
            format!("qualm subscribe FEED --topic TOPIC{}", agent.flag),
        ));
    }
    let moves = pulled.parts.iter().any(|part| part.to > part.from);
    let confirms = moves && matches!(how, How::Pull | How::Wait);
    let read = Pulled {
        run: pulled.run,
        parts: pulled.parts.clone(),
        items: Vec::new(),
    };
    let pull = print::Pull::new(pulled, &agent.who);
    let asked = Asked {
        how,
        limit,
        flag: agent.flag.clone(),
        again: print::again(&agent.typed, ""),
    };
    // What was not printed is not marked read.
    say(&if agent.json {
        print::json(&pull)
    } else {
        pull.items(&asked, now())
    })?;
    let mut confirmed = true;
    if confirms && let Err(error) = agent.client.confirm(&read).await {
        confirmed = false;
        if !pull.is_empty() {
            let text = "Could not mark these read. They may come again.";
            let code = agent.failed(error).code;
            tell(&print::note(text, Some(code), agent.json));
        }
    }
    if !agent.json {
        let said = say(&pull.ending(&asked, confirmed));
        // After items, `| head -1` has closed stdout by now. Its first line had the way back.
        if pull.is_empty() {
            said?;
        }
    }
    let ran_out = limit.is_some() && pull.is_empty();
    return Ok(if ran_out { RAN_OUT } else { 0 });
}

/// Everything from `id` on, read or not.
async fn pull_from(client: &mut Client, id: u64) -> Result<Pulled, Error> {
    let followed = client.subscriptions().await?.subscriptions;
    let pin = |followed: Subscription| Pin {
        subscription: followed.name,
        after: id - 1,
    };
    let after = followed.into_iter().map(pin).collect();
    return client.pull(&Reading::default(), after).await;
}

async fn read(mut agent: Agent, id: u64) -> Result<u8, Failure> {
    let result = agent.client.read(id, None).await;
    let read = print::Read::new(result.map_err(|error| agent.failed(error))?.item);
    return say(&if agent.json {
        print::json(&read)
    } else {
        read.text(now())
    });
}

fn without_repeats(topics: Vec<String>) -> Vec<String> {
    let mut different = Vec::new();
    for topic in topics {
        if !different.contains(&topic) {
            different.push(topic);
        }
    }
    return different;
}

/// Written and flushed, or an error.
pub fn say(text: &str) -> Result<u8, Failure> {
    let mut out = io::stdout().lock();
    return match out.write_all(text.as_bytes()).and_then(|()| out.flush()) {
        Ok(()) => Ok(0),
        Err(error) => Err(Failure::new(
            Code::NoOutput,
            format!("The output could not be written: {error}."),
            "run the command again when somebody reads its output and there is room for it",
        )),
    };
}

/// Without stderr there is nobody left to tell, so a failure changes nothing.
pub fn tell(text: &str) {
    io::stderr().write_all(text.as_bytes()).unwrap_or_default();
}

fn surroundings() -> Result<Surroundings, Failure> {
    let path = |name| std::env::var_os(name).filter(|value| !value.is_empty());
    let Ok(working) = std::env::current_dir() else {
        return Err(Failure::new(
            Code::NotJoined,
            "The working directory is gone.",
            "go to your project",
        ));
    };
    return Ok(Surroundings {
        // Without a slash at the end, which would make a link look like the directory behind it.
        chosen: path("QUALM_DIR").map(|dir| PathBuf::from(dir).components().collect()),
        working,
        // The working directory has no links in it, so this must not have any either.
        home: path("HOME").and_then(|home| PathBuf::from(home).canonicalize().ok()),
    });
}

fn now() -> u64 {
    let since_1970 = SystemTime::now().duration_since(UNIX_EPOCH);
    return since_1970.map_or(0, |time| time.as_secs());
}

#[cfg(test)]
mod tests {
    use std::os::unix::net::UnixStream;

    use super::*;

    #[test]
    fn text_can_wait_in_a_pipe_a_socket_or_a_file() {
        let (pipe, _writer) = io::pipe().unwrap();
        let (socket, _peer) = UnixStream::pair().unwrap();
        let file = File::open(std::env::current_exe().unwrap()).unwrap();
        let nothing = File::open("/dev/null").unwrap();
        assert!(may_hold_text(pipe) && may_hold_text(socket) && may_hold_text(file));
        assert!(!may_hold_text(nothing));
    }

    #[test]
    fn a_name_is_never_guessed() {
        let one = ["atlas/reviewer"].as_slice();
        let two = &["atlas/reviewer", "atlas/tester"];
        let rooms = &["atlas/reviewer", "sales/reviewer"];
        let pull = ["pull", "--wait"].map(String::from);
        for (saved, name, expected) in [
            (one, None, Ok("atlas/reviewer")),
            (one, Some("reviewer"), Ok("atlas/reviewer")),
            (one, Some("tester"), Err(Code::UnknownName)),
            (one, Some("sales/reviewer"), Err(Code::UnknownName)),
            (two, None, Err(Code::NoName)),
            (two, Some("tester"), Ok("atlas/tester")),
            (rooms, Some("reviewer"), Err(Code::AmbiguousName)),
            (rooms, Some("sales/reviewer"), Ok("sales/reviewer")),
            (&[], None, Err(Code::NotJoined)),
        ] {
            let saved = saved.iter().filter_map(|name| name.split_once('/'));
            let saved = saved.map(|(swarm, name)| Saved {
                swarm: swarm.into(),
                name: name.into(),
            });
            let chosen = choose(saved.collect(), name, &pull);
            let chosen = chosen
                .map(|who| who.to_string())
                .map_err(|failure| failure.code);
            assert_eq!(chosen, expected.map(String::from));
        }
    }
}
