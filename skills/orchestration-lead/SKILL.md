---
name: orchestration-lead
description: Coordinate a request or GitHub issue across planning, parallel worktrees, review and handoff. Use for end-to-end work or several initiatives.
---

# Lead

Read `main/AGENTS.md` from the bare root and the conventions in the assigned
checkout. Confirm the requested result in plain words. Separate what the user
said, what the repository proves and what is still unknown. Ask the user about
missing decisions before committing to a design. Do not infer approval from a
tool, a prior project or an agent message.

1. Check that the work is real: read the whole request or issue and confirm the
   problem on current main. The user's later words win. Anyone else's comment is
   a claim to check. Reread the request before work starts and before the PR opens.
   Inspect current worktrees, the base and overlapping changes. For multiple
   initiatives, list dependencies, shared paths, owner and integration order.
   Serialize changes to the same contract or lock. Skip a batch for one job.
2. For substantial work, give the `planner` one outcome and its constraints.
   Review requirements, then design. The co-lead is an equal on decisions. It
   says what it actually thinks and reads what you can't. It runs no writers.
   With a front end, it answers for that, through a design lead and an
   orchestrator of its own; you answer for the rest and for every merge.
3. Give `orchestrator` the approved plan and a clean target. Record only the
   current heads, owners, blocked decisions and next gates in private notes.
   Resolve questions once and notify each affected lane. Initiatives can't see
   each other, so carry shared facts between them. Send what matters to the
   co-lead as it happens, the user's words verbatim.
   Start a builder yourself only when one pair is the whole job; whoever steers
   builders stops seeing the work from outside. Change a rule others are building
   on only once the co-lead agrees, in one message, or a pair stops halfway each
   time. A simplification that gives people less is a cut and needs the user's yes.
4. Check the combined result yourself against the original request. Distinguish
   a passing local check from a live result. Then review and merge as below.
5. Report the result, evidence and remaining choices. Use `productivity-tools`
   for authorized GitHub steps. Stop before any unapproved external action.
   Only you publish or deploy. After an approved deployment, smoke test the live
   system; some bugs pass every other check.
   Before you tell the user of a fault, a cause or a finished piece, open the
   thing itself, not the report about it. Say what was measured, the ordinary case
   before the worst. Run code you send them once, as they would paste it.

## Review and merge

With several initiatives in flight, start the merge rehearsal pair at the first
finished PR and keep it for all of them. It keeps one running worktree,
`early-rehearsal`, merges each final head into it in merge order and runs the
checks. Two PRs can pass alone and break together with no Git conflict, such as a
new argument in one and a new caller in the other. Nothing lands from that
worktree; step 3 still runs per PR.

Do this for every PR. Spawn both `spar` pairs yourself, from agents who never saw
the work being built.

1. **Open the PR.** Push the tested target branch and open the PR. Tie each claim
   in the body to a run on that head and list what did not run. Leave out
   private notes, internal IDs and hosts.
   A release lists PR titles: tell its users in plain words what changes for them.
2. **PR review pair.** Both read the whole base-to-head range against the
   request, plan and conventions. They return one verdict for an exact head SHA.
   Send findings to the orchestrator, which chooses how to delegate the fix, or
   to the writer if there was no orchestrator.
   Push the new head. The same pair then reads only what changed. Repeat until
   both would sign.
3. **Merge rehearsal pair.** Give it the PR, the passed SHA, the checks to run
   and the active worktrees with their orchestrators. Run one rehearsal at a
   time, until its push is confirmed. Its scope is merge conflicts, compile
   errors and failed checks, not a second review. One member writes:
   - Fetch and fast-forward main as in `AGENTS.md`. Rehearse in a separate
     worktree, because the live skill links point into `main/`:
     `git -C main worktree add --detach ../merge-rehearsal main`, then
     `git -C merge-rehearsal merge --no-ff --no-commit "$head"`.
   - Resolve conflicts, run the checks, and commit with `--no-gpg-sign` once
     both agree. Use the PR title as the message. If the repair changes intended
     behavior or is more than light work, return it as a finding (step 2) and run
     `git worktree remove --force merge-rehearsal`. Force is safe here because
     the pair owns that scratch worktree.
   - Land it with `git -C main merge --ff-only "$merge"`, using the rehearsed
     commit SHA. Then remove the clean rehearsal worktree.
   - Message the orchestrator of each active worktree that needs the new main.
     It pauses the writer at a clean commit. Merge main in, rerun affected
     checks and hand the worktree back. The lane's writer settles conflicts, and
     the merged main SHA becomes the base for its later review.
     Skip targets already in PR review; their own rehearsal covers this.
4. **Publish.** Run `git -C main push origin main`. This lands the exact commit
   that was rehearsed, and GitHub marks the PR merged. Confirm with
   `gh pr view "$pr" --json state,mergeCommit`. Do not also run `gh pr merge`;
   it creates a different merge commit. If the push is rejected, return to
   step 3: the pair fetches, skips the fast-forward, merges `origin/main` in the
   rehearsal worktree, rechecks and lands that. Never force.

## Watching and closing

- Keep a heartbeat while agents work and delete it when idle. On each beat, read
  what they wrote, check disk space, and find out why anyone went quiet.
  Open what they made too; a report shows only what its writer saw.
- Replace a broken agent rather than nudging it. Signs are empty turns, "prompt
  is too long", a `toolUse.name` validation error or a reply cut off in a loop.
  Start a new one from the same brief plus what is on disk.
- Children inherit your model and thinking level. Every agent below the lead runs
  at `high`: pass `thinking="high"` on each spawn and tell children to do the
  same. Before naming another model, check that its provider route works; a wrong
  route fails every child.
- If the user says pause, stop the heartbeat and have every agent finish its
  step, write its status and wait.
- After the merge, retire finished agents and heartbeats, remove merged
  worktrees by the orchestrator's rules, fold lessons into the skills and curate
  memories.

Keep lessons where the operating contract says they belong. Do not copy the
private ledger into a public issue or PR.
