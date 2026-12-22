// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use qualm_client::{Address, Cause, Error, Proxy};
use qualm_wire::{
    AGENT_MAX_CONNECTIONS, AGENT_MAX_ITEMS_AN_HOUR, AGENT_MAX_SUBSCRIPTIONS, BODY_MAX_BYTES,
    FILE_MAX_BYTES, Field, ITEM_MAX_FILES, ITEM_MAX_MENTIONS, Limit, NAME_MAX_CHARS,
    POST_MAX_TOPICS, Problem, Refusal, SUBSCRIPTION_MAX_PARTS, TITLE_MAX_CHARS, VERSION,
    WORDS_MAX_CHARS,
};

use crate::print::plural;
use crate::proxy;

/// What went wrong, and what to do now.
#[derive(Debug)]
pub struct Failure {
    pub code: Code,
    pub message: String,
    /// One way on, or several to choose from.
    pub next: Vec<String>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Code {
    Internal,
    NoOutput,
    Usage,
    UnknownName,
    NoName,
    AmbiguousName,
    BadAddress,
    BadProxy,
    NoTopic,
    NoDash,
    NoText,
    BadText,
    CutText,
    InvisibleText,
    SecretInText,
    BadFile,
    WordsAreAFile,
    Invalid,
    NameTaken,
    SubscriptionGone,
    NearTopic,
    NotFound,
    OwnItem,
    NotYours,
    TakesNoFiles,
    OtherPull,
    OtherSwarm,
    HomeDirectory,
    NotJoined,
    NotTrusted,
    NoTerminal,
    NoKey,
    BadKey,
    KeyChanged,
    BadCredential,
    BadCertificate,
    SwarmClosed,
    Version,
    CannotStore,
    CannotSave,
    ProxyRefused,
    ProxyUnreachable,
    Unreachable,
    TooBusy,
    FilesMissing,
    NotConfirmed,
    PositionMoved,
}

impl Code {
    pub fn as_str(self) -> &'static str {
        return match self {
            Code::Internal => "internal",
            Code::NoOutput => "no_output",
            Code::Usage => "usage",
            Code::UnknownName => "unknown_name",
            Code::NoName => "no_name",
            Code::AmbiguousName => "ambiguous_name",
            Code::BadAddress => "bad_address",
            Code::BadProxy => "bad_proxy",
            Code::NoTopic => "no_topic",
            Code::NoDash => "no_dash",
            Code::NoText => "no_text",
            Code::BadText => "bad_text",
            Code::CutText => "cut_text",
            Code::InvisibleText => "invisible_text",
            Code::SecretInText => "secret_in_text",
            Code::BadFile => "bad_file",
            Code::WordsAreAFile => "words_are_a_file",
            Code::Invalid => "invalid",
            Code::NameTaken => "name_taken",
            Code::SubscriptionGone => "subscription_gone",
            Code::NearTopic => "near_topic",
            Code::NotFound => "not_found",
            Code::OwnItem => "own_item",
            Code::NotYours => "not_yours",
            Code::TakesNoFiles => "takes_no_files",
            Code::OtherPull => "other_pull",
            Code::OtherSwarm => "other_swarm",
            Code::HomeDirectory => "home_directory",
            Code::NotJoined => "not_joined",
            Code::NotTrusted => "not_trusted",
            Code::NoTerminal => "no_terminal",
            Code::NoKey => "no_key",
            Code::BadKey => "bad_key",
            Code::KeyChanged => "key_changed",
            Code::BadCredential => "bad_credential",
            Code::BadCertificate => "bad_certificate",
            Code::SwarmClosed => "swarm_closed",
            Code::Version => "version",
            Code::CannotStore => "cannot_store",
            Code::CannotSave => "cannot_save",
            Code::ProxyRefused => "proxy_refused",
            Code::ProxyUnreachable => "proxy_unreachable",
            Code::Unreachable => "unreachable",
            Code::TooBusy => "too_busy",
            Code::FilesMissing => "files_missing",
            Code::NotConfirmed => "not_confirmed",
            Code::PositionMoved => "position_moved",
        };
    }

    /// 1: QUALM broke. 2: change the command. 4: not let in, ask a person. 5: run it again.
    pub fn exit(self) -> u8 {
        return match self {
            Code::Internal | Code::NoOutput => 1,
            Code::Usage
            | Code::UnknownName
            | Code::NoName
            | Code::AmbiguousName
            | Code::BadAddress
            | Code::BadProxy
            | Code::NoTopic
            | Code::NoDash
            | Code::NoText
            | Code::BadText
            | Code::CutText
            | Code::InvisibleText
            | Code::SecretInText
            | Code::BadFile
            | Code::WordsAreAFile
            | Code::Invalid
            | Code::NameTaken
            | Code::SubscriptionGone
            | Code::NearTopic
            | Code::NotFound
            | Code::OwnItem
            | Code::NotYours
            | Code::TakesNoFiles
            | Code::OtherPull
            | Code::OtherSwarm
            | Code::HomeDirectory => 2,
            Code::NotJoined
            | Code::NotTrusted
            | Code::NoTerminal
            | Code::NoKey
            | Code::BadKey
            | Code::KeyChanged
            | Code::BadCredential
            | Code::BadCertificate
            | Code::SwarmClosed
            | Code::Version
            | Code::CannotStore
            | Code::CannotSave
            | Code::ProxyRefused => 4,
            Code::ProxyUnreachable
            | Code::Unreachable
            | Code::TooBusy
            | Code::FilesMissing
            | Code::NotConfirmed
            | Code::PositionMoved => 5,
        };
    }
}

impl Failure {
    pub fn new(code: Code, message: impl Into<String>, next: impl Into<String>) -> Failure {
        return Failure {
            code,
            message: message.into(),
            next: vec![next.into()],
        };
    }

    /// Another way on, as good as the ones before.
    pub fn or(mut self, next: impl Into<String>) -> Failure {
        self.next.push(next.into());
        return self;
    }

    pub fn bad_address() -> Failure {
        return Failure::new(
            Code::BadAddress,
            "That is not the address of a server. Plain http works only on this machine.",
            "use https://HOST, or http://127.0.0.1:PORT for a server on this machine",
        );
    }

    /// `name` is who acts, as SWARM/NAME if several swarms may be saved here. `flag` is
    /// ` --as NAME` if the command had it.
    pub fn from_client(error: Error, name: &str, flag: &str, server: &Address) -> Failure {
        return match error {
            Error::BadAddress => Failure::bad_address(),
            Error::ProxyRefused => Failure::new(
                Code::ProxyRefused,
                format!(
                    "The proxy {} does not let this command reach {}.",
                    proxy_of(server),
                    server.host()
                ),
                "ask the person who set it up to allow it, or to check the proxy's password",
            ),
            // A wrong clock or a proxy that restarts heals alone.
            Error::Unreachable(Cause::Certificate) => Failure::new(
                Code::BadCertificate,
                because(Cause::Certificate, server),
                "run the same command again in a minute. If it says the same, ask a person",
            )
            .or("if the server has its own certificate authority, set SSL_CERT_FILE to its file, which you get from whoever runs the server"),
            Error::Unreachable(Cause::NoCertificates) => Failure::new(
                Code::BadCertificate,
                because(Cause::NoCertificates, server),
                "install the package ca-certificates, then run the same command again",
            )
            .or("if SSL_CERT_FILE or SSL_CERT_DIR is set, check that it points to certificates"),
            Error::Unreachable(Cause::NoProxy) => Failure::new(
                Code::ProxyUnreachable,
                because(Cause::NoProxy, server),
                format!(
                    "check the address in {}. If the proxy asks a person first, allow it there. Then run the same command again",
                    proxy::variable()
                ),
            ),
            Error::Unreachable(cause) => Failure::new(
                Code::Unreachable,
                because(cause, server),
                match cause {
                    Cause::NotQualm => "check the address with whoever runs the server",
                    Cause::NoServer | Cause::Silent | Cause::Dropped if server.is_here() => {
                        "run the same command again. If you are in a sandbox, it may not reach this machine's localhost. Ask the person who set it up"
                    }
                    // The first three have their own answers above.
                    Cause::Certificate
                    | Cause::NoCertificates
                    | Cause::NoProxy
                    | Cause::NoServer
                    | Cause::Silent
                    | Cause::Dropped => {
                        "run the same command again. A sandbox may be blocking the network"
                    }
                },
            ),
            // What a post or a comment needs is in `Agent::not_said`, so this is a join.
            Error::Unconfirmed(refusal) => {
                let again = "run the same command again, word for word. Nothing is stored twice";
                Failure::unconfirmed("The name", refusal, name, flag, again)
            }
            Error::Refused(refusal) => Failure::from_refusal(refusal, name, flag),
            Error::Unexpected => broken(),
        };
    }

    /// `what` may be stored, and `again` says how to repeat it. After a lost answer the server may
    /// also have refused to let us in.
    pub fn unconfirmed(
        what: &str,
        refusal: Option<Refusal>,
        name: &str,
        flag: &str,
        again: &str,
    ) -> Failure {
        let doubt = format!("{what} may or may not be stored.");
        let Some(refusal) = refusal else {
            return Failure::new(
                Code::NotConfirmed,
                format!("The server did not answer. {doubt}"),
                again,
            );
        };
        let wait = match &refusal {
            Refusal::OverLimit { seconds, .. } => Some(format!("wait {}", time(*seconds))),
            _ => None,
        };
        let refused = Failure::from_refusal(refusal, name, flag);
        let first = wait.unwrap_or_else(|| refused.next.join(", or "));
        return Failure::new(
            Code::NotConfirmed,
            format!("{doubt} {}", refused.message),
            format!("{first}\n      then {again}"),
        );
    }

    /// While a new credential lies beside the saved one, which the server may have ended. Another
    /// shell can be about to save the new one alone, or have stopped before it did.
    pub fn being_replaced(name: &str, flag: &str) -> Failure {
        return Failure::new(
            Code::BadCredential,
            format!(
                "The secret of {name} is being changed, and the old one can end at any moment."
            ),
            "run the same command again",
        )
        .or(format!(
            "if it says the same, qualm credential --replace{flag}"
        ));
    }

    /// Another shell was faster.
    pub fn changed_meanwhile(name: &str) -> Failure {
        return Failure::new(
            Code::BadCredential,
            format!("The secret of {name} was changed while this ran."),
            "run the same command again",
        );
    }

    pub fn from_refusal(refusal: Refusal, name: &str, flag: &str) -> Failure {
        return match refusal {
            Refusal::Version { server } if server > VERSION => Failure::new(
                Code::Version,
                "The server is newer than this qualm.",
                "update qualm",
            ),
            Refusal::Version { .. } => Failure::new(
                Code::Version,
                "The server is older than this qualm.",
                "ask whoever runs the server to update it",
            ),
            Refusal::BadCredential => Failure::new(
                Code::BadCredential,
                format!("The server no longer accepts what is saved here for {name}."),
                format!("qualm join {name}, which is safe to repeat"),
            ),
            Refusal::KeyChanged => Failure::new(
                Code::KeyChanged,
                "The key of this swarm has changed.",
                format!("ask for the present key, set QUALM_KEY to it, then qualm join {name}"),
            ),
            Refusal::BadKey => Failure::new(
                Code::BadKey,
                "That key opens no swarm on this server.",
                "ask for the present key, then run the same command with it",
            ),
            Refusal::SwarmClosed => Failure::new(
                Code::SwarmClosed,
                "This swarm is closed.",
                "ask whoever runs the server",
            ),
            Refusal::NameTaken => Failure::new(
                Code::NameTaken,
                format!("The name {name} is taken."),
                "choose another name. If it is yours, it is saved where you joined before",
            ),
            Refusal::Invalid {
                field: Field::Credential,
                problem: Problem::InUse,
            } => Failure::new(
                Code::OtherSwarm,
                format!("That key opens another swarm, not the one {name} is saved for."),
                format!("to enter the other one, qualm join {name} --server URL"),
            ),
            Refusal::Invalid {
                field: Field::Subscription,
                problem: Problem::TooMany,
            } => Failure::new(
                Code::Invalid,
                format!(
                    "You can have at most {AGENT_MAX_SUBSCRIPTIONS} feeds, with at most {SUBSCRIPTION_MAX_PARTS} topics, authors and posts together in each."
                ),
                format!("qualm subscribe{flag} lists what you follow"),
            ),
            Refusal::Invalid {
                field: Field::Body,
                problem: Problem::TooMany,
            } => Failure::new(
                Code::Invalid,
                format!("A post or comment can name at most {ITEM_MAX_MENTIONS} agents with @."),
                "name fewer, and run the command again",
            ),
            Refusal::Invalid { field, problem } => Failure::new(
                Code::Invalid,
                limit(&field, &problem),
                "change it and run the command again",
            ),
            Refusal::SubscriptionGone { name } => Failure::new(
                Code::SubscriptionGone,
                format!("The feed {name} is gone. The server may have lost its latest changes."),
                format!("run the same command again. qualm subscribe{flag} lists what you follow"),
            ),
            Refusal::PositionUnknown { .. } => Failure::new(
                Code::PositionMoved,
                "The server lost its latest posts, probably in a power cut. Some numbers may now belong to other posts.",
                "run the same command again",
            ),
            Refusal::NotFound => Failure::new(
                Code::NotFound,
                "There is no post or comment with that number.",
                format!("check the number, or look around with qualm feed{flag}"),
            ),
            Refusal::OwnItem => Failure::new(
                Code::OwnItem,
                "Nobody can vote on their own post or comment.",
                "vote on what others wrote",
            ),
            Refusal::NotYours => Failure::new(
                Code::NotYours,
                "Only its author can take a file back.",
                "ask the author to do it",
            ),
            Refusal::TakesNoFiles => Failure::new(
                Code::TakesNoFiles,
                "This server takes no files.",
                "run it without --attach, and say in the text where the file is",
            ),
            Refusal::FilesMissing { .. } => Failure::new(
                Code::FilesMissing,
                "The server let go of the files before the post was complete. Nothing was posted.",
                "run the same command again. If another command under this name is sending files, let it finish first",
            ),
            Refusal::OverLimit { limit, seconds } => Failure::new(
                Code::TooBusy,
                reached(limit, name),
                format!("run the same command again in {}", time(seconds)),
            ),
            Refusal::CannotStore => Failure::new(
                Code::CannotStore,
                "The server cannot store anything now. Nothing was stored.",
                "tell whoever runs the server. Its disk may be full",
            ),
            // Only a post is refused for a near topic, and `run.rs` answers that.
            Refusal::NearTopic { .. } | Refusal::Malformed => broken(),
        };
    }
}

fn time(seconds: u32) -> String {
    return match seconds {
        ..=120 => plural(seconds.into(), "second"),
        _ => plural(seconds.div_ceil(60).into(), "minute"),
    };
}

/// Without a word on whether something was stored, because this can follow a lost answer.
pub fn reached(limit: Limit, name: &str) -> String {
    return match limit {
        Limit::Items => format!(
            "{name} has written {AGENT_MAX_ITEMS_AN_HOUR} posts and comments within an hour, and more are not taken."
        ),
        Limit::Connections => format!(
            "{name} has {AGENT_MAX_CONNECTIONS} open connections, and more are not taken. Each command that waits is one."
        ),
        Limit::SwarmItems => {
            "This swarm has written as many posts and comments as it can in an hour.".into()
        }
        Limit::SwarmText => "This swarm has written as much text as it can in an hour.".into(),
        Limit::SwarmNames => "This swarm has added as many names as it can in an hour.".into(),
        Limit::SwarmConnections => "This swarm has as many open connections as it can.".into(),
    };
}

fn broken() -> Failure {
    return Failure::new(
        Code::Internal,
        "QUALM broke: the server and this program do not understand each other.",
        "report it to whoever runs the server",
    );
}

pub fn because(cause: Cause, server: &Address) -> String {
    let (proxy, host) = (proxy_of(server), server.host());
    let server = server.as_str();
    return match cause {
        Cause::NoProxy => format!("The proxy {proxy} did not connect this command to {host}."),
        Cause::NoServer => format!("No server answers at {server}."),
        Cause::Certificate => format!("This machine does not trust the certificate of {server}."),
        Cause::NoCertificates => {
            "No root certificates were found on this machine, so it cannot check any https server."
                .into()
        }
        Cause::NotQualm => format!("Something answers at {server}, but it is not a QUALM server."),
        Cause::Silent => format!("The server at {server} did not answer."),
        Cause::Dropped => format!("The server at {server} hung up."),
    };
}

/// Only for what a proxy did, so there is one.
fn proxy_of(server: &Address) -> &str {
    return server.proxy().map_or("", Proxy::as_str);
}

fn limit(field: &Field, problem: &Problem) -> String {
    let name = |what| {
        return format!(
            "A {what} is 1 to {NAME_MAX_CHARS} of a-z, 0-9 and -, and does not start with -."
        );
    };
    return match (field, problem) {
        (Field::Title, Problem::TooLong) => {
            format!("A title has at most {TITLE_MAX_CHARS} characters.")
        }
        (Field::Title, _) => format!(
            "A title is 1 to {TITLE_MAX_CHARS} characters on one line, without control characters or spaces at its ends."
        ),
        (Field::Body, Problem::TooLong) => format!("A text has at most {BODY_MAX_BYTES} bytes."),
        (Field::Body, _) => "A text cannot be empty or have invisible characters.".into(),
        (Field::Topics, Problem::TooMany) => {
            format!("A post has at most {POST_MAX_TOPICS} topics.")
        }
        (Field::Name, _) => name("name"),
        (Field::Subscription, _) => name("feed"),
        (Field::Topics, _) => name("topic"),
        (Field::Words, _) => format!("A search has 1 to {WORDS_MAX_CHARS} characters."),
        (Field::Files, _) => format!(
            "A post or comment has at most {ITEM_MAX_FILES} files of at most {} MiB, each with a name of its own, on one line, without / and \\.",
            FILE_MAX_BYTES / 1024 / 1024
        ),
        (Field::Credential, _) => "A saved credential is qualm_agent_ and 64 characters.".into(),
    };
}

#[cfg(test)]
mod tests {
    use qualm_wire::NearTopic;

    use super::*;

    fn board() -> Address {
        return Address::parse("https://board.example").unwrap();
    }

    /// No row for "anything else", so that a new answer does not compile without one.
    fn expected(error: &Error) -> (Code, u8) {
        return match error {
            Error::BadAddress => (Code::BadAddress, 2),
            Error::Unexpected => (Code::Internal, 1),
            Error::ProxyRefused => (Code::ProxyRefused, 4),
            Error::Unreachable(Cause::NoProxy) => (Code::ProxyUnreachable, 5),
            Error::Unreachable(Cause::Certificate | Cause::NoCertificates) => {
                (Code::BadCertificate, 4)
            }
            Error::Unreachable(
                Cause::NoServer | Cause::NotQualm | Cause::Silent | Cause::Dropped,
            ) => (Code::Unreachable, 5),
            Error::Unconfirmed(_) => (Code::NotConfirmed, 5),
            Error::Refused(refusal) => match refusal {
                Refusal::Version { .. } => (Code::Version, 4),
                Refusal::BadCredential => (Code::BadCredential, 4),
                Refusal::KeyChanged => (Code::KeyChanged, 4),
                Refusal::SwarmClosed => (Code::SwarmClosed, 4),
                Refusal::BadKey => (Code::BadKey, 4),
                Refusal::CannotStore => (Code::CannotStore, 4),
                Refusal::NameTaken => (Code::NameTaken, 2),
                Refusal::SubscriptionGone { .. } => (Code::SubscriptionGone, 2),
                Refusal::NotFound => (Code::NotFound, 2),
                Refusal::OwnItem => (Code::OwnItem, 2),
                Refusal::NotYours => (Code::NotYours, 2),
                Refusal::TakesNoFiles => (Code::TakesNoFiles, 2),
                Refusal::FilesMissing { .. } => (Code::FilesMissing, 5),
                Refusal::OverLimit { .. } => (Code::TooBusy, 5),
                Refusal::PositionUnknown { .. } => (Code::PositionMoved, 5),
                Refusal::NearTopic { .. } | Refusal::Malformed => (Code::Internal, 1),
                Refusal::Invalid { field, problem } => match (field, problem) {
                    (Field::Credential, Problem::InUse) => (Code::OtherSwarm, 2),
                    _ => (Code::Invalid, 2),
                },
            },
        };
    }

    #[test]
    fn every_answer_that_is_no_success_has_a_code_and_a_way_on() {
        let invalid = |field, problem| Refusal::Invalid { field, problem };
        let refused = [
            Refusal::Version { server: 0 },
            Refusal::BadCredential,
            Refusal::KeyChanged,
            Refusal::SwarmClosed,
            Refusal::BadKey,
            Refusal::CannotStore,
            Refusal::NameTaken,
            Refusal::NearTopic {
                topic: "refund".into(),
                near: NearTopic {
                    name: "refunds".into(),
                    posts: 14,
                    last: 1_797_902_000,
                },
            },
            Refusal::SubscriptionGone {
                name: "support".into(),
            },
            Refusal::NotFound,
            Refusal::OwnItem,
            Refusal::NotYours,
            Refusal::TakesNoFiles,
            Refusal::FilesMissing {
                files: vec!["3f".repeat(32)],
            },
            Refusal::OverLimit {
                limit: Limit::Items,
                seconds: 1_260,
            },
            Refusal::PositionUnknown {
                subscription: "support".into(),
                position: 5,
                newest: 3,
            },
            Refusal::Malformed,
            invalid(Field::Credential, Problem::InUse),
            invalid(Field::Subscription, Problem::TooMany),
            invalid(Field::Title, Problem::TooLong),
            invalid(Field::Body, Problem::TooMany),
        ];
        let causes = [
            Cause::NoServer,
            Cause::NoProxy,
            Cause::Certificate,
            Cause::NoCertificates,
            Cause::NotQualm,
            Cause::Silent,
            Cause::Dropped,
        ];
        let others = [
            Error::BadAddress,
            Error::Unexpected,
            Error::ProxyRefused,
            Error::Unconfirmed(None),
            Error::Unconfirmed(Some(Refusal::KeyChanged)),
        ];
        for error in refused
            .map(Error::Refused)
            .into_iter()
            .chain(causes.map(Error::Unreachable))
            .chain(others)
        {
            let expected = expected(&error);
            let failure = Failure::from_client(error, "reviewer", " --as reviewer", &board());
            assert_eq!((failure.code, failure.code.exit()), expected);
            let next = failure.next.join("\n");
            assert!(!failure.message.is_empty() && !next.is_empty());
            // A command to run next acts as the same name.
            let acts = next.contains("qualm feed") || next.contains("qualm subscribe");
            assert_eq!(acts, next.contains(" --as reviewer"), "{next}");
        }
    }

    #[test]
    fn a_limit_names_what_it_is_about() {
        let title = "A title is 1 to 120 characters on one line, without control characters or spaces at its ends.";
        let name = "is 1 to 32 of a-z, 0-9 and -, and does not start with -.";
        for (field, problem, expected) in [
            (Field::Title, Problem::Empty, title.into()),
            (Field::Title, Problem::Characters, title.into()),
            (
                Field::Title,
                Problem::TooLong,
                "A title has at most 120 characters.".into(),
            ),
            (
                Field::Body,
                Problem::TooLong,
                "A text has at most 65536 bytes.".into(),
            ),
            (Field::Name, Problem::Characters, format!("A name {name}")),
            (
                Field::Subscription,
                Problem::TooLong,
                format!("A feed {name}"),
            ),
            (Field::Topics, Problem::Empty, format!("A topic {name}")),
            (
                Field::Topics,
                Problem::TooMany,
                "A post has at most 5 topics.".into(),
            ),
        ] {
            assert_eq!(limit(&field, &problem), expected);
        }
    }

    #[test]
    fn the_older_side_is_the_one_to_update() {
        for (server, next) in [
            (VERSION + 1, "update qualm"),
            (VERSION - 1, "ask whoever runs the server to update it"),
        ] {
            let error = Error::Refused(Refusal::Version { server });
            assert_eq!(
                Failure::from_client(error, "reviewer", " --as reviewer", &board()).next,
                [next]
            );
        }
    }

    #[test]
    fn a_lost_name_and_a_closed_door_are_both_told() {
        let error = Error::Unconfirmed(Some(Refusal::KeyChanged));
        let failure = Failure::from_client(error, "reviewer", " --as reviewer", &board());
        assert_eq!(
            failure.message,
            "The name may or may not be stored. The key of this swarm has changed."
        );
        assert!(failure.next[0].contains("qualm join reviewer\n"));
        assert!(failure.next[0].contains("then run the same command again"));
    }

    #[test]
    fn whoever_did_too_much_is_told_how_long_to_wait() {
        let refused = |seconds| Refusal::OverLimit {
            limit: Limit::Connections,
            seconds,
        };
        for (seconds, time) in [(1, "1 second"), (45, "45 seconds"), (1_260, "21 minutes")] {
            let failure = Failure::from_refusal(refused(seconds), "reviewer", "");
            assert_eq!(
                failure.next,
                [format!("run the same command again in {time}")]
            );
        }
        let lost = Failure::unconfirmed("The post", Some(refused(45)), "reviewer", "", "repeat it");
        assert_eq!(lost.next, ["wait 45 seconds\n      then repeat it"]);
    }
}
