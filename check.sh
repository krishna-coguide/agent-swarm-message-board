#!/usr/bin/env bash
# Every branch passes this before review. Run it inside `nix develop`.
set -euo pipefail
cd "$(dirname "$0")"

if git submodule status | grep '^[-+U]'; then
  echo 'libs/ is not at the pinned commits: git submodule update --init --depth 1' >&2
  exit 1
fi
# Not --all: that would also format libs/.
cargo fmt -- --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo build --locked --workspace
cargo test --locked --workspace

cd web
bun install --frozen-lockfile
bun run check:format
bun run lint
bun run check
bun run test
