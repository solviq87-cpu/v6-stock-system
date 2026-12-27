#!/bin/bash
# From an exact clean checkout prepare a standalone, network-free local commit for HEAD-based tests.
set -euo pipefail
umask 077
test "$(node -v)" = v22.23.4
source="$(realpath "$1")"
D="$(realpath "$2")"
Z="$(realpath "$3")"
P="$Z/replay"
pin="$(git -C "$source" rev-parse HEAD)"
case "$pin" in
  3e29ad446a3b3f053d8090ed46a85015617723fe|649386b78cd12f41f0698da6368d01a2973d6f23|19739e0ab5c7fef6c40ec41002877c2fe1c30e89|aa526144453b477752f72deb06c00f3418e3e3d7) ;;
  *) echo "Unreviewed revision" >&2; exit 1 ;;
esac
test -z "$(git -C "$source" status --porcelain)"
test "$(git -C "$source" rev-parse HEAD)" = "$pin"
test ! -e "$P"
M=$(dirname "$(realpath "$0")")
mkdir -p "$Z"/{home,tmp}
export HOME="$Z/home" TMPDIR="$Z/tmp"
git init -q "$P"
git -C "$P" fetch --quiet --no-tags --update-shallow "$source" HEAD
git -C "$P" checkout --quiet --detach FETCH_HEAD
git -C "$P" cat-file -e 6defad0079b8517109cc7914fdf3062244e4756f^{commit}
git -C "$P" cat-file -e f8feacf8fdd27475167bb9a57eb39f2ca0839917^{commit}
test "$(git -C "$P" rev-parse HEAD)" = "$pin"
test -z "$(git -C "$P" remote)"
patches=("$D/business/patches/muse-contract.patch" "$M"/{receipt-views.diff,contract-guards.diff,reader-vm.diff})
if [[ "$pin" = 19739e0ab5c7fef6c40ec41002877c2fe1c30e89 || "$pin" = aa526144453b477752f72deb06c00f3418e3e3d7 ]]; then
 patches+=("$M/runtime-vm.diff")
fi
if [[ "$pin" = aa526144453b477752f72deb06c00f3418e3e3d7 ]]; then
 # The main candidate already covers two tests and the closure batch.
 # Keep the other three tests only. Adapt C19 context; require the original old text exactly once.
 python3 -B "$M/adapt-aa52.py" "${patches[0]}" "${patches[1]}" "$Z"
 patches[0]="$Z/remaining.diff"
 patches[1]="$Z/views.diff"
fi
for p in "${patches[@]}"; do
 git -C "$P" apply --check "$p"
 git -C "$P" apply "$p"
done
(cd "$P/V6_BO";node scripts/sw-cache-version.js --write;node scripts/sw-cache-version.js --check)
git -C "$P" add --update -- V6_BO
git -C "$P" -c user.name='FAYO local validation' -c user.email='local-validation@example.invalid' commit -q -m 'Local test only: check integrated receipts and module scope with the exact candidate tree'
git -C "$P" rev-parse HEAD HEAD^{tree}
test -z "$(git -C "$P" remote)"
test -z "$(git -C "$P" status --porcelain)"
(cd "$P/V6_BO"; env -i PATH="$PATH" HOME="$HOME" TMPDIR="$TMPDIR" LANG=C.UTF-8 unshare -Urn bash -c 'set -eu; ip link set lo up;node --test --test-concurrency=1 --test-reporter=tap tests/fayo-read-failure.test.mjs tests/tianshu-readiness-trace-text.test.mjs ${1:+"$1"}' sh "$(if [[ "$pin" = 19739e0ab5c7fef6c40ec41002877c2fe1c30e89 || "$pin" = aa526144453b477752f72deb06c00f3418e3e3d7 ]]; then echo tests/fayo-recheck-clock.test.mjs; fi)") >"$Z/target.tap" 2>&1
tail -8 "$Z/target.tap"
bash "$M/consumer-test.sh" "$P" "$Z"
