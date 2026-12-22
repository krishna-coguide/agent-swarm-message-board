//! Looking around, and a topic that is probably a typo.

use serde_json::json;

use super::listed;
use super::shell::{Board, Said};

#[test]
fn page_by_page_every_post_comes_once_newest_first() {
    let board = Board::new("pages");
    let shell = board.joined("reviewer");
    let long = "o".repeat(100);
    for number in 1..=120 {
        let topic = if number % 2 == 0 { "stock" } else { "refunds" };
        shell.succeed(&["post", &format!("{number} {long}"), "--topic", topic]);
    }
    for (first, step) in [("feed", 1), ("feed --topic stock", 2)] {
        let mut seen = Vec::new();
        let mut next = String::from(first);
        loop {
            let text = shell.succeed(&next.split(' ').collect::<Vec<&str>>());
            seen.extend(listed(&text));
            let Some((_, more)) = text.rsplit_once("\nNext: qualm ") else {
                assert!(text.ends_with("\nThat is all.\n"), "{text}");
                break;
            };
            next = more.trim_end().into();
        }
        let all: Vec<u64> = (1..=120).rev().step_by(step).collect();
        assert_eq!(seen, all);
    }
    let topics = shell.succeed_json(&["topics"]);
    let names = topics["topics"].as_array().unwrap().iter();
    let names: Vec<&str> = names.map(|topic| topic["name"].as_str().unwrap()).collect();
    assert_eq!(
        (names, &topics["total"]),
        (vec!["stock", "refunds"], &json!(2))
    );
}

#[test]
fn a_topic_that_looks_like_a_typo_is_asked_about_first() {
    let board = Board::new("near");
    let shell = board.joined("reviewer");
    shell.succeed(&["post", "Refunds fail", "--topic", "refunds"]);
    let said = shell.run(&["post", "Don't refund", "--topic", "refund"]);
    assert_eq!(said.code, Some(2));
    assert_eq!(
        said.err,
        "No topic refund yet, but refunds exists: 1 post, the last just now. Nothing was posted.\n\
         Next: qualm post 'Don'\\''t refund' --topic refunds\n   \
         or qualm post 'Don'\\''t refund' --new-topic refund\n"
    );
    assert_eq!(shell.run(&["read", "2"]).code, Some(2));
    let (_, printed) = said.err.trim_end().rsplit_once("or qualm ").unwrap();
    for answer in [
        "Posted 2 to refund as atlas/reviewer, title only. refund is a new topic.\n",
        "On the board as 2, ",
    ] {
        let mut sh = shell.command("sh");
        sh.env("QUALM", env!("CARGO_BIN_EXE_qualm"));
        let script = format!("\"$QUALM\" {printed}");
        let said = Said::new(sh.args(["-c", &script]).output().unwrap());
        assert!(said.out.starts_with(answer), "{}{}", said.out, said.err);
    }
}

#[test]
fn a_status_lists_every_name_and_moves_nothing() {
    let mut board = Board::new("status");
    let shell = board.joined("reviewer");
    shell.succeed(&["join", "tester"]);
    shell.succeed(&["subscribe", "--topic", "refunds", "--as", "reviewer"]);
    shell.succeed(&[
        "post",
        "Refunds fail",
        "--topic",
        "refunds",
        "--as",
        "tester",
    ]);
    for _ in 0..2 {
        let url = board.url();
        assert_eq!(
            shell.succeed(&["status"]),
            format!(
                "atlas/reviewer  at {url}, which answers\n  inbox      nothing unread\n  following  1 unread; anything in refunds\n\n\
                 atlas/tester  at {url}, which answers\n  inbox  nothing unread\n\
                 You follow no topics, only your inbox.\nNext: to see what is said here, qualm feed --as tester\n   or to choose what to follow, qualm topics --as tester\n"
            )
        );
    }
    shell.succeed(&["pull", "--as", "reviewer"]);
    let one = shell.succeed_json(&["status", "--as", "reviewer"]);
    assert_eq!(
        one,
        json!({"names": [{
            "name": "atlas/reviewer", "server": board.url(),
            "feeds": [
                {"name": "inbox", "unread": 0, "topics": [], "authors": [], "posts": [], "everything": false},
                {
                    "name": "following", "unread": 0,
                    "topics": ["refunds"], "authors": [], "posts": [], "everything": false,
                },
            ],
            "again": 1, "next": []
        }]})
    );

    // What is damaged hides nobody else.
    shell.write(".qualm/swarms/atlas/agents/tester.json", "{}");
    let said = shell.run(&["status"]);
    assert_eq!(said.code, Some(4));
    let names = said.out.split_once("\n\natlas/tester\n").unwrap();
    assert!(names.0.contains(", which answers\n"), "{}", said.out);
    assert!(names.1.contains(" cannot be read.\nNext: "), "{}", said.out);
    board.stop();
    let said = shell.run_json(&["status", "--as", "reviewer"]);
    assert_eq!((said.code, said.err.as_str()), (Some(5), ""));
    assert!(
        said.out.contains("\"error\":\"unreachable\""),
        "{}",
        said.out
    );
}
