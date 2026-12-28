#!/bin/bash
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
export REPO=$(git -C "$here" rev-parse --show-toplevel)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp "$here/verify.cjs" "$work/"
cd "$work"
for rev in 37c0300e 7b30a02a; do
  mkdir "$rev"
  git -C "$REPO" archive "$rev" V6_BO/src V6_BO/config V6_BO/analysis.js V6_BO/server.js | tar -xf - -C "$rev"
done
unshare -rn node verify.cjs | cmp - "$here/dailyk-control.json"
