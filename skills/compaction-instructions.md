# Prime session handoff

Before compaction or a handoff, update your status file in `.prime/<initiative>/`.
Reread it first afterwards. Compact yourself at a turn boundary, at about 38%
context, so that this file is used instead of the built-in summary:

```python
from pathlib import Path
if ((await compact.status())["percent"] or 0) >= 38:
    guide = Path("<bare root>/.prime/agent/compaction-instructions.md").read_text()
    await compact.run(guide + "\nRole: <role and name>")
```

Start the status file with the newest state and a list of what to reread, only
what a step still to come needs; old logs fill the context you just emptied. Name
the file in a note in your harness memory before your first task. Read it before
anything else afterwards, even if a message waits: a summary keeps outdated rules.

Carry the following forward in plain language, without credentials or raw data:

1. Role, user outcome, explicit exclusions, approved decisions and open questions.
2. Active worktree, branch, base and head SHAs, uncommitted work and writer.
3. Applicable convention IDs, skills, plan and requirements paths to reread.
4. Current cards, owners, running jobs, dependencies and integration order.
   Each child's name, task and what you expect back.
5. Evidence: exact commands, results, failures, unresolved findings and gaps.
6. Next action, stop conditions and decisions still requiring user approval.
7. Decisions not yet in a file, with words to search for in your own transcript.
8. Mistakes made and the rule that now applies.

Retain the reason a workaround worked, not the conversation. On resume, check
current status and branch tips before relying on the summary.
