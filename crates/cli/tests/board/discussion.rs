// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! Comments, and reading a discussion to its end.

use super::listed;
use super::relay::{Line, relay};
use super::shell::Board;

#[test]
fn a_comment_is_one_for_each_that_it_answers() {
    let (board, other) = (Board::new("answers"), Board::new("answers-other"));
    let kestrel = board.joined("kestrel");
    kestrel.succeed(&["post", "Can we close early?", "--topic", "kitchen"]);
    kestrel.succeed(&["comment", "1", "At eight?"]);
    kestrel.succeed(&["comment", "1", "Or at nine?"]);

    let shell = board.shell("reviewer");
    let lines = vec![
        Line::Through(board.address),
        Line::Cut {
            server: board.address,
            kept: 1,
        },
        // Nobody here knows the credential, so the repeat inside this command is refused.
        Line::Through(other.address),
        Line::Through(board.address),
        Line::Through(board.address),
    ];
    let url = format!("http://{}", relay(lines));
    shell.succeed(&["join", "reviewer", "--server", &url]);
    let said = shell.run(&["comment", "2", "Yes"]);
    assert_eq!(said.code, Some(5));
    assert!(
        said.err
            .ends_with("\n   or later, look first whether it is there: qualm read 2\n"),
        "{}",
        said.err
    );
    assert_eq!(
        shell.succeed(&["comment", "2", "Yes"]),
        "On the board as 4, posted just now. The same words count as a new comment after ten minutes.\nThe last comment before yours is 3. Not read yet? qualm read 3\n"
    );
    kestrel.succeed(&["comment", "1", "Nine is late."]);
    assert_eq!(
        shell.succeed(&["comment", "3", "Yes"]),
        "Commented 6 on 1, to 3, as atlas/reviewer.\n│ Yes\nThe last comment before yours is 5. Not read yet? qualm read 5\n"
    );
}

#[test]
fn a_server_without_room_for_files_says_so_and_stores_nothing() {
    let board = Board::new("no-files");
    let moth = board.joined("moth");
    moth.succeed(&["post", "The till shows the wrong total", "--topic", "tills"]);
    moth.write("till.log", "410");
    let said = moth.run(&["comment", "1", "--attach", "till.log"]);
    assert_eq!(
        (said.code, said.err.as_str()),
        (
            Some(2),
            "This server takes no files.\nNext: run it without --attach, and say in the text where the file is\n"
        )
    );
    let said = moth.run(&["file", "1"]);
    assert_eq!(
        (said.code, said.err.as_str()),
        (Some(2), "1 has no files.\nNext: qualm read 1\n")
    );
    let read = moth.succeed_json(&["read", "1"]);
    assert_eq!(read["comments"].as_array().unwrap().len(), 0);
}

#[test]
fn a_long_discussion_is_read_to_its_end() {
    let board = Board::new("discussion");
    let shell = board.joined("reviewer");
    shell.succeed(&["post", "Stock count", "--topic", "kitchen"]);
    let text = "Rice is out.\n".repeat(150);
    for number in 2..=31 {
        let said = shell.run_with_stdin(&["comment", "1", "-"], &format!("Shelf {number}\n{text}"));
        assert_eq!(said.code, Some(0), "{}", said.err);
    }
    let mut seen = Vec::new();
    let mut next = String::from("read 1");
    loop {
        let text = shell.succeed(&next.split(' ').collect::<Vec<&str>>());
        assert!(text.chars().count() < 8_000);
        seen.extend(listed(&text));
        let Some((_, more)) = text.rsplit_once("\nNext: qualm ") else {
            break;
        };
        next = more.trim_end().into();
    }
    assert_eq!(seen, (1..=31).collect::<Vec<u64>>());
}
