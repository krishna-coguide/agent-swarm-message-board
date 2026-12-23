---
name: orchestration-lead
description: Coordinate a request or GitHub issue across planning, parallel worktrees, review and handoff. Use for end-to-end work or several initiatives.
---

# Lead

Read `main/AGENTS.md` from the bare root and the conventions in the assigned
checkout. Confirm the requested result in plain words. Separate what the user
said, what the repository proves and what is still unknown. Settle missing
decisions before committing to a design; "Who decides" in `AGENTS.md` says which
are yours and which are the user's. Do not infer approval from a tool, a prior
project or an agent message.

1. Check that the work is real: read the whole request or issue and confirm the
   problem on current main. The user's later words win. Anyone else's comment is
   a claim to check. Reread the request before work starts and before the PR opens.
   Inspect current worktrees, the base and overlapping changes. For multiple
   initiatives, list dependencies, shared paths, owner and integration order.
   Serialize changes to the same contract or lock. Skip a batch for one job.
   Before a big batch, both leads draft the split apart, then make one page of the
   two: groups, order, shared files and who reads what.
2. For substantial work, give the `planner` one outcome and its constraints.
   Review requirements, then design. The co-lead is an equal on decisions. It
   says what it actually thinks and reads what you can't. It runs no writers.
   With a front end, it answers for that through an orchestrator and a design lead,
   who judges the look; you answer for the rest and for every merge.
3. Give `orchestrator` the approved plan and a clean target. Record only the
   current heads, owners, blocked decisions and next gates in private notes.
   Resolve questions once and notify each affected lane. Initiatives can't see
   each other, so carry shared facts between them. Send what matters to the
   co-lead as it happens, the user's words verbatim.
   Start a builder yourself only when one pair is the whole job; whoever steers
   builders stops seeing the work from outside. Before you change a rule others are
   building on, get the co-lead's yes, then send it once; each change stops a pair
   halfway. A simplification that gives people less is a cut and needs the user's yes.
4. Check the combined result yourself against the original request. Distinguish
   a passing local check from a live result. Then review and merge as below.
5. Report the result, evidence and remaining choices. Use `productivity-tools`
   for authorized GitHub steps. Stop before any unapproved external action.
   Only you publish or deploy. After an approved deployment, smoke test the live
   system; some bugs pass every other check.
   Before you tell the user of a fault, a cause or a finished piece, open the
   thing itself, not the report about it. Say what was measured, the ordinary case
   before the worst. Try any code for them in a scratch place first, as pasted.

## Review and merge

With several initiatives in flight, start the merge rehearsal pair at the first
finished PR and keep it for all of them. It keeps one running worktree,
`early-rehearsal`, merges each final head into it in merge order and runs the
checks. Two PRs can pass alone and break together with no Git conflict, such as a
new argument in one and a new caller in the other. Nothing lands from that
worktree; step 3 still runs per PR.
Or stage each PR in a worktree of its own, the next one on the merge of the one
before.

Do this for every PR. Spawn both `spar` pairs yourself, from agents who never saw
the work being built. An orchestrator starts them only on your word: whoever
steered the builders should not choose their judges. "Landing" in `AGENTS.md` says
which PRs wait for each other. "One agent, one change" says when one reader is
enough in step 2.

1. **Open the PR.** Push the tested target branch and open the PR. Tie each claim
   in the body to a run on that head and list what did not run. Leave out
   private notes, internal IDs and hosts.
   Releases list PR titles, so say there in plain words what changes for users.
   You can give the push, the text and the watch on CI to a PR agent, which writes no
   code and merges nothing. The steps are in
   [`productivity-tools`](../productivity-tools/SKILL.md#opening-and-tending-a-pull-request).
   When a PR is built on another one, point it at main as soon as the lower one has
   landed, then merge main into it and push: a changed base does not start CI.
2. **PR review pair.** Both read the whole base-to-head range against the
   request, plan and conventions. They return one verdict for an exact head SHA.
   Send findings to the orchestrator, which chooses how to delegate the fix, or
   to the writer if there was no orchestrator.
   Push the new head. The same pair then reads only what changed. Repeat until
   both would sign.
   If the change could lose data or let somebody in, one more agent who did not
   write it reads those parts line by line.
3. **Merge rehearsal pair.** Give it the PR, the passed SHA, the checks to run
   and the active worktrees with their orchestrators. Land one at a time, until its
   push is confirmed. The pair's scope is merge conflicts, compile errors and failed
   checks, not a second review. The member without the pen first
   reads what the PR says did not run, and tries what only that would have shown, on
   the built page or program. The other one writes:
   - Fetch and fast-forward main as in
     [`orchestrator`](../orchestrator/SKILL.md#lanes). Rehearse in a separate
     worktree, because the live skill links point into `main/`:
     `git -C main worktree add --detach ../merge-rehearsal main`, then
     `git -C merge-rehearsal merge --no-ff --no-commit "$head"`.
     In a regular clone, run `git fetch origin` and
     `git worktree add --detach ../merge-rehearsal origin/main`, then merge and check
     there. No local main moves; step 4 is then `git push origin "$merge:main"`.
   - Resolve conflicts, stage them and write down the tree that `git write-tree`
     prints. If CI has passed on exactly this tree, that run counts. CI tests the
     merge with main as main stood when the run began, and only the run's own log
     says which two: `gh run view "$run" --log | grep 'HEAD is now at'`. For these,
     `git merge-tree --write-tree "$main" "$head"` prints the tree that was tested;
     compare it with yours. Otherwise run the checks on it. If the CI run passed and
     `git diff --no-renames --name-only TESTED YOURS`, with these two trees, names only
     Markdown at the root, in `docs/` or in `skills/`, checking links and anchors is
     enough; the lead says so, and so does the PR. Build the Nix package too if
     [§14](../../docs/conventions.md#14-dependencies) asks for it, because CI does not.
   - Commit with `--no-gpg-sign` once both agree on this head and this tree, with the
     message `Merge PR #N: TITLE`. If the repair changes intended behavior or is more than
     light work, return it as a finding (step 2) and run
     `git worktree remove --force merge-rehearsal`. Force is safe here because
     the pair owns that scratch worktree.
     With several PRs, the earliest one that owns the fault mends it. The later ones
     get the repair by merging, never by rewriting.
   - Right before landing, look again: the PR is open and no draft, its base is main,
     its head is the same, no note says that it must not land, and main, here and on
     GitHub, stands at the very commit that this merge was staged on. A new head voids
     its staged merge, every merge staged on that one, and the signatures.
   - On the lead's word, land it with `git -C main merge --ff-only "$merge"`, using
     the rehearsed commit SHA. `git -C main rev-parse 'HEAD^{tree}'` must print the tree
     you wrote down. If it doesn't, stop: main holds something that nobody tested. The
     member without the pen looks at main too. Then remove the clean rehearsal
     worktree; with submodules in it, Git asks for `--force`.
   - Message the orchestrator of each active worktree that needs the new main: on a
     conflict, or before its push, so that CI passes on the two together before it lands.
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
   Delete the branch on GitHub once its tip is in main and no open PR has it as head
   or base.

## Watching and closing

- Keep a heartbeat while agents work and delete it when idle. On each beat, read
  what they wrote, check disk space, and find out why anyone went quiet.
  Open the commits, diffs and pictures made since the last beat, not the report
  about them. Ask of each lane: Is it moving? Is it building the right thing? Does
  it follow the conventions? Is it rightly delegated, with one writer, a fresh
  reader and nobody doing work twice? What is its one weakest thing? Tell that to
  whoever can mend it.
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
