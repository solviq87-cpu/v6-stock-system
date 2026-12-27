#!/bin/bash
# Arguments are the clean 6493 and 3e29 worktrees, existing private SZSE extracts, private market archive, fresh result location.
set -euo pipefail
umask 077
here=$(dirname "$(realpath "$0")")
root=$(realpath "$here/..")
new=$(realpath "$1");old=$(realpath "$2");data=$(realpath "$3");market=$(realpath "$4")
result=$(realpath -m "$5")
test ! -e "$result"
test "$(node -v)" = v22.23.4
test "$(git -C "$new" rev-parse HEAD)" = 649386b78cd12f41f0698da6368d01a2973d6f23
test "$(git -C "$old" rev-parse HEAD)" = 3e29ad446a3b3f053d8090ed46a85015617723fe
test -z "$(git -C "$new" status --porcelain)$(git -C "$old" status --porcelain)"
mkdir -p "$result"/{home,tmp}
python -B "$here/inputs.py" "$root" "$data" "$market" "$result" >"$result/input-result.json"
for task in train read; do
 env -i PATH="$PATH" HOME="$result/home" TMPDIR="$result/tmp" TZ=Asia/Shanghai LANG=C.UTF-8 unshare -Urn bash -c 'set -eu; ip link set lo up; node "$@"' -- "$here/learn.cjs" "$new/V6_BO" "$result" "$task" >"$result/$task.json"
done
for ref in "$new" "$old";do
 tag=$(git -C "$ref" rev-parse HEAD | cut -c1-4)
 S="$ref/V6_BO"; L="$result/views-$tag"
 mkdir -p "$L/home" "$L/tmp"
 (cd "$S";env -i PATH="$PATH" LANG=C.UTF-8 PYTHONPATH="$S/scripts:$root" HOME="$L/home" TMPDIR="$L/tmp" unshare -Urn bash -c 'set -eu; ip link set lo up; python -B "$1" "$2" "$3"' -- "$here/dual.py" "$result/view-$tag.json" "$result") >"$L/run.log" 2>&1
done
python -B "$here/compare.py" "$new" "$result"
