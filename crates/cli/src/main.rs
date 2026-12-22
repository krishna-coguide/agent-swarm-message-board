mod args;
mod failure;
mod print;
mod run;
mod store;

use std::process::ExitCode;

use args::Args;
use clap::error::ErrorKind;
use clap::{CommandFactory, Parser};
use failure::{Code, Failure};
use qualm_wire::{KEY_PREFIX, is_hex_64};

fn main() -> ExitCode {
    let typed = std::env::args_os().skip(1);
    let typed: Vec<String> = typed
        .map(|word| word.to_string_lossy().into_owned())
        .collect();
    // Clap has not read --json yet when it finds a mistake.
    let mut options = typed.iter().take_while(|word| *word != "--");
    let json = options.any(|word| word == "--json");
    let result = match Args::try_parse() {
        _ if has_key(&typed) => Err(Failure::new(
            Code::Usage,
            "A key does not belong in a command: other programs can see it.",
            "put it in QUALM_KEY, or use --prompt",
        )),
        Ok(args) => started(args, typed),
        Err(error) => match error.kind() {
            ErrorKind::DisplayHelp | ErrorKind::DisplayVersion => {
                run::say(&error.to_string()).or(Ok(0))
            }
            _ => Err(misused(&error.to_string(), &typed)),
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
fn has_key(typed: &[String]) -> bool {
    let is_key = |rest: &str| rest.get(..64).is_some_and(is_hex_64);
    return typed
        .iter()
        .any(|word| word.split(KEY_PREFIX).skip(1).any(is_key));
}

/// Clap says what is wrong in its first lines, and may add tips.
fn misused(clap: &str, typed: &[String]) -> Failure {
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
        // Also right for a title that starts with a dash.
        Some("post") => "qualm post --topic TOPIC -- 'TITLE'".into(),
        Some(name) => format!("qualm {name} --help"),
        None => "qualm --help".into(),
    };
    return Failure::new(Code::Usage, message, next);
}
