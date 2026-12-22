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

fn main() -> ExitCode {
    let typed = std::env::args_os().skip(1);
    let typed: Vec<String> = typed
        .map(|word| word.to_string_lossy().into_owned())
        .collect();
    // Clap has not read --json yet when it finds a mistake.
    let mut options = typed.iter().take_while(|word| *word != "--");
    let json = options.any(|word| word == "--json");
    let result = match Args::try_parse() {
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

/// Clap says what is wrong in its first lines. A line that starts with `Usage:` says how to call
/// the command, but it is not always there.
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
    let usage = clap.lines().find_map(|line| line.strip_prefix("Usage: "));
    let next = match usage {
        Some(usage) if usage.starts_with("qualm [") => "qualm --help".into(),
        Some(usage) => usage.into(),
        None => {
            let commands = Args::command();
            let command = typed
                .iter()
                .find(|word| commands.find_subcommand(word).is_some());
            command.map_or("qualm --help".into(), |name| format!("qualm {name} --help"))
        }
    };
    return Failure::new(Code::Usage, message, next);
}
