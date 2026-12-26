#!/usr/bin/env bash
# Reproducible Node/Python regression: keep the lightweight Python used by the
# native bridge separate from the optional ML environment (scikit-learn).
set -euo pipefail
cd "$(dirname "$0")/.."
NODE_BIN="$(command -v node)"
if [[ -z "$NODE_BIN" ]]; then echo 'node is required' >&2; exit 2; fi
# Node 22.6–22.11 gates synchronous ESM loading behind a startup switch.
# Keep ordinary child CLIs on their own startup flags and stderr contracts.
# The CI planner imports the worktree-local compiler by path. Global tsc
# or NODE_PATH cannot satisfy this dependency after a checkout or restart.
# Fail before expensive suites; never auto-install or skip any tests.
if ! "$NODE_BIN" -e '
 const pinned=require("./package-lock.json").packages["node_modules/typescript"].version;
 let ts;
 try {ts=require("./node_modules/typescript")}catch{}
 if(!ts||typeof ts.createSourceFile!=="function"||ts.version!==pinned){
   console.error("缺少或无法加载本工作树锁定的 TypeScript "+pinned+"。请在 V6_BO 运行 npm ci --omit=optional --ignore-scripts --no-audit --no-fund");
   process.exit(2);
 }
';then exit 2;fi
MODULE_FLAGS=()
case "$("$NODE_BIN" -p 'process.versions.node')" in
  22.6.*|22.7.*|22.8.*|22.9.*|22.10.*|22.11.*)
    MODULE_FLAGS=(--experimental-require-module --experimental-detect-module) ;;
esac
if [[ -n "${V6_NATIVE_PYTHON:-}" ]]; then
  NATIVE_PYTHON="${V6_NATIVE_PYTHON}"
elif [[ -x /usr/bin/python3 ]]; then
  NATIVE_PYTHON=/usr/bin/python3
else
  NATIVE_PYTHON="$(command -v python3 || true)"
fi
if [[ -z "$NATIVE_PYTHON" || ! -x "$NATIVE_PYTHON" ]]; then echo 'native python3 is required' >&2; exit 2; fi
# Avoid --test-force-exit: forced shutdown can truncate child TAP output and
# silently undercount registered tests. Bound each test file instead.
# Ensure child processes using python3 resolve the lightweight interpreter,
# while model fitting continues to use the explicitly configured ML Python.
TMP_BIN="$(mktemp -d)"
cleanup() {
  local status=$?
  if [[ "$status" != 0 && -f "$TMP_BIN/full.tap" ]]; then
    # Preserve the bounded case index in the existing CI artifact. The raw
    # TAP stays local; its checksum and original failing exit status are retained.
    if [[ -n "${V6_TAP_FAILURE_DIR:-}" && -f "$TMP_BIN/full.tap.failure.json" ]]; then
      cp "$TMP_BIN/full.tap.failure.json" "$V6_TAP_FAILURE_DIR/full.tap.failure.json" || echo 'Failed to preserve TAP diagnostics' >&2
    fi
    rm -f "$TMP_BIN/python3"
    printf 'Retained failed TAP: %s/full.tap\n' "$TMP_BIN" >&2
  else
    rm -rf "$TMP_BIN"
  fi
}
trap cleanup EXIT
ln -s "$NATIVE_PYTHON" "$TMP_BIN/python3"
export PATH="$TMP_BIN:$PATH"
if [[ -z "${V6_MODEL_PYTHON:-}" && -x /opt/pyvenv/bin/python3 ]]; then
  export V6_MODEL_PYTHON=/opt/pyvenv/bin/python3
fi
printf 'Node: %s\nNative Python: %s\nML Python: %s\n' "$NODE_BIN" "$NATIVE_PYTHON" "${V6_MODEL_PYTHON:-python3 (may lack scikit-learn)}"
# Node 22.6+ expands these globs itself. Shell expansion exceeds Windows argv limits.
if [[ "${V6_TEST_REPORTER:-tap}" == "tap" ]]; then
  started=$(date +%s)
  set +e
  "$NODE_BIN" "${MODULE_FLAGS[@]}" --test --test-reporter=tap --test-concurrency="${V6_TEST_CONCURRENCY:-6}" --test-timeout=300000 "tests/*.test.js" "tests/*.test.mjs" | tee "$TMP_BIN/full.tap"
  pipeline=("${PIPESTATUS[@]}")
  set -e
  "$NODE_BIN" scripts/verify-tap-completeness.js "$TMP_BIN/full.tap" "${pipeline[0]}" "${pipeline[1]}" "$started" "${V6_TEST_CONCURRENCY:-6}"
else
  "$NODE_BIN" "${MODULE_FLAGS[@]}" --test --test-reporter="${V6_TEST_REPORTER}" --test-concurrency="${V6_TEST_CONCURRENCY:-6}" --test-timeout=300000 "tests/*.test.js" "tests/*.test.mjs"
fi
