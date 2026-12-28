#!/usr/bin/env bash
# Run only in a private Linux checkout, Node 22. There is no real transport.
# bash run.sh /path/to/V6_BO /path/to/private-logs [before|after]
set -euo pipefail
umask 077
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "${1:?V6_BO path}" && pwd)"
mkdir -p "${2:?private log directory}"
out="$(cd "$2" && pwd)"
work="$(mktemp -d "$out/sys23.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
export TMPDIR="$work" HOME="$work" TZ=Asia/Shanghai
unset FAYO_PLAN_NOTICE_QA_DIR FAYO_SECTOR_SERVER_SOURCE
cd "$root"
node --version >"$out/node.log"
if [[ "${3:-after}" == before ]]; then
 if unshare -Urn node "$here/probe.cjs" "$root" --binding-only >"$out/before.raw.log" 2>&1; then exit 1; fi
 grep '^{' "$out/before.raw.log" >"$out/before.ndjson"
 if unshare -Urn node "$here/account.cjs" "$root" >"$out/account-before.log" 2>&1; then exit 1; fi
 grep -q '"passed":false' "$out/before.ndjson"
 grep -q '"phase":"revoke","queued":1' "$out/account-before.log"
 exit 0
fi
unshare -Urn node "$here/probe.cjs" "$root" >"$out/after.ndjson" 2>&1
unshare -Urn node "$here/account.cjs" "$root" >"$out/account-post.log" 2>&1
bash "$here/regress.sh" "$out/final.tap"
tail -n1 "$out/after.ndjson"
