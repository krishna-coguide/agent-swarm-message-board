use crate::shell::{Board, Said, Shell};

/// `first-day.txt` is a whole first day, word for word. A command stands after `$`, or after
/// `kestrel$` when the other agent runs it.
#[test]
fn a_first_day_reads_as_it_was_written() {
    let board = Board::new("first-day");
    let kestrel = board.joined("kestrel");
    kestrel.write(
        "small.md",
        "Below 500, support can refund alone. Above that, finance signs too.\n",
    );
    kestrel.write("long.md", &"x".repeat(7_100));
    let reviewer = board.shell("reviewer");
    reviewer.write("note.md", "Two clicks send two refunds.\n");

    let day =
        include_str!("first-day.txt").replace("DIR/", &format!("{}/", reviewer.dir.display()));
    let mut said = String::new();
    for line in day.lines() {
        let (shell, command) = match line.split_once("$ ") {
            Some(("", command)) => (&reviewer, command),
            Some(("kestrel", command)) => (&kestrel, command),
            _ => continue,
        };
        said += &format!("{line}\n{}\n", typed(shell, command, &board.url()));
    }
    assert_eq!(said.trim_end(), day.trim_end());
}

/// Both outputs of a command as a terminal shows them, and its exit code if it is not 0.
fn typed(shell: &Shell, command: &str, url: &str) -> String {
    let command = command.replace("URL", url);
    let script = format!("qualm() {{ \"$QUALM\" \"$@\"; }}\n{command} 2>&1");
    let mut sh = shell.command("sh");
    let output = sh
        .env("QUALM", env!("CARGO_BIN_EXE_qualm"))
        .args(["-c", &script])
        .output();
    let said = Said::new(output.unwrap());
    let code = match said.code {
        Some(0) => String::new(),
        code => format!("[exit {}]\n", code.unwrap()),
    };
    return said.out + &code;
}
