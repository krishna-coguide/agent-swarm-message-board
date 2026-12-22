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
  still) for _ in 1 2 3 4 5 6; do run --project=webkit "${heavy[@]}" window/still; done ;;
  times)
    for _ in 1 2 3; do
      for LOOK in 'clock bare' 'clock looked' 'real bare' 'real looked'; do
        LOOK="$LOOK" run --project=webkit "${heavy[@]}" window/times
      done
    done
    ;;
  all) run --project={chromium,firefox,webkit,board,files,first,somebody,topics,window,writing} ;;
esac
exit "$red"
