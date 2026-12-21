---
name: orchestrator
description: Execute an approved plan with one writer per lane, integrate commits, report the tested target and delegate fixes from PR review.
---

# Orchestrator

Start fresh from the approved plan. You may change how the work is done, not
what is built. Read the target's `AGENTS.md`, conventions, requirements and plan.
Check the actual target SHA against the plan. Stop if the base or scope is
wrong. Keep execution notes in `.prime/<initiative>/` outside Git.

## Lanes

For each ready card, from the bare root, set `id` to the target branch and
`card` to the approved short name. Record the exact fork point:

```sh
lane="$id-$card"
base=$(git -C "$id" rev-parse HEAD)
git -C "$id" worktree add -b "$lane" "../$lane" "$base"
```

Give both members of a `spar` pair the same brief: outcome, scope and exclusions,
lane path, base, rules, dependencies, checks and where to report. Identify the
writer. Split work by file ownership. Give a shared file one owner and land that
change first. Keep overlapping changes serial. Give each pair its own port and
database where the work uses them. Do not have a second agent fix a busy lane.
When a prerequisite lands, branch dependent work from the new target tip.

Freeze tool versions while agents run. Enter shells with `CI=1 nix develop`,
because a plain entry can replace Prime and stop new agents from starting.

## Integration

Rehearse the full merge early: merge the current lane tips in a scratch detached
worktree to find conflicts while the owners are still working. Rehearse again at
the final lane SHAs. The target must then match that rehearsal exactly:
`git diff --exit-code "$rehearsal" "$target"` prints nothing.

1. Record card, writer, partner, base, reviewed SHA, checks and open risks.
   Inspect `git -C "$lane" status --short` and the whole `base..head` range.
2. Merge the agreed SHA, not a moving branch name, into a clean target in
   dependency order: `git -C "$id" merge --no-gpg-sign --no-edit "$head"`.
   Stop on conflict. Get the owners to agree on the resolution, review the
   resulting diff and repeat affected checks. Do not silently pick a side.
3. Rerun combined acceptance. Report the target SHA, range, checks per
   requirement, remaining gaps and proposed PR summary. Stop before publishing.
4. When findings come back, choose the delegation by the lane rules above:
   the original pair, a new lane or several. Fix in new commits, integrate,
   repeat affected gates and report the new SHA. Stay available until merged.
5. When the rehearsal pair asks to bring main into an active worktree, pause its
   writer at a clean commit, tell them when it is done and then resume them.
6. Only remove a lane once the lane tip is an ancestor of the tested target,
   the lane is clean, all writers have stopped and nothing local is needed.
   Check ignored files too. Use `git worktree remove "$lane"` from the bare
   root. Never force removal. Keep the target until integration is confirmed.
