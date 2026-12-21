---
name: spar
description: Pair two agents with no assigned sides on requirements, design, implementation, PR review or merge rehearsal. Use when briefing a pair or working as either member.
---

# Spar

One question, two independent views, one writer. Don't assign sides: a named
challenger produces staged objections. Each agent says what it actually thinks.
Both read the same brief, base, `AGENTS.md`, rules and relevant code before
arguing. Agree on what would prove success before editing.

- Pair on requirements, design and code. For requirements, keep the user's asks
  and question inferred scope. For design, start from the smallest viable
  approach. For code, speak up while a step is still cheap to change. Do a
  single lookup or small edit alone.
- Divide investigation by question. Compare findings against actual paths,
  tests or primary sources. Prefer a short reproducer to an argument.
  Name the failure and propose a smaller repair. Switch the pen only after an
  explicit handoff of status, pending edits and validation.
- The agent without the pen reads each staged diff, checks the relevant
  convention IDs and runs the review greps and focused checks. The writer
  commits when both would sign the exact result. Record an open disagreement
  with both positions and a lean. Disagreements about product behavior go to
  whoever briefed you, with evidence, alternatives and what is blocked.
- Report the agreed result, rejected alternative and why, evidence, commit
  SHA if any, and outstanding risks. Never invent agreement. A pair
  that built the work is never its fresh reader.
