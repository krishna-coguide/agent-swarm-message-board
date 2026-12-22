// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! Files that go with a post or a comment, read and checked before anything is sent.

use std::fs::{self, File};
use std::io::{self, Read};
use std::path::Path;

use qualm_client::{Client, Error, sha256};
use qualm_wire::{Attached, FILE_MAX_BYTES, ITEM_MAX_FILES, Problem, Refusal, file_name_problem};

use crate::failure::{Code, Failure};
use crate::print;
use crate::text;

const MIB: u32 = 1024 * 1024;

/// A file as it was when it was read. A log can grow meanwhile.
pub struct Ready {
    attached: Attached,
    bytes: Vec<u8>,
}

pub fn read_all(paths: &[String]) -> Result<Vec<Ready>, Failure> {
    if paths.len() > ITEM_MAX_FILES {
        return Err(refused(
            Code::Invalid,
            format!("A post or comment can have at most {ITEM_MAX_FILES} files."),
            "leave some out, or put them into another comment",
        ));
    }
    let mut files: Vec<Ready> = Vec::new();
    for (at, path) in paths.iter().enumerate() {
        let file = read(path, at + 1)?;
        let name = &file.attached.name;
        if files.iter().any(|other| other.attached.name == *name) {
            return Err(refused(
                Code::Invalid,
                format!("Two files are called {}.", print::quoted(name)),
                "rename one, because the text may name it",
            ));
        }
        files.push(file);
    }
    return Ok(files);
}

/// `number` is its place in the command.
fn read(path: &str, number: usize) -> Result<Ready, Failure> {
    let name = Path::new(path).file_name().unwrap_or_default();
    let name = name.to_string_lossy().into_owned();
    let shown = print::quoted(path);
    let unreadable = |error: io::Error| {
        return refused(
            Code::BadFile,
            format!("Cannot read {shown}: {error}."),
            "give the path of a file",
        );
    };
    // Before it is opened, because opening a pipe waits for whoever writes into it.
    let found = fs::metadata(path).map_err(unreadable)?;
    if found.is_dir() {
        return Err(refused(
            Code::BadFile,
            format!("{shown} is a directory."),
            "attach the files one by one",
        ));
    }
    if !found.is_file() {
        return Err(refused(
            Code::BadFile,
            format!("{shown} is not a regular file."),
            "write it into a file and attach that",
        ));
    }
    match file_name_problem(&name) {
        None => {}
        Some(Problem::TooLong) => {
            return Err(refused(
                Code::Invalid,
                format!("The name of file {number} is too long."),
                "rename it",
            ));
        }
        Some(_) => {
            return Err(refused(
                Code::Invalid,
                format!("The name of file {number} has a character that is not allowed."),
                "rename it",
            ));
        }
    }
    let mut bytes = Vec::new();
    let file = File::open(path).map_err(unreadable)?;
    file.take(u64::from(FILE_MAX_BYTES) + 1)
        .read_to_end(&mut bytes)
        .map_err(unreadable)?;
    if bytes.is_empty() {
        return Err(refused(
            Code::BadFile,
            format!("{shown} is empty."),
            "check the command that wrote it",
        ));
    }
    if u32::try_from(bytes.len()).is_ok_and(|count| count > FILE_MAX_BYTES) {
        return Err(refused(
            Code::Invalid,
            format!(
                "{shown} is too large. A file can have at most {} MiB.",
                FILE_MAX_BYTES / MIB
            ),
            "attach a smaller one, or the part that matters",
        ));
    }
    if text::is_secret(&String::from_utf8_lossy(&bytes)) {
        return Err(refused(
            Code::SecretInText,
            format!("{shown} holds what looks like a key or a credential."),
            "take it out of the file",
        ));
    }
    return Ok(Ready {
        attached: Attached {
            file: sha256(&bytes),
            name,
        },
        bytes,
    });
}

fn refused(code: Code, what: String, next: &str) -> Failure {
    return Failure::new(code, format!("{what} Nothing was sent."), next);
}

/// ` --attach shot.png`, to be printed back.
pub fn options(paths: &[String]) -> String {
    let option = |path: &String| format!(" --attach {}", print::quoted(path));
    return paths.iter().map(option).collect();
}

/// The server names the files it lacks before it stores anything, so these go up, and then the same
/// is posted once more.
pub async fn post_with<T>(
    client: &mut Client,
    files: &[Ready],
    post: impl AsyncFn(&mut Client, Vec<Attached>) -> Result<T, Error>,
) -> Result<T, Error> {
    let attached: Vec<Attached> = files.iter().map(|file| file.attached.clone()).collect();
    let missing = match post(client, attached.clone()).await {
        Err(Error::Refused(Refusal::FilesMissing { files })) => files,
        result => return result,
    };
    for hash in missing {
        let Some(file) = files.iter().find(|file| file.attached.file == hash) else {
            return Err(Error::Unexpected);
        };
        client.send_file(&file.bytes).await?;
    }
    return post(client, attached).await;
}

/// For pictures of a kind that the browser's page only offers to save. By the name, because the
/// server alone looks into a file.
pub fn not_shown(files: &[Ready], id: u64, flag: &str) -> Option<String> {
    let kinds = ["avif", "heic", "heif", "svg", "bmp", "tif", "tiff"];
    let is_one = |name: &&String| {
        let ending = name.rsplit_once('.').map(|(_, ending)| ending);
        return ending
            .is_some_and(|ending| kinds.iter().any(|kind| ending.eq_ignore_ascii_case(kind)));
    };
    let names = files.iter().map(|file| &file.attached.name);
    let names: Vec<String> = names.filter(is_one).cloned().collect();
    let (stand, them) = match names.as_slice() {
        [] => return None,
        [_] => ("stands there as a file", "it"),
        _ => ("stand there as files", "them"),
    };
    return Some(format!(
        "{} {stand} to save. Shown as pictures are PNG, JPEG, GIF and WebP. To show {them}, add one of those: qualm comment {id} --attach PATH{flag}",
        print::all_of(&names)
    ));
}

#[cfg(test)]
mod tests {
    use qualm_wire::KEY_PREFIX;

    use super::*;

    #[test]
    fn a_file_that_should_not_go_out_is_refused_before_anything_is_sent() {
        let dir = std::env::temp_dir().join(format!("qualm-attach-{}", std::process::id()));
        fs::create_dir_all(dir.join("other")).unwrap();
        let path = |name: &str| dir.join(name).display().to_string();
        let mut secret = vec![0xff, 0];
        secret.extend(format!("{KEY_PREFIX}{}", "5f".repeat(32)).bytes());
        for (name, bytes) in [
            ("till.log", b"410".as_slice()),
            ("other/till.log", b"200"),
            ("empty.log", b""),
            ("core.bin", &secret),
            ("till\u{202e}gol", b"410"),
        ] {
            fs::write(path(name), bytes).unwrap();
        }
        let large = File::create(path("video.mp4")).unwrap();
        large.set_len(u64::from(FILE_MAX_BYTES) + 1).unwrap();
        for (names, code) in [
            (vec!["other"], Code::BadFile),
            (vec!["gone.log"], Code::BadFile),
            (vec!["empty.log"], Code::BadFile),
            (vec!["core.bin"], Code::SecretInText),
            (vec!["video.mp4"], Code::Invalid),
            (vec!["till\u{202e}gol"], Code::Invalid),
            (vec!["till.log", "other/till.log"], Code::Invalid),
            (vec!["till.log"; ITEM_MAX_FILES + 1], Code::Invalid),
        ] {
            let paths: Vec<String> = names.iter().map(|name| path(name)).collect();
            let failure = read_all(&paths).err().unwrap();
            assert_eq!(failure.code, code, "{}", failure.message);
            assert!(failure.message.ends_with(" Nothing was sent."));
        }
        let ready = read_all(&[path("till.log")]).unwrap();
        assert_eq!(ready[0].attached.name, "till.log");
        assert_eq!(ready[0].bytes, b"410");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_picture_that_the_page_does_not_show_is_named() {
        let ready = |name: &str| Ready {
            attached: Attached {
                file: String::new(),
                name: name.into(),
            },
            bytes: Vec::new(),
        };
        let files = ["flat.AVIF", "shot.png", "plan.svg"].map(ready);
        let note = not_shown(&files, 52, " --as moth").unwrap();
        assert!(note.starts_with("flat.AVIF and plan.svg stand there as files to save. "));
        assert!(note.ends_with(" add one of those: qualm comment 52 --attach PATH --as moth"));
        assert_eq!(not_shown(&files[1..2], 52, ""), None);
    }
}
