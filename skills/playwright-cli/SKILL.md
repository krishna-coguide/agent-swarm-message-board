---
name: playwright-cli
description: Exercise a running UI in the Nix shell with isolated Playwright browser sessions, snapshots and screenshots.
---

# Browser checks

Use a unique short session per lane. Set `url` to the verified local preview,
not a production endpoint. The shell supplies Chromium; use `--browser=firefox`
or `--browser=webkit` on open when needed. Never install another browser into
the worktree or borrow an authenticated profile.
Judge the build as the real server serves it. The build rewrites styles, and a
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

To press twice as a hand does, script it: `mouse.down` and `mouse.up` with
`clickCount: 1`, a pause, then both again with `clickCount: 2`. `dblclick` leaves no
time between its presses and can miss what a hand meets, and `clickCount: 2` on a
`click()` presses twice itself. Two quick taps are two single clicks in Firefox and
WebKit, so where a press can't be undone, try two taps about 180 ms apart as well.

Before you write that only one thing differs between two pictures, list every area
that differs. A failed test's picture can be older than the failure, so compare
their times first.
