#!/usr/bin/env bash
# Run from a disposable Linux checkout with Node 22 and Python Playwright + Chromium.
# Use a new, private output directory. Never start a production collector or publisher.
set -euo pipefail
umask 077
test -f V6_BO/server.js && test -f V6_BO/scripts/verify_brief58.py
base=$(cd "$(dirname "$0")/.." && pwd)
out=$(realpath -m "${1:?new evidence directory required}")
mkdir "$out"
mkdir "$out/proof" "$out/tools" "$out/tmp"
export TMPDIR="$out/tmp"
export AUDIT_SHA=$(git rev-parse HEAD)
printf '%s\n' "$AUDIT_SHA" > "$out/tested"
git status --short > "$out/before"
cp "$base/proof/public-events.json" "$out/proof/"
cp "$base/tools/pages.py" "$out/tools/"
node "$base/tools/archive-window.cjs" > "$out/window.json"
cd V6_BO
for name in accounts cent http runtime-plan learning governor archive clock neutral sessions; do
 node "$base/tools/$name.cjs" >"$out/$name.json" 2>"$out/$name.log"
done
for name in concurrent preference cross probe shadow;do
 node "$base/tools/$name.cjs" >"$out/$name.jsonl"
done
for name in receipt c20; do python "$base/tools/$name.py" "$out/$name.json";done
python "$out/tools/pages.py" "$out/pages.json"
node "$base/tools/pages.mjs" "$out/pages.json" > "$out/paging.json"
python "$base/tools/verify.py" "$out"
git status --short > "$out/after"
cmp "$out/before" "$out/after"
