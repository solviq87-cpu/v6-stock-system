#!/bin/bash
# Run on a blank export of the exact source. Only the single recognized ticker changes in the treatment.
set -euo pipefail
umask 077
here=$(dirname "$(realpath "$0")");r=$(realpath "$1");d=$(realpath "$2");l=$(realpath -m "$3")
test "$(node -v)" = v22.23.4
test "$(git -C "$r" rev-parse HEAD)" = 19739e0ab5c7fef6c40ec41002877c2fe1c30e89
test -z "$(git -C "$r" status --porcelain)" && test ! -e "$l"
mkdir -p "$l"/{tree,home,tmp}
git -C "$r" archive HEAD V6_BO/src V6_BO/tests V6_BO/config V6_BO/scripts V6_BO/analysis.js V6_BO/package.json | tar -x -C "$l/tree"
cd "$l/tree"
git apply --check "$here/302132-roster.test.diff"
git apply "$here/302132-roster.test.diff"
for x in before after;do
 if [ "$x" = after ];then
  git apply --check --include='V6_BO/src/core/public-stock-history.js' "$d/market/fixes/302132.diff"
  git apply --include='V6_BO/src/core/public-stock-history.js' "$d/market/fixes/302132.diff"
 fi
 args=("$r");if [ "$x" = after ];then args+=("$l/tree");fi
 unshare -Urn node "$here/membership.cjs" "${args[@]}" >"$l/$x.json"
 rc=0
 env -i HOME="$l/home" TMPDIR="$l/tmp" LANG=C.UTF-8 PATH="$PATH" unshare -Urn node --test --test-reporter=tap V6_BO/tests/source-coverage-audit.test.js >"$l/$x.tap" 2>&1 || rc=$?
 tail -8 "$l/$x.tap"
 if [ "$x" = before ];then test "$rc" = 1 && grep -q '^not ok .*MD02/MD08 retained' "$l/$x.tap" && grep -qx '# fail 1' "$l/$x.tap" || exit 1;else test "$rc" = 0;fi
done
