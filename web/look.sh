#!/usr/bin/env bash
# Not for merging: looking at a slow WebKit run. The red test always starts while the two heaviest
# files are still running beside it, so each run begins with those.
set -uo pipefail
heavy=(tests/long.spec tests/seen.spec)
red=0
run() {
  echo "== $(date -u +%T) LOOK='${LOOK:-}' $*"
  bunx playwright test "$@" || red=1
  cat test-results/*/error-context.md 2>/dev/null
}
case "$1" in
  still)
    for round in {1..10}; do
      run --project=webkit --reporter=list "${heavy[@]}" window/still | tee "/tmp/round-$round.txt"
    done
    # `run` stands in a pipe, so what it says of a red one is lost: it is counted here.
    for title in '› the comment somebody came for' '› a conversation whose texts come late'; do
      echo "== $title"
      for round in {1..10}; do
        grep -aE "^ +(✓|✘|ok|x|-) .*$title" "/tmp/round-$round.txt" | sed -E "s/^ +/round $round: /"
      done
    done
    grep -qaE '^ +[0-9]+ failed' /tmp/round-*.txt && red=1
    ;;
  times)
    for LOOK in 'clock bare' 'real bare' 'clock looked' 'real looked' 'clock bare' 'real bare' 'clock bare' 'real bare'; do
      LOOK="$LOOK" run --project=webkit "${heavy[@]}" window/times
    done
    ;;
esac
exit "$red"
