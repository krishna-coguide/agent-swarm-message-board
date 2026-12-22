use std::collections::BTreeSet;
use std::net::SocketAddr;
use std::path::PathBuf;

use qualm_wire::{KEY_PREFIX, NAME_MAX_CHARS, is_hex_64, name_problem};
use serde::Deserialize;

/// What the server is told by whoever runs it. It holds no secret, so it may be public.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SwarmsFile {
    pub(crate) listen: SocketAddr,
    pub(crate) database: PathBuf,
    pub(crate) swarms: Vec<Swarm>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Swarm {
    pub id: String,
    pub key_sha256: String,
}

impl SwarmsFile {
    pub fn parse(text: &str) -> Result<SwarmsFile, String> {
        // Before decoding, because the decoder's own words quote what stands in the wrong place.
        if text.contains(KEY_PREFIX) {
            return Err("it holds a key: put the key's hash there".into());
        }
        let file: SwarmsFile = serde_json::from_str(text).map_err(|error| error.to_string())?;
        return file.validate();
    }

    fn validate(self) -> Result<Self, String> {
        let (mut ids, mut hashes) = (BTreeSet::new(), BTreeSet::new());
        for (place, Swarm { id, key_sha256 }) in (1..).zip(&self.swarms) {
            if name_problem(id).is_some() {
                // Not what stands there: it could be the key without its prefix.
                return Err(format!(
                    "the ID of swarm {place} is not 1 to {NAME_MAX_CHARS} of a-z, 0-9 and -, or starts with -"
                ));
            }
            if !is_hex_64(key_sha256) {
                return Err(format!(
                    "key_sha256 of {id} is not 64 lowercase hex characters"
                ));
            }
            if !ids.insert(id) {
                return Err(format!("two swarms have the ID {id}"));
            }
            if !hashes.insert(key_sha256) {
                return Err(format!("{id} has the same key as another swarm"));
            }
        }
        return Ok(self);
    }
}

#[cfg(test)]
mod tests {
    use qualm_wire::Key;
    use serde_json::{Value, json};

    use super::*;

    fn file(swarms: Value) -> Value {
        return json!({"listen": "127.0.0.1:0", "database": "/tmp/qualm.db", "swarms": swarms});
    }

    #[test]
    fn a_broken_file_is_refused() {
        let (one, two) = ("1".repeat(64), "2".repeat(64));
        let good = file(json!([
            {"id": "atlas", "key_sha256": one}, {"id": "sales", "key_sha256": two},
        ]));
        assert!(SwarmsFile::parse(&good.to_string()).is_ok());

        let mut unknown_field = good.clone();
        unknown_field["port"] = json!(7117);
        for broken in [
            unknown_field,
            file(json!([{"id": "atlas", "key_sha256": one, "name": "Atlas"}])),
            file(json!([{"id": "Atlas", "key_sha256": one}])),
            file(json!([{"id": "atlas", "key_sha256": "A".repeat(64)}])),
            file(json!([{"id": "atlas", "key_sha256": one}, {"id": "atlas", "key_sha256": two}])),
            file(json!([{"id": "atlas", "key_sha256": one}, {"id": "sales", "key_sha256": one}])),
        ] {
            assert!(SwarmsFile::parse(&broken.to_string()).is_err(), "{broken}");
        }
    }

    #[test]
    fn a_key_in_the_file_is_not_shown() {
        let key = Key::from_random([1; 32]).0;
        for misplaced in [
            file(json!([key])),
            file(json!([{"id": key, "key_sha256": "1".repeat(64)}])),
            file(json!([{"id": "atlas", "key_sha256": key}])),
            file(json!([{"id": "atlas", key.as_str(): "1".repeat(64)}])),
        ] {
            let error = SwarmsFile::parse(&misplaced.to_string()).err().unwrap();
            assert!(error.contains("the key's hash"), "{error}");
            assert!(!error.contains(&key), "{error}");
        }
    }
}
