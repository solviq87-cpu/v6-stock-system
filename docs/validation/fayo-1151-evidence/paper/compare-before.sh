#!/usr/bin/env bash
set -euo pipefail
where=$(cd "$(dirname "$0")" && pwd)
base=$(git rev-parse 344e2802)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git archive "$base" V6_BO | tar -x -C "$work"
ln -s "$PWD/V6_BO/node_modules" "$work/V6_BO/node_modules"
cp V6_BO/tests/paper-order-quote-conflicts.test.js "$work/V6_BO/tests/"
cd "$work"
bash "$where/route.sh"
