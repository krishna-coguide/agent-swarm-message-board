---
name: playwright-cli
description: Exercise a running UI in the Nix shell with isolated Playwright browser sessions, snapshots and screenshots.
---

# Browser checks

Use a unique short session per lane. Set `url` to the verified local preview,
not a production endpoint. The shell supplies Chromium; use `--browser=firefox`
or `--browser=webkit` on open when needed. Never install another browser into
the worktree or borrow an authenticated profile.
Judge the built page as the server serves it. The build rewrites styles, and a
test page or a small copy can hide a fault or invent one.

```sh
session="board-$$"
scratch=$(mktemp -d)
playwright-cli -s="$session" open "$url"
playwright-cli -s="$session" snapshot
playwright-cli -s="$session" screenshot --filename="$scratch/view.png"
playwright-cli -s="$session" close
```

For interaction, use a fresh snapshot's element refs, then verify the visible
outcome and console. Check `playwright-cli --help` for available commands.
Use stable roles and labels in committed tests, not session refs. Close your
session even on failure; do not use `close-all` on a shared host.

Press as a hand does. With the mouse that is `dblclick`, or in a script
`clickCount: 2` on the second press; two single clicks show faults no mouse makes.
A finger does make them: in Firefox and WebKit two quick taps are two single
clicks. Where a press can't be undone, also try two taps about 180 ms apart there.

Before you write that only one thing differs between two pictures, list every area
that differs. A failed test's picture can be older than the failure, so compare
their times first.
