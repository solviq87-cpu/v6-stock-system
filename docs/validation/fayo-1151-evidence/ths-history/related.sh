#!/bin/bash
set -euo pipefail
base=$(mktemp -d)
trap 'rm -rf "$base"' EXIT
here=$(cd "$(dirname "$0")" && pwd)
cd V6_BO
mapfile -t files < "$here/related.txt"
env -i PATH="$PATH" LANG=C.UTF-8 HOME="$base" TMPDIR="$base" TZ=Asia/Shanghai node --test --test-concurrency=2 "${files[@]}"
