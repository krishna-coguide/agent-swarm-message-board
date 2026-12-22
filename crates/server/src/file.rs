use std::collections::{BTreeMap, BTreeSet};
use std::fs::read_to_string;
use std::net::SocketAddr;
use std::num::NonZeroU32;
use std::os::unix::net;
use std::path::{Path, PathBuf};

use qualm_wire::{KEY_PREFIX, NAME_MAX_CHARS, is_hex_64, name_problem};
use serde::Deserialize;

use crate::store::{directory_of, with_suffix};

/// What the server is told by whoever runs it. It holds no secret, so it may be public.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SwarmsFile {
    listen: SocketAddr,
    pub(crate) database: PathBuf,
    files_gib: Option<NonZeroU32>,
    swarms: Vec<Swarm>,
}

/// It has one of the two, never both.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Swarm {
    id: String,
    key_sha256: Option<String>,
    /// Holds nothing but the hash.
    key_sha256_file: Option<PathBuf>,
}

const HOLDS_A_KEY: &str = "it holds `qualm_key_`, with which a key begins: put the key's hash there, and give no file such a name";

/// The hash of each swarm's key, by the ID of the swarm.
pub(crate) type Keys = BTreeMap<String, String>;

/// Needs no server. Files with a hash that cannot be read are no error, nor is a database without
/// its directory: while a system is being built, they are not there yet.
pub fn check(path: &Path) -> Result<String, String> {
    let shown = path.display();
    let file = SwarmsFile::read(path)?;
    let (_, mut unread) = file
        .readable_keys()
        .map_err(|error| format!("{shown}: {error}"))?;
    if !directory_of(&file.database).is_dir() {
        unread.push("the directory of `database` is not there".into());
    }
    if unread.is_empty() {
        return Ok(format!("{shown} is good."));
    }
    let unread = unread.join("; ");
    return Ok(format!(
        "{shown} is good as far as it can be read: {unread}"
    ));
}

/// A swarms file that can be served, with what stands in the files that it names.
#[derive(Clone, PartialEq)]
pub(crate) struct Swarms {
    pub listen: SocketAddr,
    pub database: PathBuf,
    /// For the files in posts, of all swarms together. Without it none are taken.
    pub files_gib: Option<NonZeroU32>,
    pub keys: Keys,
}

impl Swarms {
    pub fn load(path: &Path) -> Result<Swarms, String> {
        let file = SwarmsFile::read(path)?;
        let keys = file.keys();
        return Ok(Swarms {
            keys: keys.map_err(|error| format!("{}: {error}", path.display()))?,
            listen: file.listen,
            database: file.database,
            files_gib: file.files_gib,
        });
    }
}

impl SwarmsFile {
    pub fn read(path: &Path) -> Result<SwarmsFile, String> {
        let shown = path.display();
        let text = read_to_string(path).map_err(|error| format!("cannot read {shown}: {error}"))?;
        return SwarmsFile::parse(&text).map_err(|error| format!("{shown}: {error}"));
    }

    fn parse(text: &str) -> Result<SwarmsFile, String> {
        // Before decoding, because the decoder's own words quote what stands in the wrong place.
        if text.contains(KEY_PREFIX) {
            return Err(HOLDS_A_KEY.into());
        }
        let file: SwarmsFile = serde_json::from_str(text).map_err(|error| error.to_string())?;
        if file.database.starts_with("~") {
            return Err("`database` begins with `~`: write that path out".into());
        }
        // As `Admin::open` will bind it.
        if net::SocketAddr::from_pathname(with_suffix(&file.database, ".admin")).is_err() {
            return Err("the path of `database` is too long: it can have 101 bytes".into());
        }
        return Ok(file);
    }

    fn keys(&self) -> Result<Keys, String> {
        let (keys, unread) = self.readable_keys()?;
        if !unread.is_empty() {
            return Err(unread.join("; "));
        }
        return Ok(keys);
    }

    /// Also says which files with a hash cannot be read.
    fn readable_keys(&self) -> Result<(Keys, Vec<String>), String> {
        let (mut keys, mut unread) = (Keys::new(), Vec::new());
        let mut ids = BTreeSet::new();
        for (place, swarm) in (1..).zip(&self.swarms) {
            let id = &swarm.id;
            if name_problem(id).is_some() {
                // Not what stands there: it could be the key without its prefix.
                return Err(format!(
                    "the ID of swarm {place} is not 1 to {NAME_MAX_CHARS} of a-z, 0-9 and -, or starts with -"
                ));
            }
            if !ids.insert(id) {
                return Err(format!("two swarms have the ID {id}"));
            }
            let (field, hash) = match (&swarm.key_sha256, &swarm.key_sha256_file) {
                (Some(hash), None) => ("key_sha256", hash.clone()),
                (None, Some(path)) => match read_to_string(path) {
                    Ok(text) => ("key_sha256_file", text.trim_end().into()),
                    // Without the path, for the same reason.
                    Err(error) => {
                        unread.push(format!("key_sha256_file of {id} cannot be read: {error}"));
                        continue;
                    }
                },
                _ => {
                    return Err(format!(
                        "{id} needs either key_sha256 or key_sha256_file, and not both"
                    ));
                }
            };
            if hash.contains(KEY_PREFIX) {
                return Err(format!("{field} of {id}: {HOLDS_A_KEY}"));
            }
            if !is_hex_64(&hash) {
                return Err(format!(
                    "{field} of {id} is not 64 lowercase hex characters"
                ));
            }
            if keys.values().any(|other| *other == hash) {
                return Err(format!("{id} has the same key as another swarm"));
            }
            keys.insert(id.clone(), hash);
        }
        return Ok((keys, unread));
    }
}

#[cfg(test)]
mod tests {
    use qualm_wire::Key;
    use serde_json::{Value, json};

    use super::*;
    use crate::store::tests::place;

    fn file(swarms: Value) -> Value {
        return json!({"listen": "127.0.0.1:0", "database": "/tmp/qualm.db", "swarms": swarms});
    }

    fn keys(file: &Value) -> Result<Keys, String> {
        return SwarmsFile::parse(&file.to_string())?.keys();
    }

    #[test]
    fn a_broken_file_is_refused() {
        let (_place, path) = place();
        let (one, two) = ("1".repeat(64), "2".repeat(64));
        std::fs::write(&path, format!("{two}\n")).unwrap();
        let good = file(json!([
            {"id": "atlas", "key_sha256": one}, {"id": "sales", "key_sha256_file": path},
        ]));
        let expected =
            [("atlas", &one), ("sales", &two)].map(|(id, hash)| (id.into(), hash.clone()));
        assert_eq!(keys(&good), Ok(expected.into()));

        let mut unknown_field = good.clone();
        unknown_field["port"] = json!(7117);
        let mut no_room = good.clone();
        no_room["files_gib"] = json!(0);
        for broken in [
            unknown_field,
            file(json!([{"id": "atlas", "key_sha256": one, "name": "Atlas"}])),
            file(json!([{"id": "Atlas", "key_sha256": one}])),
            file(json!([{"id": "atlas", "key_sha256": "A".repeat(64)}])),
            file(json!([{"id": "atlas", "key_sha256": one}, {"id": "atlas", "key_sha256": two}])),
            file(json!([{"id": "atlas", "key_sha256": one}, {"id": "sales", "key_sha256": one}])),
            file(json!([{"id": "atlas"}])),
            file(json!([{"id": "atlas", "key_sha256": two, "key_sha256_file": path}])),
            file(
                json!([{"id": "atlas", "key_sha256": two}, {"id": "sales", "key_sha256_file": path}]),
            ),
            file(json!([{"id": "atlas", "key_sha256_file": "/nowhere"}])),
            no_room,
        ] {
            assert!(keys(&broken).is_err(), "{broken}");
        }
    }

    #[test]
    fn the_place_of_the_database_is_checked() {
        let (_place, path) = place();
        let here = path.parent().unwrap().to_str().unwrap();
        let of_length = |length: usize| format!("{here}/{}", "x".repeat(length - here.len() - 1));
        for (database, found) in [
            (format!("{here}/qualm.db"), Ok(" is good.")),
            (of_length(101), Ok(" is good.")),
            (of_length(102), Err("101 bytes")),
            ("~/qualm/qualm.db".into(), Err("`~`")),
            // While a system is being built.
            (format!("{here}/later/qualm.db"), Ok("directory")),
        ] {
            let mut swarms = file(json!([]));
            swarms["database"] = json!(database);
            std::fs::write(&path, swarms.to_string()).unwrap();
            match (check(&path), found) {
                (Ok(said), Ok(words)) | (Err(said), Err(words)) => {
                    assert!(said.contains(words), "{database}: {said}");
                }
                (said, _) => panic!("{database}: {said:?}"),
            }
        }
    }

    #[test]
    fn a_key_in_the_file_is_not_shown() {
        let (_place, path) = place();
        let key = Key::from_random([1; 32]).0;
        // What `qualm-server key` prints.
        std::fs::write(&path, format!("{key}\n{}\n", "1".repeat(64))).unwrap();
        for misplaced in [
            file(json!([key])),
            file(json!([{"id": key, "key_sha256": "1".repeat(64)}])),
            file(json!([{"id": "atlas", "key_sha256": key}])),
            file(json!([{"id": "atlas", key.as_str(): "1".repeat(64)}])),
            file(json!([{"id": "atlas", "key_sha256_file": path}])),
        ] {
            let error = keys(&misplaced).unwrap_err();
            assert!(error.contains("the key's hash"), "{error}");
            assert!(!error.contains(&key), "{error}");
        }

        let bare = key.strip_prefix(KEY_PREFIX).unwrap();
        for misplaced in [
            json!({"id": bare, "key_sha256": "1".repeat(64)}),
            json!({"id": "atlas", "key_sha256_file": bare}),
        ] {
            let error = keys(&file(json!([misplaced]))).unwrap_err();
            assert!(!error.contains(bare), "{error}");
        }
    }
}
