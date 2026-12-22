#!/usr/bin/env bash
# Not for merging: looking at a slow WebKit run. `look.sh tests|foreign|ours [turned]`: what WebKit
# does first on this machine. Then the tests as the whole run has them, once and six times more.
set -uo pipefail
first=$1 turned=${2:-}
red=0
draw() {
  printf '%s' '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Foreign</title><link rel="stylesheet" href="/foreign.css"></head><body><div></div><p>One line of text.</p></body></html>' > tests/dist/foreign.html
  echo 'body{margin:0}div{width:60vw;height:50vh;background:#2c47f5}p{font:16px sans-serif}' > tests/dist/foreign.css
  node_modules/.bin/vite preview --mode tests --host 127.0.0.1 --port 47811 --strictPort > /tmp/server.txt &
  until curl -sf http://127.0.0.1:47811/foreign.html > /dev/null; do sleep 0.2; done
  node draw.mjs http://127.0.0.1:47811 "$1"
  kill %1; wait
}
tests() {
  echo "== round $1, $(date -u +%T)"
  bunx playwright test --project=webkit --reporter=list,./longest.mjs \
    tests/long.spec tests/seen.spec window/still | tee "/tmp/round-$1.txt" || red=1
  cat test-results/*/error-context.md 2>/dev/null
}
case "$first$turned" in
  tests) ;;
  # The three widths of the first big test, the other way round.
  teststurned) sed -i -e 's/^  \[1440, 900\],$/  [W, H],/' -e 's/^  \[1000, 420\],$/  [1440, 900],/' -e 's/^  \[W, H\],$/  [1000, 420],/' tests/window/still.spec.ts; git diff --stat ;;
  foreign) draw F,O ;;
  foreignturned) draw F,O@390,O ;;
  ours) draw O,F ;;
  oursturned) draw O@390,O,F ;;
esac
for round in 1 2 3 4 5 6 7; do tests "$round"; done
for round in 1 2 3 4 5 6 7; do
  grep -aE '^ +[0-9]+ (passed|failed)' "/tmp/round-$round.txt" | sed "s/^ */SUMMARY $first $turned round $round: /"
  grep -aE '^WAIT .*\| (failed|timedOut)' "/tmp/round-$round.txt" | sed 's/^/  RED /'
  grep -a '^WAIT' "/tmp/round-$round.txt" | sort -rn -k2 | head -3 | sed 's/^/  /'
done
exit "$red"
