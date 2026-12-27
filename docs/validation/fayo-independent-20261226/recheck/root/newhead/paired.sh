#!/bin/bash
# A fresh local checkout is read twice. Only an independent copy receives the four proposed changes.
set -euo pipefail
umask 077
ref=$(realpath "$1"); audit=$(realpath "$2"); work=$(realpath -m "$3")
radar="radar-timing${4:-}.patch"
case "$radar" in radar-timing.patch|radar-timing-v1.patch) ;; *) exit 1;; esac
pin=649386b78cd12f41f0698da6368d01a2973d6f23
test "$(git -C "$ref" rev-parse HEAD)" = "$pin"
test -z "$(git -C "$ref" status --porcelain)"
test "$(node -v)" = v22.23.4
mkdir "$work"; mkdir "$work"/{tree,home,tmp}
git -C "$ref" archive "$pin" V6_BO docs/validation/fayo-unified-20261226 | tar -x -C "$work/tree"
cp -a "$audit/strategy/fn093-audit.cjs" "$audit/strategy"/fn093-{isolated,data,http}.json "$work/"
cd "$work/tree"
env -i HOME="$work/home" PATH="$PATH" TMPDIR="$work/tmp" TZ=Asia/Shanghai LANG=C.UTF-8 AUDIT_SHA="$pin" REF="$ref" RADAR="$radar" AUDIT="$audit" L="$work"   OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 unshare -Urn bash -eu -o pipefail <<'NATIVE'
ip link set lo up
python3 -c "import socket;assert socket.if_nameindex()==[(1,'lo')]"
cd V6_BO
for run in before after; do
 if [ "$run" = after ]; then
  for patch in "$AUDIT"/{business/head-522f/declared-clock.patch,market/head522f/C38-clock.diff,strategy/fn093-conflicts.patch,strategy/"$RADAR"}; do
   (cd ..; git apply --check "$patch"; git apply "$patch")
  done
  node scripts/sw-cache-version.js --write
 fi
 node scripts/sw-cache-version.js --check
 node "$AUDIT/business/head-522f/fresh.cjs" >"$L/$run-stop.json"
 node "$AUDIT/strategy/radar-clock-check.cjs" "$AUDIT_SHA" "$L/$run-radar.json" >"$L/$run-radar.log" 2>&1
 rc=0
 node "$AUDIT/mini/C38-case.mjs" "$L/tree" >"$L/$run-c38.json" 2>"$L/$run-c38.log" || rc=$?
 if [ "$run" = before ]; then
  test "$rc" = 1
  grep -Fq 'A completed eligible hit disappears' "$L/$run-c38.log"
 else test "$rc" = 0; fi
 date -u +%FT%TZ >"$L/$run-start"
 rc=0
 node --test --test-timeout=180000 --test-reporter=tap --test-concurrency=1   tests/{fayo-declared-risk-clocks,fayo-risk-position-evidence,fayo-quant-radar-clock,fayo-c38-move-coverage,radar-cohort-view,radar-receipt-view}.test.mjs   tests/{fast-stock-moves,public-factor-features,quant-public-factor-evidence,radar-public-strategy-review,radar-public-review-clock,radar-next-session-review,radar-strategy-cohort,opportunity-radar}.test.js >"$L/$run.tap" 2>&1 || rc=$?
 echo "$rc" >"$L/$run-exit"
 date -u +%FT%TZ >"$L/$run-finish"
 tail -8 "$L/$run.tap"
done
test "$(cat "$L/before-exit")" = 0
test "$(cat "$L/after-exit")" = 0
NATIVE
test -z "$(git -C "$ref" status --porcelain)"
