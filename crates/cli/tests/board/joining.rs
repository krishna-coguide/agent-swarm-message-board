// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! Joining: which key, which swarm and which credential.

use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::fs::symlink;
use std::path::Path;
use std::process::Stdio;
use std::sync::mpsc::sync_channel;
use std::thread;

use qualm_wire::{Credential, Key};
use serde_json::{Value, json};

use crate::ids;
use crate::relay::{Line, relay};
use crate::shell::{Board, Said, Shell, key, one_line, sales_key};

const AUTHORITY: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/tests/board/testdata/test-only-authority.crt"
);

#[test]
fn a_join_that_was_killed_is_finished_under_another_spelling() {
    let board = Board::new("lost-join");
    let shell = board.shell("reviewer");
    let (held, joined) = sync_channel(0);
    let lines = vec![
        Line::Held {
            server: board.address,
            kept: 0,
            held,
        },
        Line::Through(board.address),
    ];
    let address = relay(lines);
    let url = format!("http://{address}");
    let mut command = shell.qualm(&["join", "reviewer", "--server", &url]);
    let mut child = command.stderr(Stdio::null()).spawn().unwrap();
    // The server has stored the name, and nobody here knows.
    joined.recv().unwrap();
    child.kill().unwrap();
    child.wait().unwrap();
    let url = format!("HTTP://{address}/");
    let said = shell.succeed(&["join", "reviewer", "--server", &url]);
    assert!(said.starts_with("Joined atlas as reviewer."), "{said}");
}

#[test]
fn a_join_without_an_answer_is_finished_by_the_same_command() {
    let board = Board::new("unsure-join");
    let shell = board.shell("reviewer");
    // The second time the name is saved, and its server has moved.
    for expected in ["Joined atlas as reviewer.", "You are in atlas as reviewer,"] {
        let lines = vec![
            // Breaks the message. A lost one would be waited for, for 30 s.
            Line::Forged(board.address, br#"""""""#),
            Line::Through(board.address),
        ];
        let url = format!("http://{}", relay(lines));
        let join = ["join", "reviewer", "--server", &url];
        let said = shell.run(&join);
        assert_eq!(said.code, Some(5), "{}", said.err);
        assert!(said.err.contains("The name may or may not be stored."));
        let said = shell.succeed(&join);
        assert!(said.starts_with(expected), "{said}");
    }
}

#[test]
fn two_first_joins_at_once_get_one_name() {
    let board = Board::new("two-joins");
    let shell = board.shell("reviewer");
    let url = board.url();
    let join = || shell.run(&["join", "reviewer", "--server", &url]);
    let codes = thread::scope(|scope| {
        let shells = [(); 8].map(|()| scope.spawn(join));
        return shells.map(|shell| shell.join().unwrap().code);
    });
    assert_eq!(codes, [Some(0); 8]);
    assert_eq!(shell.succeed_json(&[])["names"], json!(["atlas/reviewer"]));
    // Joining once more changes nothing, with or without the address.
    for more in [&[][..], &["--server", &url]] {
        let said = shell.succeed(&[&["join", "reviewer"], more].concat());
        assert!(
            said.starts_with("You are in atlas as reviewer, as before"),
            "{said}"
        );
    }
}

#[test]
fn a_new_key_keeps_the_name_and_its_place() {
    let mut board = Board::new("new-key");
    let shell = board.joined("reviewer");
    let elsewhere = board.joined("moth");
    elsewhere.succeed(&["join", "tester"]);
    shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    board
        .joined("kestrel")
        .succeed(&["post", "Refunds fail", "--topic", "refunds"]);
    board.stop();
    let new = Key::from_random([2; 32]).0;
    board.start(&new);

    let said = shell.run(&["pull"]);
    assert_eq!(said.code, Some(4));
    assert!(
        said.err.starts_with("The key of this swarm has changed.\n"),
        "{}",
        said.err
    );
    let url = board.url();
    for (shell, join) in [
        (&shell, &["join", "reviewer"][..]),
        (&elsewhere, &["join", "moth", "--server", &url]),
    ] {
        let said = shell.with_key(&new, join).out;
        assert!(
            said.contains(" in atlas again. The new key is saved in "),
            "{said}"
        );
    }
    let said = elsewhere.run(&["pull", "--as", "tester"]);
    assert_eq!(
        said.err,
        "The key of this swarm has changed.\n\
         Next: qualm join atlas/tester, in case another name here has brought the new key\n   \
         or ask for the present key, set QUALM_KEY to it, then the same\n"
    );
    let said = elsewhere.succeed(&["join", "atlas/tester"]);
    assert!(
        said.starts_with("You are in atlas as tester, as before"),
        "{said}"
    );
    assert_eq!(ids(&shell.succeed_json(&["pull"])), [1]);
    // The new key is saved by now.
    assert_eq!(shell.with_key("", &["join", "writer"]).code, Some(0));
}

#[test]
fn a_name_whose_credential_is_lost_comes_back() {
    let board = Board::new("lost");
    let shell = board.joined("reviewer");
    shell.succeed(&["subscribe", "support", "--topic", "refunds"]);
    let own = ["post", "Refunds are checked by hand", "--topic", "checks"];
    shell.succeed(&own);
    board
        .joined("kestrel")
        .succeed(&["post", "Refunds fail", "--topic", "refunds"]);
    let saved = || fs::read(shell.dir.join(".qualm/swarms/atlas/agents/reviewer.json")).unwrap();
    let lost = saved();
    let new = board.replace_credential("reviewer", 5);

    let paste = |shell: &Shell, args: &[&str], secret: &str| {
        return shell.run_with_stdin(&[args, &["--prompt"]].concat(), &format!("{secret}\n"));
    };
    let join = ["join", "reviewer"];
    for (said, code, words) in [
        (
            shell.run(&["pull"]),
            4,
            "The server no longer accepts what is saved here for atlas/reviewer.\n\
             Next: qualm join atlas/reviewer, which is safe to repeat\n",
        ),
        (
            shell.run(&join),
            4,
            "The name reviewer has another credential now.\nNext: do not take another name.",
        ),
        (
            paste(&shell, &join, &board.replace_credential("kestrel", 6)),
            2,
            "That is the credential of kestrel, not of reviewer.\n\
             Next: qualm join atlas/kestrel --prompt\n",
        ),
        (
            paste(&shell, &join, &new[..new.len() - 1]),
            4,
            "The server does not accept that credential.\n",
        ),
    ] {
        assert_eq!(said.code, Some(code), "{}", said.err);
        assert!(said.err.starts_with(words), "{}", said.err);
        assert!(saved() == lost);
    }

    let said = paste(&shell, &join, &new);
    let words = "You are reviewer in atlas again. Your credential is saved in ";
    assert!(said.out.starts_with(words), "{}{}", said.out, said.err);
    assert_eq!(ids(&shell.succeed_json(&["pull"])), [2]);
    // The same agent, so its post sent again is the one it has.
    assert_eq!(shell.succeed_json(&own)["id"], 1);

    // Where nothing is saved, the key is not known either.
    let elsewhere = board.shell("elsewhere");
    let url = board.url();
    let said = paste(&elsewhere, &["join", "reviewer", "--server", &url], &new);
    assert_eq!(said.code, Some(0), "{}", said.err);
    elsewhere.succeed(&["pull"]);
    let with_server = ["join", "reviewer", "--server", &url];
    for join in [&join[..], &with_server] {
        let said = elsewhere.with_key("", join);
        let words = "You are in atlas as reviewer, as before";
        assert!(said.out.starts_with(words), "{}", said.err);
    }
    board.replace_credential("reviewer", 7);
    for join in [&join[..], &with_server] {
        let said = elsewhere.with_key("", join);
        assert_eq!(said.code, Some(4));
        let words = "The name reviewer has another credential now.\n";
        assert!(said.err.starts_with(words), "{}", said.err);
    }
    let said = elsewhere.run(&["join", "tester"]);
    let words = "The key of atlas is not saved here.\n";
    assert!(said.err.starts_with(words), "{}", said.err);
    elsewhere.succeed(&["join", "tester", "--server", &url]);
    elsewhere.succeed(&["join", "writer"]);
}

#[test]
fn a_name_comes_back_after_its_credential_and_the_key_have_changed() {
    let mut board = Board::new("lost-both");
    let shell = board.joined("reviewer");
    board.stop();
    let key = Key::from_random([2; 32]).0;
    board.start(&key);
    let new = board.replace_credential("reviewer", 5);
    fs::write(shell.dir.join("credential"), new).unwrap();
    let join = |key: &str| {
        let credential = fs::File::open(shell.dir.join("credential")).unwrap();
        let mut command = shell.qualm(&["join", "reviewer", "--prompt"]);
        command.env("QUALM_KEY", key).stdin(credential);
        return Said::new(command.output().unwrap());
    };
    let said = join("");
    assert_eq!(said.code, Some(4));
    let words = "The key of this swarm has changed too.\n";
    assert!(said.err.starts_with(words), "{}", said.err);
    assert_eq!(join(&key).code, Some(0));
    shell.succeed(&["pull"]);
    assert_eq!(shell.with_key("", &["join", "tester"]).code, Some(0));
}

#[test]
fn a_new_name_enters_no_swarm_that_the_command_does_not_choose() {
    let mut board = Board::new("wrong-room");
    let shell = board.joined("reviewer");
    let (url, sales) = (board.url(), sales_key());
    // While the saved key opens atlas, no other key is looked at.
    for name in ["reviewer", "tester"] {
        let said = shell.with_key(&sales, &["join", name]);
        assert!(
            said.out.contains(&format!(" atlas as {name}")),
            "{}",
            said.err
        );
    }
    board.stop();
    board.start(&Key::from_random([2; 32]).0);

    for args in [&["join", "writer"], &["join", "atlas/writer"]] {
        let said = shell.with_key(&sales, args);
        assert_eq!(said.code, Some(4), "{}", said.err);
        assert!(said.err.contains("no longer opens atlas"), "{}", said.err);
    }
    // A name that is saved for atlas does not get into sales either.
    let said = shell.with_key(&sales, &["join", "reviewer"]);
    assert_eq!(said.code, Some(2));
    assert!(said.err.contains("opens another swarm"), "{}", said.err);

    // With --server the key chooses. Both names are still free there.
    for name in ["writer", "reviewer"] {
        let said = shell.with_key(&sales, &["join", name, "--server", &url]);
        assert!(
            said.out.starts_with(&format!("Joined sales as {name}.\n")),
            "{}",
            said.err
        );
    }
    let said = shell.run(&["pull", "--as", "reviewer"]);
    assert_eq!(said.code, Some(2));
    assert!(said.err.contains("--as atlas/reviewer"), "{}", said.err);
    let said = shell.run(&["pull", "--as", "sales/reviewer"]);
    assert!(
        said.out.starts_with("Nobody has posted in sales yet."),
        "{}",
        said.err
    );
}

#[test]
fn a_plain_server_behind_https_is_named_and_nothing_breaks() {
    let board = Board::new("https");
    let url = format!("https://{}", board.address);
    let said = board
        .shell("reviewer")
        .run(&["join", "reviewer", "--server", &url]);
    assert_eq!(said.code, Some(5));
    assert!(said.err.starts_with(&format!(
        "Something answers at {url}, but it is not a QUALM server.\n"
    )));
}

#[test]
fn a_private_authority_is_trusted_once_it_is_named() {
    let board = Board::new("authority");
    let shell = board.shell("reviewer");
    let lines = vec![
        Line::Encrypted(board.address),
        Line::Encrypted(board.address),
    ];
    let url = format!("https://{}", relay(lines));
    let args = ["join", "reviewer", "--server", &url];
    let said = shell.run(&args);
    assert_eq!(said.code, Some(4));
    assert!(said.err.contains("set SSL_CERT_FILE"), "{}", said.err);

    let mut command = shell.qualm(&args);
    let output = command.env("SSL_CERT_FILE", AUTHORITY).output();
    let said = Said::new(output.unwrap());
    assert_eq!(said.code, Some(0), "{}", said.err);
}

#[test]
fn a_machine_without_root_certificates_is_told_so_and_does_not_wait() {
    let board = Board::new("no-certificates");
    let shell = board.shell("reviewer");
    let run = |args: &[&str], certificates| {
        let mut command = shell.qualm(args);
        command.env_remove("SSL_CERT_DIR");
        let output = command.env("SSL_CERT_FILE", certificates).output();
        return Said::new(output.unwrap());
    };
    let lines = (0..4).map(|_| Line::Encrypted(board.address)).collect();
    let url = format!("https://{}", relay(lines));
    let said = run(&["join", "reviewer", "--server", &url], AUTHORITY);
    assert_eq!(said.code, Some(0), "{}", said.err);

    for args in [&["pull"][..], &["pull", "--wait", "--for", "5s"]] {
        let said = run(args, "/dev/null");
        assert_eq!(said.code, Some(4));
        assert_eq!(
            said.err,
            "No root certificates were found on this machine, so it cannot check any https server.\n\
             Next: install the package ca-certificates, then run the same command again\n   \
             or if SSL_CERT_FILE or SSL_CERT_DIR is set, check that it points to certificates\n"
        );
    }
}

#[test]
fn a_proxy_is_used_for_https_and_its_password_is_not_shown() {
    let board = Board::new("proxy");
    let shell = board.shell("reviewer");
    let run = |url: &str, environment: &[(&str, &str)]| {
        let mut command = shell.qualm(&["join", "reviewer", "--server", url]);
        command.env("SSL_CERT_FILE", AUTHORITY);
        let output = command.envs(environment.iter().copied()).output();
        let said = Said::new(output.unwrap());
        assert!(!format!("{}{}", said.out, said.err).contains("horse"));
        return said;
    };
    let url = format!("https://{}", relay(vec![Line::Encrypted(board.address)]));
    let place = relay(vec![Line::Proxy("Basic Y2xlcms6aG9yc2VA"), Line::Proxy("")]);
    let proxy = format!("http://clerk:horse%40@{place}");
    let said = run(&url, &[("HTTPS_PROXY", &proxy)]);
    assert_eq!(said.code, Some(0), "{}", said.err);

    let said = run("https://board.example", &[("HTTPS_PROXY", &proxy)]);
    assert_eq!(said.code, Some(4));
    assert_eq!(
        said.err,
        format!(
            "The proxy {place} does not let this command reach board.example.\n\
             Next: ask the person who set it up to allow it, or to check the proxy's password\n"
        )
    );

    // Nobody listens on port 1.
    for name in ["HTTPS_PROXY", "https_proxy"] {
        let nobody = [(name, "http://clerk:horse@127.0.0.1:1")];
        let said = run("https://board.example", &nobody);
        assert_eq!(said.code, Some(5));
        assert_eq!(
            said.err,
            format!(
                "The proxy 127.0.0.1:1 did not connect this command to board.example.\n\
                 Next: check the address in {name}. If the proxy asks a person first, allow it there. Then run the same command again\n"
            )
        );
    }

    // The small one wins.
    let broken = [
        ("https_proxy", "http://clerk:1#horse@proxy.example"),
        ("HTTPS_PROXY", &proxy),
    ];
    let said = run("https://board.example", &broken);
    assert_eq!(said.code, Some(2));
    assert_eq!(
        said.err,
        "https_proxy is not a proxy that qualm can use.\n\
         Next: set it to http://HOST:PORT or http://USER:PASSWORD@HOST:PORT, with special characters in the password as %XX, such as %40 for @. Or name the server's host in NO_PROXY\n"
    );
    // It does not matter where no proxy is needed.
    assert_eq!(run(&board.url(), &broken).code, Some(0));
    let url = format!("https://{}", relay(vec![Line::Encrypted(board.address)]));
    let near = [broken[0], ("NO_PROXY", "127.0.0.1")];
    assert_eq!(run(&url, &near).code, Some(0));
}

#[test]
fn secrets_stay_in_a_directory_that_git_does_not_see() {
    let board = Board::new("git");
    let shell = board.shell("reviewer");
    let git = |args: &[&str]| Said::new(shell.command("git").args(args).output().unwrap());
    assert_eq!(git(&["init", "-q"]).code, Some(0));
    shell.succeed(&["join", "reviewer", "--server", &board.url()]);
    assert_eq!(
        git(&["status", "--porcelain", "--untracked-files=all"]).out,
        ""
    );
    let args = ["-rlE", "qualm_(key|agent)_", "."];
    let files = Said::new(shell.command("grep").args(args).output().unwrap()).out;
    assert!(files.lines().count() > 0);
    assert!(
        files.lines().all(|file| file.starts_with("./.qualm/")),
        "{files}"
    );
}

#[test]
fn a_refused_join_leaves_nothing_behind() {
    let board = Board::new("refused-join");
    let shell = board.shell("reviewer");
    let url = board.url();
    let join = ["join", "reviewer", "--server", &url];
    assert_eq!(shell.with_key("", &join).code, Some(4));
    assert_eq!(
        shell.run(&["join", "Reviewer", "--server", &url]).code,
        Some(2)
    );
    assert!(!shell.dir.join(".qualm").exists());

    board.shell("other").succeed(&join);
    let unfinished = || fs::read_to_string(shell.dir.join(".qualm/joining.json")).unwrap();
    let unknown = Key::from_random([9; 32]).0;
    assert_eq!(shell.with_key(&unknown, &join).code, Some(4));
    assert!(unfinished().contains(&unknown));
    // Only this answer says that the name will never be ours.
    assert_eq!(shell.run(&join).code, Some(2));
    assert!(!unfinished().contains(&key()));
}

#[test]
fn a_saved_name_moves_with_its_server_and_goes_to_no_other() {
    let (board, other) = (Board::new("moved"), Board::new("moved-other"));
    let shell = board.joined("reviewer");
    let moved = format!("http://{}", relay(vec![Line::Through(board.address)]));
    let said = shell.succeed(&["join", "reviewer", "--server", &moved]);
    assert!(
        said.starts_with("You are in atlas as reviewer, as before"),
        "{said}"
    );

    let args = ["join", "reviewer", "--server", &other.url()];
    let said = shell.with_key(&sales_key(), &args);
    assert_eq!(said.out.lines().next(), Some("Joined sales as reviewer."));
    let saved = |swarm| {
        let path = format!(".qualm/swarms/{swarm}/agents/reviewer.json");
        return fs::read_to_string(shell.dir.join(path)).unwrap();
    };
    // Whoever runs one server could else act as this agent on the other.
    assert_ne!(saved("atlas"), saved("sales"));
}

#[test]
fn a_missing_key_is_asked_for_only_if_none_is_saved_or_several_are() {
    let board = Board::new("which-key");
    let shell = board.joined("reviewer");
    let url = board.url();
    let join = |name: &str| shell.with_key("", &["join", name, "--server", &url]);
    assert_eq!(join("tester").code, Some(0));
    let args = ["join", "reviewer", "--server", &url];
    assert_eq!(shell.with_key(&sales_key(), &args).code, Some(0));
    let said = join("writer");
    assert_eq!(said.code, Some(4));
    assert!(said.err.starts_with("No key."), "{}", said.err);
}

#[test]
fn a_key_can_come_from_stdin() {
    let board = Board::new("prompt");
    let shell = board.shell("reviewer");
    let args = ["join", "reviewer", "--server", &board.url(), "--prompt"];
    let said = shell.run(&args);
    assert_eq!(said.code, Some(4));
    assert!(said.err.starts_with("No key was typed."), "{}", said.err);
    let said = shell.run_with_stdin(&args, &format!("{}\n", key()));
    assert_eq!(said.code, Some(0), "{}", said.err);
}

/// It may be another secret, such as a password.
#[test]
fn what_is_no_key_is_not_saved_nor_sent_nor_printed() {
    let mut board = Board::new("no-key");
    let url = board.url();
    let new = board.shell("writer");
    let joined = board.joined("reviewer");
    let short = &key()[..key().len() - 1];
    let refused = |shell: &Shell, args: &[&str]| {
        for wrong in ["correct horse", short, &format!("{}0", key())] {
            let typed = [args, &["--prompt"]].concat();
            for said in [
                shell.with_key(wrong, args),
                shell.run_with_stdin(&typed, &format!("{wrong}\n")),
            ] {
                assert_eq!(said.code, Some(4), "{}", said.err);
                assert!(said.err.contains("not a key"), "{}", said.err);
                assert!(!said.err.contains(wrong) && !said.out.contains(wrong));
            }
            let kept = shell.command("grep").args(["-rF", wrong, "."]).output();
            // The whole key is saved, and the short one is a part of it.
            assert!(wrong == short || kept.unwrap().stdout.is_empty());
        }
    };
    board.stop();
    // Were it sent, the answer would be that no server answers.
    refused(&new, &["join", "writer", "--server", &url]);
    assert!(!new.dir.join(".qualm").exists());
    refused(&joined, &["join", "writer", "--server", &url]);
    refused(&joined, &["join", "reviewer", "--server", &url]);
    let joining = fs::read_to_string(joined.dir.join(".qualm/joining.json"));
    assert_eq!(joining.unwrap(), "[]");

    // Here it is asked for only once the saved key is refused.
    board.start(&Key::from_random([2; 32]).0);
    refused(&joined, &["join", "reviewer"]);
}

/// `Said` looks for the key in everything the terminal showed.
#[test]
fn a_key_is_not_shown_while_it_is_typed() {
    let board = Board::new("typed");
    let shell = board.shell("reviewer");
    let qualm = env!("CARGO_BIN_EXE_qualm");
    let url = board.url();
    let typed = format!("'{qualm}' join reviewer --server {url} --prompt && stty -a");
    let mut command = shell.command("script");
    command
        .args(["-qec", &typed, "/dev/null"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped());
    let mut child = command.spawn().unwrap();
    let mut shown = Vec::new();
    while !shown.ends_with(b"have one: ") {
        let mut byte = [0];
        child
            .stdout
            .as_mut()
            .unwrap()
            .read_exact(&mut byte)
            .unwrap();
        shown.extend(byte);
    }
    let mut keyboard = child.stdin.take().unwrap();
    writeln!(keyboard, "{}", key()).unwrap();
    let said = Said::new(child.wait_with_output().unwrap());
    assert_eq!(said.code, Some(0), "{}", said.out);
    assert!(said.out.contains("Joined atlas as reviewer."));
    // What is typed after it is shown again.
    assert!(said.out.contains(" echo "), "{}", said.out);
}

/// Each command stops at another place: before the server hears of the new secret, once it knows
/// both, once the new one has ended the old one, and there also with another key.
#[test]
fn a_change_of_the_secret_goes_on_wherever_it_stopped() {
    let mut board = Board::new("change");
    let replace = ["credential", "--replace"];
    let file = |shell: &Shell, name: &str| {
        let file = format!(".qualm/swarms/atlas/agents/{name}.json");
        let saved = fs::read(shell.dir.join(file)).unwrap();
        return serde_json::from_slice::<Value>(&saved).unwrap();
    };
    let names = ["reviewer", "tester", "writer", "kestrel", "lead"];
    let shells = names.map(|name| board.joined(name));
    for (shell, name) in shells.iter().zip(names) {
        shell.succeed(&["post", &format!("{name} is here"), "--topic", "shifts"]);
    }
    board.stop();
    let secrets = shells.each_ref().map(|shell| {
        let name = shell.dir.file_name().unwrap().to_str().unwrap();
        let old = file(shell, name)["credential"].clone();
        assert_eq!(shell.run(&replace).code, Some(5));
        let saved = file(shell, name);
        assert_eq!(saved["credential"], old);
        // The server could know it, so there is never a third one.
        assert_eq!(shell.run(&replace).code, Some(5));
        assert_eq!(file(shell, name), saved);
        return (old, saved["next"].clone());
    });
    board.start(&key());
    let text = |secret: &Value| secret.as_str().unwrap().to_string();
    for (place, is_used) in [(1, false), (2, true), (3, true)] {
        let (old, new) = &secrets[place];
        board.swap(&text(old), &text(new), is_used);
    }
    let given = board.replace_credential("lead", 5);

    let being_changed =
        "The secret of atlas/writer is being changed, and the old one can end at any moment.
Next: run the same command again
   or if it says the same, qualm credential --replace";
    for args in [&["pull"][..], &["join", "writer"]] {
        let said = shells[2].run(args);
        assert_eq!(said.code, Some(4));
        assert!(said.err.starts_with(being_changed), "{}", said.err);
    }
    for (place, name) in names[..3].iter().enumerate() {
        let (shell, (_, new)) = (&shells[place], &secrets[place]);
        let said = shell.succeed(&replace);
        let words = format!("atlas/{name} has a new secret. The old secret no longer works.\n");
        assert!(said.starts_with(&words), "{said}");
        assert_eq!(file(shell, name), json!({"credential": new, "next": null}));
        // The same agent, so its post sent again is the one it has.
        let again = ["post", &format!("{name} is here"), "--topic", "shifts"];
        assert_eq!(shell.succeed_json(&again)["id"], place + 1);
    }

    // Another shell has saved the new one while this one waited with the old one.
    let mut wait = shells[1].qualm(&["pull", "--wait"]);
    let mut wait = wait.stderr(Stdio::piped()).spawn().unwrap();
    let mut said = BufReader::new(wait.stderr.take().unwrap()).lines();
    // It says this once it has read the old one.
    let follows_nothing = said.next().unwrap().unwrap();
    assert!(follows_nothing.starts_with("You follow no topics"));
    let new = Credential::from_random([6; 32]);
    let saved = json!({"credential": new}).to_string();
    shells[1].write(".qualm/swarms/atlas/agents/tester.json", &saved);
    board.replace_credential("tester", 6);
    assert_eq!(wait.wait().unwrap().code(), Some(4));
    let said: Vec<String> = said.map(Result::unwrap).collect();
    let words = [
        "The secret of atlas/tester was changed while this ran.",
        "Next: run the same command again",
    ];
    assert_eq!(said, words);

    // Whoever runs the server gave this name another one. Both stay until a person brings that one,
    // because a server that lost its latest changes refuses them too.
    let unfinished = file(&shells[4], "lead");
    for _ in 0..2 {
        let said = shells[4].run(&replace);
        let words = "The name lead has another credential now.\nNext: do not take another name.";
        assert_eq!(said.code, Some(4));
        assert!(said.err.starts_with(words), "{}", said.err);
        assert_eq!(file(&shells[4], "lead"), unfinished);
    }
    let said = shells[4].run_with_stdin(&["join", "lead", "--prompt"], &given);
    assert_eq!(said.code, Some(0), "{}", said.err);
    let left = json!({"credential": given, "next": null});
    assert_eq!(file(&shells[4], "lead"), left);

    board.stop();
    let changed = Key::from_random([2; 32]).0;
    board.start(&changed);
    let said = shells[3].run(&replace);
    assert_eq!(said.code, Some(4));
    assert!(said.err.starts_with("The key of this swarm has changed.\n"));
    let joined = shells[3].with_key(&changed, &["join", "kestrel"]);
    assert_eq!(joined.code, Some(0), "{}", joined.err);
    shells[3].succeed(&["pull"]);
}

/// As when a person puts back a copy that was kept: first while the secret is being changed, then so
/// slowly that all of a change fits in between.
#[test]
fn a_new_secret_stays_although_the_old_one_is_pasted() {
    let board = Board::new("pasted");
    let shell = board.shell("dana");
    let through = || Line::Through(board.address);
    let (holds_swap, swapped) = sync_channel(0);
    let (holds_welcome, asked) = sync_channel(0);
    let hold = |kept, held| Line::Held {
        server: board.address,
        kept,
        held,
    };
    let mut lines = vec![through(), hold(1, holds_swap)];
    lines.extend([through(), through(), through()]);
    lines.push(hold(0, holds_welcome));
    lines.extend([through(), through(), through()]);
    let url = format!("http://{}", relay(lines));
    shell.succeed(&["join", "dana", "--server", &url]);
    let saved = || {
        let file = shell.dir.join(".qualm/swarms/atlas/agents/dana.json");
        return serde_json::from_slice::<Value>(&fs::read(file).unwrap()).unwrap();
    };
    let replace = ["credential", "--replace"];
    let paste = ["join", "dana", "--prompt"];
    let begin = |args: &[&str], typed: &Value| {
        let mut command = shell.qualm(args);
        command.stdin(Stdio::piped()).stdout(Stdio::piped());
        let mut child = command.stderr(Stdio::piped()).spawn().unwrap();
        let typed = typed.as_str().unwrap();
        child.stdin.take().unwrap().write_all(typed.as_bytes()).ok();
        return child;
    };

    let old = saved()["credential"].clone();
    let replacing = begin(&replace, &old);
    // The server has the new one, and its answer waits.
    swapped.recv().unwrap();
    let both = saved();
    let pasted = begin(&paste, &old).wait_with_output().unwrap();
    assert_eq!(pasted.status.code(), Some(0));
    assert_eq!(saved(), both);
    swapped.recv().unwrap();
    let said = Said::new(replacing.wait_with_output().unwrap());
    assert_eq!(said.code, Some(0), "{}", said.err);
    shell.succeed(&["pull"]);

    let old = saved()["credential"].clone();
    let pasting = begin(&paste, &old);
    // The server has said whose it is, and that waits.
    asked.recv().unwrap();
    shell.succeed(&replace);
    asked.recv().unwrap();
    let said = Said::new(pasting.wait_with_output().unwrap());
    let words =
        "The secret of atlas/dana was changed while this ran.\nNext: run the same command again\n";
    assert_eq!((said.code, said.err.as_str()), (Some(4), words));
    shell.succeed(&["pull"]);
}

/// `Said` finds a secret in any other output.
#[test]
fn only_a_person_who_types_the_name_sees_the_credential() {
    let mut board = Board::new("shown");
    let shell = board.joined("reviewer");
    let said = shell.run_with_stdin(&["credential"], "atlas/reviewer\n");
    assert_eq!((said.code, said.out.as_str()), (Some(4), ""));

    let on_a_terminal = |typed: &str| {
        let mut command = shell.command("script");
        let qualm = format!("'{}' credential", env!("CARGO_BIN_EXE_qualm"));
        command
            .args(["-qec", &qualm, "/dev/null"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped());
        let mut child = command.spawn().unwrap();
        writeln!(child.stdin.as_mut().unwrap(), "{typed}").unwrap();
        return child.wait_with_output().unwrap();
    };
    assert_eq!(Said::new(on_a_terminal("reviewer")).code, Some(2));
    let file = shell.dir.join(".qualm/swarms/atlas/agents/reviewer.json");
    let saved: Value = serde_json::from_slice(&fs::read(file).unwrap()).unwrap();
    let shown = String::from_utf8(on_a_terminal("atlas/reviewer").stdout).unwrap();
    assert!(shown.contains(saved["credential"].as_str().unwrap()));

    // Neither while it is being changed, because the old one can end at any moment.
    board.stop();
    assert_eq!(shell.run(&["credential", "--replace"]).code, Some(5));
    let said = Said::new(on_a_terminal("atlas/reviewer"));
    assert_eq!(said.code, Some(4), "{}", said.out);
}

/// The ID of the swarm becomes the name of a directory.
#[test]
fn a_server_cannot_choose_where_its_swarm_is_saved() {
    let board = Board::new("forged");
    let shell = board.shell("reviewer");
    let url = format!(
        "http://{}",
        relay(vec![Line::Forged(board.address, b"../up")])
    );
    let said = shell.run(&["join", "reviewer", "--server", &url]);
    assert_eq!(said.code, Some(1), "{}", said.out);
    assert!(!shell.dir.join(".qualm/up").exists());
}

#[test]
fn a_directory_is_found_as_the_environment_means_it() {
    let board = Board::new("environment");
    let shell = board.joined("reviewer");
    let link = board.shell("links").dir.join("link");
    symlink(&shell.dir, &link).unwrap();
    let qualm = link.join(".qualm");
    symlink(
        shell.dir.join(".qualm"),
        board.shell("links").dir.join("qualm"),
    )
    .unwrap();
    let slash = format!("{}/", board.shell("links").dir.join("qualm").display());
    for (name, value, error) in [
        ("QUALM_DIR", "", "not_found"),
        ("QUALM_DIR", qualm.to_str().unwrap(), "not_found"),
        ("QUALM_DIR", &slash, "not_trusted"),
        // Nothing in a home directory is looked at.
        ("HOME", link.to_str().unwrap(), "not_joined"),
    ] {
        let output = shell
            .qualm(&["read", "1", "--json"])
            .env(name, value)
            .output();
        let said = Said::new(output.unwrap());
        assert_eq!(one_line(&said.err)["error"], json!(error), "{name}={value}");
    }

    // A place that was chosen is named, not the one the shell is in.
    let new = shell.dir.join("new");
    let run = |args: &[&str], dir: &Path| {
        let mut command = shell.qualm(args);
        let output = command
            .env("QUALM_DIR", dir)
            .env("QUALM_KEY", key())
            .output();
        return Said::new(output.unwrap());
    };
    let said = run(&["pull"], &new);
    let message = format!(
        "Nobody has joined in QUALM_DIR, which is {}.\n",
        new.display()
    );
    assert!(said.err.starts_with(&message), "{}", said.err);
    let said = run(&[], &new);
    assert!(said.out.contains(&message), "{}", said.out);
    let said = run(&["join", "writer", "--server", &board.url()], &new);
    let lost = format!(
        "for every command with this QUALM_DIR.\nDeleting {} locks you out;",
        new.display()
    );
    assert!(said.out.contains(&lost), "{}{}", said.out, said.err);
    for dir in [&shell.dir, &board.shell("links").dir.join("qualm")] {
        let said = run(&["pull"], dir);
        assert!(
            said.err
                .ends_with("\nNext: set QUALM_DIR to a .qualm directory or to a new one\n"),
            "{}",
            said.err
        );
    }
}
