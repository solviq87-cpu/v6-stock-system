set -eu
umask 077
cd /workspace/project/V6_BO
d=/workspace/accept28/l38
sha256sum public/nova/market.js tests/fayo-simple-picks.test.js public/sw.js >"$d/inputs.sha256"
env -i PATH="$PATH" LANG=C.UTF-8 TZ=Asia/Shanghai unshare -rn bash -ec 'ip link set lo up;node --test --test-concurrency=2 tests/{phoenix-focus-dashboard,system-pick-core-independence,fayo-simple-picks,market-workspace-refresh,automatic-research-and-close}.test.js tests/{phoenix-home-stock-fields,fayo-pulse-clocks}.test.mjs' > "$d/related.tap" 2>&1 && result=0 || result=$?
grep -E 'not ok|# (pass|fail|skipped|cancelled|todo|duration_ms)' "$d/related.tap"|cut -c1-190
sha256sum -c "$d/inputs.sha256"
exit "$result"
