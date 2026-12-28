#!/bin/bash
# Original host payload, isolated owner, untouched ledger-test outputs. No quotation or order traffic.
set -euo pipefail
umask 077
repo="$(cd "${1:?path to local repository containing baseline commit}" && pwd)"
src="$(cd "$(dirname "$0")" && pwd)"
mkdir -m700 "${2:?unused scratch directory}"
target="$(cd "$2" && pwd)"
cp "$src"/{baseline.txt,offline.sh,same-input.sh,precision.cjs,screens.py,precision-before.sh,validate-precision.py,check.py,touch.py,capture.cjs,boundaries.cjs,validate.py} "$target"
cd "$target"
mkdir -p tmp home data/precision logs tree/V6_BO evidence
base="$(cat baseline.txt)"
git -C "$repo" show "$base:V6_BO/scripts/build-windows-host-bundle.py" >build.py
bash offline.sh python3 "$target/build.py" --repo "$repo" --sha "$base" --output "$target/host.zip" >logs/host-build.log
python3 - <<'PY'
from pathlib import Path
from zipfile import ZipFile
import json,hashlib
f=Path('host.zip')
meta=json.loads(Path('logs/host-build.log').read_text())
assert meta['sourceSha']==Path('baseline.txt').read_text().strip() and hashlib.sha256(f.read_bytes()).hexdigest()==meta['bundleHash']
root=Path('tree/V6_BO').resolve()
prefix='tian-shu-windows-host/payload/'
count=size=0
with ZipFile(f) as z:
 for name in z.namelist():
  if not name.startswith(prefix) or name.endswith('/'):continue
  dest=(root/name[len(prefix):]).resolve();assert dest.is_relative_to(root) and not dest.exists()
  dest.parent.mkdir(exist_ok=True,parents=True);size+=dest.write_bytes(z.read(name));count+=1
assert (count,size)==(meta['payloadFiles'],meta['payloadBytes'])
f.unlink()
PY
git -C "$repo" archive "$base" -- V6_BO/tests/{paper-fill-evidence.test.js,execution-evidence-view.test.mjs,order-account-projection.test.js,helpers} |tar -xf - -C tree
bash offline.sh node --require "$target/capture.cjs" --test --test-name-pattern='^(manual fill persists|automatic legacy fills preserve)' tests/paper-fill-evidence.test.js >logs/input.tap
bash offline.sh node --require "$target/capture.cjs" --test --test-name-pattern='^old snapshots and old request hashes' tests/paper-fill-evidence.test.js >logs/old-input.tap
bash same-input.sh "$repo" "$target"

bash offline.sh python3 "$target/check.py" after >logs/after.ndjson
bash offline.sh python3 "$target/check.py" touch-history mobile history >logs/touch-history.ndjson
python3 validate.py before after >logs/difference.txt
bash offline.sh node "$target/boundaries.cjs" >logs/boundaries.ndjson
bash offline.sh node scripts/sw-cache-version.js --check >logs/sw.txt
bash offline.sh node "$target/precision.cjs" >logs/result.ndjson
bash offline.sh python3 "$target/screens.py" wide >evidence/wide.ndjson
bash offline.sh python3 "$target/screens.py" touch mobile >evidence/touch.ndjson
bash precision-before.sh "$target"
python3 -B validate-precision.py >logs/price-result.txt
cat logs/difference.txt logs/sw.txt logs/price-result.txt
