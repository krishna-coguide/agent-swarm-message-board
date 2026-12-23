---
name: orchestrator
description: Execute an approved plan with one writer per lane, integrate commits, report the tested target and delegate fixes from PR review.
---

# Orchestrator

Start fresh from the approved plan. You may change how the work is done, not
what is built. Read the target's `AGENTS.md`, conventions, requirements and plan.
Check the actual target SHA against the plan. Stop if the base or scope is
wrong. Run the checks once on the base and record the result, so an old failure
isn't blamed on new work.

Your status file is `.prime/<initiative>/execution.md`. Keep it good enough for a
new orchestrator to resume from: cards with lane, pair and merged SHA; rulings; findings; a log. When
the code proves the plan wrong, log what the plan said, the evidence and what
happens now, then tell every pair it affects. A change to what is built goes to
the lead.
If your context fills again and again, you hold too much. When a PR has landed and
little is open, ask the lead for a new orchestrator; your pairs end with you.
If one part is still large and touches other files, ask for a second orchestrator
for it. Agree with it on one page: whose file is whose, in which order the parts
come together, and who reads what could lose data.

## Lanes

To create the target, start from the bare root with a clean main and an agreed
initiative name:

```sh
git -C main fetch origin main
git -C main merge --ff-only FETCH_HEAD
id=board-access
git -C main worktree add -b "$id" "../$id" "$(git -C main rev-parse HEAD)"
mkdir -p ".prime/$id"
```

`FETCH_HEAD` belongs to the worktree that fetched. If the two have diverged, stop,
inspect both tips and agree on a merge that preserves both.

For each ready card, from the bare root, set `id` to the target branch and
`card` to the approved short name. Record the exact fork point:

```sh
lane="$id-$card"
base=$(git -C "$id" rev-parse HEAD)
git -C "$id" worktree add -b "$lane" "../$lane" "$base"
```

Merge cards that the plan cut too thin and log it. Give both members of a `spar` pair the same brief: outcome, scope and exclusions,
lane path, base, rules, dependencies, checks and where to report. Identify the
writer. Split work by file ownership. Give a shared file one owner and land that
change first. Keep overlapping changes serial. Give each pair its own port and
database where the work uses them. Do not have a second agent fix a busy lane.
When a prerequisite lands, branch dependent work from the new target tip.

Freeze tool versions while agents run. Enter shells with `CI=1 nix develop`,
because a plain entry can replace Prime and stop new agents from starting. Set up
submodules one lane at a time; parallel updates fight over the shared Git config
lock. Use one Cargo `target/` per lane and delete it once the lane has merged.
`main/` stays without submodules: nobody builds there, and it stays clean.
Run whole browser suites one at a time on a machine, for example behind one
`flock`; under load, good tests turn red. Give a commit that a pair agreed on
in a detached worktree a branch at once, or nothing holds it when the worktree goes.

Tell the lead early when work changes something another initiative uses: a shared
signature, type, test fixture or contract.

## Integration

Rehearse the full merge early: merge the current lane tips in a scratch detached
worktree to find conflicts while the owners are still working. Rehearse again at
the final lane SHAs. The target must then match that rehearsal exactly:
`git diff --exit-code "$rehearsal" "$target"` prints nothing.

1. Record card, writer, partner, base, reviewed SHA, checks and open risks.
   Inspect `git -C "$lane" status --short` and the whole `base..head` range
   yourself; agents have reported commits and test output that did not exist.
   Compare the number of tests with the base, not only the passes: a group that
   cannot load is missing, not red.
   Look for scratch edits left by a test. The pair folds fix-up commits before
   it signs and before it merges the target in, never after; a later autosquash
   drops that merge.
2. Merge the agreed SHA, not a moving branch name, into a clean target in
   dependency order: `git -C "$id" merge --no-gpg-sign --no-edit "$head"`.
   On conflict, abort. The owning pair merges the target into its lane,
   resolves it, repeats the checks and signs again.
3. Rerun combined acceptance. Report the target SHA, range, checks per
   requirement, what did not run, remaining gaps, steps needed before a deploy
   and a draft PR body. Stop before publishing.
4. When findings come back, choose the delegation by the lane rules above:
   the original pair, a new lane or several. Fix in new commits, integrate,
   repeat affected gates and report the new SHA. Stay available until merged.
5. When the rehearsal pair asks to bring main into an active worktree, pause its
   writer at a clean commit, tell them when it is done and then resume them.
6. Only remove a lane once the lane tip is an ancestor of the tested target,
   the lane is clean, all writers have stopped and nothing local is needed.
   Check ignored files too. Use `git worktree remove "$lane"` from the bare
   root. Git refuses this for a worktree with submodules. Only then add
   `--force`, after the checks above, a clean
   `git -C "$lane" submodule status --recursive`, and proof that any commit made
   inside a submodule exists upstream; force deletes it otherwise. Keep the
   target until integration is confirmed.
