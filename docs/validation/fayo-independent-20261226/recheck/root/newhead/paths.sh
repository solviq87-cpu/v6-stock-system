#!/bin/bash
set -euo pipefail
umask 077
C=$(realpath "$1")
L=$(realpath -m "$2")
case "$(git -C "$C" rev-parse HEAD)" in
  522f98cebfd7adff52c422fb73255dfe01823e55|649386b78cd12f41f0698da6368d01a2973d6f23) ;;
  *) exit 2 ;;
esac
test -z "$(git -C "$C" status --porcelain)"
test "$(node -v)" = v22.23.4
test ! -e "$L/affected.tap"
mkdir -p "$L"/{home,tmp}
cd "$C/V6_BO"
date -u +%FT%TZ >"$L/start"
env -i PATH="$PATH" HOME="$L/home" TMPDIR="$L/tmp" LANG=C.UTF-8 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 unshare -Urn bash -c 'set -eu
ip link set lo up
python3 -c "import socket;assert socket.if_nameindex()==[(1,\"lo\")]"
node scripts/sw-cache-version.js --check
node --test --test-timeout=180000 --test-reporter=tap --test-concurrency=1 \
 tests/tianshu-session-http.test.js tests/fayo-c23-rule-rates.test.mjs tests/fayo-c38-move-coverage.test.mjs tests/fayo-declared-risk-clocks.test.mjs \
 tests/fayo-risk-position-evidence.test.mjs tests/fayo-quant-radar-clock.test.mjs tests/radar-public-review-clock.test.js \
 tests/fayo-c23-learning-clock.test.mjs tests/phoenix-business-readouts.test.mjs tests/learnall-passive-reuse.test.js tests/fayo-read-failure.test.mjs \
 tests/tianshu-readiness-trace-text.test.mjs' >"$L/affected.tap" 2>&1
date -u +%FT%TZ >"$L/end"
test -z "$(git -C "$C" status --porcelain)"
tail -8 "$L/affected.tap"
