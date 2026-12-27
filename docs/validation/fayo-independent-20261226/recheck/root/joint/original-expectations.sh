#!/bin/bash
# Independently retain old tests that define superseded semantics. No in-place edits to either run.
set -euo pipefail
umask 077
here=$(dirname "$(realpath "$0")")
src=$(realpath "$1"); z=$(realpath "$2"); dest="$z/raw-rules"
test ! -e "$dest"
test "$(git -C "$src" rev-parse HEAD)" = aa526144453b477752f72deb06c00f3418e3e3d7
mkdir -p "$dest"/{tree,home,tmp}
git -C "$src" archive HEAD V6_BO |tar -xf - -C "$dest/tree"
python3 -B - "$z" "$dest" "$here" <<'PY'
import json,sys,shutil,hashlib
from pathlib import Path
z,w,m=map(Path,sys.argv[1:])
d=json.loads((z/'inputs.json').read_bytes())
h=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
for key,expected in d['groups']['concurrent']['after'].items():
 a,b=z/'tree'/key,w/'tree'/key
 assert h(a)==expected and h(b)==d['files'][key]
 if key.startswith(('V6_BO/test/','V6_BO/tests/')):continue
 shutil.copyfile(a,b)
 assert h(b)==expected
j=json.loads((m/'six.json').read_bytes())['runs']
for t in (m/'unmodified.txt').read_text().splitlines():
 assert h(w/'tree'/'V6_BO'/t)==j['original']['fileHashes'][t]!=j['joint']['fileHashes'][t]
PY
cd "$dest/tree/V6_BO";mapfile -t tests <"$here/unmodified.txt"
rc=0
env -i PATH="$PATH" HOME="$dest/home" TMPDIR="$dest/tmp" LANG=C.UTF-8 TZ=Asia/Shanghai unshare -Urn bash -ec 'ip link set lo up
test "$(node -v)" = v22.23.4
node --test --test-concurrency=1 --test-reporter=tap "$@"' sh "${tests[@]}" >"$dest/results.tap" 2>&1 ||rc=$?
echo "$rc" >"$dest/exit"
tail -9 "$dest/results.tap"
exit "$rc"
