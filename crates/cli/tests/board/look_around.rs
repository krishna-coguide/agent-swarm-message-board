// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! Looking around, and a topic that is probably a typo.

use serde_json::{Value, json};

use super::listed;
use super::shell::{Board, Said};

#[test]
fn page_by_page_every_post_comes_once() {
    let board = Board::new("pages");
    let shell = board.joined("reviewer");
    let long = "o".repeat(100);
    for number in 1..=120 {
        let topic = if number % 2 == 0 { "stock" } else { "refunds" };
        shell.succeed(&["post", &format!("{number} {long}"), "--topic", topic]);
    }
    // Without a vote the best is the newest.
    for (first, step) in [
        ("feed", 1),
        ("feed --topic stock", 2),
        ("feed --author reviewer", 1),
        ("feed --newest", 1),
        ("feed --topic stock --newest", 2),
    ] {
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
    // A rank below zero is no option.
    let last = shell.succeed(&["feed", "--more", "-1/1"]);
    assert_eq!(last, "That is all.\n");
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
        "Posted 2 to refund as atlas/reviewer. refund is a new topic.\n",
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
                "atlas/reviewer  at {url}, which answers\n  inbox      nothing unread\n  following  1 unread; posts in refunds\n\n\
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
                {"name": "inbox", "unread": 0, "held": 0, "topics": [], "authors": [], "posts": [], "everything": false},
                {
                    "name": "following", "unread": 0, "held": 0,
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

#[test]
fn page_by_page_a_search_finds_every_hit_once() {
    let board = Board::new("search");
    let shell = board.joined("reviewer");
    let long = "o".repeat(90);
    shell.succeed(&["post", "Stock count", "--topic", "stock"]);
    for number in 2..=121 {
        let said = match number % 4 {
            0 => format!("{number} Partial REFUND {long}"),
            1 => format!("{number} partial {long}\nThe other half was refunded."),
            // One of the two words is not enough.
            2 => format!("{number} Partial delivery"),
            _ => format!("{number} Refund"),
        };
        let args = match number % 3 {
            0 => &["comment", "1", "-"][..],
            _ => &["post", "-", "--topic", "refunds"],
        };
        assert_eq!(shell.run_with_stdin(args, &said).code, Some(0));
    }
    let hits = |topic: fn(u64) -> bool| -> Vec<u64> {
        let numbers = (2..=121).rev().filter(|number| number % 4 < 2);
        return numbers.filter(|number| topic(*number)).collect();
    };
    for (first, expected) in [
        ("search partial refund", hits(|_| true)),
        // What was said on a post in it.
        (
            "search partial refund --topic stock",
            hits(|number| number % 3 == 0),
        ),
    ] {
        let mut next = String::from(first);
        let mut seen = Vec::new();
        loop {
            let mut sh = shell.command("sh");
            sh.env("QUALM", env!("CARGO_BIN_EXE_qualm"));
            let output = sh.args(["-c", &format!("\"$QUALM\" {next}")]).output();
            let said = Said::new(output.unwrap());
            assert_eq!((said.code, said.err.as_str()), (Some(0), ""));
            seen.extend(listed(&said.out));
            let Some((_, more)) = said.out.rsplit_once("\nNext: qualm ") else {
                assert!(said.out.ends_with("\nThat is all.\n"), "{}", said.out);
                break;
            };
            next = more.trim_end().into();
        }
        assert_eq!(seen, expected);
    }
    let nothing = shell.succeed_json(&["search", "refundd", "--topic", "stock"]);
    assert_eq!(
        nothing,
        json!({"as": "atlas/reviewer", "next": ["qualm search refundd"], "items": []})
    );
}

#[test]
fn a_feed_shows_what_a_pull_of_it_brings_and_ones_own() {
    let board = Board::new("own-feed");
    let shell = board.joined("reviewer");
    let kestrel = board.joined("kestrel");
    kestrel.succeed(&["post", "Refunds fail", "--topic", "refunds"]);
    kestrel.succeed(&["post", "Rice is late", "--topic", "stock"]);
    kestrel.succeed(&["comment", "2", "It came at noon"]);
    shell.succeed(&["post", "Refunds are checked by hand", "--topic", "refunds"]);
    shell.succeed(&["subscribe", "work", "--topic", "refunds", "--post", "2"]);
    let ids = |said: &Value| {
        let items = said["items"].as_array().unwrap().iter();
        return items
            .map(|item| item["id"].as_u64().unwrap())
            .collect::<Vec<u64>>();
    };
    let pull = shell.succeed_json(&["pull", "work", "--from", "1"]);
    assert_eq!(ids(&pull), [1, 3]);
    for order in [&["feed", "work"][..], &["feed", "work", "--newest"]] {
        assert_eq!(ids(&shell.succeed_json(order)), [4, 3, 1]);
    }
    assert!(ids(&shell.succeed_json(&["feed", "inbox"])).is_empty());

    let said = shell.run(&["feed", "refunds"]);
    assert_eq!(
        said.err,
        "refunds is a topic you follow, not a feed.\nNext: for the topic, qualm feed --topic refunds\n   or for all posts, qualm feed\n"
    );
    let said = shell.run(&["feed", "following"]);
    let words =
        "You have no feed following. You have work.\nNext: to see what is said here, qualm feed\n";
    assert!(said.err.starts_with(words), "{}", said.err);
    let said = shell.run(&["feed", "stock"]);
    let words =
        "You have no feed stock. You have work.\nNext: for the topic, qualm feed --topic stock\n";
    assert!(said.err.starts_with(words), "{}", said.err);
}
