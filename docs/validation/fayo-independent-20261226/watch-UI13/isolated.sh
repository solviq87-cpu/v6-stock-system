#!/bin/bash
# From the unmodified pinned checkout root. No workers or outside network.
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "$0")" && pwd)
test "$(git rev-parse HEAD)" = 79330c887717589ad616d877f7855ad2f4033106
test -z "$(git status --porcelain -- V6_BO)"
result=$(mktemp -d)
echo "$result"
for task in postempty bindfields postprivate releasebox;do
  mkdir -p "$result/$task" "$result/temp"
  env -i PATH="$PATH" LANG=C.UTF-8 PYTHONDONTWRITEBYTECODE=1 ACCEPT_OUT="$result/$task" HOME="$result/temp" TMPDIR="$result/temp" unshare -Urn bash -ec 'ip link set lo up; exec python -u "$1/$2.py"' offline "$here" "$task"
done
