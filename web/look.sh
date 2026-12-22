#!/usr/bin/env bash
# Not for merging: looking at a slow WebKit run. `look.sh old|new still|times`. The red test always
# starts while the two heaviest files are still running beside it, so the run begins with those.
set -uo pipefail
code=$1 first=$2
date
LOOK='clock looked' bunx playwright test --project=webkit --reporter=list \
  tests/long.spec tests/seen.spec "window/$first" | tee /tmp/look.txt
red=$?
cat test-results/*/error-context.md 2>/dev/null
marks=$(grep -aE '^ +(✓|✘|-) .*› (the comment somebody came for .* wide|a conversation whose texts come late|clock looked at 1440, 1) ' /tmp/look.txt |
  sed -E 's/^ +(✓|✘|-) .* › (.*) \((.*)\)$/\1 \3 \2/; s/✓/green/; s/✘/RED/' | paste -sd '|')
echo "SUMMARY $code $first: ${marks:-nothing ran}"
exit "$red"
