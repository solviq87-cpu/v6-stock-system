#!/usr/bin/env bash
# Execute the union of the original named tests on the unchanged and on the combined tree.
set -euo pipefail
umask 077
src=$(realpath "$1"); result=$(realpath -m "$2"); S=$(realpath "$3")
pin=aa526144453b477752f72deb06c00f3418e3e3d7
test "$(git -C "$src" rev-parse HEAD)" = "$pin"
test ! -e "$result"
mkdir -p "$result"/{tree,home,tmp}
git -C "$src" archive --format=tar "$pin" V6_BO docs/validation |tar -xf - -C "$result/tree"
cp "$S/raa52/overlap.json" "$result/inputs.json"
python3 -B - "$S" >"$result/test-files" <<'PY'
from pathlib import Path
import hashlib,json,sys,re
s=Path(sys.argv[1]); t=set()
for f in ('rollback-tests','raa52/action-check-tests','raa52/pair-tests','raa52/proxy-tests','r1973/flow-tests'):
 d=json.loads((s/(f+'.json')).read_bytes()); cmd=d.get('testCommand',d.get('command'))
 assert cmd.startswith('node --test ')
 for p in cmd.split()[2:]:
  if p=='--test-reporter=tap':continue
  assert re.fullmatch('tests?/[a-z0-9-]+[.]test[.]m?js',p),p
  t.add(p)
assert len(t)==17,t
print(*sorted(t),sep='\n')
PY
mapfile -t files <"$result/test-files"
cd "$result/tree"
for mode in original joint;do
 if [[ "$mode" = joint ]];then
  python3 -B - "$S" <<'PY'
from pathlib import Path
import hashlib,json,sys,subprocess
s=Path(sys.argv[1]);o=json.loads(Path('../inputs.json').read_bytes())
H=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
assert {k:H(k) for k in o['files']}==o['files']
g=o['groups']['concurrent']
assert len(g['order'])==len(set(g['order']))==6
for p in g['order']:
 f=(s/'raa52'/p).resolve();assert f.is_relative_to(s) and H(f)==o['inputs'][p]['sha256']
 subprocess.run(['patch','--batch','--forward','--fuzz=0','-p1','-i',str(f)],check=True)
assert {k:H(k) for k in g['after']}==g['after']
PY
 fi
 cd V6_BO
 date -u +%FT%TZ >"$result/$mode.start"
 rc=0
 env -i TZ=Asia/Shanghai PATH="$PATH" HOME="$result/home" TMPDIR="$result/tmp" LANG=C.UTF-8 unshare -Urn bash -ec 'ip link set lo up; python3 -c "import socket;assert socket.if_nameindex()==[(1,\"lo\")]"
 node -p process.version
 node --test --test-reporter=tap --test-concurrency=1 "$@"' -- "${files[@]}" >"$result/$mode.tap" 2>&1 || rc=$?
 date -u +%FT%TZ >"$result/$mode.stop"
 echo "$rc" >"$result/$mode.rc"
 tail -8 "$result/$mode.tap"
 cd ..
done
test "$(cat ../original.rc)" = 0 && test "$(cat ../joint.rc)" = 0
