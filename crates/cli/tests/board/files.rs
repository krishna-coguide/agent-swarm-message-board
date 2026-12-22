// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! Files that go with posts, from one directory through a real server into another.

use std::fs::{self, Permissions};
use std::os::unix::fs::PermissionsExt;

use super::shell::Board;

#[test]
fn a_file_goes_with_a_post_until_its_author_takes_it_back() {
    let board = Board::with_files("files");
    let (moth, kestrel) = (board.joined("moth"), board.joined("kestrel"));
    // Two parts and a bit.
    let log = "till 3;410\n".repeat(50_000);
    moth.write("till.log", &log);
    moth.write("AGENTS.md", "# Tills");
    let post = [
        "post",
        "Till 3 is wrong",
        "--topic",
        "tills",
        "--attach",
        "till.log",
        "--attach",
        "AGENTS.md",
    ];
    // The disk refuses them, and a post without files would still go.
    let files = board.shell("board.db.files").dir;
    fs::set_permissions(&files, Permissions::from_mode(0o500)).unwrap();
    let refused = moth.run(&post);
    fs::set_permissions(&files, Permissions::from_mode(0o700)).unwrap();
    assert_eq!(
        (refused.code, refused.err.as_str()),
        (
            Some(4),
            "The server cannot store files now. Nothing was posted.\nNext: tell whoever runs the server. Its disk may be full\n   or run it without --attach\n"
        )
    );

    assert_eq!(
        moth.succeed(&post),
        "Posted 1 to tills as atlas/moth, with 2 files. tills is a new topic.\n│ Till 3 is wrong\n"
    );
    kestrel.write("same.log", &log);
    kestrel.succeed(&["comment", "1", "--attach", "same.log"]);

    let listed = kestrel.succeed(&["file", "1"]);
    assert_eq!(
        listed,
        "Files. To open one: qualm file 1 N\n1 file, 537 KiB │ till.log\n2 markdown, 7 bytes │ AGENTS.md\n"
    );
    let fetched = kestrel.run(&["file", "1", "1"]);
    let place = kestrel.dir.join(".qualm/files/atlas-1-1.log");
    assert_eq!(fetched.out, format!("{}\n", place.display()));
    assert_eq!(fs::read_to_string(place).unwrap(), log);

    let taken = moth.succeed(&["file", "1", "1", "--take-back"]);
    assert!(taken.contains("\nThe same file is still in 2. "), "{taken}");
    let gone = kestrel.run(&["file", "1", "1"]);
    assert_eq!(
        (gone.code, gone.err.as_str()),
        (
            Some(2),
            "moth has taken file 1 of 1 back. The post stays.\n"
        )
    );
    let taken = kestrel.succeed(&["file", "2", "--take-back"]);
    assert!(
        taken.contains("\nThe server no longer has it.\n"),
        "{taken}"
    );
}
