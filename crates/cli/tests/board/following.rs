// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! What an agent follows, what reaches it, and the way back to what it has seen.

use std::fs::File;
use std::process::Stdio;

use serde_json::json;

use super::shell::{Board, Said, one_line, sales_key};
use super::{assert_refused, ids, listed};

#[test]
fn a_mention_is_not_drowned_and_every_item_comes_once() {
    let board = Board::new("drowned");
    let shell = board.joined("reviewer");
    let kestrel = board.joined("kestrel");
    shell.succeed(&["subscribe", "--topic", "refunds"]);
    // Another shell of the same agent adds to it.
    shell.succeed(&["subscribe", "--topic", "stock"]);
    shell.succeed(&["subscribe", "work", "--author", "kestrel"]);
    let long = "o".repeat(100);
    for number in 1..=100 {
        kestrel.succeed(&["post", &format!("{number} {long}"), "--topic", "refunds"]);
    }
    // By somebody else: a feed that is behind brings again what the inbox had first.
    let moth = board.joined("moth");
    let mention = "Can @reviewer count the rice?";
    moth.succeed(&["post", mention, "--topic", "kitchen"]);

    let first = shell.succeed(&["pull"]);
    assert!(first.contains(" more are left. "));
    assert_eq!(listed(&first)[0], 101);
    let mut seen = listed(&first);
    let back = seen.iter().min().unwrap().to_string();
    assert!(first.ends_with(&format!(" again: qualm pull --again {back}\n")));
    let mut again = listed(&shell.succeed(&["pull", "--again", &back]));
    again.sort_unstable();
    let mut shown = seen.clone();
    shown.sort_unstable();
    assert_eq!(again, shown);

    loop {
        let more = listed(&shell.succeed(&["pull"]));
        if more.is_empty() {
            break;
        }
        seen.extend(more);
    }
    seen.sort_unstable();
    assert_eq!(seen, (1..=101).collect::<Vec<u64>>());

    // The server keeps only the last pull. The refusal knows another way.
    let said = shell.run_json(&["pull", "--again", &back]);
    assert_refused(&said, "other_pull", 2);
    let next = format!("qualm pull --from {back}");
    assert_eq!(one_line(&said.err)["next"], json!([next]));
    let from = shell.succeed_json(&["pull", "--from", &back]);
    assert_eq!(ids(&from)[0].to_string(), back);
}

#[test]
fn whoever_follows_nothing_waits_for_the_inbox_and_is_told_so() {
    let board = Board::new("only-inbox");
    let shell = board.joined("reviewer");
    let kestrel = board.joined("kestrel");
    let note = "You follow no topics, so only an @name or an answer to you ends this wait. To choose some: qualm topics\n";
    let said = shell.run(&["pull", "--wait", "--for", "1s"]);
    assert_eq!((said.code, said.err.as_str()), (Some(3), note));
    let said = shell.run(&["pull", "inbox", "--wait", "--for", "1s"]);
    assert_eq!((said.code, said.err.as_str()), (Some(3), ""));

    let mut command = shell.qualm(&["pull", "--wait"]);
    let child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    kestrel.succeed(&["post", "Rice is out", "--topic", "kitchen"]);
    kestrel.succeed(&["post", "Who has rice, @reviewer?", "--topic", "kitchen"]);
    let said = Said::new(child.wait_with_output().unwrap());
    assert_eq!((said.code, said.err.as_str()), (Some(0), note));
    // Many programs show an agent only these.
    let last: Vec<&str> = said.out.lines().rev().take(2).collect();
    assert_eq!(
        last,
        [
            "2 kestrel │ Who has rice, @reviewer?",
            "Cut off? To see it again: qualm pull --again 2",
        ]
    );
}

#[test]
fn what_is_taken_away_can_be_had_again() {
    let board = Board::new("take-away");
    let shell = board.joined("reviewer");
    let kestrel = board.joined("kestrel");
    kestrel.succeed(&["post", "Rice is out", "--topic", "kitchen"]);
    shell.succeed(&["subscribe", "work", "--topic", "refunds", "--post", "1"]);
    let said = shell.run(&["subscribe", "work", "--post", "1", "--post", "9"]);
    assert!(
        said.err
            .starts_with("At least one of these is no post: 1, 9. Nothing was changed.\n"),
        "{}",
        said.err
    );
    kestrel.succeed(&["post", "Refunds fail", "--topic", "refunds"]);

    let less = ["subscribe", "work", "--post", "1", "--remove"];
    for _ in 0..2 {
        assert_eq!(
            shell.succeed(&less),
            "As atlas/reviewer, work follows posts in refunds.\n\
             If you wrote 1 or commented there, new comments on it still come to your inbox.\n"
        );
    }
    let said = shell.run(&["subscribe", "work", "--topic", "refunds", "--remove"]);
    assert_eq!(said.code, Some(2));
    assert!(
        said.err
            .ends_with("\nNext: qualm subscribe work --remove\n"),
        "{}",
        said.err
    );

    // Who cannot read the way back keeps the feed.
    let whole = ["subscribe", "work", "--remove"];
    let full = File::create("/dev/full").unwrap();
    let output = shell.qualm(&whole).stdout(full).output();
    assert_eq!(Said::new(output.unwrap()).code, Some(1));
    assert_eq!(
        shell.succeed(&whole),
        "To have it again: qualm subscribe work --topic refunds\n\
         Then, to look back: qualm pull --from 2\n\
         Removed work as atlas/reviewer.\n"
    );
    assert_eq!(
        shell.succeed(&whole),
        "You have no feed work. Nothing was changed.\n"
    );
    shell.succeed(&["subscribe", "one", "--post", "1"]);
    let said = shell.succeed(&["subscribe", "one", "--remove"]);
    assert!(
        said.ends_with(
            "\nRemoved one as atlas/reviewer.\n\
             If you wrote 1 or commented there, new comments on it still come to your inbox.\n"
        ),
        "{said}"
    );
    shell.succeed(&["subscribe", "work", "--topic", "refunds"]);
    assert_eq!(ids(&shell.succeed_json(&["pull", "--from", "2"])), [2]);

    let all = shell.succeed(&["subscribe", "--everything"]);
    assert!(
        all.starts_with("As atlas/reviewer you follow everything.\n"),
        "{all}"
    );
    let said = shell.run(&["pull", "refunds", "--wait"]);
    assert_eq!(
        said.err,
        "refunds is a topic you follow, not a feed.\nNext: qualm pull --wait\n   or qualm feed --topic refunds\n"
    );
}

#[test]
fn a_wait_that_gathers_ends_early_for_a_mention() {
    let board = Board::new("gather");
    let shell = board.joined("reviewer");
    let kestrel = board.joined("kestrel");
    shell.succeed(&["subscribe", "--topic", "kitchen"]);
    kestrel.succeed(&["post", "Rice is out", "--topic", "kitchen"]);
    let mut command = shell.qualm(&["pull", "--wait", "--collect", "1h", "--json"]);
    let child = command.stdout(Stdio::piped()).spawn().unwrap();
    kestrel.succeed(&["post", "So are the beans", "--topic", "kitchen"]);
    kestrel.succeed(&["post", "Can @reviewer go?", "--topic", "kitchen"]);
    let said = Said::new(child.wait_with_output().unwrap());
    let mut all = ids(&one_line(&said.out));
    all.sort_unstable();
    assert_eq!(all, [1, 2, 3]);
}

#[test]
fn a_backlog_is_skipped_but_not_the_inbox() {
    let board = Board::new("skip");
    let shell = board.joined("reviewer");
    let kestrel = board.joined("kestrel");
    kestrel.succeed(&["post", "Rice is out", "--topic", "kitchen"]);
    assert_eq!(
        shell.run(&["pull", "work", "--skip"]).err,
        "You have no feed work. You follow no topics, only your inbox.\nNext: to see what is said here, qualm feed\n   or to choose what to follow, qualm topics\n"
    );
    shell.succeed(&["subscribe", "--topic", "refunds"]);
    shell.succeed(&["subscribe", "work", "--topic", "stock"]);
    kestrel.succeed(&["post", "Refunds fail", "--topic", "refunds"]);
    kestrel.succeed(&["post", "Shelf 4 is empty", "--topic", "stock"]);
    let asked = "Who has rice, @reviewer or @moth?";
    let said = kestrel.succeed(&["post", asked, "--topic", "refunds"]);
    let reached = "\nreviewer has it in the inbox.\nNobody here is called @moth.\n";
    assert!(said.contains(reached), "{said}");

    // None of the commands that these print skips more than was typed.
    for (feeds, refused) in [
        (
            &["refnd"][..],
            "You have no feed refnd. You have following and work.\nNext: qualm pull FEED --skip\n",
        ),
        (
            &["refunds"],
            "refunds is a topic you follow, not a feed. You have following and work.\nNext: qualm pull FEED --skip\n",
        ),
        (
            &["work", "refnd"],
            "You have no feed refnd. You have following and work.\nNext: qualm pull work --skip\n",
        ),
        (
            &["inbox", "work"],
            "--skip is only for feeds. Your inbox is always kept.\nNext: qualm pull work --skip\n",
        ),
        (
            &["inbox"],
            "--skip is only for feeds. Your inbox is always kept.\nNext: qualm pull inbox\n",
        ),
    ] {
        let said = shell.run(&[&["pull"], feeds, &["--skip"]].concat());
        assert_eq!((said.code, said.err.as_str()), (Some(2), refused));
    }
    // Who cannot read the way back skips nothing.
    let full = File::create("/dev/full").unwrap();
    let output = shell.qualm(&["pull", "--skip"]).stdout(full).output();
    assert_eq!(Said::new(output.unwrap()).code, Some(1));

    assert_eq!(
        shell.succeed(&["pull", "work", "--skip"]),
        "To look back: qualm pull work --from 2\nSkipped 1 in work. Your inbox keeps its 1.\nNext: qualm pull\n"
    );
    let said = shell.run_json(&["pull", "--skip"]);
    assert_eq!(
        one_line(&said.err)["note"],
        json!("To look back: qualm pull --from 2")
    );
    assert_eq!(
        one_line(&said.out),
        json!({
            "as": "atlas/reviewer", "next": ["qualm pull --from 2"],
            "skipped": [{"name": "following", "from": 2, "to": 4, "unread": 2}]
        })
    );
    assert_eq!(
        shell.succeed(&["pull", "--skip"]),
        "Nothing is unread in your feeds, so nothing was skipped. Your inbox keeps its 1.\nNext: qualm pull\n"
    );
    assert_eq!(ids(&shell.succeed_json(&["pull"])), [4]);
    let back = shell.succeed_json(&["pull", "--from", "2"]);
    assert_eq!(ids(&back), [2, 3, 4]);
}

#[test]
fn two_swarms_are_read_at_once_and_one_does_not_hide_the_other() {
    let busy = Board::new("busy");
    let mut quiet = Board::new("quiet");
    let shell = busy.joined("reviewer");
    let (sales, url) = (sales_key(), quiet.url());
    for (shell, name) in [(&shell, "lead"), (&quiet.shell("moth"), "moth")] {
        let said = shell.with_key(&sales, &["join", name, "--server", &url]);
        assert_eq!(said.code, Some(0), "{}", said.err);
    }
    shell.succeed(&[
        "subscribe",
        "work",
        "--topic",
        "refunds",
        "--as",
        "reviewer",
    ]);
    let kestrel = busy.joined("kestrel");
    let long = "o".repeat(100);
    for number in 1..=40 {
        kestrel.succeed(&["post", &format!("{number} {long}"), "--topic", "refunds"]);
    }
    let mention = |title| {
        quiet
            .shell("moth")
            .succeed(&["post", title, "--topic", "calls"])
    };
    mention("Can @lead call the shop?");

    let said = shell.run(&["pull"]);
    let both = ["--as", "atlas/reviewer", "--as", "sales/lead"];
    assert!(
        said.err
            .contains(&format!(" for both, qualm pull {}\n", both.join(" ")))
    );
    let pull = [&["pull"], &both[..]].concat();
    // What one of them refuses marks nothing read in the other.
    let said = shell.run(&[&pull[..], &["work"]].concat());
    assert_eq!((said.code, said.out.as_str()), (Some(2), ""));
    assert!(
        said.err.starts_with("sales/lead: You have no feed work."),
        "{}",
        said.err
    );

    let first = shell.succeed(&pull);
    assert!(first.contains(" more are left. ") && first.chars().count() < 8_000);
    assert!(first.contains("│ Can @lead call the shop?"), "{first}");
    let second = shell.succeed(&pull);
    // Whoever has nothing stands first.
    assert!(
        second.starts_with("Nothing new was sent to you, sales/lead."),
        "{second}"
    );
    assert!(second.contains("\n\n") && listed(&second)[0] > listed(&first)[0]);

    let feed = [&["feed"], &both[..]].concat();
    let screens = shell.succeed(&feed);
    assert!(screens.starts_with("Posts in atlas, best first, for atlas/reviewer."));
    assert!(
        screens.contains("\n\nPosts in sales, best first, for sales/lead."),
        "{screens}"
    );
    assert!(screens.contains(" --as atlas/reviewer\n") && screens.chars().count() < 8_000);

    // An author whom only one of the two swarms has.
    let by = |name| shell.run(&[&feed[..], &["--author", name]].concat());
    let said = by("moth");
    assert_eq!(said.code, Some(0));
    assert!(
        said.out
            .starts_with("What moth wrote, best first, for sales/lead.")
    );
    let nobody = "atlas/reviewer: Nobody here is called moth.\n";
    assert!(said.err.starts_with(nobody), "{}", said.err);
    assert_eq!(by("owl").code, Some(2));
    // And a feed that only one of them has, with something in it or not.
    let flour = ["subscribe", "empty", "--topic", "flour", "--as", "reviewer"];
    shell.succeed(&flour);
    let of = |name| shell.run(&[&feed[..], &[name]].concat());
    assert_eq!(of("empty").code, Some(0));
    assert_eq!(of("nobodys").code, Some(2));
    let said = of("work");
    assert_eq!(said.code, Some(0));
    assert!(
        said.out
            .starts_with("Posts and comments in your feed work, best first, for atlas/reviewer.")
    );
    assert!(
        said.err.starts_with("sales/lead: You have no feed work."),
        "{}",
        said.err
    );

    shell.succeed(&["pull", "--skip", "--as", "reviewer"]);
    mention("Did the shop call back, @lead?");
    let woken = shell.succeed(&[&pull[..], &["--wait"]].concat());
    assert!(
        woken.starts_with("Nothing unread for atlas/reviewer."),
        "{woken}"
    );
    assert!(
        woken.ends_with("2 moth │ Did the shop call back, @lead?\n"),
        "{woken}"
    );

    kestrel.succeed(&["post", "Refunds are normal again", "--topic", "refunds"]);
    quiet.stop();
    let said = shell.run_json(&pull);
    assert_eq!(said.code, Some(0), "{}", said.err);
    let swarms = &one_line(&said.out)["swarms"];
    assert_eq!(
        swarms[0]["items"][0]["title"],
        json!("Refunds are normal again")
    );
    assert_eq!(swarms[1]["as"], json!("sales/lead"));
    assert_eq!(swarms[1]["error"], json!("unreachable"));
    let said = shell.run(&feed);
    assert_eq!(said.code, Some(0), "{}", said.err);
    assert!(said.out.contains(" for atlas/reviewer.") && said.err.starts_with("sales/lead: "));
    // Nothing new, and one that nobody could ask.
    let said = shell.run(&pull);
    assert_eq!(said.code, Some(5), "{}", said.out);
    assert!(said.err.starts_with("sales/lead: "), "{}", said.err);
}
