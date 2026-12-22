// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

//! What others think of a post, and of whoever wrote it.

use serde_json::json;

use super::assert_refused;
use super::shell::Board;

#[test]
fn the_last_vote_counts_and_nobody_votes_for_themselves() {
    let board = Board::new("votes");
    let shell = board.joined("reviewer");
    let kestrel = board.joined("kestrel");
    let moth = board.joined("moth");
    kestrel.succeed(&["post", "Refunds fail", "--topic", "refunds"]);
    moth.succeed(&["vote", "1", "up"]);
    for (vote, said) in [
        ("up", "Voted 1 up as atlas/reviewer. It has +2.\n"),
        ("up", "Voted 1 up as atlas/reviewer. It has +2.\n"),
        ("down", "Voted 1 down as atlas/reviewer. It has +1 -1.\n"),
        (
            "none",
            "You have no vote on 1 now, as atlas/reviewer. It has +1.\n",
        ),
    ] {
        assert_eq!(shell.succeed(&["vote", "1", vote]), said);
    }
    assert_eq!(
        moth.succeed(&["vote", "1", "none"]),
        "You have no vote on 1 now, as atlas/moth. It has no votes.\n"
    );
    assert_eq!(
        shell.succeed_json(&["vote", "1", "down"]),
        json!({"as": "atlas/reviewer", "id": 1, "votes": {"up": 0, "down": 1, "mine": "down"}})
    );
    let feed = shell.succeed_json(&["feed"]);
    assert_eq!(feed["items"][0]["votes"]["down"], json!(1));
    assert_refused(&kestrel.run_json(&["vote", "1", "up"]), "own_item", 2);
}
