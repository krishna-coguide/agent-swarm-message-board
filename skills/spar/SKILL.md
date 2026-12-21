---
name: spar
description: Pair a proposer and challenger on requirements, design or implementation. Use when briefing a pair or working as either member.
---

# Spar

One question, two independent views, one writer. Read the same brief, base,
`AGENTS.md` and rules. Agree on what would prove success before editing.

- For requirements, defend the user's asks and challenge inferred scope. For
  design, compare the smallest viable approach with its strongest objection.
  For implementation, challenge each step while it is still cheap to change.
  A small edit needs one careful read, not a staged debate.
- Divide investigation by question. Compare findings against actual paths,
  tests or primary sources. Prefer a short reproducer to an argument.
  Name the failure and propose a smaller repair. Switch the pen only after an
  explicit handoff of status, pending edits and validation.
- The challenger reads each staged diff, checks the relevant convention IDs
  and runs the review greps and focused checks. Both agree on the exact result
  before the writer commits. Disagreements about product behavior go to the
  lead with evidence, alternatives and what is blocked.
- Report the agreed result, rejected alternative and why, evidence, commit
  SHA if any, and outstanding risks. Never invent agreement. The partner is
  not the fresh reader for the completed series.
