---
name: orchestrator
description: Execute an approved plan with one writer per lane, integrate commits, arrange a fresh review and report the tested target.
---

# Orchestrator

Read the target's `AGENTS.md`, conventions, approved requirements and plan.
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
writer. Keep overlapping changes serial. Do not have a second agent fix a busy
lane. When a prerequisite lands, branch dependent work from the new target tip.

## Integration

1. Record card, writer, partner, base, reviewed SHA, checks and open risks.
   Inspect `git -C "$lane" status --short` and the whole `base..head` range.
2. Merge the agreed SHA, not a moving branch name, into a clean target in
   dependency order: `git -C "$id" merge --no-gpg-sign --no-edit "$head"`.
   Stop on conflict. Get the owners to agree on the resolution, review the
   resulting diff and repeat affected checks. Do not silently pick a side.
3. Rerun combined acceptance. Have a fresh reader inspect the entire initiative
   against its original base. Fix in new commits and repeat affected gates.
4. Report the target SHA, range, checks per requirement, review findings and
   fixes, remaining gaps and proposed PR summary. Stop before publishing.
5. Only remove a lane once the lane tip is an ancestor of the tested target,
   the lane is clean, all writers have stopped and nothing local is needed.
   Check ignored files too. Use `git worktree remove "$lane"` from the bare
   root. Never force removal. Keep the target until integration is confirmed.
