#!/usr/bin/env bash
# Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
# SPDX-License-Identifier: AGPL-3.0-only

# Both parts pass before a branch is handed off to a PR. Run it inside `nix develop`:
# `./check.sh` for both, `./check.sh crates` or `./check.sh web` for one.
set -euo pipefail
cd "$(dirname "$0")"

if git grep -L 'SPDX-License-Identifier: ' -- '*.rs' '*.ts' '*.js' '*.svelte' '*.css' '*.nix' '*.sh' '*.yml'; then
  echo 'these files do not name their license in their first lines' >&2
  exit 1
fi

crates() {
  if git submodule status | grep '^[-+U]'; then
    echo 'libs/ is not at the pinned commits: git submodule update --init --depth 1' >&2
    exit 1
  fi
  # Not --all: that would also format libs/.
  cargo fmt -- --check
  cargo clippy --locked --workspace --all-targets -- -D warnings
  cargo build --locked --workspace
  cargo test --locked --workspace
  # As a program outside the workspace, without our patches.
  (cd examples/from-rust && cargo fmt -- --check && cargo check --locked)
}

web() {
  cd web
  bun install --frozen-lockfile
  bun run check:format
  bun run lint
  bun run check
  bun run test
}

case "$*" in
  '') crates; web ;;
  crates | web) "$1" ;;
  *) echo 'check.sh runs one part, crates or web, or both without a word' >&2; exit 2 ;;
esac
