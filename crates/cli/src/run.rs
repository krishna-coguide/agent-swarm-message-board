// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::BTreeSet;
use std::fs::File;
use std::io::{self, IsTerminal, Read, Write};
use std::os::fd::AsFd;
use std::os::unix::fs::FileTypeExt;
use std::path::{Path, PathBuf};
use std::slice::from_ref;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use qualm_client::{Address, Client, Error, Link, Reading};
use qualm_wire::{
    Credential, Field, Follows, INBOX, NearTopic, Part, Problem, Pulled, Refusal, Remove, Source,
    Subscription, Subscriptions, TITLE_MAX_CHARS, Vote,
};
use tokio::task::{JoinSet, LocalSet};

use crate::args::{Acting, Args, Command, Kept, Limit, More, Readers};
use crate::attach;
use crate::failure::{Code, Failure, because, reached};
use crate::help;
use crate::join;
use crate::print::follow::{
    Followed, Following, Remaining, Removed, USUAL_FEED, still_heard, wait_ends_with,
};
use crate::print::look::{AllTopics, Discussed, Looking, NameStatus, Names, Screen, Status};
use crate::print::paint::Paint;
use crate::print::pull::{Asked, How, OUTPUT_MAX_CHARS, Pull, room};
use crate::print::skip::Skipped;
use crate::print::{self, Away, ONLY_INBOX, OfOne, Several, Voted};
use crate::proxy;
use crate::store::{Saved, Store, Surroundings};
use crate::text::{self, Said};

mod file;

/// A wait that ran out of time.
const RAN_OUT: u8 = 3;
/// How long a wait is advised to gather. The advice says it in words too.
const GATHER: Duration = Duration::from_secs(5 * 60);
/// The smallest room for items is about a quarter of what may be printed.
const NAMES_AT_ONCE: usize = 4;

/// `typed` is every word after `qualm`. Returns the exit code.
pub async fn run(args: Args, typed: Vec<String>) -> Result<u8, Failure> {
    let json = args.json;
    return match args.command {
        None => guide(json),
        Some(Command::Help { about }) => {
            let help = help::text(about.as_deref())?;
            say(&if json {
                print::json(&print::Help { help })
            } else {
                help
            })
        }
        Some(Command::Join {
            name,
            server,
            prompt,
        }) => join::join(json, &name, server.as_deref(), prompt).await,
        Some(Command::Subscribe {
            feed,
            topics,
            authors,
            posts,
            everything,
            remove,
            acting,
        }) => {
            let parts = Follows {
                topics,
                authors,
                posts,
                everything,
            };
            subscribe(Agent::sign_in(acting, json, typed)?, feed, parts, remove).await
        }
        Some(Command::Post {
            title,
            file,
            topics,
            new_topics,
            attached,
            acting,
        }) => {
            let agent = Agent::sign_in(acting, json, typed)?;
            post(agent, title, file, topics, new_topics, &attached).await
        }
        Some(Command::Comment {
            to,
            words,
            file,
            attached,
            acting,
        }) => {
            let agent = Agent::sign_in(acting, json, typed)?;
            comment(agent, to, words, file, &attached).await
        }
        Some(Command::Vote {
            id,
            vote: side,
            acting,
        }) => vote(Agent::sign_in(acting, json, typed)?, id, side).await,
        Some(Command::File {
            id,
            number,
            out,
            take_back,
            acting,
        }) => {
            let agent = Agent::sign_in(acting, json, typed)?;
            if take_back {
                return file::take_back(agent, id, number).await;
            }
            file::fetch(agent, id, number, out).await
        }
        Some(Command::Pull {
            feeds,
            wait,
            limit,
            collect,
            skip: is_skip,
            peek,
            again,
            from,
            readers,
        }) => {
            if is_skip {
                return skip(Agent::sign_in_one(readers, "--skip", json, typed)?, feeds).await;
            }
            if let Some(kept) = again {
                let agent = Agent::sign_in_one(readers, "--again", json, typed)?;
                return show_again(agent, kept).await;
            }
            if let Some(id) = from {
                let agent = Agent::sign_in_one(readers, "--from", json, typed)?;
                return look_back(agent, id, feeds).await;
            }
            let how = match (wait, peek) {
                (true, true) => How::WaitAndPeek,
                (true, false) => How::Wait,
                (false, true) => How::Peek,
                (false, false) => How::Pull,
            };
            let pulling = Pulling {
                how,
                limit,
                collect,
                feeds,
            };
            pull(readers, json, typed, pulling).await
        }
        Some(Command::Read { id, acting }) => read(Agent::sign_in(acting, json, typed)?, id).await,
        Some(Command::Feed {
            feed: source,
            topic,
            author,
            newest,
            more,
            readers,
        }) => {
            let agents = match more {
                Some(_) => vec![Agent::sign_in_one(readers, "--more", json, typed)?],
                None => Agent::sign_in_all(&readers, json, &typed)?,
            };
            let share = OUTPUT_MAX_CHARS / agents.len();
            let asked = |agent: &Agent| Looking {
                share,
                paint: agent.paint,
                words: None,
                topic: topic.clone(),
                author: author.clone(),
                feed: source.clone(),
                is_newest_first: newest,
                is_start: more.is_none(),
                flag: agent.flag.clone(),
            };
            let agents = agents.into_iter().map(|agent| {
                let asked = asked(&agent);
                return (agent, asked);
            });
            let mut agents: Vec<(Agent, Looking)> = agents.collect();
            if agents.len() == 1 {
                let (agent, asked) = agents.remove(0);
                return feed(agent, asked, more).await;
            }
            feed_all(agents, json).await
        }
        Some(Command::Search {
            words,
            topic,
            more,
            acting,
        }) => {
            // The server splits them at the same places.
            let words = words.join(" ");
            let words: Vec<&str> = words.split_whitespace().collect();
            let agent = Agent::sign_in(acting, json, typed)?;
            let asked = Looking {
                share: OUTPUT_MAX_CHARS,
                paint: agent.paint,
                words: Some(words.join(" ")),
                topic,
                author: None,
                feed: None,
                is_newest_first: true,
                is_start: more.is_none(),
                flag: agent.flag.clone(),
            };
            feed(agent, asked, more).await
        }
        Some(Command::Topics { acting }) => topics(Agent::sign_in(acting, json, typed)?).await,
        Some(Command::Credential {
            replace: false,
            acting,
        }) => credential(acting, json, &typed),
        Some(Command::Credential {
            replace: true,
            acting,
        }) => replace_credential(Agent::sign_in(acting, json, typed)?).await,
        Some(Command::Names { start, acting }) => {
            names(Agent::sign_in(acting, json, typed)?, start).await
        }
        Some(Command::Status { acting }) => status(acting, json, typed).await,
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
        paint(&io::stdout()).over_guide(&guide)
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
    paint: Paint,
    /// Every word after `qualm`.
    typed: Vec<String>,
    /// Other names of this swarm are saved here. The key is saved for all of them.
    has_company: bool,
    server: Address,
    client: Client,
    /// What `client` signs in with.
    credential: Credential,
    store: Store,
}

impl Agent {
    fn sign_in(acting: Acting, json: bool, typed: Vec<String>) -> Result<Agent, Failure> {
        let store = saved()?;
        let (name, flag) = asked_name(acting)?;
        let who = choose(store.names()?, name.as_deref(), &typed)?;
        return Agent::open(&store, who, flag, json, typed);
    }

    /// For what one swarm's numbers, or its way back, belong to.
    fn sign_in_one(
        readers: Readers,
        option: &str,
        json: bool,
        typed: Vec<String>,
    ) -> Result<Agent, Failure> {
        let mut names = readers.names;
        let name = names.pop();
        if !names.is_empty() {
            return Err(Failure::new(
                Code::Usage,
                format!("{option} is for one name at a time."),
                "run it once for each name, with one --as",
            ));
        }
        return Agent::sign_in(Acting { name }, json, typed);
    }

    /// One for each name.
    fn sign_in_all(readers: &Readers, json: bool, typed: &[String]) -> Result<Vec<Agent>, Failure> {
        let store = saved()?;
        let saved = store.names()?;
        if let [] | [_] = readers.names.as_slice() {
            let name = readers.names.first().cloned();
            let agent = Agent::sign_in(Acting { name }, json, typed.to_vec());
            return match agent {
                Ok(agent) => Ok(vec![agent]),
                Err(failure) if failure.code == Code::NoName => {
                    Err(with_all_names(failure, &saved, typed))
                }
                Err(failure) => Err(failure),
            };
        }
        let mut agents: Vec<Agent> = Vec::new();
        for name in &readers.names {
            let who = choose(saved.clone(), Some(name), typed)?;
            if agents.iter().all(|agent| agent.who != who) {
                let flag = format!(" --as {}", print::quoted(name));
                agents.push(Agent::open(&store, who, flag, json, typed.to_vec())?);
            }
        }
        if agents.len() > NAMES_AT_ONCE {
            return Err(Failure::new(
                Code::Usage,
                format!("At most {NAMES_AT_ONCE} names can be read at once."),
                "run one command for some of them and another for the rest",
            ));
        }
        return Ok(agents);
    }

    fn open(
        store: &Store,
        who: Saved,
        flag: String,
        json: bool,
        typed: Vec<String>,
    ) -> Result<Agent, Failure> {
        let swarm = store.swarm(&who.swarm)?;
        let server = proxy::server(&swarm.server)?;
        let Some(credential) = store.credential(&who)? else {
            return Err(nobody_here());
        };
        let mut names = store.names()?.into_iter();
        return Ok(Agent {
            client: Client::new(server.clone(), Credential(credential.0.clone())),
            credential,
            store: store.clone(),
            has_company: names.any(|one| one.swarm == who.swarm && one != who),
            server,
            who,
            flag,
            json,
            paint: if json {
                Paint::None
            } else {
                paint(&io::stdout())
            },
            typed,
        });
    }

    fn failed(&self, error: Error) -> Failure {
        let who = self.who.to_string();
        if error == Error::Refused(Refusal::BadCredential)
            && let Some(failure) = self.store.replaced(&self.who, &self.credential, &self.flag)
        {
            return failure;
        }
        let mut failure = Failure::from_client(error, &who, &self.flag, &self.server);
        if failure.code == Code::KeyChanged && self.has_company {
            failure.next = vec![
                format!("qualm join {who}, in case another name here has brought the new key"),
                "ask for the present key, set QUALM_KEY to it, then the same".into(),
            ];
        }
        return failure;
    }

    /// For a post or a comment. `look` shows whether it is there.
    fn not_said(&self, what: &str, error: Error, has_files: bool, look: String) -> Failure {
        let Error::Unconfirmed(refusal) = error else {
            // The line can break after some files have gone up.
            let is_cut = has_files && matches!(error, Error::Unreachable(_));
            // It keeps more room free on its disk than posts need.
            let is_full = has_files && error == Error::Refused(Refusal::CannotStore);
            let mut failure = self.failed(error);
            if is_cut {
                failure.message += " This command posted nothing.";
            }
            if is_full {
                failure.message = "The server cannot store files now. Nothing was posted.".into();
                failure = failure.or("run it without --attach");
            }
            return failure;
        };
        let who = self.who.to_string();
        // A log that has grown is another file, and so another post.
        let files = if has_files {
            ", with the same files"
        } else {
            ""
        };
        let again = format!(
            "within ten minutes run the same command again, word for word{files}; it cannot post twice"
        );
        return Failure::unconfirmed(what, refusal, &who, &self.flag, &again)
            .or(format!("later, look first whether it is there: {look}"));
    }
}

fn saved() -> Result<Store, Failure> {
    let around = surroundings()?;
    return Store::find(&around)?.ok_or_else(|| not_joined(&around));
}

/// The name to act as, if one was given, and the option to print back.
fn asked_name(acting: Acting) -> Result<(Option<String>, String), Failure> {
    if let Some(name) = acting.name {
        let flag = format!(" --as {}", print::quoted(&name));
        return Ok((Some(name), flag));
    }
    // Never as if it were not set: that could act as someone else.
    let name = std::env::var_os("QUALM_AS").map(|name| name.to_string_lossy().into_owned());
    let name = name.filter(|name| !name.is_empty());
    if name.as_deref().is_some_and(text::is_secret) {
        return Err(Failure::new(
            Code::Usage,
            "QUALM_AS holds a secret, not a name.",
            "set it to a name that is saved here, or unset it",
        ));
    }
    return Ok((name, String::new()));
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

/// Also offers to read as all of them. Not if two are in one swarm: those are different agents, and
/// one would mark the other's inbox read.
fn with_all_names(failure: Failure, saved: &[Saved], typed: &[String]) -> Failure {
    let swarms: BTreeSet<&String> = saved.iter().map(|who| &who.swarm).collect();
    if swarms.len() < saved.len() || saved.len() > NAMES_AT_ONCE {
        return failure;
    }
    let options: String = saved.iter().map(|who| format!(" --as {who}")).collect();
    let all = if saved.len() == 2 { "both" } else { "all" };
    return failure.or(format!("for {all}, {}", print::again(typed, &options)));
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

async fn subscribe(
    mut agent: Agent,
    feed: Option<String>,
    parts: Follows,
    remove: bool,
) -> Result<u8, Failure> {
    let flag = &agent.flag;
    let is_empty = parts == Follows::default();
    if feed.as_deref() == Some(INBOX) {
        let remove = if remove { " --remove" } else { "" };
        let next = match is_empty {
            true => format!("to read only that, qualm pull inbox{flag}"),
            false => format!("qualm subscribe{}{remove}{flag}", print::options(&parts)),
        };
        return Err(Failure::new(
            Code::Invalid,
            "The feed name inbox is kept for what is sent to you.",
            next,
        ));
    }
    return match (feed, is_empty, remove) {
        (None, true, false) => following(agent).await,
        (None, true, true) => {
            let following = look_up(&mut agent).await?;
            Err(Failure {
                code: Code::Usage,
                message: format!("Say what to take away.\n{}", following.list().trim_end()),
                next: following.ways_to_remove(&agent.flag),
            })
        }
        (Some(name), true, false) => Err(Failure::new(
            Code::NoTopic,
            "A feed needs something to follow.",
            format!("qualm subscribe --topic {}{flag}", print::quoted(&name)),
        )),
        (Some(name), true, true) => remove_feed(agent, name).await,
        (name, false, true) => take_away(agent, name.unwrap_or(USUAL_FEED.into()), parts).await,
        (name, false, false) => add(agent, name.unwrap_or(USUAL_FEED.into()), parts).await,
    };
}

async fn following(mut agent: Agent) -> Result<u8, Failure> {
    let following = look_up(&mut agent).await?;
    return say(&if agent.json {
        print::json(&following)
    } else {
        following.text()
    });
}

async fn look_up(agent: &mut Agent) -> Result<Following, Failure> {
    let result = agent.client.subscriptions().await;
    let all = result.map_err(|error| agent.failed(error))?;
    return Ok(Following::new(all.subscriptions, &agent.who, &agent.flag));
}

async fn add(mut agent: Agent, name: String, parts: Follows) -> Result<u8, Failure> {
    let result = agent.client.subscribe(name.clone(), parts.clone()).await;
    let subscribed = result.map_err(|error| match error {
        Error::Refused(Refusal::NotFound) => no_such_post(&parts.posts, &agent.flag),
        error => agent.failed(error),
    })?;
    let followed = Followed::new(name, subscribed, &agent.who, &agent.flag);
    return say(&if agent.json {
        print::json(&followed)
    } else {
        // It is saved. Without this answer one sentence is missing, and that is no failure.
        let after = agent.client.subscriptions().await.ok();
        followed.text(&parts, after.as_ref(), &agent.flag, now())
    });
}

fn no_such_post(posts: &[u64], flag: &str) -> Failure {
    let (message, next) = match posts {
        [id] => (
            format!("There is no post {id}. Nothing was changed."),
            format!(
                "if {id} is a comment, qualm read {id}{flag} shows the post it is on; follow that one"
            ),
        ),
        several => {
            let several: Vec<String> = several.iter().map(u64::to_string).collect();
            (
                format!(
                    "At least one of these is no post: {}. Nothing was changed.",
                    several.join(", ")
                ),
                format!(
                    "if one is a comment, qualm read ID{flag} shows the post it is on; follow that one"
                ),
            )
        }
    };
    return Failure::new(Code::NotFound, message, next);
}

async fn take_away(mut agent: Agent, name: String, parts: Follows) -> Result<u8, Failure> {
    let heard = still_heard(&parts.posts);
    let result = agent
        .client
        .unsubscribe(name.clone(), Remove::Parts(parts))
        .await;
    let holds = result.map_err(|error| match error {
        // An empty name is reported like this too.
        Error::Refused(Refusal::Invalid {
            field: Field::Subscription,
            problem: Problem::Empty,
        }) if !name.is_empty() => Failure::new(
            Code::Invalid,
            format!("{name} would follow nothing. To follow something else, add it first."),
            format!(
                "qualm subscribe {} --remove{}",
                print::quoted(&name),
                agent.flag
            ),
        ),
        error => agent.failed(error),
    })?;
    let is_there = holds.is_some();
    let remaining = Remaining::new(name.clone(), holds.unwrap_or_default(), &agent.who);
    if agent.json {
        if let Some(heard) = heard {
            tell(&print::note(&heard, None, true));
        }
        return say(&print::json(&remaining));
    }
    let mut text = match is_there {
        true => remaining.text(),
        false => no_feed(&name),
    };
    if let Some(heard) = heard {
        text += &format!("{heard}\n");
    }
    return say(&text);
}

/// Its position goes with the feed, so the way back is printed before anything is sent.
async fn remove_feed(mut agent: Agent, name: String) -> Result<u8, Failure> {
    let result = agent.client.subscriptions().await;
    let all = result.map_err(|error| agent.failed(error))?;
    let Some(feed) = all.subscriptions.into_iter().find(|feed| feed.name == name) else {
        return say(&if agent.json {
            print::json(&Remaining::new(name, Follows::default(), &agent.who))
        } else {
            no_feed(&name)
        });
    };
    let heard = still_heard(&feed.follows.posts);
    let removed = Removed::new(feed, all.newest, &agent.who, &agent.flag);
    if agent.json {
        // An answer on stdout would say that it is done.
        tell(&print::note(removed.text().trim_end(), None, true));
    } else {
        say(&removed.text())?;
    }
    let result = agent.client.unsubscribe(name.clone(), Remove::Whole).await;
    result.map_err(|error| agent.failed(error))?;
    if agent.json {
        if let Some(heard) = heard {
            tell(&print::note(&heard, None, true));
        }
        return say(&print::json(&removed));
    }
    let mut text = format!("Removed {name} as {}.\n", agent.who);
    if let Some(heard) = heard {
        text += &format!("{heard}\n");
    }
    return say(&text);
}

fn no_feed(name: &str) -> String {
    if name == USUAL_FEED {
        return "You follow nothing in the feed following. Nothing was changed.\n".into();
    }
    return format!(
        "You have no feed {}. Nothing was changed.\n",
        print::quoted(name)
    );
}

async fn post(
    mut agent: Agent,
    title: String,
    file: Option<String>,
    topics: Vec<String>,
    new_topics: Vec<String>,
    attached: &[String],
) -> Result<u8, Failure> {
    let Some(first) = topics.first().or(new_topics.first()) else {
        return Err(Failure::new(
            Code::NoTopic,
            "A post needs at least one topic.",
            print::again(&agent.typed, " --topic TOPIC"),
        ));
    };
    // Best first, a post without votes can stand far down.
    let look = format!(
        "qualm feed --topic {} --newest{}",
        print::quoted(first),
        agent.flag
    );
    let parts = Follows {
        topics: topics.clone(),
        ..Follows::default()
    };
    let mut options = print::options(&parts);
    for topic in &new_topics {
        options += &format!(" --new-topic {}", print::quoted(topic));
    }
    options += &attach::options(attached);
    options += &agent.flag;
    let ways = Ways {
        said: Said::Post,
        again: print::again(&agent.typed, ""),
        stdin: format!("qualm post -{options}"),
        file: format!("qualm post 'TITLE' FILE{options}"),
    };
    let is_piped = title == "-" || file.as_deref() == Some("-");
    let (title, body) = first_and_rest(title, file, &ways)?;
    let length = title.chars().count();
    let all_topics = without_repeats([&topics[..], &new_topics].concat());
    let files = attach::read_all(attached)?;
    let posted = attach::post_with(&mut agent.client, &files, async |client, files| {
        let (topics, new_topics) = (topics.clone(), new_topics.clone());
        return client
            .post(title.clone(), body.clone(), topics, new_topics, files)
            .await;
    });
    let posted = posted.await.map_err(|error| {
        if let Error::Refused(Refusal::NearTopic { topic, near }) = &error {
            return near_topic(&agent.typed, topic, near, is_piped);
        }
        let is_long = error
            == Error::Refused(Refusal::Invalid {
                field: Field::Title,
                problem: Problem::TooLong,
            });
        let mut failure = agent.not_said("The post", error, !files.is_empty(), look);
        if is_long {
            failure.message += &format!(" This one has {length}.");
        }
        return failure;
    })?;
    let not_shown = attach::not_shown(&files, posted.item, &agent.flag);
    let post = print::Post::new(
        posted,
        &agent.who,
        title,
        all_topics,
        files.len(),
        &agent.flag,
    );
    say(&if agent.json {
        print::json(&post)
    } else {
        post.text(now())
    })?;
    if let Some(note) = not_shown {
        tell(&print::note(&note, None, agent.json));
    }
    return Ok(0);
}

/// Both ways are equal, because the topic that exists can be the typo.
fn near_topic(typed: &[String], topic: &str, near: &NearTopic, is_piped: bool) -> Failure {
    let text = if is_piped {
        ", and your text again"
    } else {
        ""
    };
    let way = |option, name| {
        let command = print::again_with(typed, topic, option, name);
        return format!("{command}{text}");
    };
    return Failure::new(
        Code::NearTopic,
        format!(
            "No topic {topic} yet, but {}. Nothing was posted.",
            print::follow::exists(near, now())
        ),
        way("--topic", &near.name),
    )
    .or(way("--new-topic", topic));
}

async fn comment(
    mut agent: Agent,
    to: u64,
    words: Option<String>,
    file: Option<String>,
    attached: &[String],
) -> Result<u8, Failure> {
    let flag = agent.flag.clone();
    let options = attach::options(attached) + &flag;
    if file.is_none()
        && let Some(words) = &words
        && Path::new(words).is_file()
    {
        let words = print::quoted(words);
        return Err(Failure::new(
            Code::WordsAreAFile,
            format!("{words} is a file here. A comment starts with words."),
            format!("qualm comment {to} 'WORDS' {words}{options}"),
        )
        .or(format!("qualm comment {to} --attach {words}{options}")));
    }
    let ways = Ways {
        said: Said::Comment,
        again: print::again(&agent.typed, ""),
        stdin: format!("qualm comment {to} -{options}"),
        file: format!("qualm comment {to} 'WORDS' FILE{options}"),
    };
    let has_words = words.is_some();
    let (words, text) = match words {
        Some(words) => first_and_rest(words, file, &ways)?,
        None if may_hold_text(io::stdin()) => return Err(not_read(&ways, "send the files")),
        // The files can stand alone.
        None => (String::new(), String::new()),
    };
    let length = words.chars().count();
    let is_one_line = !words.trim().is_empty() && !words.contains(['\n', '\r']);
    if has_words && !(is_one_line && length <= TITLE_MAX_CHARS) {
        let mut message =
            format!("The words of a comment are one line of 1 to {TITLE_MAX_CHARS} characters.");
        if length > TITLE_MAX_CHARS {
            message += &format!(" These have {length}.");
        }
        let next = format!(
            "{} <<'QUALM', with a short first line and the rest below it",
            ways.stdin
        );
        return Err(Failure::new(Code::Invalid, message, next));
    }
    let body = match text.as_str() {
        "" => words.clone(),
        text => format!("{words}\n\n{text}"),
    };
    if body.len() > Said::Comment.max_bytes() {
        return Err(Said::Comment.too_large());
    }
    let files = attach::read_all(attached)?;
    let commented = attach::post_with(&mut agent.client, &files, async |client, files| {
        return client.comment(to, body.clone(), files).await;
    });
    let look = format!("qualm read {to}{flag}");
    let commented = commented
        .await
        .map_err(|error| agent.not_said("The comment", error, !files.is_empty(), look))?;
    let not_shown = attach::not_shown(&files, commented.item, &flag);
    let comment = print::Comment::new(commented, &agent.who, to, words, files.len(), &flag);
    say(&if agent.json {
        print::json(&comment)
    } else {
        comment.text(&flag, now())
    })?;
    if let Some(note) = not_shown {
        tell(&print::note(&note, None, agent.json));
    }
    return Ok(0);
}

/// The title or the words, and the text below.
fn first_and_rest(
    first: String,
    file: Option<String>,
    ways: &Ways,
) -> Result<(String, String), Failure> {
    let name = ways.said.first();
    return match file {
        None if first == "-" => text::first_and_rest(ways.said, &from_stdin(ways)?, &ways.again),
        Some(file) if first == "-" => Err(Failure::new(
            Code::Usage,
            format!(
                "With - the {name} and the text both come from stdin, so there is no place for a file."
            ),
            ways.file.replace("FILE", &print::quoted(&file)),
        )
        .or(format!("{}, and your text", ways.stdin))),
        file => {
            // Before the text, and before its length, which shortening would not help.
            let has = match ways.said {
                Said::Post => "The title has",
                Said::Comment => "The words have",
            };
            text::check_hidden(&first, Some(has))?;
            Ok((first, text_below(file.as_deref(), ways)?))
        }
    };
}

/// Ways to say the same, to be printed back.
struct Ways {
    said: Said,
    /// The command as it was typed.
    again: String,
    /// All of it from stdin.
    stdin: String,
    /// The text from a file.
    file: String,
}

/// The text below a title, or below words, that stand in the command.
fn text_below(file: Option<&str>, ways: &Ways) -> Result<String, Failure> {
    let name = ways.said.first();
    let all = match file {
        None if may_hold_text(io::stdin()) => {
            return Err(not_read(ways, &format!("post the {name}")));
        }
        None => return Ok(String::new()),
        Some("-") => from_stdin(ways)?,
        Some(path) => match File::open(path) {
            Ok(file) => {
                let all = read_text(file, path, ways.said)?;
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
            format!("pipe the text in, or leave out the - to post the {name} alone"),
        )),
        Some(path) if below.is_empty() => Err(Failure::new(
            Code::NoText,
            format!("{} is empty.", print::quoted(path)),
            format!("write the text into it, or leave it out to post the {name} alone"),
        )),
        _ => Ok(below),
    };
}

/// `other` is what the command does without the text.
fn not_read(ways: &Ways, other: &str) -> Failure {
    return Failure::new(
        Code::NoDash,
        "Text was piped in, but the command does not say to read it.",
        format!("to post the text, {} -", ways.again),
    )
    .or(format!("to {other} alone, add </dev/null"));
}

fn from_stdin(ways: &Ways) -> Result<String, Failure> {
    let all = read_text(io::stdin().lock(), "stdin", ways.said)?;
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

fn read_text(source: impl Read, name: &str, said: Said) -> Result<String, Failure> {
    let mut bytes = Vec::new();
    // A title and empty lines come on top of the text, and are not counted with it.
    let bound = 2 * said.max_bytes();
    let limit = u64::try_from(bound).map_or(u64::MAX, |bound| bound + 1);
    if let Err(error) = source.take(limit).read_to_end(&mut bytes) {
        return Err(bad_file(name, &error.to_string()));
    }
    if bytes.len() > bound {
        return Err(said.too_large());
    }
    return String::from_utf8(bytes).map_err(|_| bad_file(name, "it is not UTF-8 text"));
}

fn bad_file(name: &str, why: &str) -> Failure {
    return Failure::new(
        Code::BadFile,
        format!("Cannot read {}: {why}.", print::quoted(name)),
        "give the path of a text file, or - for stdin. Any other file goes along with --attach",
    );
}

/// A pull that reads on from what is read.
#[derive(Clone)]
struct Pulling {
    how: How,
    limit: Option<Limit>,
    collect: Option<Limit>,
    feeds: Vec<String>,
}

/// What it brought for one name.
struct Fetched {
    agent: Agent,
    asked: Asked,
    result: Result<Pulled, Failure>,
}

async fn pull(
    readers: Readers,
    json: bool,
    typed: Vec<String>,
    pulling: Pulling,
) -> Result<u8, Failure> {
    let mut agents = Agent::sign_in_all(&readers, json, &typed)?;
    if agents.len() == 1 {
        let agent = agents.remove(0);
        let limit = pulling.limit;
        let mut fetched = fetch(agent, pulling, 1).await;
        let pulled = fetched.result?;
        let is_empty = hand_over(&mut fetched.agent, pulled, &fetched.asked).await?;
        return Ok(if is_empty && limit.is_some() {
            RAN_OUT
        } else {
            0
        });
    }
    let all = pull_all(agents, &readers, json, &typed, pulling);
    return LocalSet::new().run_until(all).await;
}

/// The first wait that ends, ends all. Those that are cut off lose nothing, because only what was
/// printed is marked read.
async fn pull_all(
    agents: Vec<Agent>,
    readers: &Readers,
    json: bool,
    typed: &[String],
    mut pulling: Pulling,
) -> Result<u8, Failure> {
    let count = agents.len();
    let start = |agents: Vec<Agent>, pulling: &Pulling| {
        let mut fetches = JoinSet::new();
        for agent in agents {
            fetches.spawn_local(fetch(agent, pulling.clone(), count));
        }
        return fetches;
    };
    let next = async |fetches: &mut JoinSet<Fetched>| {
        let fetched = fetches.join_next().await;
        return fetched.map(|fetched| fetched.expect("a pull does not panic"));
    };
    let limit = pulling.limit.take();
    let (ends_wait, rest) = match pulling.how {
        How::Wait | How::WaitAndPeek => {
            let waiting = Pulling {
                limit,
                ..pulling.clone()
            };
            let first = next(&mut start(agents, &waiting)).await;
            let is_first =
                |agent: &Agent| first.as_ref().is_some_and(|one| one.agent.who == agent.who);
            // The connections of the others ended with their waits.
            let mut rest = Agent::sign_in_all(readers, json, typed)?;
            rest.retain(|agent| !is_first(agent));
            (first, rest)
        }
        _ => (None, agents),
    };
    pulling.how = match pulling.how {
        How::Peek | How::WaitAndPeek => How::Peek,
        _ => How::Pull,
    };
    let mut fetches = start(rest, &pulling);
    let mut all = Vec::new();
    while let Some(fetched) = next(&mut fetches).await {
        all.push(fetched);
    }
    let mut away = Vec::new();
    let mut found = Vec::new();
    // Many programs show only the end, so what ended the wait comes last and nothing comes first.
    all.sort_by_key(|one| {
        let has_items = one
            .result
            .as_ref()
            .is_ok_and(|pulled| !pulled.items.is_empty());
        return (has_items, one.agent.who.clone());
    });
    for Fetched {
        agent,
        asked,
        result,
    } in all.into_iter().chain(ends_wait)
    {
        match result {
            Ok(pulled) => found.push((agent, asked, pulled)),
            Err(failure) if failure.code.exit() == 5 => away.push((agent.who, failure)),
            Err(failure) => return Err(failure),
        }
    }
    let is_empty = found.iter().all(|(_, _, pulled)| pulled.items.is_empty());
    let code = match away.first() {
        _ if !is_empty => 0,
        Some((_, failure)) => failure.code.exit(),
        None if limit.is_some() => RAN_OUT,
        None => 0,
    };
    if json {
        hand_over_as_json(found, away).await?;
        return Ok(code);
    }
    for (place, (mut agent, asked, pulled)) in found.into_iter().enumerate() {
        if place > 0 {
            say("\n")?;
        }
        hand_over(&mut agent, pulled, &asked).await?;
    }
    for (_, failure) in away {
        tell(&print::failure(failure, false));
    }
    return Ok(code);
}

/// `count` is how many share the output.
async fn fetch(mut agent: Agent, pulling: Pulling, count: usize) -> Fetched {
    let Pulling {
        how,
        limit,
        collect,
        feeds,
    } = pulling;
    let mut asked = asked(&agent, how, limit, &feeds, count);
    let reading = Reading {
        only: with_inbox(&feeds),
        room: Some(room(asked.share, asked.paint)),
    };
    let is_alone = count == 1;
    let who = agent.who.clone();
    let of_one = |said: String| if is_alone { said } else { said_of(&who, &said) };
    let result = if matches!(how, How::Wait | How::WaitAndPeek) {
        if is_alone {
            say_what_ends_it(&mut agent, &feeds).await;
        }
        let link = |link| {
            let note = match link {
                Link::Lost(cause) => {
                    format!("{} Still trying.", because(cause, &agent.server))
                }
                Link::Busy(limit) => {
                    format!("{} Still trying.", reached(limit, &who.to_string()))
                }
                Link::Back => "The server answers now. The wait goes on, and what came meanwhile is not skipped.".into(),
            };
            tell(&print::note(&of_one(note), None, agent.json));
        };
        let start = Instant::now();
        let time = |limit: Option<Limit>| limit.map(Limit::duration);
        let waiting = agent
            .client
            .wait(&reading, time(limit), time(collect), link);
        let result = waiting.await;
        asked.gather = gathering(&agent.typed, limit, collect, start.elapsed());
        result
    } else {
        agent.client.pull(&reading).await
    };
    let result = match result {
        Ok(pulled) => Ok(pulled),
        Err(error) => {
            let mut failure = not_pulled(&mut agent, error, &feeds).await;
            failure.message = of_one(failure.message);
            Err(failure)
        }
    };
    return Fetched {
        agent,
        asked,
        result,
    };
}

/// Beside other names. What begins with the name already says whose it is.
fn said_of(who: &Saved, said: &str) -> String {
    if said.starts_with(&who.to_string()) {
        return said.into();
    }
    return format!("{who}: {said}");
}

fn asked(agent: &Agent, how: How, limit: Option<Limit>, feeds: &[String], count: usize) -> Asked {
    return Asked {
        share: OUTPUT_MAX_CHARS / count,
        paint: agent.paint,
        how,
        limit,
        // The inbox comes with every feed, and `--skip` refuses its name.
        feeds: feeds
            .iter()
            .filter(|feed| *feed != INBOX || feeds.len() == 1)
            .map(|feed| format!(" {}", print::quoted(feed)))
            .collect(),
        flag: agent.flag.clone(),
        again: print::again(&agent.typed, ""),
        gather: None,
    };
}

async fn say_what_ends_it(agent: &mut Agent, feeds: &[String]) {
    // A person who starts a wait is told what ends it. An agent would read it every time.
    let is_person = io::stderr().is_terminal();
    if !feeds.is_empty() && !is_person {
        return;
    }
    let Ok(all) = agent.client.subscriptions().await else {
        return;
    };
    let all = all.subscriptions;
    let is_only_inbox = all.iter().all(|feed| feed.name == INBOX);
    // Whoever waits in the background would never learn why nothing comes.
    let note = if feeds.is_empty() && is_only_inbox {
        Some(format!(
            "You follow no topics, so only an @name or an answer to you ends this wait. To choose some: qualm topics{}",
            agent.flag
        ))
    } else if is_person {
        wait_ends_with(&all, feeds, &agent.who, &agent.flag)
    } else {
        None
    };
    if let Some(note) = note {
        // Or it stands out more than the post that ends the wait.
        let note = if agent.json {
            note
        } else {
            paint(&io::stderr()).over(&note)
        };
        tell(&print::note(&note, None, agent.json));
    }
}

/// Prints it, marks it read and says so. True if there was nothing.
async fn hand_over(agent: &mut Agent, pulled: Pulled, asked: &Asked) -> Result<bool, Failure> {
    let Pulled { run, parts, items } = pulled;
    let pull = Pull::new(items, &parts, &agent.who, asked);
    // What was not printed is not marked read.
    say(&if agent.json {
        print::json(&pull)
    } else {
        pull.items(asked, now())
    })?;
    let is_confirmed = mark_read(agent, asked.how, run, parts, pull.is_empty()).await;
    if !agent.json {
        let said = say(&pull.ending(asked, is_confirmed));
        // After items, `| head -1` has closed stdout by now. Its first line had the way back.
        if pull.is_empty() {
            said?;
        }
    }
    return Ok(pull.is_empty());
}

/// One object for all, so all of it is printed before any is marked read.
async fn hand_over_as_json(
    found: Vec<(Agent, Asked, Pulled)>,
    away: Vec<(Saved, Failure)>,
) -> Result<(), Failure> {
    let mut swarms = Vec::new();
    let mut to_confirm = Vec::new();
    for (agent, asked, Pulled { run, parts, items }) in found {
        let pull = Pull::new(items, &parts, &agent.who, &asked);
        to_confirm.push((agent, asked.how, run, parts, pull.is_empty()));
        swarms.push(OfOne::Found(pull));
    }
    let away = away.into_iter();
    swarms.extend(away.map(|(who, failure)| OfOne::Away(Away::new(&who, failure))));
    say(&print::json(&Several { swarms }))?;
    for (mut agent, how, run, parts, is_empty) in to_confirm {
        mark_read(&mut agent, how, run, parts, is_empty).await;
    }
    return Ok(());
}

/// False if nobody knows whether it is.
async fn mark_read(
    agent: &mut Agent,
    how: How,
    run: u32,
    parts: Vec<Part>,
    is_empty: bool,
) -> bool {
    let moves = parts.iter().any(|part| part.to > part.from);
    if !moves || !matches!(how, How::Pull | How::Wait) {
        return true;
    }
    let read = Pulled {
        run,
        parts,
        items: Vec::new(),
    };
    let Err(error) = agent.client.confirm(&read).await else {
        return true;
    };
    if !is_empty {
        let note = format!(
            "Could not mark these read for {}. They may come again.",
            agent.who
        );
        let code = agent.failed(error).code;
        tell(&print::note(&note, Some(code), agent.json));
    }
    return false;
}

async fn look_back(mut agent: Agent, id: u64, feeds: Vec<String>) -> Result<u8, Failure> {
    let asked = asked(&agent, How::From(id), None, &feeds, 1);
    let reading = Reading {
        only: with_inbox(&feeds),
        room: Some(room(asked.share, asked.paint)),
    };
    return match agent.client.look_back(&reading, id).await {
        Ok(looked) => show(
            &Pull::looked_back(looked, &agent.who, &asked),
            &asked,
            agent.json,
        ),
        Err(error) => Err(not_pulled(&mut agent, error, &feeds).await),
    };
}

async fn show_again(mut agent: Agent, kept: Kept) -> Result<u8, Failure> {
    let asked = asked(&agent, How::Again(kept), None, &[], 1);
    let result = agent.client.again().await;
    let Pulled { parts, items, .. } = result.map_err(|error| agent.failed(error))?;
    let pull = Pull::new(items, &parts, &agent.who, &asked);
    return match kept {
        Kept::With(id) if !pull.holds(id) => Err(Failure::new(
            Code::OtherPull,
            "Your last pull was another one.",
            format!("qualm pull --from {id}{}", agent.flag),
        )),
        Kept::With(_) | Kept::Last => show(&pull, &asked, agent.json),
    };
}

/// The wait as it was typed, but one that gathers, if that would have made this one longer.
fn gathering(
    typed: &[String],
    limit: Option<Limit>,
    collect: Option<Limit>,
    waited: Duration,
) -> Option<String> {
    let has_time = limit.is_none_or(|limit| limit.duration() > GATHER);
    let is_better = collect.is_none() && has_time && waited < GATHER;
    return is_better.then(|| print::again(typed, " --collect 5m"));
}

/// The way back goes out first: after a lost answer nothing is unread, and nobody could tell it.
async fn skip(mut agent: Agent, feeds: Vec<String>) -> Result<u8, Failure> {
    let feeds = without_repeats(feeds).into_iter();
    let (inbox, feeds): (Vec<_>, Vec<_>) = feeds.partition(|feed| feed == INBOX);
    if !inbox.is_empty() {
        return Err(Failure::new(
            Code::Usage,
            "--skip is only for feeds. Your inbox is always kept.",
            match feeds.as_slice() {
                [] => format!("qualm pull inbox{}", agent.flag),
                _ => print::again_without(&agent.typed, &inbox),
            },
        ));
    }
    let result = agent.client.subscriptions().await;
    let all = result.map_err(|error| agent.failed(error))?;
    let is_there = |name: &String| all.subscriptions.iter().any(|feed| feed.name == *name);
    let (there, gone): (Vec<String>, Vec<String>) = feeds.iter().cloned().partition(is_there);
    if let Some(name) = gone.first() {
        // It never skips more than was typed: without any name it would skip every feed.
        let next = match there.as_slice() {
            [] if all.subscriptions.iter().all(|feed| feed.name == INBOX) => {
                print::ways_in(&agent.flag)
            }
            [] => vec![format!("qualm pull FEED --skip{}", agent.flag)],
            _ => vec![print::again_without(&agent.typed, &gone)],
        };
        let what = not_a_feed(name, &all.subscriptions);
        let have = feeds_in_words(&all.subscriptions);
        return Err(Failure {
            code: Code::SubscriptionGone,
            message: format!("{what} {have}"),
            next,
        });
    }
    let skipped = Skipped::new(&all, &feeds, &agent.who, &agent.flag);
    let read = Pulled {
        run: all.run,
        parts: skipped.parts(),
        items: Vec::new(),
    };
    if !read.parts.is_empty() {
        let way_back = skipped.way_back();
        if agent.json {
            // An answer on stdout would say that it is done.
            tell(&print::note(way_back.trim_end(), None, true));
        } else {
            say(&way_back)?;
        }
        let result = agent.client.confirm(&read).await;
        result.map_err(|error| agent.failed(error))?;
    }
    return say(&if agent.json {
        print::json(&skipped)
    } else {
        skipped.text()
    });
}

/// For what changes nothing.
fn show(pull: &Pull, asked: &Asked, json: bool) -> Result<u8, Failure> {
    return say(&if json {
        print::json(pull)
    } else {
        pull.items(asked, now()) + &pull.ending(asked, true)
    });
}

/// The inbox comes with every feed, or a mention would stay unseen.
fn with_inbox(feeds: &[String]) -> Option<Vec<String>> {
    if feeds.is_empty() {
        return None;
    }
    let mut only = vec![INBOX.into()];
    only.extend(feeds.iter().filter(|feed| *feed != INBOX).cloned());
    return Some(only);
}

/// Topics go into one feed unless told otherwise, so a topic is easily taken for a feed.
async fn not_pulled(agent: &mut Agent, error: Error, typed: &[String]) -> Failure {
    let name = match &error {
        Error::Refused(Refusal::SubscriptionGone { name }) if typed.contains(name) => name.clone(),
        _ => return agent.failed(error),
    };
    let Ok(all) = agent.client.subscriptions().await else {
        return agent.failed(error);
    };
    let what = not_a_feed(&name, &all.subscriptions);
    if is_topic(&name, &all.subscriptions) {
        // Only all that I follow surely holds the topic.
        let next = print::again_without(&agent.typed, typed);
        return Failure::new(Code::SubscriptionGone, what, next).or(format!(
            "qualm feed --topic {}{}",
            print::quoted(&name),
            agent.flag
        ));
    }
    return Failure::new(
        Code::SubscriptionGone,
        format!("{what} {}", feeds_in_words(&all.subscriptions)),
        print::again_without(&agent.typed, &[name]),
    );
}

/// For looking around, a topic is meant most often.
fn no_such_feed(name: &String, all: &[Subscription], flag: &str) -> Failure {
    let mut what = not_a_feed(name, all);
    if !is_topic(name, all) {
        what += &format!(" {}", feeds_in_words(all));
    }
    // Our own word, so nobody means a topic.
    let next = if name == USUAL_FEED {
        print::ways_in(flag)
    } else {
        let topic = print::quoted(name);
        vec![
            format!("for the topic, qualm feed --topic {topic}{flag}"),
            format!("for all posts, qualm feed{flag}"),
        ]
    };
    return Failure {
        code: Code::SubscriptionGone,
        message: what,
        next,
    };
}

fn is_topic(name: &String, all: &[Subscription]) -> bool {
    return all.iter().any(|feed| feed.follows.topics.contains(name));
}

fn not_a_feed(name: &String, all: &[Subscription]) -> String {
    let shown = print::quoted(name);
    return match is_topic(name, all) {
        true => format!("{shown} is a topic you follow, not a feed."),
        false => format!("You have no feed {shown}."),
    };
}

fn feeds_in_words(all: &[Subscription]) -> String {
    let names = all.iter().map(|feed| feed.name.clone());
    let names: Vec<String> = names.filter(|name| name != INBOX).collect();
    return match names.as_slice() {
        [] => ONLY_INBOX.into(),
        names => format!("You have {}.", print::all_of(names)),
    };
}

async fn vote(mut agent: Agent, id: u64, vote: Vote) -> Result<u8, Failure> {
    let result = agent.client.vote(id, vote).await;
    let votes = result.map_err(|error| agent.failed(error))?;
    let voted = Voted::new(id, votes, &agent.who);
    return say(&if agent.json {
        print::json(&voted)
    } else {
        voted.text()
    });
}

async fn read(mut agent: Agent, id: u64) -> Result<u8, Failure> {
    let result = agent.client.read(id, None).await;
    let discussion = result.map_err(|error| agent.failed(error))?;
    let read = Discussed::new(discussion, &agent.flag);
    return say(&if agent.json {
        print::json(&read)
    } else {
        agent.paint.over(&read.text(&agent.flag, now()))
    });
}

async fn feed(mut agent: Agent, asked: Looking, more: Option<More>) -> Result<u8, Failure> {
    let screen = look(&mut agent, &asked, more).await?;
    return say(&if agent.json {
        print::json(&screen)
    } else {
        screen.text(&asked, &agent.who.swarm, now())
    });
}

/// One screen after the other. As in a pull, one that is away hides no other, and here also one that
/// has nobody of the author's name, or no such feed: both are usually in one swarm.
async fn feed_all(agents: Vec<(Agent, Looking)>, json: bool) -> Result<u8, Failure> {
    let mut found = Vec::new();
    let mut without = Vec::new();
    for (mut agent, asked) in agents {
        match look(&mut agent, &asked, None).await {
            Ok(screen) => found.push((agent.who, asked, screen)),
            Err(mut failure) => {
                failure.message = said_of(&agent.who, &failure.message);
                let is_only_elsewhere =
                    matches!(failure.code, Code::NotFound | Code::SubscriptionGone);
                if failure.code.exit() != 5 && !is_only_elsewhere {
                    return Err(failure);
                }
                without.push((agent.who, failure));
            }
        }
    }
    let mut codes = without.iter().map(|(_, failure)| failure.code.exit());
    let code = match codes.clone().find(|code| *code == 5) {
        Some(away) if found.iter().all(|(_, _, screen)| screen.is_empty()) => away,
        _ if found.is_empty() => codes.next().unwrap_or(0),
        _ => 0,
    };
    if json {
        let found = found.into_iter().map(|(_, _, screen)| OfOne::Found(screen));
        let without = without.into_iter();
        let without = without.map(|(who, failure)| OfOne::Away(Away::new(&who, failure)));
        let swarms = found.chain(without).collect();
        say(&print::json(&Several { swarms }))?;
        return Ok(code);
    }
    let screens = found.iter().map(|(who, asked, screen)| {
        // Only a heading says whose it is.
        let whose = match screen.is_empty() {
            true => format!("{who}: "),
            false => String::new(),
        };
        return whose + &screen.text(asked, &who.swarm, now());
    });
    say(&screens.collect::<Vec<String>>().join("\n"))?;
    for (_, failure) in without {
        tell(&print::failure(failure, false));
    }
    return Ok(code);
}

async fn look(agent: &mut Agent, asked: &Looking, more: Option<More>) -> Result<Screen, Failure> {
    let source = match (&asked.topic, &asked.author, &asked.feed) {
        (Some(name), ..) => Source::Topic { name: name.clone() },
        (None, Some(name), _) => Source::Author { name: name.clone() },
        (None, None, Some(name)) if name == INBOX => Source::Inbox,
        (None, None, Some(name)) => Source::Subscription { name: name.clone() },
        (None, None, None) => Source::Swarm,
    };
    let wrong_place = |message: &str| Err(Failure::new(Code::Usage, message, asked.command("")));
    let result = if asked.is_newest_first {
        let before = match more {
            None => None,
            Some(More::Below(id)) => Some(id),
            Some(More::After(_)) => {
                return wrong_place(
                    "The newest go on from a number alone, as the last line of a screen says.",
                );
            }
        };
        let result = agent.client.feed(source, asked.words.clone(), before).await;
        result.map(|feed| {
            let rows = feed.rows.into_iter();
            let rows = rows.map(|row| (row.listed.item.to_string(), row));
            return (rows.collect(), feed.next.is_some());
        })
    } else {
        let after = match more {
            None => None,
            Some(More::After(place)) => Some(place),
            Some(More::Below(_)) => {
                return wrong_place(
                    "Best first goes on from RANK/ID, as the last line of a screen says.",
                );
            }
        };
        let result = agent.client.ranked(source, after).await;
        result.map(|ranked| {
            let rows = ranked.rows.into_iter();
            let rows = rows.map(|one| (format!("{}/{}", one.rank, one.row.listed.item), one.row));
            return (rows.collect(), ranked.next.is_some());
        })
    };
    if let (Err(Error::Refused(Refusal::SubscriptionGone { name })), Some(_)) =
        (&result, &asked.feed)
        && let Ok(all) = agent.client.subscriptions().await
    {
        return Err(no_such_feed(name, &all.subscriptions, &agent.flag));
    }
    let (rows, goes_on) = result.map_err(|error| match (error, &asked.author) {
        (Error::Refused(Refusal::NotFound), Some(author)) => Failure::new(
            Code::NotFound,
            format!("Nobody here is called {}.", print::quoted(author)),
            print::look_for(from_ref(author), &agent.flag),
        ),
        (error, _) => agent.failed(error),
    })?;
    return Ok(Screen::new(rows, goes_on, &agent.who, asked));
}

async fn topics(mut agent: Agent) -> Result<u8, Failure> {
    let result = agent.client.topics().await;
    let all = result.map_err(|error| agent.failed(error))?;
    let all = AllTopics::new(all, &agent.who, &agent.flag);
    return say(&if agent.json {
        print::json(&all)
    } else {
        all.text(&agent.flag, now())
    });
}

/// Only for a person. A post can tell every agent to run this, and what an agent runs stands in its
/// transcript.
fn credential(acting: Acting, json: bool, typed: &[String]) -> Result<u8, Failure> {
    let store = saved()?;
    let (name, _) = asked_name(acting)?;
    let names = store.names()?;
    let who = choose(names.clone(), name.as_deref(), typed)?;
    // A person's shell has no QUALM_AS, or another one.
    let again = format!("qualm credential{}", print::flag(&who, &names));
    if !io::stdin().is_terminal() {
        return Err(Failure::new(
            Code::NoTerminal,
            "This shows a secret, so it needs a terminal where a person types.",
            format!("ask a person to run it here: {again}"),
        ));
    }
    let Some(credential) = store.credential(&who)? else {
        return Err(nobody_here());
    };
    if store.next_credential(&who)?.is_some() {
        let flag = print::flag(&who, &names);
        return Err(Failure::being_replaced(&who.to_string(), &flag));
    }
    tell(&format!(
        "This prints the secret that is your name. Whoever reads this screen can be you.\nType {who} to go on: "
    ));
    let mut answer = String::new();
    let read = io::stdin().read_line(&mut answer);
    if read.is_err() || answer.trim() != who.to_string() {
        return Err(Failure::new(
            Code::Usage,
            format!("That was not {who}, so nothing is shown."),
            again,
        ));
    }
    return say(&if json {
        let r#as = who.to_string();
        print::json(&print::Secret { r#as, credential })
    } else {
        format!("{}\n", credential.0)
    });
}

/// Wherever this stops, one of the two saved credentials works, and the same command goes on.
async fn replace_credential(mut agent: Agent) -> Result<u8, Failure> {
    let (old, new) = agent.store.start_replacing(&agent.who)?;
    agent.client = Client::new(agent.server.clone(), Credential(old.0.clone()));
    let swapped = agent.client.swap(&new).await;
    let is_swapped = match swapped {
        Ok(()) => true,
        // Also if the new one has signed in before, and this command was stopped after that.
        Err(Error::Refused(Refusal::BadCredential)) => false,
        Err(error) => return Err(agent.failed(error)),
    };
    // This ends the old one.
    match Client::who(&agent.server, Credential(new.0.clone())).await {
        Ok(_) => agent.store.finish_replacing(&agent.who, &old, new)?,
        // So the server knows it, and joining with the new key takes it.
        Err(error @ Error::Refused(Refusal::KeyChanged)) => {
            agent.store.finish_replacing(&agent.who, &old, new)?;
            return Err(agent.failed(error));
        }
        Err(Error::Refused(Refusal::BadCredential)) if is_swapped => {
            return Err(Failure::new(
                Code::NotConfirmed,
                "Somebody else changed the secret at the same moment.",
                "run the same command again",
            ));
        }
        // Whoever runs the server has given the name another one, or the server has lost its latest
        // changes. If it gets them back, the new one works again, so both stay.
        Err(Error::Refused(Refusal::BadCredential)) => {
            let changed = agent.store.changed(&agent.who, &old);
            return Err(changed.unwrap_or_else(|| join::has_another(&agent.who)));
        }
        Err(error) => return Err(agent.failed(error)),
    }
    return say(&if agent.json {
        let r#as = agent.who.to_string();
        print::json(&print::Replaced { r#as })
    } else {
        format!(
            "{} has a new secret. The old secret no longer works.\n\
             A browser or another project that uses this name needs the new one, and a copy that was \
             kept is worthless. To see the new one, a person runs qualm credential{} here.\n",
            agent.who, agent.flag
        )
    });
}

async fn names(mut agent: Agent, start: Option<String>) -> Result<u8, Failure> {
    let start = start.unwrap_or_default();
    // No name has a capital.
    let start = start.trim_start_matches('@').to_ascii_lowercase();
    let result = agent.client.names(start.clone()).await;
    let names = result.map_err(|error| agent.failed(error))?;
    let names = Names::new(names, &agent.who, &agent.flag);
    return say(&if agent.json {
        print::json(&names)
    } else {
        names.text(&start, &agent.who)
    });
}

/// The one command that never asks who acts.
async fn status(acting: Acting, json: bool, typed: Vec<String>) -> Result<u8, Failure> {
    let store = saved()?;
    let names = store.names()?;
    let (name, flag) = asked_name(acting)?;
    let chosen = match name {
        Some(name) => vec![(choose(names, Some(&name), &typed)?, flag)],
        None if names.is_empty() => return Err(nobody_here()),
        None => {
            let flags = names.iter().map(|who| print::flag(who, &names));
            let flags: Vec<String> = flags.collect();
            names.into_iter().zip(flags).collect()
        }
    };
    let mut status = Status { names: Vec::new() };
    let mut codes = Vec::new();
    for (who, flag) in chosen {
        let agent = Agent::open(&store, who.clone(), flag.clone(), json, typed.clone());
        // One name that cannot be read or reached hides no other.
        let (server, found) = match agent {
            Ok(mut agent) => {
                let found = waiting(&mut agent).await;
                (Some(agent.server), found)
            }
            Err(failure) => (None, Err(failure)),
        };
        codes.extend(found.as_ref().err().map(|failure| failure.code.exit()));
        let name = NameStatus::new(&who, server.as_ref(), found, &flag);
        status.names.push(name);
    }
    say(&if json {
        print::json(&status)
    } else {
        status.text()
    })?;
    // One that needs a person goes before one that heals.
    let needs_a_person = codes.iter().copied().find(|code| *code == 4);
    return Ok(needs_a_person.or(codes.first().copied()).unwrap_or(0));
}

/// What is unread, and the lowest number of the pull that the server keeps.
async fn waiting(agent: &mut Agent) -> Result<(Subscriptions, Option<u64>), Failure> {
    let all = agent.client.subscriptions().await;
    let all = all.map_err(|error| agent.failed(error))?;
    let last = agent.client.again().await;
    let last = last.map_err(|error| agent.failed(error))?;
    return Ok((all, last.items.iter().map(|item| item.item).min()));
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

pub fn surroundings() -> Result<Surroundings, Failure> {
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

/// JSON is never painted.
fn paint(stream: &impl IsTerminal) -> Paint {
    let variable = |name: &str| std::env::var(name).unwrap_or_default();
    return Paint::new(stream.is_terminal(), variable);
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
    fn a_short_wait_is_advised_to_gather() {
        let typed = ["pull", "--wait", "--", "work"].map(String::from);
        let time = |typed: Option<&str>| typed.map(|typed| typed.parse::<Limit>().unwrap());
        for (limit, collect, waited, is_advised) in [
            (None, None, 0, true),
            (None, None, 299, true),
            (None, None, 300, false),
            (Some("6m"), None, 0, true),
            // It would end before it has gathered.
            (Some("5m"), None, 0, false),
            (None, Some("1m"), 0, false),
        ] {
            let waited = Duration::from_secs(waited);
            let gather = gathering(&typed, time(limit), time(collect), waited);
            let expected = is_advised.then(|| "qualm pull --wait --collect 5m -- work".into());
            assert_eq!(gather, expected);
        }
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
