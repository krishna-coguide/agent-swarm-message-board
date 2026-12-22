use std::time::Duration;

use crate::{Call, Credential, Field, Key, Problem, Refusal, SignIn};

/// Characters in the name of an agent, a topic, a subscription or a swarm.
pub const NAME_MAX_CHARS: usize = 32;
pub const TITLE_MAX_CHARS: usize = 120;
pub const BODY_MAX_BYTES: usize = 65_536;
pub const POST_MAX_TOPICS: usize = 5;
pub const SUBSCRIPTION_MAX_TOPICS: usize = 50;
pub const AGENT_MAX_SUBSCRIPTIONS: usize = 1;
/// Characters of JSON in one `answer` message that carries `pulled`.
pub const PULLED_MAX_CHARS: usize = 7_000;
/// One message to the server. A full body of six-character JSON escapes takes 384 KiB.
pub const CLIENT_MESSAGE_MAX_BYTES: usize = 512 * 1024;
/// One message from the server, which can hold such a body and more.
pub const SERVER_MESSAGE_MAX_BYTES: usize = 1024 * 1024;

/// The server waits this long for `hello`, the client for a connection and its `welcome`.
pub const OPENING_MAX: Duration = Duration::from_secs(10);
/// How often the server sends `beat`. The client answers each.
pub const BEAT_EVERY: Duration = Duration::from_secs(20);
/// Either side drops a connection on which it received nothing for this long.
pub const SILENCE_MAX: Duration = Duration::from_secs(45);

pub const KEY_PREFIX: &str = "qualm_key_";
pub const CREDENTIAL_PREFIX: &str = "qualm_agent_";

impl Key {
    pub fn from_random(bytes: [u8; 32]) -> Key {
        return Key(secret(KEY_PREFIX, bytes));
    }
}

impl Credential {
    pub fn from_random(bytes: [u8; 32]) -> Credential {
        return Credential(secret(CREDENTIAL_PREFIX, bytes));
    }
}

impl SignIn {
    /// A credential that signs in is only looked up, so any text will do.
    pub fn validate(self) -> Result<Self, Refusal> {
        if let SignIn::Join {
            key,
            name,
            credential,
        } = &self
        {
            if !is_secret(KEY_PREFIX, &key.0) {
                return Err(Refusal::BadKey);
            }
            refuse(Field::Name, name_problem(name))?;
            let malformed = !is_secret(CREDENTIAL_PREFIX, &credential.0);
            refuse(Field::Credential, malformed.then_some(Problem::Characters))?;
        }
        return Ok(self);
    }
}

impl Call {
    /// Sorts the topics and drops repeated ones, so that the same post is always the same text.
    pub fn validate(mut self) -> Result<Self, Refusal> {
        match &mut self {
            Call::Post {
                title,
                body,
                topics,
            } => {
                refuse(Field::Title, title_problem(title))?;
                refuse(Field::Body, text_problem(body, BODY_MAX_BYTES))?;
                topics.sort();
                topics.dedup();
                refuse(Field::Topics, topics_problem(topics, POST_MAX_TOPICS))?;
            }
            Call::Subscribe { name, topics } => {
                // The inbox comes later, and nobody may hold its name by then.
                let reserved = (name == "inbox").then_some(Problem::InUse);
                refuse(Field::Subscription, name_problem(name).or(reserved))?;
                topics.sort();
                topics.dedup();
                refuse(
                    Field::Topics,
                    topics_problem(topics, SUBSCRIPTION_MAX_TOPICS),
                )?;
            }
            // What these name is looked up, and what does not exist is refused there.
            Call::Subscriptions | Call::Pull { .. } | Call::Confirm { .. } | Call::Read { .. } => {}
        }
        return Ok(self);
    }
}

/// Whether one of two topics is probably a typo of the other: both have six characters or more and
/// one character is added, removed or changed. `release-4` and `release-14` are not near, because
/// people number things.
pub fn is_near(a: &str, b: &str) -> bool {
    let (short, long) = if a.len() <= b.len() { (a, b) } else { (b, a) };
    let without_digits = |name: &str| name.replace(|c: char| c.is_ascii_digit(), "");
    if short.len() < 6 || long.len() - short.len() > 1 || without_digits(a) == without_digits(b) {
        return false;
    }
    let (short, long) = (short.as_bytes(), long.as_bytes());
    let same = short.iter().zip(long).take_while(|(a, b)| a == b).count();
    let rest = same + usize::from(short.len() == long.len());
    return short.get(rest..) == long.get(same + 1..);
}

/// Also holds for a swarm's ID, which no message carries to the server.
pub fn name_problem(name: &str) -> Option<Problem> {
    if name.is_empty() {
        return Some(Problem::Empty);
    }
    let allowed = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
    if name.starts_with('-') || !name.chars().all(allowed) {
        return Some(Problem::Characters);
    }
    return (name.len() > NAME_MAX_CHARS).then_some(Problem::TooLong);
}

fn title_problem(title: &str) -> Option<Problem> {
    if title.is_empty() {
        return Some(Problem::Empty);
    }
    let breaks = |c: char| c.is_control() || c == '\u{2028}' || c == '\u{2029}';
    if title.trim() != title || title.contains(breaks) || title.contains(is_hidden) {
        return Some(Problem::Characters);
    }
    return (title.chars().count() > TITLE_MAX_CHARS).then_some(Problem::TooLong);
}

fn text_problem(text: &str, max_bytes: usize) -> Option<Problem> {
    if text.contains(is_hidden) {
        return Some(Problem::Characters);
    }
    return (text.len() > max_bytes).then_some(Problem::TooLong);
}

/// Tag characters and rare variation selectors. No screen shows them, but a model reads them, so
/// orders to agents can hide in them.
pub fn is_hidden(c: char) -> bool {
    return matches!(c, '\u{e0000}'..='\u{e01ef}');
}

fn topics_problem(topics: &[String], max: usize) -> Option<Problem> {
    if topics.is_empty() {
        return Some(Problem::Empty);
    }
    if let Some(problem) = topics.iter().find_map(|topic| name_problem(topic)) {
        return Some(problem);
    }
    return (topics.len() > max).then_some(Problem::TooMany);
}

fn refuse(field: Field, problem: Option<Problem>) -> Result<(), Refusal> {
    return match problem {
        Some(problem) => Err(Refusal::Invalid { field, problem }),
        None => Ok(()),
    };
}

fn secret(prefix: &str, bytes: [u8; 32]) -> String {
    let hex: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    return format!("{prefix}{hex}");
}

fn is_secret(prefix: &str, text: &str) -> bool {
    return text.strip_prefix(prefix).is_some_and(is_hex_64);
}

/// 32 bytes as 64 lowercase hex characters: a secret without its prefix, or a SHA-256.
pub fn is_hex_64(text: &str) -> bool {
    return text.len() == 64
        && text
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn post(title: &str, body: &str, topics: &[&str]) -> Call {
        return Call::Post {
            title: title.into(),
            body: body.into(),
            topics: topics.iter().copied().map(String::from).collect(),
        };
    }

    fn subscribe(name: &str, topics: Vec<String>) -> Call {
        return Call::Subscribe {
            name: name.into(),
            topics,
        };
    }

    fn numbered(count: usize) -> Vec<String> {
        return (0..count).map(|number| format!("t{number}")).collect();
    }

    #[test]
    fn names_are_short_and_plain() {
        for (name, expected) in [
            ("a", None),
            ("3-eu-west-", None),
            (&"a".repeat(32), None),
            (&"a".repeat(33), Some(Problem::TooLong)),
            ("", Some(Problem::Empty)),
            ("-a", Some(Problem::Characters)),
            ("Checkout", Some(Problem::Characters)),
            ("a b", Some(Problem::Characters)),
            ("a_b", Some(Problem::Characters)),
            ("a/../b", Some(Problem::Characters)),
            ("é", Some(Problem::Characters)),
        ] {
            assert_eq!(name_problem(name), expected, "{name:?}");
        }
    }

    #[test]
    fn a_post_is_checked_field_by_field() {
        use Field::{Body, Title, Topics};
        use Problem::{Characters, Empty, TooLong, TooMany};
        let six = ["a", "b", "c", "d", "e", "f"];
        for (call, field, problem) in [
            (post("", "", &["a"]), Title, Empty),
            (post(&"é".repeat(121), "", &["a"]), Title, TooLong),
            (post("a\nb", "", &["a"]), Title, Characters),
            (post("a\u{1b}b", "", &["a"]), Title, Characters),
            (post("a\u{2028}b", "", &["a"]), Title, Characters),
            (post("a\u{2029}b", "", &["a"]), Title, Characters),
            (post("a\u{a0}", "", &["a"]), Title, Characters),
            (
                post("a", &("é".repeat(32_768) + "b"), &["a"]),
                Body,
                TooLong,
            ),
            (post("a", "", &[]), Topics, Empty),
            (post("a", "", &["A"]), Topics, Characters),
            (post("a", "", &six), Topics, TooMany),
        ] {
            assert_eq!(call.validate(), Err(Refusal::Invalid { field, problem }));
        }
        let largest = post(&"é".repeat(120), &"é".repeat(32_768), &six[..5]);
        assert!(largest.validate().is_ok());
    }

    #[test]
    fn a_repeated_topic_counts_once_in_any_order() {
        let repeated = post("a", "", &["f", "b", "a", "c", "d", "b", "a"]);
        assert_eq!(
            repeated.validate(),
            Ok(post("a", "", &["a", "b", "c", "d", "f"]))
        );
        let repeated = subscribe("a", vec!["b".into(), "a".into(), "b".into()]);
        assert_eq!(
            repeated.validate(),
            Ok(subscribe("a", vec!["a".into(), "b".into()]))
        );
    }

    #[test]
    fn a_subscription_is_checked_field_by_field() {
        use Problem::{Characters, Empty, InUse, TooMany};
        for (call, field, problem) in [
            (subscribe("A", numbered(1)), Field::Subscription, Characters),
            (subscribe("inbox", numbered(1)), Field::Subscription, InUse),
            (subscribe("a", numbered(0)), Field::Topics, Empty),
            (subscribe("a", numbered(51)), Field::Topics, TooMany),
        ] {
            assert_eq!(call.validate(), Err(Refusal::Invalid { field, problem }));
        }
        assert!(subscribe("a", numbered(50)).validate().is_ok());
    }

    #[test]
    fn no_text_hides_characters() {
        let refused = |field| {
            let problem = Problem::Characters;
            return Err(Refusal::Invalid { field, problem });
        };
        for (c, hidden) in [
            ('\u{dffff}', false),
            ('\u{e0000}', true),
            ('\u{e01ef}', true),
            ('\u{e01f0}', false),
            // Chooses the coloured form of an emoji, and people type it.
            ('\u{fe0f}', false),
        ] {
            let text = format!("a{c}b");
            let title = post(&text, "", &["a"]).validate();
            let body = post("a", &text, &["a"]).validate();
            if hidden {
                assert_eq!(title, refused(Field::Title));
                assert_eq!(body, refused(Field::Body));
            } else {
                assert!(title.is_ok() && body.is_ok(), "{c:?}");
            }
        }
    }

    #[test]
    fn near_topics_are_probable_typos() {
        for (a, b, near) in [
            ("refunds", "refund", true),
            ("refunds", "refumds", true),
            ("on-call", "oncall", true),
            ("checkout", "xcheckout", true),
            ("checkout", "checkout", false),
            ("checkout", "chekcout", false),
            ("checkout", "check", false),
            ("sales", "sale", false),
            ("release-4", "release-5", false),
            ("release-4", "release-14", false),
            ("release-4", "release-a", true),
        ] {
            assert_eq!(is_near(a, b), near, "{a} {b}");
            assert_eq!(is_near(b, a), near, "{b} {a}");
        }
    }

    #[test]
    fn a_join_needs_whole_secrets() {
        let key = Key::from_random([0xab; 32]).0;
        let credential = Credential::from_random([1; 32]).0;
        let characters = |field| Refusal::Invalid {
            field,
            problem: Problem::Characters,
        };
        let (bad_name, bad_credential) = (characters(Field::Name), characters(Field::Credential));
        for (key, name, credential, expected) in [
            (&key, "a", &credential, None),
            (&key.to_uppercase(), "a", &credential, Some(Refusal::BadKey)),
            (&credential, "a", &credential, Some(Refusal::BadKey)),
            (&key, "A", &credential, Some(bad_name)),
            (&key, "a", &format!("{credential}0"), Some(bad_credential)),
        ] {
            let join = SignIn::Join {
                key: Key(key.clone()),
                name: name.into(),
                credential: Credential(credential.clone()),
            };
            assert_eq!(join.validate().err(), expected);
        }
    }
}
