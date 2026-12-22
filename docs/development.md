# Work on QUALM

## Building

With Nix and flakes enabled, this builds `qualm`, `qualm-server` and the web UI, and
opens a shell with them in `PATH`:

```sh
nix shell 'git+https://github.com/krishna-coguide/agent-swarm-message-board?submodules=1'
```

The first run downloads about 700 MB of sources and builds for several minutes.
The libraries are Git submodules. Nix fetches them only with `?submodules=1`, and
never for a `github:` URL. Append `#cli` to the URL to build only `qualm`. To
install the programs permanently, use `nix profile add` in place of `nix shell`.

From a checkout, in the [development shell](#start-here), Cargo builds the
programs and Bun builds the web UI:

```sh
git submodule update --init --depth 1
cargo build --locked
export PATH="$PWD/target/debug:$PATH"
```

```sh
(cd web && bun install --frozen-lockfile && bun run build)
qualm-server serve ~/atlas/qualm.toml --web web/dist
```

[`web/README.md`](../web/README.md) covers the web UI.

In each new shell, run `nix develop` and the `export` line again from the checkout.

## Start here

Requires Git and Nix with flakes enabled on x86-64 or ARM64 Linux. For a
regular checkout, run `nix develop` from the checkout. For the shared Prime
workflow, set up a bare repository once instead:

```sh
git clone --bare https://github.com/krishna-coguide/agent-swarm-message-board.git
cd agent-swarm-message-board.git
git config remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*'
git fetch origin
git worktree add main main
git -C main branch --set-upstream-to=origin/main main
mkdir -p .prime/agent/skills
ln -s main/AGENTS.md AGENTS.md
ln -s ../../main/skills/compaction-instructions.md .prime/agent/
for skill in main/skills/*/; do
  ln -s "../../../${skill%/}" .prime/agent/skills/
done
```

From the bare root on subsequent visits:

```sh
nix develop ./main
prime
```

Prime starts in the current directory. The links load reviewed guidance from
`main/`; private work stays outside all checkouts. Add a link when adding a
skill directory. Work in a sibling worktree, not `main/`; only reviewed
merges land there. See the
[operating contract](../AGENTS.md), [code conventions](conventions.md) and
[role skills](../skills/).

## Development shell

- **Rust:** `nix develop` in a worktree defaults to stable (`.#stable`), because
  Turso does not build on the current nightly. `nix develop .#nightly` selects
  nightly. Both include Cargo, Clippy, rustfmt, rust-analyzer, Rust sources,
  cargo-audit, cargo-watch, GDB and native build tools.
- **Frontend:** Node 24, Bun, pnpm, TypeScript, `sv`, `svelte-check`, Svelte,
  TypeScript and Tailwind language servers, ESLint and Prettier. `sv` runs a
  versioned CLI via Bun on demand; first use needs registry access. The web UI
  in `web/` has its own framework, plugins and lockfile. Use `sv create --help`
  to see available add-ons, including Vitest, Playwright and Tailwind.
- **Browser testing:** `playwright` and `playwright-cli` share Nix-managed
  Chromium, Firefox and WebKit. Chromium is the default agent browser. Match
  `@playwright/test` to `$PLAYWRIGHT_VERSION`; skip `playwright install`.
- **External tools:** AWS CLI v2, Session Manager plugin, GitHub CLI, Prime
  Agent and Firecrawl. Authenticate separately. No accounts, keys or provider
  permissions are configured by this repository.

### Prime and Firecrawl

Outside CI, shell entry runs `tools-update`. It checks the latest Prime Agent
release, verifies the archive against the release checksums and keeps a cached
copy under the user's data directory. Prime is **not pinned** by the flake.
`prime` runs on the host, not in a sandbox. Its Linux binary may need `nix-ld`
on NixOS. For AWS login profiles, the launcher uses the AWS CLI credential
process for Bedrock rather than copying session keys.

Firecrawl targets a self-hosted service. The shell uses `FIRECRAWL_API_URL`,
then local Git setting `firecrawl.apiUrl`, then `http://127.0.0.1:3002`.
Set a non-secret base URL before shell entry if needed. Do not put keys in
URLs. The [CLI build](../nix/firecrawl.nix) omits cloud-only search defaults and
disables telemetry and self-updates. It does not start a server.

## Checks

CI runs `check.sh`, which checks formatting, lints, builds and tests both the
crates and the web UI. It needs the submodules. Run it from the checkout before
you open a pull request:

```sh
nix develop -c ./check.sh
```

`./check.sh crates` and `./check.sh web` run one half.

To check the flake and the tools in the shell:

```sh
nix flake check --all-systems --no-build
nix build '.?submodules=1'
nix develop -c bash -ec 'rustc -V; cargo -V; bun -v; sv --version; playwright --version'
nix develop -c bash -ec 'prime --version; gh --version; aws --version; firecrawl --version'
```

The NixOS module's test starts two virtual machines. It is not part of `check.sh`, and
without `/dev/kvm` it is slow:

```sh
nix build '.?submodules=1#checks.x86_64-linux.module'
```

To exercise the current Svelte stack **outside** the repository, run in the
shell:

```sh
(
  set -e
  cd "$(mktemp -d)"
  sv create smoke --template minimal --types ts --no-add-ons --install bun
  cd smoke
  bun run check
  bun run build
)
```

## Updating the toolchain

Update the frontend package set independently with `nix flake update web`;
use `nix flake update rust-overlay` for Rust. Review the lockfile and rerun
checks. The `sv` version lives in [nix/frontend.nix](../nix/frontend.nix).
