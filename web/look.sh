#!/usr/bin/env bash
# Not for merging: looking at a slow WebKit run. `look.sh tests|nofilter|alone`: the tests as the
# whole run has them, three rounds. `nofilter` has every filter on the page off, `alone` opens our
# page once by itself first. The last line of the log, LOOK, says it all.
set -uo pipefail
group=$1
red=0
shaders=${XDG_CACHE_HOME:-$HOME/.cache}

# What Mesa keeps of the shaders it has compiled: many small files, or one large one.
cache() {
  local files size
  files=$(find "$shaders"/mesa_shader_cache* -type f 2>/dev/null | wc -l)
  size=$(find "$shaders"/mesa_shader_cache* -type f -printf '%s\n' 2>/dev/null | awk '{ sum += $1 } END { print int(sum / 1024) }')
  echo "$files files $size KiB"
}
names() {
  echo "== shaders $1: $(cache)"
  find "$shaders"/mesa_shader_cache* -type f -printf '%s %P\n' 2>/dev/null | sort -k2 | head -40
}
draw() {
  node_modules/.bin/vite preview --mode tests --host 127.0.0.1 --port 47811 --strictPort > /tmp/server.txt &
  until curl -sf http://127.0.0.1:47811/window/ > /dev/null; do sleep 0.2; done
  node draw.mjs http://127.0.0.1:47811 O | tee /tmp/draw.txt
  kill %1; wait
}
# The longest wait of the first big test at one width, in one round.
wait_at() {
  sed -nE "s/^WAIT +([0-9]+) ms .*still\.spec\.ts:39 .*, $1 wide .*/\1/p" "/tmp/round-$2.txt"
}

processor=$(lscpu | sed -n 's/^Model name: *//p' | head -1)
names before
line="shaders before: $(cache)"
if [ "$group" = nofilter ]; then
  for style in tests/dist/assets/*.css; do
    echo '*,*::before,*::after{filter:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}' >> "$style"
  done
fi
if [ "$group" = alone ]; then
  draw
  alone=$(sed -nE 's/^DRAW //p' /tmp/draw.txt | node -e '
    const { marks, timer } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    console.log(`alone: standstill ${timer[1] - timer[0]}, dom ${marks.dom}, load ${marks.load}, shown ${marks.shown}`)')
  names 'after ours alone'
  line="$line | $alone, shaders $(cache)"
fi
for round in 1 2 3; do
  echo "== round $round, $(date -u +%T)"
  bunx playwright test --project=webkit --reporter=list,./longest.mjs \
    tests/long.spec tests/seen.spec window/still | tee "/tmp/round-$round.txt" || red=1
  cat test-results/*/error-context.md 2>/dev/null
  names "after round $round"
  line="$line | round $round: 390 $(wait_at 390 "$round"), 1000 $(wait_at 1000 "$round"), 1440 $(wait_at 1440 "$round") ms, shaders $(cache)"
done
for round in 1 2 3; do
  grep -aE '^ +[0-9]+ (passed|failed)' "/tmp/round-$round.txt" | sed "s/^ */SUMMARY $group round $round: /"
  grep -aE '^WAIT .*\| (failed|timedOut)' "/tmp/round-$round.txt" | sed 's/^/  RED /'
  grep -a '^WAIT' "/tmp/round-$round.txt" | sort -rn -k2 | head -3 | sed 's/^/  /'
done
echo "LOOK $group | $processor | $line"
exit "$red"
