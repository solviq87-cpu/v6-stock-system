#!/usr/bin/env bash
set -euo pipefail
if [ "$#" -gt 0 ]; then
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  git archive "$1" V6_BO docs/validation/fayo-stage4-20261203 | tar -x -C "$work"
  ln -s "$PWD/V6_BO/node_modules" "$work/V6_BO/node_modules"
  cd "$work"
fi
cd V6_BO
execpath=tests/stage4-paper-account-http.test.js
unshare -rn bash -ec 'ip link set lo up; exec node --test --test-reporter=tap "$@"' -- "$execpath"
