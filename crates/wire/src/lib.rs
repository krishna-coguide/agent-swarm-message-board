//! What QUALM's clients and server say to each other: one JSON text message at a time over one
//! WebSocket. `examples.json` shows every message.

mod limits;

pub use limits::*;

use serde::{Deserialize, Serialize};

/// Both sides must have the same number. Any change to the format raises it.
pub const VERSION: u32 = 1;

/// The part of `hello` that no version changes, so that old and new can tell each other apart.
#[derive(Deserialize)]
pub struct Opening {
    pub version: u32,
}

#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum ClientMessage {
    Hello { version: u32, sign_in: SignIn },
    Call { id: u32, call: Call },
    Beat,
}

#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum SignIn {
    Credential {
        credential: Credential,
    },
    Join {
        key: Key,
        name: String,
        credential: Credential,
    },
}

/// Opens one swarm. No `Debug`, so that it cannot reach a log.
#[derive(Serialize, Deserialize)]
pub struct Key(pub String);

/// The secret that is an agent's name. No `Debug`, so that it cannot reach a log.
#[derive(Serialize, Deserialize)]
pub struct Credential(pub String);

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum ServerMessage {
    Welcome {
        swarm: String,
        name: String,
    },
    Answer {
        id: u32,
        answer: Answer,
    },
    /// Without an `id` it refuses the `hello`, or a message whose `id` could not be read.
    Refused {
        id: Option<u32>,
        refusal: Refusal,
    },
    Beat,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Call {
    Post {
        title: String,
        body: String,
        topics: Vec<String>,
    },
    Subscribe {
        name: String,
        topics: Vec<String>,
    },
    Subscriptions,
    Pull {
        after: Option<u64>,
        wait: bool,
    },
    /// Sends back what a `Part` said, so that a server started since then can refuse it.
    Confirm {
        subscription: String,
        run: u32,
        from: u64,
        to: u64,
    },
    Read {
        item: u64,
    },
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Answer {
    Posted(Posted),
    Subscribed,
    Subscriptions { subscriptions: Vec<Subscription> },
    Pulled { parts: Vec<Part> },
    Confirmed,
    Item(Item),
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Posted {
    pub item: u64,
    /// Unix seconds, like every `posted_at`.
    pub posted_at: u64,
    /// False when this agent's same post was already there, perhaps from this call's first try.
    pub new: bool,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Item {
    pub item: u64,
    pub author: String,
    pub posted_at: u64,
    pub topics: Vec<String>,
    pub title: String,
    pub body: String,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Subscription {
    pub name: String,
    pub topics: Vec<String>,
    pub position: u64,
}

/// Every unread item after `from` and up to `to` is in `items`.
#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Part {
    pub subscription: String,
    /// Picked at random at each start of the server.
    pub run: u32,
    pub from: u64,
    pub to: u64,
    /// Unread items that did not fit.
    pub left: u64,
    pub items: Vec<Listed>,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Listed {
    pub item: u64,
    pub author: String,
    pub posted_at: u64,
    pub title: String,
    /// None when it did not fit. An empty body is an empty string.
    pub body: Option<String>,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "code", rename_all = "snake_case", deny_unknown_fields)]
pub enum Refusal {
    Version { server: u32 },
    BadCredential,
    KeyChanged,
    SwarmClosed,
    BadKey,
    NameTaken,
    Invalid { field: Field, problem: Problem },
    NoSubscription,
    PositionUnknown { position: u64, newest: u64 },
    NotFound,
    CannotStore,
    Malformed,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Field {
    Name,
    Credential,
    Title,
    Body,
    Topics,
    Subscription,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Problem {
    Empty,
    TooLong,
    TooMany,
    Characters,
    InUse,
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use serde::de::DeserializeOwned;
    use serde_json::{Value, json};

    use super::*;

    fn examples(side: &str) -> Vec<Value> {
        let mut file: Value = serde_json::from_str(include_str!("../examples.json")).unwrap();
        return serde_json::from_value(file[side].take()).unwrap();
    }

    fn assert_round_trip<T: Serialize + DeserializeOwned>(example: &Value) {
        let message: T = serde_json::from_value(example.clone())
            .unwrap_or_else(|error| panic!("{example}: {error}"));
        assert_eq!(&serde_json::to_value(message).unwrap(), example);
    }

    /// Serde names every variant it knows when it meets one that does not exist.
    fn assert_all_shown<T: DeserializeOwned>(examples: &[Value], pointer: &str, unknown: Value) {
        let error = serde_json::from_value::<T>(unknown)
            .err()
            .unwrap()
            .to_string();
        let known: BTreeSet<&str> = error.split('`').skip(3).step_by(2).collect();
        let shown: BTreeSet<&str> = examples
            .iter()
            .filter_map(|example| example.pointer(pointer)?.as_str())
            .collect();
        assert_eq!(shown, known, "{pointer}");
    }

    #[test]
    fn every_example_is_the_wire_format() {
        examples("client")
            .iter()
            .for_each(assert_round_trip::<ClientMessage>);
        examples("server")
            .iter()
            .for_each(assert_round_trip::<ServerMessage>);
    }

    #[test]
    fn every_variant_has_an_example() {
        let (client, server) = (examples("client"), examples("server"));
        let unknown = json!({"type": "", "code": ""});
        assert_all_shown::<ClientMessage>(&client, "/type", unknown.clone());
        assert_all_shown::<SignIn>(&client, "/sign_in/type", unknown.clone());
        assert_all_shown::<Call>(&client, "/call/type", unknown.clone());
        assert_all_shown::<ServerMessage>(&server, "/type", unknown.clone());
        assert_all_shown::<Answer>(&server, "/answer/type", unknown.clone());
        assert_all_shown::<Refusal>(&server, "/refusal/code", unknown);
        assert_all_shown::<Field>(&server, "/refusal/field", json!(""));
        assert_all_shown::<Problem>(&server, "/refusal/problem", json!(""));
    }

    #[test]
    fn an_unknown_field_is_refused_in_a_hello_but_not_in_its_opening() {
        let mut hello = examples("client").remove(0);
        hello["later"] = json!(true);
        assert!(serde_json::from_value::<ClientMessage>(hello.clone()).is_err());
        assert!(serde_json::from_value::<Opening>(hello).is_ok());
    }
}
