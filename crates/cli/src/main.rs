// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

mod args;
mod attach;
mod failure;
mod help;
mod join;
mod print;
mod proxy;
mod run;
mod store;
mod text;

use std::process::ExitCode;

use args::Args;
use clap::error::{ContextKind, ContextValue, ErrorKind};
use clap::{CommandFactory, Parser};
use failure::{Code, Failure};
use qualm_wire::{CREDENTIAL_PREFIX, KEY_PREFIX};

fn main() -> ExitCode {
    let typed = std::env::args_os().skip(1);
    let typed: Vec<String> = typed
        .map(|word| word.to_string_lossy().into_owned())
        .collect();
    // Clap has not read --json yet when it finds a mistake.
    let mut options = typed.iter().take_while(|word| *word != "--");
    let json = options.any(|word| word == "--json");
    let result = match Args::try_parse() {
        _ if let Some(failure) = typed_secret(&typed) => Err(failure),
        Ok(args) => started(args, typed),
        Err(error) => match error.kind() {
            ErrorKind::DisplayHelp | ErrorKind::DisplayVersion => run::say(&error.to_string()),
            _ => Err(misused(&error, &typed)),
        },
    };
    let code = result.unwrap_or_else(|failure| {
        let code = failure.code.exit();
        run::tell(&print::failure(failure, json));
        return code;
    });
    return ExitCode::from(code);
}

fn started(args: Args, typed: Vec<String>) -> Result<u8, Failure> {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build();
    let Ok(runtime) = runtime else {
        return Err(Failure::new(
            Code::Internal,
            "QUALM could not start.",
            "try again. This machine may be out of resources",
        ));
    };
    let result = runtime.block_on(run::run(args, typed));
    // A name lookup that hangs is not waited for.
    runtime.shutdown_background();
    return result;
}

/// Not only what clap refuses: other answers repeat what was typed too.
fn typed_secret(typed: &[String]) -> Option<Failure> {
    let has = |prefix| typed.iter().any(|word| text::holds(word, prefix));
    if has(KEY_PREFIX) {
        return Some(Failure::new(
            Code::Usage,
            "A key does not belong in a command: other programs can see it.",
            "put it in QUALM_KEY, or use --prompt",
        ));
    }
    return has(CREDENTIAL_PREFIX).then(|| {
        return Failure::new(
            Code::Usage,
            "A credential does not belong in a command: other programs can see it.",
            "leave it out. qualm finds it in .qualm by itself",
        )
        .or("if it is a new one, qualm join NAME --prompt");
    });
}

/// Clap says what is wrong in its first lines, and may add tips.
fn misused(error: &clap::Error, typed: &[String]) -> Failure {
    let clap = error.to_string();
    let what = clap.lines().take_while(|line| !line.is_empty());
    let what: Vec<&str> = what.map(str::trim).collect();
    let mut message = what.join(" ").trim_start_matches("error: ").to_string();
    for tip in clap
        .lines()
        .filter_map(|line| line.trim().strip_prefix("tip: "))
    {
        message += &format!("; {tip}");
    }
    let commands = Args::command();
    let command = typed.iter().find(|word| !word.starts_with('-'));
    let command = command.filter(|word| commands.find_subcommand(word).is_some());
    let next = match command.map(String::as_str) {
        Some(command @ ("post" | "comment")) => {
            if is_one_word_too_many(error) {
                message += ". An apostrophe may have ended the quotes.";
            }
            // The first is also right for a title that starts with a dash.
            let (plain, any) = match command {
                "post" => ("post --topic TOPIC -- 'TITLE'", "post - --topic TOPIC"),
                _ => ("comment ID -- 'WORDS'", "comment ID -"),
            };
            return Failure::new(Code::Usage, message, format!("qualm {plain}"))
                .or(format!("for any text, qualm {any} <<'QUALM'"));
        }
        Some(name) => format!("qualm {name} --help"),
        None => "qualm --help".into(),
    };
    return Failure::new(Code::Usage, message, next);
}

fn is_one_word_too_many(error: &clap::Error) -> bool {
    let word = error.get(ContextKind::InvalidArg);
    return error.kind() == ErrorKind::UnknownArgument
        && matches!(word, Some(ContextValue::String(word)) if !word.starts_with('-'));
}
