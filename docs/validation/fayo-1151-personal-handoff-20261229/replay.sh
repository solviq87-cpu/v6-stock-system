#!/bin/bash
# Isolated historical HTTP check for the recorded WIP tree. No host data or notifications.
set -euo pipefail
umask 077
dir=$(cd -- "$(dirname -- "$0")" && pwd -P)
top=$(git -C "$dir" rev-parse --show-toplevel)
cd "$top"
base=77f4216229521c644f9a32970206aa79e8ddc168
git diff --quiet "$base" -- V6_BO || { echo 'Run from the recorded code revision.' >&2; exit 1; }
(cd "$dir" && sha256sum -c SHA256SUMS)
nodepath=$(command -v node)
work=$(mktemp -d)
echo "Private temporary workspace $work"
mkdir "$work/runtime"
git archive "$base":V6_BO -- '*.js' 'package.json' public strategies config src | tar -xf - -C "$work/runtime"
# Keep the ephemeral server and all authentication material offline.
unshare -rnpf --mount-proc bash -ec '
  ip link set lo up
  cd "$1"
  export HOME=$PWD
  exec env -i PATH="$PATH" HOME="$HOME" "$2" "$3/daily-harness.cjs" "$4/V6_BO"
' _ "$work" "$nodepath" "$dir" "$top"
echo "$work/observed.json"
