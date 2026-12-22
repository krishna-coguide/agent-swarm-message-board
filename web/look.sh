#!/usr/bin/env bash
# Not for merging: looking at a slow WebKit run. The tests as the whole run has them, one round on a
# machine that has never started WebKit. The last line of the log, LOOK, says it all.
set -uo pipefail
red=0
shaders=${XDG_CACHE_HOME:-$HOME/.cache}

# What Mesa keeps of the shaders it has compiled: many small files, or one large one.
cache() {
  local files size
  files=$(find "$shaders"/mesa_shader_cache* -type f 2>/dev/null | wc -l)
  size=$(find "$shaders"/mesa_shader_cache* -type f -printf '%s\n' 2>/dev/null | awk '{ sum += $1 } END { print int(sum / 1024) }')
  echo "$files files $size KiB"
}
# The longest wait of the first big test at one width.
wait_at() {
  sed -nE "s/^WAIT +([0-9]+) ms .*still\.spec\.ts:39 .*, $1 wide .*/\1/p" /tmp/round.txt
}

processor=$(lscpu | sed -n 's/^Model name: *//p' | head -1)
before=$(cache)
bunx playwright test --project=webkit --reporter=list,./longest.mjs \
  tests/long.spec tests/seen.spec window/still | tee /tmp/round.txt || red=1
cat test-results/*/error-context.md 2>/dev/null
echo '== every test whose longest wait took over 2 s'
grep -a '^WAIT' /tmp/round.txt | sort -rn -k2 | awk '$2 > 2000'
echo "LOOK tests | $processor | shaders before: $before | $(grep -aoE '[0-9]+ (passed|failed|flaky)' /tmp/round.txt | paste -sd ' ') | 390 $(wait_at 390), 1000 $(wait_at 1000), 1440 $(wait_at 1440) ms | shaders $(cache) | over 2 s: $(grep -a '^WAIT' /tmp/round.txt | sort -rn -k2 | sed -nE 's/^WAIT +([0-9]+) ms .*\| ([a-z]+\.spec\.ts:[0-9]+) .*\| line ([0-9-]+) .*/\1 \2 line \3/p' | awk '$1 > 2000' | paste -sd ',')"
exit "$red"
