#!/usr/bin/env bash
# Not for merging: looking at a slow WebKit run. `look.sh old|new still|times`. The red test always
# starts while the two heaviest files are still running beside it, so the run begins with those, and
# `cold` stands where the red one stood.
set -uo pipefail
code=$1 first=$2
files=(window/cold window/still)
[ "$first" = times ] && files=(window/times)
date
LOOK='clock looked' bunx playwright test --project=webkit --reporter=list \
  tests/long.spec tests/seen.spec "${files[@]}" | tee /tmp/look.txt
red=$?
cat test-results/*/error-context.md 2>/dev/null
grep -aoE '(COLD|ZZ webkit clock looked 1440 round 1) .*' /tmp/look.txt
grep -aE '^ +(✓|✘|-) .* › tests/window/' /tmp/look.txt |
  sed -E "s/^ +(✓|✘|-) .* › (.*) \\((.*)\\)$/SUMMARY $code $first: \\1 \\3 \\2/; s/✓/green/; s/✘/RED/"
exit "$red"
