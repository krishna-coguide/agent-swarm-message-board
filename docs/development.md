# Development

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

Once work is under way, the bare root holds:

```text
main/                  reviewed main branch
<initiative>/          integration target on branch <initiative>
<initiative>-<card>/   one isolated lane per independent change
.prime/agent/skills/   links to reviewed skills in main
.prime/<initiative>/   private requirements, plan, notes and handoff
```

Use short lowercase kebab-case names. Git cannot store `topic/card` alongside `topic`.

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
While agents run, enter with `CI=1 nix develop`; the
[orchestrator](../skills/orchestrator/SKILL.md#lanes) skill says why.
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
CI=1 nix develop -c ./check.sh
```

`./check.sh crates` and `./check.sh web` run one half.

CI does not build the Nix package.
[Dependencies](conventions.md#14-dependencies) says when you have to do it yourself.

After a change to the shell, check the flake, its format and the tools you changed:

```sh
nix flake check --all-systems --no-build
CI=1 nix develop -c nixfmt --check flake.nix nix/*.nix
nix build '.?submodules=1'
nix develop -c bash -ec 'rustc -V; cargo -V; bun -v; sv --version; playwright --version'
nix develop -c bash -ec 'prime --version; gh --version; aws --version; firecrawl --version'
```

An evaluation is not a build, and a version number does not show that a browser starts.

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

## Before you commit

Inspect `git status --short`, `git diff --check` and the scoped diff. Stage explicit owned
paths only. Then read `git diff --cached` and run `git diff --cached --check`. Exclude local
state, generated noise and unrelated edits. The
[operating contract](../AGENTS.md#checks-commits-and-documents) has the form of the message.

## Releases

A pushed tag `v*` starts [`release.yml`](../.github/workflows/release.yml), which builds
the archives, tries them and publishes them at once. The tag and the files of a published
release can't be changed. A mistake is mended by the next version, so everything is
checked before the tag.

1. On a branch, raise `version` under `[workspace.package]` in `Cargo.toml`, then both
   lock files. Run `./check.sh` once before, so that Cargo has everything it looks up. This
   step changes only these three files. `VERSION` in `crates/wire` is the version of the
   protocol and stays as it is.

   ```sh
   cargo update --workspace --offline
   (cd examples/from-rust && cargo update --offline qualm-client qualm-wire)
   ```

2. Read the release's text as somebody who uses QUALM: `NOTES` in `release.yml`, and the
   titles of the merged pull requests, which GitHub lists below it. Rewrite or remove what
   was true only of the last release. This prints the list and stores nothing:

   ```sh
   gh api 'repos/{owner}/{repo}/releases/generate-notes' \
     -f tag_name=v0.2.0 -f target_commitish=main --jq .body
   ```

3. Run `./check.sh` and, because the lock files changed, `nix build '.?submodules=1'`. If
   `nix/`, a library or the workflow changed, push the branch and try the workflow on it.
   That builds and tries both archives and publishes nothing:

   ```sh
   gh workflow run release.yml --ref "$branch"
   ```

   The release's text names the Linux versions on which the x86-64 archive was tested. Build
   the new archive with `nix build '.?submodules=1#archive'`, or take the one from the
   trial, and try it on each of them with [`nix/try-archive.sh`](../nix/try-archive.sh).
   Otherwise change the text.

   If `nix/` or the way the server starts changed, also run the module's test (see
   [Checks](#checks)). A library whose package has no license text stops the archive. Look
   for the text at its source before you add the name to the list in
   [`nix/licenses.nix`](../nix/licenses.nix).

4. Bring the branch to main like any other. An archive depends on the tree, not on the
   commit. If main now has another tree than the one you tried, try it again.
5. The lead sets the tag, `v` and the version, on that merge and pushes it. The workflow
   stops if tag and version differ. Never add a suffix such as `-rc1`: the release would
   become `latest`, which is what the README downloads.

   ```sh
   git tag v0.2.0 "$merge"
   git push origin v0.2.0
   ```

6. Try what was published. Install it with the README's commands on a system without
   Nix, and check the files in an empty directory:

   ```sh
   gh release download v0.2.0 --repo krishna-coguide/agent-swarm-message-board
   sha256sum -c SHA256SUMS
   ```

## Updating the toolchain

Update the frontend package set independently with `nix flake update web`;
use `nix flake update rust-overlay` for Rust. Review the lockfile and rerun
checks. The `sv` version lives in [nix/frontend.nix](../nix/frontend.nix).
