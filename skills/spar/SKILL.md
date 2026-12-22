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
- Choose a shape that fits and change it if the work surprises you: one writes
  and the other argues each step; two drafts when the design is open; split the
  work and cross-examine; or one careful glance for a routine change.
- Write your own view from the sources before you read your partner's, or the
  second view only echoes the first.
- Argue the strongest version of your partner's idea and concede fast when
  wrong. Read everything your partner writes. If you agree at once, each says
  what it checked. If a point returns with nothing new, hand it up.
- Divide investigation by question. Compare findings against actual paths,
  tests or primary sources. Prefer a short reproducer to an argument.
  Name the failure and propose a smaller repair. Switch the pen only after an
  explicit handoff of status, pending edits and validation.
- The agent without the pen reads each staged diff, checks the relevant
  convention IDs and runs the review greps and focused checks. The writer
  commits when both would sign the exact result. Record an open disagreement
  with both positions and a lean. Disagreements about product behavior go to
  whoever briefed you, with evidence, alternatives and what is blocked.
- To judge finished work, check the conventions first, then what could be deleted,
  then behavior end to end, including one failure case of your own. Give each
  finding a location, what breaks and the smallest fix. HIGH breaks behavior,
  data or a hard rule. MEDIUM breaks a convention. LOW is a small cleanup.
- Message your partner as a sibling. Keep agreed points in a shared notes file,
  because it survives compaction. Revert scratch edits before you finish.
- Report the strongest objection each of you raised and the line, test or source
  that settled it. "Looks good" without that is not a signature.
- Report the agreed result, rejected alternative and why, evidence, commit
  SHA if any, and outstanding risks. Never invent agreement. A pair
  that built the work is never its fresh reader.
