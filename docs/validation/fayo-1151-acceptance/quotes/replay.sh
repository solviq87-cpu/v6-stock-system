#!/usr/bin/env bash
set -euo pipefail
candidate=62173e76e5444f167160ac534e5da738b634b6b8
if [[ ${1:-} == --integrated ]]; then candidate=b2704df11009c71d2f2a99e7f50339cf87352e5b; fi
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
results=$(mktemp -d)
printf 'Evidence output %s\n' "$results"
node --version
root=$(git -C "$here" rev-parse --show-toplevel)
git -C "$root" archive "$candidate" V6_BO | tar -x -C "$work"
cd "$work/V6_BO"
unset UI_ROOT V6_A2_BASELINE_REF
node "$here/boundaries.cjs" > "$results/boundaries.json"
if [[ ${1:-} == --integrated ]]; then
 cmp "$here/boundaries.json" "$results/boundaries.json"
 node "$here/focus-veto.cjs" --integrated --strict > "$results/integrated.json"
 cmp "$here/integrated.json" "$results/integrated.json"
 node --test --test-name-pattern='MD36|C03|C02|STR06' tests/{fayo-1151-pool-refresh.test.mjs,refresh-cadence-ssot.test.js,fayo-1151-receipt-source-day.test.js,em-request-budget.test.js,fayo-pulse-clocks.test.mjs} > "$results/integrated.tap"
 grep -E '^# (tests|pass|fail)' "$results/integrated.tap"
 node "$here/sweep.cjs" --focus-only > "$results/integrated-cadence.json"
 exit 0
fi
node "$here/focus-veto.cjs" > "$results/current.json"
node --test --test-name-pattern='ordinary network retries|sustained full-market 503|HTTP 429|HTTP 403|429 rejects|the 30s deadline|overdue dispatch timer|actual later reception|half-open propagates restrictions|contradictory primary|wrong source label|strictly newer valid primary|conflicting same-time notification|Beijing trading date|unexpected provider|stale successful primary|Tencent batch failure|Tencent all-batch failure|6000-stock Tencent outage|future at reception' tests/em-request-budget.test.js tests/market-request-governor.test.js tests/fayo-d06-d07-batch-source-integrity.test.js tests/batch-quote-publication.test.js > "$results/governor.tap"
if [[ ${1:-} == --perf ]]; then
 for i in 1 2 3; do node "$here/sweep.cjs" > "$results/round$i.json"; done
 node "$here/perf.cjs" "$results" > "$results/perf.json"
 node "$here/sweep.cjs" --tail > "$results/tail.json"
fi
cd "$work"
git apply --check "$here/historical-62173e76.patch"
git apply "$here/historical-62173e76.patch"
cd V6_BO
node "$here/focus-veto.cjs" --strict > "$results/patched.json"
node --test --test-skip-pattern='original durable publisher' tests/fayo-1151-card-expiry.test.mjs tests/current-market-quality.test.js tests/research-card-current-quotes.test.js > "$results/patch.tap"
node - "$results" <<'JS'
const root=process.argv[2];
const original=require(root+'/current.json'),fixed=require(root+'/patched.json');
console.log('Original mismatches',original.failed,'of',original.tests,'Patched mismatches',fixed.failed,'of',fixed.tests);
require('node:assert/strict').equal(original.failed,15);
JS
grep -E '^# (tests|pass|fail)' "$results/"*.tap
