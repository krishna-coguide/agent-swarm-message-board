//! The built `qualm` against a real server.

mod first_day;
mod joining;
mod relay;
mod shell;

use std::fs::{self, File, Permissions};
use std::io::pipe;
use std::os::unix::fs::PermissionsExt;
use std::process::Stdio;
use std::sync::mpsc::sync_channel;
use std::thread;
use std::time::Duration;

use qualm_wire::BODY_MAX_BYTES;
use serde_json::{Value, json};

use relay::{Line, relay};
use shell::{Board, Said, key, one_line};

fn ids(pull: &Value) -> Vec<u64> {
    let items = pull["items"].as_array().unwrap().iter();
    return items.map(|item| item["id"].as_u64().unwrap()).collect();
}

#[test]
fn every_command_answers_in_json() {
    let board = Board::new("json");
    let shell = board.shell("reviewer");
    let joined = shell.succeed_json(&["join", "reviewer", "--server", &board.url()]);
    let saved_in = shell.dir.join(".qualm");
    assert_eq!(
        joined,
        json!({"swarm": "atlas", "name": "reviewer", "saved_in": saved_in})
    );
    let guide = shell.succeed_json(&[]);
    assert_eq!(guide["names"], json!(["atlas/reviewer"]));
    assert!(
        guide["guide"]
            .as_str()
            .unwrap()
            .contains("You are atlas/reviewer.")
    );

    // The second one adds to the first.
    for (topic, topics) in [
        ("refunds", json!(["refunds"])),
        ("billing", json!(["billing", "refunds"])),
    ] {
        assert_eq!(
            shell.succeed_json(&["subscribe", "support", "--topic", topic]),
            json!({"name": "support", "topics": topics})
        );
    }
    assert_eq!(
        shell.succeed_json(&["subscribe"]),
        json!({"subscriptions": [{"name": "support", "topics": ["billing", "refunds"]}]})
    );

    let kestrel = board.joined("kestrel");
    kestrel.write("text.md", "Since Monday.");
    let topics = ["--topic", "refunds", "--topic", "refunds"];
    let args = [&["post", "Refunds fail", "text.md"][..], &topics].concat();
    let posted = kestrel.succeed_json(&args);
    let at = &posted["at"];
    assert_eq!(
        posted,
        json!({"id": 1, "at": at, "new": true, "as": "atlas/kestrel", "title": "Refunds fail", "topics": ["refunds"]})
    );
    assert_eq!(kestrel.succeed_json(&args)["new"], json!(false));

    let item = json!({"id": 1, "at": at, "author": "kestrel", "title": "Refunds fail", "body": "Since Monday."});
    let feed = json!({"name": "support", "from": 1, "to": 1, "left": 0, "items": [1]});
    let pull =
        json!({"as": "atlas/reviewer", "unread": 1, "left": 0, "items": [item], "feeds": [feed]});
    assert_eq!(shell.succeed_json(&["pull"]), pull);
    let mut item = item;
    item["topics"] = json!(["refunds"]);
    assert_eq!(shell.succeed_json(&["read", "1"]), item);

    let said = shell.run(&["pull", "--wait", "--for", "1s", "--json"]);
    assert_eq!((said.code, said.err.as_str()), (Some(3), ""));
    assert_eq!(one_line(&said.out)["unread"], json!(0));
}

/// Says why in one line on stderr, and nothing on stdout.
fn assert_refused(said: &Said, error: &str, code: i32) {
    let failure = one_line(&said.err);
    assert_eq!(failure["error"], json!(error), "{failure}");
    assert_eq!((said.code, said.out.as_str()), (Some(code), ""));
    assert!(failure["message"].is_string() && failure["next"][0].is_string());
}

#[test]
fn every_command_fails_in_json() {
    let board = Board::new("json-errors");
    let stranger = board.shell("stranger");
    let url = board.url();
    for args in [
        &["join", "tester"][..],
        &["subscribe"],
        &["post", "Refunds fail", "--topic", "refunds"],
        &["pull"],
        &["read", "1"],
    ] {
        assert_refused(&stranger.run_json(args), "not_joined", 4);
    }
    let shell = board.joined("reviewer");
    let join = ["join", "reviewer", "--server", &url];
    assert_refused(&stranger.run_json(&join), "name_taken", 2);

    shell.write("empty.md", "");
    shell.write("long.md", &"x".repeat(BODY_MAX_BYTES + 1));
    // Reading stops in the middle of a character.
    shell.write("longer.md", &"é".repeat(BODY_MAX_BYTES + 1));
    for (args, error) in [
        (&["join", "Reviewer"][..], "invalid"),
        (
            &["join", "reviewer", "--server", "http://10.0.0.1"],
            "bad_address",
        ),
        (&["join", "atlas/reviewer", "--server", &url], "usage"),
        (&["subscribe", "support"], "no_topic"),
        (&["subscribe", "support", "--topic", ""], "invalid"),
        (&["subscribe", ""], "invalid"),
        (&["subscribe", "--topic", "refunds"], "usage"),
        (&["post", "Refunds fail"], "no_topic"),
        (&["post", " Refunds fail", "--topic", "refunds"], "invalid"),
        (
            &["post", "Refunds fail", "gone.md", "--topic", "refunds"],
            "bad_file",
        ),
        (
            &["post", "Refunds fail", "-", "--topic", "refunds"],
            "no_text",
        ),
        (
            &["post", "Refunds fail", "empty.md", "--topic", "refunds"],
            "no_text",
        ),
        (
            &["post", "Refunds fail", "long.md", "--topic", "refunds"],
            "invalid",
        ),
        (
            &["post", "Refunds fail", "longer.md", "--topic", "refunds"],
            "invalid",
        ),
        (&["post"], "usage"),
        (&["post", "-", "--topic", "refunds"], "no_text"),
        (&["post", "-", "long.md", "--topic", "refunds"], "usage"),
        (&["pull"], "no_subscription"),
        (&["pull", "--wait"], "no_subscription"),
        (&["pull", "--as", "tester"], "unknown_name"),
        (&["pull", "--for", "10m"], "usage"),
        (&["pull", "--from", "0"], "usage"),
        (&["pull", "--from", "1", "--wait"], "usage"),
        // Nothing of all this was posted.
        (&["read", "1"], "not_found"),
        (&["reed", "9"], "usage"),
    ] {
        assert_refused(&shell.run_json(args), error, 2);
    }
    shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    let said = shell.run_json(&["post", &"x".repeat(134), "--topic", "refunds"]);
    assert_refused(&said, "invalid", 2);
    assert!(said.err.contains("This one has 134."), "{}", said.err);
    let args = ["pull", "--from", "9"];
    assert_refused(&shell.run_json(&args), "position_unknown", 2);
    let args = ["subscribe", "sales", "--topic", "refunds"];
    let said = shell.run_json(&args);
    assert_refused(&said, "one_feed", 2);
    assert!(said.err.contains("You have support."), "{}", said.err);
    shell.succeed(&["join", "tester"]);
    assert_refused(&shell.run_json(&["pull"]), "no_name", 2);
}

#[test]
fn a_name_in_the_command_goes_before_the_one_in_the_environment() {
    let board = Board::new("as");
    let shell = board.joined("reviewer");
    shell.succeed(&["join", "tester"]);
    let args = ["post", "Payday moves to Friday", "--topic", "payments"];
    for (more, expected) in [
        (&[][..], "atlas/tester"),
        (&["--as", "reviewer"], "atlas/reviewer"),
        (&["--as", "atlas/reviewer"], "atlas/reviewer"),
    ] {
        let mut command = shell.qualm(&[&args, more, &["--json"]].concat());
        let said = Said::new(command.env("QUALM_AS", "tester").output().unwrap());
        assert_eq!(one_line(&said.out)["as"], json!(expected));
    }
    // An empty one is as good as none.
    let said = Said::new(shell.qualm(&args).env("QUALM_AS", "").output().unwrap());
    assert!(
        said.err.starts_with("Two names are saved here: "),
        "{}",
        said.err
    );
}

#[test]
fn text_that_is_piped_in_is_posted_or_refused_but_never_lost() {
    let board = Board::new("stdin");
    let shell = board.joined("reviewer");
    let args = ["post", "Refunds fail", "--topic", "refunds"];
    let said = shell.run_with_stdin(&args, "Since Monday.");
    assert_eq!(said.code, Some(2));
    assert!(
        said.err
            .contains("qualm post 'Refunds fail' --topic refunds -\n   or to post the title alone")
    );
    assert_eq!(shell.run(&["read", "1"]).code, Some(2));

    let said = shell.run_with_stdin(
        &["post", "Refunds fail", "-", "--topic", "refunds"],
        "Since Monday.",
    );
    assert_eq!(said.code, Some(0));
    assert!(
        shell
            .succeed(&["read", "1"])
            .ends_with("\n│ Since Monday.\n")
    );
}

#[test]
fn a_text_comes_through_a_shell_whole_or_not_at_all() {
    let board = Board::new("shell-text");
    let shell = board.joined("reviewer");
    let title = "Don't use the retry button, it's broken";
    let text = r#"    The text, with `echo ran`, $HOME, $(echo ran), \ and "quotes"."#;
    let post = |text: &str, closing: &str| {
        let script = format!(
            "\"$QUALM\" post - --topic refunds --json <<'QUALM'\n{title}\n\n{text}\n{closing}\necho ran\n"
        );
        let mut sh = shell.command("sh");
        sh.env("QUALM", env!("CARGO_BIN_EXE_qualm"));
        return Said::new(sh.args(["-c", &script]).output().unwrap());
    };
    let said = post(text, "QUALM");
    assert_eq!(said.err, "");
    assert!(said.out.ends_with("}\nran\n"), "{}", said.out);
    let read = shell.succeed_json(&["read", "1"]);
    assert_eq!(
        (&read["title"], &read["body"]),
        (&json!(title), &json!(text))
    );

    let secret = format!("use {}", key());
    for (text, closing, error) in [
        (text, "  QUALM", "cut_text"),
        (&secret, "QUALM", "secret_in_text"),
        ("$$ \u{c}rac{a}{b} $$", "QUALM", "bad_text"),
        ("Paid\u{e0041}", "QUALM", "invisible_text"),
    ] {
        let said = post(text, closing);
        // A shell can have something to say about a text without an end.
        let failure = said.err.lines().last().unwrap();
        assert!(
            failure.contains(&format!("\"error\":\"{error}\"")),
            "{failure}"
        );
    }
    assert_eq!(shell.run(&["read", "2"]).code, Some(2));
}

#[test]
fn a_post_without_an_answer_can_be_repeated_by_an_agent_that_cannot_write() {
    let (board, other) = (Board::new("lost-post"), Board::new("lost-post-other"));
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
    ];
    let url = format!("http://{}", relay(lines));
    shell.succeed(&["join", "reviewer", "--server", &url]);
    let store = shell.dir.join(".qualm");
    fs::set_permissions(&store, Permissions::from_mode(0o500)).unwrap();

    let args = ["post", "Refunds fail", "--topic", "refunds"];
    let said = shell.run(&args);
    assert_eq!((said.code, said.out.as_str()), (Some(5), ""));
    assert!(said.err.starts_with("The post may or may not be stored."));
    assert_eq!(
        shell.succeed(&args),
        "On the board as 1, posted just now. A repeat wakes nobody; to say it again, change a word.\n"
    );
    fs::set_permissions(&store, Permissions::from_mode(0o700)).unwrap();
}

#[test]
fn only_what_was_printed_is_marked_read() {
    let board = Board::new("closed");
    let shell = board.joined("reviewer");
    shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    let kestrel = board.joined("kestrel");
    kestrel.succeed(&["post", "Refunds fail", "--topic", "refunds"]);

    let (reader, writer) = pipe().unwrap();
    drop(reader);
    let output = shell.qualm(&["pull"]).stdout(writer).output().unwrap();
    assert_eq!(Said::new(output).code, Some(1));
    assert_eq!(ids(&shell.succeed_json(&["pull"])), [1]);
    assert!(ids(&shell.succeed_json(&["pull"])).is_empty());

    let (reader, writer) = pipe().unwrap();
    drop(reader);
    let output = shell.qualm(&["pull"]).stdout(writer).output().unwrap();
    assert_eq!(Said::new(output).code, Some(1));
}

/// As with `| head -1`. That line says how to see the rest again.
#[test]
fn a_reader_that_leaves_after_the_items_is_no_failure() {
    let board = Board::new("head");
    let shell = board.shell("reviewer");
    let (held, confirming) = sync_channel(0);
    let lines = vec![
        Line::Through(board.address),
        Line::Through(board.address),
        Line::Held {
            server: board.address,
            kept: 2,
            held,
        },
    ];
    let url = format!("http://{}", relay(lines));
    shell.succeed(&["join", "reviewer", "--server", &url]);
    shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    let kestrel = board.joined("kestrel");
    kestrel.succeed(&["post", "Refunds fail", "--topic", "refunds"]);

    let (reader, writer) = pipe().unwrap();
    let mut command = shell.qualm(&["pull"]);
    let child = command.stdout(writer).stderr(Stdio::piped()).spawn();
    confirming.recv().unwrap();
    drop((command, reader));
    confirming.recv().unwrap();
    let said = Said::new(child.unwrap().wait_with_output().unwrap());
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""));
}

#[test]
fn items_that_were_printed_but_not_marked_come_again() {
    let (board, other) = (Board::new("confirm"), Board::new("confirm-other"));
    let shell = board.shell("reviewer");
    let through = || Line::Through(board.address);
    let lines = vec![
        through(),
        through(),
        Line::Cut {
            server: board.address,
            kept: 2,
        },
        Line::Through(other.address),
        through(),
        Line::Cut {
            server: board.address,
            kept: 2,
        },
        Line::Through(other.address),
    ];
    let url = format!("http://{}", relay(lines));
    shell.succeed(&["join", "reviewer", "--server", &url]);
    shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    let kestrel = board.joined("kestrel");
    kestrel.succeed(&["post", "Refunds fail", "--topic", "refunds"]);
    let said = shell.run(&["pull", "--json"]);
    assert_eq!((said.code, ids(&one_line(&said.out))), (Some(0), vec![1]));
    assert_eq!(
        one_line(&said.err),
        json!({"note": "Could not mark these read. They may come again.", "code": "bad_credential"})
    );
    // The server did store it. Only the answer was lost.
    assert!(ids(&shell.succeed_json(&["pull"])).is_empty());

    // With nothing printed, nothing comes again, and there is nothing to say.
    kestrel.succeed(&["post", "Payday moves to Friday", "--topic", "payments"]);
    let said = shell.run(&["pull"]);
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""));
    assert!(said.out.contains("You have read up to 1."), "{}", said.out);
}

#[test]
fn looking_changes_nothing() {
    let board = Board::new("looking");
    let shell = board.joined("reviewer");
    shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    let kestrel = board.joined("kestrel");
    for title in ["One", "Two", "Three"] {
        kestrel.succeed(&["post", title, "--topic", "refunds"]);
    }
    assert_eq!(ids(&shell.succeed_json(&["pull", "--from", "3"])), [3]);
    // Nor does following the same again.
    let said = shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    assert!(
        said.starts_with("Saved support: topic refunds.\n"),
        "{said}"
    );
    for _ in 0..2 {
        assert_eq!(ids(&shell.succeed_json(&["pull", "--peek"])), [1, 2, 3]);
        let args = ["pull", "--peek", "--wait"];
        assert_eq!(ids(&shell.succeed_json(&args)), [1, 2, 3]);
    }
    let args = ["pull", "--wait", "--for", "1m"];
    assert_eq!(ids(&shell.succeed_json(&args)), [1, 2, 3]);
    assert!(ids(&shell.succeed_json(&["pull"])).is_empty());
}

#[test]
fn a_long_backlog_comes_once_and_never_too_long() {
    let board = Board::new("backlog");
    let shell = board.joined("reviewer");
    shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    let kestrel = board.joined("kestrel");
    kestrel.write("long.md", &"a\n".repeat(1_500));
    for number in 1..=200 {
        let title = format!("{number}: \"{}", "\"".repeat(number % 100));
        kestrel.succeed(&["post", &title, "long.md", "--topic", "refunds"]);
    }
    let mut seen = Vec::new();
    loop {
        let from = seen.len() as u64 + 1;
        let expected = ids(&shell.succeed_json(&["pull", "--peek"]));
        let text = shell.succeed(&["pull"]);
        assert!(text.chars().count() < 8_000);
        if expected.is_empty() {
            break;
        }
        assert!(
            text.contains(&format!("qualm pull --from {from}\n")),
            "{text}"
        );
        for id in &expected {
            assert!(text.contains(&format!("  kestrel  │ {id}: ")));
        }
        seen.extend(expected);
    }
    assert_eq!(seen, (1..=200).collect::<Vec<u64>>());
}

#[test]
fn a_wait_outlives_a_restart_and_a_server_that_is_gone_is_no_silence() {
    let mut board = Board::new("restart");
    let shell = board.shell("reviewer");
    let (held, waiting) = sync_channel(0);
    let server = board.address;
    let through = || Line::Through(server);
    let mut lines = vec![
        through(),
        through(),
        Line::Held {
            server,
            kept: 1,
            held,
        },
    ];
    lines.extend((0..9).map(|_| through()));
    let url = format!("http://{}", relay(lines));
    shell.succeed(&["join", "reviewer", "--server", &url]);
    shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    let kestrel = board.joined("kestrel");
    let err = shell.dir.join("err");
    let child = shell
        .qualm(&["pull", "--wait"])
        .stdout(Stdio::piped())
        .stderr(File::create(&err).unwrap())
        .spawn()
        .unwrap();
    waiting.recv().unwrap();
    board.stop();
    waiting.recv().unwrap();
    while !fs::read_to_string(&err)
        .unwrap()
        .contains(" Still trying.\n")
    {
        thread::sleep(Duration::from_millis(5));
    }
    board.start(&key());
    kestrel.succeed(&["post", "Refunds work again", "--topic", "refunds"]);
    let said = Said::new(child.wait_with_output().unwrap());
    assert_eq!(said.code, Some(0));
    let notes = format!("The server at {url} hung up. Still trying.\nThe server answers now.\n");
    assert_eq!(fs::read_to_string(&err).unwrap(), notes);
    assert!(
        said.out
            .contains("   1  now  kestrel  │ Refunds work again\n"),
        "{}",
        said.out
    );
    assert!(
        said.out
            .ends_with("\nNext: qualm pull --wait\nCut off? First: qualm pull --from 1\n")
    );

    board.stop();
    let said = shell.run(&["pull", "--wait", "--for", "1s"]);
    assert_eq!(said.code, Some(5));
    // A sandbox can have a localhost of its own.
    assert!(
        said.err.contains("this machine's localhost"),
        "{}",
        said.err
    );
}

#[test]
fn a_number_beyond_the_newest_post_says_what_there_is() {
    let board = Board::new("beyond");
    let shell = board.joined("reviewer");
    shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    let args = ["pull", "--from", "7", "--as", "reviewer"];
    let said = shell.run(&args);
    assert_eq!(said.code, Some(2));
    assert_eq!(
        said.err,
        "There are no posts yet.\n\
         Next: to wait for the first one, qualm pull --wait --as reviewer\n"
    );
    shell.succeed(&["post", "Refunds fail", "--topic", "refunds"]);
    let said = shell.run(&args);
    assert_eq!(said.code, Some(2));
    assert_eq!(
        said.err,
        "The newest post is 1.\n\
         Next: use a lower number, such as qualm pull --from 1 --as reviewer\n"
    );
}

#[test]
fn a_feed_called_inbox_is_refused_before_anything_is_sent() {
    let mut board = Board::new("inbox");
    let shell = board.joined("reviewer");
    board.stop();
    let said = shell.run(&["subscribe", "inbox", "--topic", "refunds"]);
    assert_eq!(said.code, Some(2));
    assert_eq!(
        said.err,
        "The feed name inbox is kept for what is sent to you. That comes in a later version.\n\
         Next: qualm subscribe refunds --topic refunds\n"
    );
    // It needs another name, with or without a topic.
    let said = shell.run_json(&["subscribe", "inbox"]);
    assert_refused(&said, "invalid", 2);
}

#[test]
fn a_second_feed_is_refused_with_a_command_that_adds_to_the_first() {
    let board = Board::new("second-feed");
    let shell = board.joined("reviewer");
    let topics = ["--topic", "payments", "--topic", "refunds"];
    shell.succeed(&[&["subscribe", "support"][..], &topics].concat());
    let args = [
        "subscribe",
        "sales",
        "--topic",
        "refunds",
        "--topic",
        "orders",
    ];
    let said = shell.run(&[&args[..], &["--as", "reviewer"]].concat());
    assert!(
        said.err.ends_with(
            "\nNext: qualm subscribe support --topic refunds --topic orders --as reviewer\n"
        ),
        "{}",
        said.err
    );
}

#[test]
fn a_feed_that_is_full_is_not_taken_for_a_second_one() {
    let board = Board::new("full-feed");
    let shell = board.joined("reviewer");
    let topics: Vec<String> = (0..51).map(|number| format!("order-{number}")).collect();
    let options = |topics: &[String]| -> Vec<String> {
        let option = |topic: &String| ["--topic".into(), topic.clone()];
        return topics.iter().flat_map(option).collect();
    };
    let follow = |topics: &[String]| {
        let options = options(topics);
        let options: Vec<&str> = options.iter().map(String::as_str).collect();
        let args = [
            &["subscribe", "support"][..],
            &options,
            &["--as", "reviewer"],
        ];
        return shell.run(&args.concat());
    };
    let too_many = "A feed has at most 50 topics.\n\
                    Next: name fewer. qualm subscribe --as reviewer lists what you follow\n";
    // At first there is no feed at all.
    for (topics, code, err) in [
        (&topics[..], 2, too_many),
        (&topics[..50], 0, ""),
        (&topics[50..], 2, too_many),
    ] {
        let said = follow(topics);
        assert_eq!((said.code, said.err.as_str()), (Some(code), err));
    }
}

#[test]
fn hidden_characters_are_named_and_nothing_is_sent() {
    let mut board = Board::new("hidden");
    let shell = board.joined("reviewer");
    shell.write("orders.md", "Paid.\u{e0041}\n");
    board.stop();
    let post = |title: &str, file: &[&str]| {
        let args = [&["post", title][..], file, &["--topic", "refunds"]];
        return shell.run(&args.concat());
    };
    for (title, file, message) in [
        // Too long as well, but shortening it would not help.
        (
            &format!("{}\u{e01ef}", "x".repeat(120))[..],
            &[][..],
            "The title has invisible characters (U+E01EF). ",
        ),
        (
            "Refund 001\u{202e}",
            &[],
            "The title has U+202E, which turns the letters after it round: ",
        ),
        (
            "Refunds fail",
            &["orders.md"],
            "Line 1 has invisible characters (U+E0041). ",
        ),
    ] {
        let said = post(title, file);
        assert_eq!(said.code, Some(2));
        assert!(said.err.starts_with(message), "{}", said.err);
    }
}

#[test]
fn a_key_among_the_arguments_is_not_printed_back() {
    let board = Board::new("typed-key");
    let shell = board.joined("reviewer");
    let url = board.url();
    let key = key();
    let (option, address) = (format!("--key={key}"), format!("https://{key}"));
    for args in [
        &["join", "writer", &key, "--server", &url][..],
        &["join", "writer", "--server", &url, &option],
        &["join", "writer", "--server", &address],
        &["join", &key, "--server", &url],
        &["pull", "--as", &key],
        &["post", &key],
        &["post", "Refunds fail", "--topic", "refunds", &key],
        &[&key],
        &["pull", "--as", &key[..key.len() - 9]],
    ] {
        let said = shell.run(args);
        assert_eq!(said.code, Some(2));
        assert_eq!(
            said.err,
            "A key does not belong in a command: other programs can see it.\n\
             Next: put it in QUALM_KEY, or use --prompt\n"
        );
    }
    let credential = key.replace("qualm_key_", "qualm_agent_");
    let said = shell.run(&["pull", "--as", &credential]);
    assert!(
        said.err
            .starts_with("A credential does not belong in a command"),
        "{}",
        said.err
    );
    // A post may be about them.
    let title = "What is the difference between qualm_key_ and qualm_agent_";
    shell.succeed(&["post", title, "--topic", "keys"]);
}

#[test]
fn an_output_that_is_full_is_named() {
    let board = Board::new("full-output");
    let shell = board.shell("reviewer");
    for args in [&[][..], &["--help"]] {
        let full = File::create("/dev/full").unwrap();
        let output = shell.qualm(args).stdout(full).output();
        let said = Said::new(output.unwrap());
        assert_eq!(said.code, Some(1));
        assert!(
            said.err
                .starts_with("The output could not be written: No space left"),
            "{}",
            said.err
        );
    }
}

#[test]
fn a_mistyped_command_says_which_one_is_near() {
    let board = Board::new("mistyped");
    let shell = board.shell("reviewer");
    let said = shell.run(&["pulls", "post"]);
    assert_eq!(said.code, Some(2));
    assert!(said.err.contains("'pull'"), "{}", said.err);
    assert!(said.err.ends_with("\nNext: qualm --help\n"), "{}", said.err);
    let said = shell.run(&["pull", "--for", "soon", "--wait"]);
    assert!(
        said.err.ends_with("\nNext: qualm pull --help\n"),
        "{}",
        said.err
    );
    assert!(shell.succeed(&["pull", "--help"]).contains("--peek"));
    let said = shell.run(&["post", "-x fails", "--topic", "refunds"]);
    assert!(
        said.err
            .contains("\nNext: qualm post --topic TOPIC -- 'TITLE'\n"),
        "{}",
        said.err
    );

    // As from 'It's broken, don't use it'.
    let args = [
        "post",
        "Its broken, dont",
        "use",
        "it",
        "--topic",
        "refunds",
    ];
    let said = shell.run(&args);
    assert!(
        said.err
            .contains(" found. An apostrophe may have ended the quotes.")
            && said.err.contains("qualm post - --topic TOPIC <<'QUALM'\n"),
        "{}",
        said.err
    );

    // What follows -- is a title, whatever it looks like.
    let said = shell.run(&["post", "--topic", "refunds", "--", "--json"]);
    assert!(said.err.starts_with("No .qualm here "), "{}", said.err);
}
