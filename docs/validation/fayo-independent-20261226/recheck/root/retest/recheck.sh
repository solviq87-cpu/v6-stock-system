#!/bin/bash
# An isolated, read-only invocation of earlier counterexamples and the original changed tests.
set -euo pipefail
umask 077
ref=$(realpath "$1");audit=$(realpath "$2");prices=$(realpath "$3")
dest=$(realpath -m "$4")
pin=$(git -C "$ref" rev-parse HEAD)
test "$pin" = 19739e0ab5c7fef6c40ec41002877c2fe1c30e89
test ! -e "$dest" && test -z "$(git -C "$ref" status --porcelain)"
test "$(node -v)" = v22.23.4
mkdir -p "$dest/home" "$dest/tmp"
cp "$audit"/root/forward/{cards.py,entry.cjs} "$dest/"
cd "$ref/V6_BO"
env -i LANG=C.UTF-8 PATH="$PATH" HOME="$dest/home" TMPDIR="$dest/tmp" OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1 FAYO_PRIVATE="$prices" unshare -Urn bash -seu -- "$dest" "$audit" "$pin" <<'INNER'
ip link set lo up
python3 -c "import socket;assert socket.if_nameindex()==[(1,'lo')]"
l=$1; a=$2; pin=$3
run_one() {
 local tag=$1;shift
 local rc=0
 date -u +%FT%TZ >"$l/$tag-start"
 "$@" >"$l/$tag.log" 2>"$l/$tag.err" || rc=$?
 printf '%s %s\n' "$tag" "$rc"|tee -a "$l/status.txt"
 date -u +%FT%TZ >"$l/$tag-end"
}
node scripts/sw-cache-version.js --check
run_one risk node "$a/business/head-522f/fresh.cjs"
run_one radar node "$a/strategy/radar-clock-check.cjs" "$pin" "$l/radar.json"
run_one capture node "$a/strategy/capture-check.cjs" "$l/capture.json"
run_one forward node "$a/strategy/forward.cjs" "$l/forward.json"
run_one cards node "$l/entry.cjs" cards
run_one legacy node --test --test-concurrency=1 --test-timeout=180000 --test-reporter=tap tests/{fayo-forward-progress,factor-evidence-capture,factor-maturity-link,factor-authorized-market-bridge,factor-daily-research-cycle,factor-research-agent,learning-runtime-preflight}.test.js
run_one selection node --test --test-concurrency=1 --test-timeout=180000 --test-reporter=tap tests/fayo-{forward-provenance.test.js,recheck-clock.test.mjs,recheck-selection.test.js} tests/radar-receipt-integrity.test.mjs tests/{public-factor-features,quant-public-factor-evidence,source-coverage-audit}.test.js tests/wb12{7-total-taskbook-closure,8-real-verification,9-research-evidence,9-factor-learning-verification}.test.mjs tests/{intraday-session-feed,market-governance-projection}.test.js tests/nova-auction-review-summary.test.mjs
run_one radarPrior node --test --test-concurrency=1 --test-timeout=180000 --test-reporter=tap tests/{fayo-declared-risk-clocks,fayo-risk-position-evidence,fayo-quant-radar-clock,fayo-c38-move-coverage,radar-cohort-view,radar-receipt-view}.test.mjs tests/{fast-stock-moves,radar-public-strategy-review,radar-public-review-clock,radar-next-session-review,radar-strategy-cohort,opportunity-radar}.test.js
for mode in mixed sparse full;do run_one "$mode" node "$a/root/eod/series.cjs" "$l/$mode.json" "$mode";done
INNER
test -z "$(git -C "$ref" status --porcelain)"
! grep -qvE '^[a-zA-Z]+ 0$' "$dest/status.txt"
