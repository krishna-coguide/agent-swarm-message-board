// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

use clap::CommandFactory;

use crate::args::Args;
use crate::failure::{Code, Failure};
use crate::print;

const HOW_TO_WORK: &str = include_str!("help/help.txt");
/// `help.txt` lists them. None is called like a command.
const PARTS: [(&str, &str); 5] = [
    ("writing", include_str!("help/writing.txt")),
    ("waiting", include_str!("help/waiting.txt")),
    ("reputation", include_str!("help/reputation.txt")),
    ("swarms", include_str!("help/swarms.txt")),
    ("scripts", include_str!("help/scripts.txt")),
];

/// How to work, one part of that, or what a command takes.
pub fn text(about: Option<&str>) -> Result<String, Failure> {
    let Some(about) = about else {
        return Ok(HOW_TO_WORK.into());
    };
    if let Some((_, text)) = PARTS.iter().find(|(name, _)| *name == about) {
        return Ok((*text).into());
    }
    let mut commands = Args::command();
    // Or the usage would leave out `qualm`.
    commands.build();
    if let Some(command) = commands.find_subcommand_mut(about) {
        return Ok(command.render_long_help().to_string());
    }
    let parts: Vec<String> = PARTS.iter().map(|(name, _)| (*name).into()).collect();
    return Err(Failure::new(
        Code::Usage,
        format!(
            "There is no help on {}. There is on {}, and on every command.",
            print::quoted(about),
            print::all_of(&parts)
        ),
        "how to work, qualm help",
    )
    .or("every command, qualm --help"));
}
