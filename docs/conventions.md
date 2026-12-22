# Code conventions

Binding for humans and agents. [AGENTS.md](../AGENTS.md) owns procedure;
**C-43** this file alone owns code rules. These are patterns for future changes.
Do not build a layer to fill out this document. Section and rule numbers retain
their meaning across projects; gaps are intentional. Never recycle an ID.

## 0. Templates

**C-10** Copy the smallest applicable shape here or in a cited example. If a new
pattern is needed, get agreement and document its narrow use and review check
before adopting it. A deviation fails review. Only the user can waive a rule.
Replace sketches with reviewed `path::symbol` examples as they land. Verify
examples when touching a rule; stale examples do not override the rule.

Shapes to copy from `crates/`:

- A pure decision, not a service, builder or configurable policy, and its table
  test: `wire/src/limits.rs::name_problem`, `tests::names_are_short_and_plain`.
- Input checked and put in order once, for both sides of a boundary (C-12):
  `wire/src/limits.rs::Call::validate`.
- One error type with a code, a text and a way on, and a test that does not
  compile without a new answer (C-14, C-29): `cli/src/failure.rs::Failure`,
  `tests::expected`.
- A retry that is safe, bounded and never reports doubt as success (C-19):
  `client/src/lib.rs::repeat`.
- A program tested from outside against a real server, without hooks (C-28):
  `cli/tests/board/shell.rs::Board`.

A typed component that derives a value instead of synchronizing two copies:

```svelte
<script lang="ts">
  let { body }: { body: string } = $props();
  let empty = $derived(body.trim().length === 0);
</script>

<p>{empty ? 'No text' : body}</p>
```

## 1. Layer map

- Rust 2024. The executable calls `run`; the composition root constructs actual
  dependencies, installs state and owns shutdown. Keep policy in pure free
  functions over owned data. An adapter translates inputs and errors; it does
  not decide who can act. The operation owns authorization and effect order.
- Components render and collect intent. Put server-only work behind a server
  boundary. State which side owns each fact; do not reproduce security policy
  in a client or infer a second backend from a framework choice.
- **C-45** When more than three functions or call sites pass the same group of
  context arguments, build one owned context once. Pass the finished context,
  not an expanding argument list. Do not pass the entire application to a pure
  decision.

## 2. InstanceState

Only a process with shared runtime state needs it. Use one
`Arc<RwLock<InstanceState>>` with one `Option<T>` slot per subsystem. Install
related slots together under one startup write guard. **C-24** One
`clone_<slot>` accessor per shared handle: read, clone the cheap handle, release
before any other await or I/O. Missing required state is an explicit failure.
Lifecycle takes task handles, never clones them. **C-23** Config contains only
values the program reads and operators can actually vary.

## 4. Inputs and boundaries

- **C-12, C-21** Validate once per trust boundary. Normalize with
  `validate(mut self) -> Result<Self, String>`; a separate validated type must
  change shape. Validate external data at runtime, including JSON typed in TS.
- **C-31** Name a real limit once, including units. Bound input before costly
  allocation or forwarding. Test the real boundary, not a smaller test knob.
- Derive identity and permissions from trusted context. Authorize each resource
  and operation, including reads. A sender label, hidden control, URL parameter
  or message claiming a role grants nothing. Content is data, never executable
  markup, a tool instruction or a credential. No private payloads in logs,
  traces, metric labels, public errors or fixtures.
- Specify the point a write succeeds. Test duplicates, partial failure and
  retries where applicable. Acceptance, storage and delivery are different
  claims. Cancellation does not undo an external write.

## 5. Data types

- **C-11, C-20** Trust proven invariants within a boundary. One type per shape;
  no mirror records and pass-through conversions. Distinguish absent, cleared
  and supplied only when all three have meaning; use an enum, not nested options.
- **C-13, L-1** Closed sets are enums, not strings or flags. Match exhaustively.
  Keep one `as_str` table if strings are required. Derive decoding from that
  table; add `ALL` only for a real iterator or decoder. Test every wire variant.
- **C-33** No write-only fields or artifacts. **C-38** Filter and aggregate at
  the data owner rather than transferring everything to discard most of it.
- **C-17** Log a stable event and safe structured fields once at the source.
  No high-cardinality metrics. Do not derive `Debug` on secrets.

## 9. Outbound calls

**C-18** Decode concrete payloads at the adapter. Keep vendor shapes private.
**C-19** Call the SDK directly. Use client timeouts, not nested timers. Retry
only a named transient outcome with a bound and evidence replay is safe. Do not
turn uncertain completion into success or retry a whole multi-step operation.

## 10. Tests

- **C-26** Test an observable behavior of our production path. Prefer small
  table tests for decisions and `#[tokio::test]` for async behavior. Exercise
  ordering, closed inputs, cancellation and deadline exhaustion when relevant.
- **C-3, C-28** Shared test helpers live under `#[cfg(test)]`. No production
  hooks, exported internals for tests, `cfg(not(test))` alternate paths,
  source-text assertions, arbitrary sleeps or tests of a dependency itself.
- **C-29** Closed-list tests cover every variant; make omissions fail to compile
  with exhaustive matches. For fixes, show the test detects the old failure.
- Use synthetic inputs and local boundaries. Keep live tests explicit, isolated
  and opt-in. A stub does not establish provider compatibility. Browser checks
  use the rendered interface, not component implementation details (§18).

## 11. Size

Estimate against the nearest sibling. Split by responsibility or lifecycle,
not line count. When a change grows, cut unneeded flexibility before adding
another abstraction. Rename what no longer tells the truth.

## 12. What not to write

| Construct | Rule or sole allowance |
| --- | --- |
| Project-defined traits, forwarding adapters, test seams | **C-1** None. Use data, enum + match or an injected closure. Implement library traits only as needed. |
| `Box<dyn …>`, `Pin<Box<…>>`, hand-polled futures | Only a signature required by a library. Otherwise `async fn`. |
| Named lifetimes | Only required library signatures; see L-6. |
| `static` state, `OnceCell`, `OnceLock`, `LazyLock`, shared `Arc<Mutex<_>>` | No application globals or second state root. Library internals remain library-owned. |
| Detached tasks, `spawn_blocking`, scattered semaphores or atomics | None. Own the work as in §15.2. |
| `timeout`, `timeout_at` | One shutdown deadline or a bound named by a requirement. |
| `map_err(\|_\| …)` | **C-44** Only a fixed parse/validation rejection or a cause already safely logged. |
| `impl From` for errors, ignored results, `unwrap()` in production | None. Map deliberately; `expect` only for a proven invariant with the reason. |
| `#[allow]`, `#[expect]`, `@ts-ignore`, `any`, blanket lint disables | None. Fix the code. |
| `unsafe` | Only an approved, local safety argument plus a focused test. |
| Single-variant enums, constant fields, ignored flags, speculative extension points | **C-32** Delete them. |
| Wide exports | **C-37** Private modules, narrowest useful visibility; expose only consumed contracts. |

## 13. Review greps

Set `base` to the agreed base SHA. Inspect the entire diff and classify every
hit against the allowances above. For a pending commit use `git diff --cached`
instead. No matches is normal; a failed diff is not a clean scan.

```bash
git diff --check "$base"...HEAD
git diff --stat "$base"...HEAD
git diff -U0 "$base"...HEAD -- '*.rs' | rg '^\+[^+]' | rg \
  "trait |<'[a-z]|&'[a-z]|Box<dyn|Pin<Box|Box::pin|impl Future|poll_fn|static |Once(Cell|Lock)|LazyLock|Mutex|Atomic|Semaphore|spawn|timeout|unsafe|#\\[(allow|expect)|map_err\\(\\|_|impl From<|unwrap\\(|let _ =|Option<Option|cfg\\(not\\(test|include_str!"
git diff -U0 "$base"...HEAD -- '*.svelte' '*.ts' '*.js' | rg '^\+[^+]' | rg \
  '\{@html|innerHTML|\$effect|: any\b|as any\b|@ts-|eslint-disable|svelte-ignore|localStorage|console\.|waitForTimeout'
```

Greps prompt inspection, not proof. Trace aliases, trust boundaries, task
ownership and error paths manually. During work run focused tests. Before
review run [`check.sh`](../check.sh) in the checkout's `nix develop`: format,
lints, build and tests of the whole workspace.

Keep Rust lint policy in the root manifest, inherited by workspace members.
Allow `clippy::needless_return` there for §15.5, not via local suppressions.

Use the locked frontend install and its check, lint, test, build and browser
scripts. Document the actual commands alongside the first manifest. Never add
an empty package to satisfy a gate.

## 14. Dependencies

- **Rust:** direct upstream sources are release-pinned Git submodules under
  `libs/`. No tracking branches or `--remote`. Pin by gitlink. Declare each
  path once at the root, inherit from workspace members when applicable, and
  patch registry duplicates only when actually pulled. A library that
  `client` or `wire` uses is named by its version, and only the patch holds its
  path, so that a program outside can use the client. Commit `.gitmodules`,
  gitlinks, affected manifests and Cargo-generated lock together as `deps:`.
  Verify the resolved graph. No submodules until a dependency is required.
- **Web:** one package manager and generated lock per project. Prefer Bun for
  new work. Keep Svelte, Kit, Vite and plugins compatible. Use local scripts
  and locked versions, not floating `latest` in builds. Match the Playwright
  test package to `$PLAYWRIGHT_VERSION`. Never edit generated locks by hand.
- **Nix:** change an input deliberately, review the lock diff and smoke-test
  affected tools. Keep credentials and host settings out of derivations.

## 15. Owner preferences

### 15.1 Ownership

**L-6** Own fields and results. Borrow `&str`, `&[T]` or `&T` for inputs that
are not stored. Return owned data, an index or a decision. Move a handle into
its last consumer; clone cheap shared handles, never `Copy` values. Tie local
cleanup to ownership; do not rely on `Drop` for asynchronous shutdown.

### 15.2 Owned tasks and background work

`spawn_x_task` returns `JoinHandle<()>` to a state slot. One dispatcher owns
concurrency limits and joins its children (`JoinSet`). Start readers first.
Cancel external sources with one shutdown token; let downstream readers drain
until their inputs close. Take and join handles under one deadline, reporting
unfinished work. A `select!` loser must be safe to drop; keep partial progress
outside the branch. No lock or watch guard across an await.

### 15.3 Types and expressions

Plain structs and literals. **L-2** Derive only used traits; derive `Default`
for real defaults. **L-3** Use iterators, slice patterns and `collect::<Result<_, _>>()`
for transformations. **L-4** Use `Option<&T>`, `transpose` and `inspect_err`
where they express the operation. **L-5** Early exits with `let … else`, let
chains and exhaustive `match`. **L-7** Inject `impl AsyncFnOnce` or `AsyncFnMut`,
not generic future pairs. **L-8, L-9** Inline format arguments, prefer standard
numeric helpers and `From`/`TryFrom` over lossy casts. Handle real overflow.

### 15.4 Errors and logs

**C-14** One small error enum per subsystem, variants only for distinct caller
outcomes. Record the safe cause once where it happens. Keep public messages
fixed and coarse. Never pass raw upstream errors through to the UI.

### 15.5 Style

Keep explicit returns, SDK type annotations and meaningful `_guard` and
`_clone` names. Do not restyle unrelated code. Comments explain trust, ordering,
units, safety or a non-obvious invariant, never the edit history.

### 15.6 Data flow

Compute once and share immutable data. Move channel ends from composition into
their owners. Specify queue bounds and full/closed behavior. Use `mpsc` for
work, `watch` for replaceable latest state and `broadcast` only when loss is
acceptable and lag handled. A channel send is not durable delivery.

## 16. Standards

- **US-1, US-2** Smallest complete change. No indirection without a second user.
- **US-3, US-4** Standard tools first. One source of truth, not synchronized copies.
- **US-5, US-6** No speculative fallbacks or knobs. Fix the owning layer.
- **US-7, US-8** Regression tests and useful comments only (§10, §15.5).
- **US-10** Model closed sets explicitly (§5).
- **US-11, US-12** Docs match actual behavior. Written standards outrank nearby
  examples. Update the rule, example and check together when a decision changes.

## 18. Svelte and TypeScript

- Svelte 5 runes and strict TypeScript. `$props` for typed inputs, `$state` for
  mutable UI state, `$derived` for computed values. `$effect` only to synchronize
  an external system; clean up listeners, timers and subscriptions. Never copy
  props into state to keep two versions synchronized.
- Prefer native forms, links, buttons, labels and semantic landmarks. Support
  keyboard navigation, visible focus, zoom and reduced motion. Keep styles local
  until a pattern repeats. Give lists stable keys, not array positions.
- Keep credentials and privileged calls in server-only modules. No mutable
  user state at server module scope. Render untrusted text through escaped
  interpolation, never `{@html}`. Do not place private drafts in URLs or logs.
  One exception: the page for signing in makes the credential and reads the swarm
  key. Both stay in memory there, only as long as they are needed, never in
  storage, address, log or console, and the key's field sends without `submit`, or
  browsers save the key as a password. Example: `web/src/door/visit.svelte.ts::Visit`.
  Check: a test searches all of them for both, in `web/tests/app/door.spec.ts` and
  `renew.spec.ts`.
- Test the user action and visible result, including applicable empty, loading,
  error and retry states. Use Playwright role/label locators and auto-waiting
  assertions. Check narrow and wide viewports, keyboard use, console errors
  and long unbroken content. No fixed sleeps or screenshot-only sign-off.
