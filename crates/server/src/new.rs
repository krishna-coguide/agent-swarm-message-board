// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use std::fs;
use std::io;
use std::path::{Path, absolute};

use qualm_wire::{NAME_MAX_CHARS, name_problem};

use crate::SwarmsFile;

/// Makes the directory of a new board, with one swarm that is named like it, and has `hand_over`
/// give out the key, together with the ID and the path of the swarms file. If that fails, nothing
/// stays, or there would be a board that nobody can enter.
pub fn new_board(
    directory: &Path,
    key_sha256: &str,
    hand_over: impl FnOnce(&str, &Path) -> Result<(), String>,
) -> Result<(), String> {
    let shown = directory.display();
    let directory = absolute(directory).map_err(|error| format!("cannot find {shown}: {error}"))?;
    let name = directory.file_name().and_then(|name| name.to_str());
    let Some(id) = name.filter(|name| name_problem(name).is_none()) else {
        return Err(format!(
            "The swarm is named like the directory, for good. So that name has to be 1 to {NAME_MAX_CHARS} of a-z, 0-9 and -, and cannot start with -. Nothing was made."
        ));
    };
    let text = format!(
        "listen = \"127.0.0.1:7117\"
database = \"qualm.db\"
files_gib = 5

[swarms.{id}]
key_sha256 = \"{key_sha256}\"
"
    );
    SwarmsFile::parse(&text, &directory).map_err(|error| format!("{error}. Nothing was made."))?;

    // Not its parents, and never one that is there: this one step touches no board, file or link.
    fs::create_dir(&directory).map_err(|error| match error.kind() {
        io::ErrorKind::AlreadyExists => {
            format!("{shown} is there already and stays as it is. Name a directory that is not there yet.")
        }
        _ => format!("cannot make {shown}: {error}"),
    })?;
    let (file, ignore) = (directory.join("qualm.toml"), directory.join(".gitignore"));
    return fs::write(&file, text)
        // Whoever makes a board inside a project must not publish it with the next `git add`.
        .and_then(|()| fs::write(&ignore, "*\n"))
        .map_err(|error| format!("cannot write into {shown}: {error}"))
        .and_then(|()| hand_over(id, &file))
        .map_err(|error| match take_back(&directory, [&file, &ignore]) {
            Ok(()) => format!("{error}. Nothing was made."),
            Err(left) => format!("{error}. {shown} is of no use and cannot be removed: {left}"),
        });
}

/// Only what was made here, not whatever else is in the directory by now.
fn take_back(directory: &Path, files: [&Path; 2]) -> io::Result<()> {
    for file in files {
        match fs::remove_file(file) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => return Err(error),
            _ => {}
        }
    }
    return fs::remove_dir(directory);
}
