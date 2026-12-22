// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::collections::BTreeMap;
use std::fs::read_to_string;
use std::net::SocketAddr;
use std::num::NonZeroU32;
use std::os::unix::net;
use std::path::{Path, PathBuf, absolute};

use qualm_wire::{KEY_PREFIX, NAME_MAX_CHARS, is_hex_64, name_problem};
use serde::Deserialize;
use toml::Spanned;

use crate::store::{directory_of, with_suffix};

/// What the server is told by whoever runs it. It holds no secret, so it may be public.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SwarmsFile {
    listen: SocketAddr,
    pub(crate) database: PathBuf,
    files_gib: Option<NonZeroU32>,
    /// By their ID. Needed also when there are none: a file that is cut off while somebody writes it
    /// would else close every swarm.
    swarms: BTreeMap<Spanned<String>, Swarm>,
}

/// It has one of the two, never both.
#[derive(Deserialize)]
#[serde(deny_unknown_fields, expecting = "a table with `key_sha256`")]
struct Swarm {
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
    if file.database.is_dir() {
        return Err(format!(
            "{shown}: `database` is a directory: name a file in it"
        ));
    }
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
        let failed = |error| format!("cannot read {shown}: {error}");
        let text = read_to_string(path).map_err(failed)?;
        // If it is a link, the directory of the link.
        let path = absolute(path).map_err(failed)?;
        return SwarmsFile::parse(&text, directory_of(&path))
            .map_err(|error| format!("{shown}: {error}"));
    }

    /// Paths that do not begin with `/` count from `directory`.
    pub(crate) fn parse(text: &str, directory: &Path) -> Result<SwarmsFile, String> {
        if let Some(at) = text.find(KEY_PREFIX) {
            return Err(format!("line {}: {HOLDS_A_KEY}", line(text, at)));
        }
        let mut file: SwarmsFile =
            toml::from_str(text).map_err(|error| without_values(text, &error))?;
        for (id, swarm) in &mut file.swarms {
            if name_problem(id.get_ref()).is_some() {
                // Not what stands there: it could be the key without its prefix.
                return Err(format!(
                    "line {}: the ID of a swarm is 1 to {NAME_MAX_CHARS} of a-z, 0-9 and -, and does not start with -",
                    line(text, id.span().start)
                ));
            }
            if let Some(path) = &mut swarm.key_sha256_file {
                *path = directory.join(&path);
            }
        }
        if file.database.starts_with("~") {
            return Err("`database` begins with `~`: write that path out".into());
        }
        file.database = directory.join(file.database);
        // As `Admin::open` will bind it.
        if net::SocketAddr::from_pathname(with_suffix(&file.database, ".admin")).is_err() {
            return Err(
                "the path of `database`, with its directory, is too long: it can have 101 bytes"
                    .into(),
            );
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
        for (id, swarm) in &self.swarms {
            let id = id.get_ref();
            let (field, hash) = match (&swarm.key_sha256, &swarm.key_sha256_file) {
                (Some(hash), None) => ("key_sha256", hash.clone()),
                (None, Some(path)) => match read_to_string(path) {
                    Ok(text) => ("key_sha256_file", text.trim_end().into()),
                    // Without the path, which could be the key.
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

/// Counted from 1.
fn line(text: &str, at: usize) -> usize {
    return 1 + text.bytes().take(at).filter(|byte| *byte == b'\n').count();
}

/// The decoder's words without what stands in the file, which could be the key without its prefix.
/// They quote it only before the last `, expected `.
fn without_values(text: &str, error: &toml::de::Error) -> String {
    let message = match error.message().rsplit_once(", expected ") {
        // Often a field for all swarms, below the table of one.
        Some((found, expected)) if found.starts_with("unknown field") => {
            format!("a field that does not belong in this table, expected {expected}")
        }
        Some((_, expected)) => format!("expected {expected}"),
        None => error.message().into(),
    };
    return match error.span() {
        Some(span) => format!("line {}: {message}", line(text, span.start)),
        None => message,
    };
}

#[cfg(test)]
mod tests {
    use qualm_wire::Key;

    use super::*;
    use crate::store::tests::place;

    const HEAD: &str = "listen = \"127.0.0.1:0\"\ndatabase = \"qualm.db\"\n";

    fn keys(text: &str) -> Result<Keys, String> {
        return SwarmsFile::parse(text, Path::new("/tmp"))?.keys();
    }

    #[test]
    fn a_broken_file_is_refused() {
        let (_place, path) = place();
        let (one, two) = ("1".repeat(64), "2".repeat(64));
        std::fs::write(&path, format!("{two}\n")).unwrap();
        let atlas = format!("{HEAD}[swarms.atlas]\nkey_sha256 = \"{one}\"\n");
        let good = format!("{atlas}[swarms.sales]\nkey_sha256_file = {path:?}\n");
        let expected =
            [("atlas", &one), ("sales", &two)].map(|(id, hash)| (id.into(), hash.clone()));
        assert_eq!(keys(&good), Ok(expected.into()));

        for (broken, words) in [
            (
                format!("port = 7117\n{good}"),
                "line 1: a field that does not belong",
            ),
            (
                format!("files_gib = 0\n{good}"),
                "line 1: expected a nonzero",
            ),
            (
                format!("{atlas}files_gib = 5\n"),
                "line 5: a field that does not belong",
            ),
            (atlas.replace("atlas", "Atlas"), "line 3: the ID"),
            (format!("{atlas}{atlas}"), "line 7: duplicate key"),
            (atlas.replace(&format!("\"{one}\""), &one), "line 4: "),
            // Cut off while somebody writes it.
            (HEAD.into(), "missing field `swarms`"),
            (atlas.replace(&one, &"A".repeat(64)), "64 lowercase hex"),
            (
                format!("{atlas}[swarms.sales]\nkey_sha256 = \"{one}\""),
                "the same key",
            ),
            (format!("{HEAD}[swarms.atlas]"), "either"),
            (format!("{atlas}key_sha256_file = {path:?}"), "either"),
            (good.replace(&one, &two), "the same key"),
            (
                format!("{HEAD}[swarms.atlas]\nkey_sha256_file = \"gone\""),
                "cannot be read",
            ),
        ] {
            let error = keys(&broken).unwrap_err();
            assert!(error.contains(words), "{broken}{error}");
        }
    }

    #[test]
    fn the_place_of_the_database_is_checked() {
        let (_place, path) = place();
        let here = path.parent().unwrap().to_str().unwrap();
        let of_length = |length: usize| format!("{here}/{}", "x".repeat(length - here.len() - 1));
        for (database, found) in [
            (format!("{here}/qualm.db"), Ok(" is good.")),
            // Wherever this runs, it counts from the directory of the file.
            ("qualm.db".into(), Ok(" is good.")),
            (".".into(), Err("is a directory")),
            (of_length(101), Ok(" is good.")),
            (of_length(102), Err("101 bytes")),
            ("x".repeat(101), Err("101 bytes")),
            ("~/qualm/qualm.db".into(), Err("`~`")),
            // While a system is being built.
            ("later/qualm.db".into(), Ok("directory")),
        ] {
            let text = format!("listen = \"127.0.0.1:0\"\ndatabase = \"{database}\"\n[swarms]\n");
            std::fs::write(&path, text).unwrap();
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
        let (key, hash) = (Key::from_random([1; 32]).0, "1".repeat(64));
        let bare = key.strip_prefix(KEY_PREFIX).unwrap();
        for misplaced in [
            // What `qualm-server key` prints.
            format!("KEY\n{hash}\n"),
            format!("KEY = 1\n{HEAD}[swarms]"),
            format!("files_gib = \"KEY\"\n{HEAD}[swarms]"),
            format!("files_gib = \"x, expected KEY\"\n{HEAD}[swarms]"),
            format!("{HEAD}[swarms]\natlas = \"KEY\""),
            format!("{HEAD}[swarms.\"KEY, expected KEY\"]\nkey_sha256 = \"{hash}\""),
            format!("{HEAD}[swarms.KEY]\nkey_sha256 = \"{hash}\""),
            format!("{HEAD}[swarms.atlas]\nKEY = \"{hash}\""),
            format!("{HEAD}[swarms.atlas]\nkey_sha256 = KEY"),
            format!("{HEAD}[swarms.atlas]\nkey_sha256_file = \"KEY\""),
        ] {
            let error = keys(&misplaced.replace("KEY", &key)).unwrap_err();
            assert!(error.contains("the key's hash"), "{error}");
            assert!(!error.contains(bare), "{error}");
            // Then only the decoder can find the fault.
            let error = keys(&misplaced.replace("KEY", bare)).unwrap_err();
            assert!(!error.contains(bare), "{misplaced}: {error}");
        }

        std::fs::write(&path, &key).unwrap();
        let file = format!("{HEAD}[swarms.atlas]\nkey_sha256_file = {path:?}");
        let error = keys(&file).unwrap_err();
        assert!(
            error.contains("the key's hash") && !error.contains(bare),
            "{error}"
        );
    }
}
