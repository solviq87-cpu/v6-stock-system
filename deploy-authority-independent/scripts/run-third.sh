#!/bin/bash
# Offline regression. Use a clean clone with all three real revisions available.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
repo=$(git rev-parse --show-toplevel)
export DR_WORK=${DR_WORK:-/workspace}
[[ "$DR_WORK" = /* && -d "$DR_WORK" && "$DR_WORK" != /tmp* && "$DR_WORK" != /dev/shm* ]]
unset FAYO_ADMIN_KEY FAYO_OWNER_SEAL FAYO_AUTHORITY_STORE FAYO_BACKUP_PASS FAYO_OWNER_PRIVATE_DIR NODE_OPTIONS
export PYTHONDONTWRITEBYTECODE=1
out=$(mktemp -d "$DR_WORK/third-receipt.XXXXXXXX")
export TMPDIR=$out
printf 'Private receipt directory %s\n' "$out"
mkdir "$out/scripts" "$out/evidence"
for revision in d6b9211a62ee1adc145f79b592a3efe3508f7364 00f819aa8f3e67a3ebc3cf7f10d9152723082848 464507439b5ab7f1cebd55fc1fb35b7af557c7f7; do
  git cat-file -e "$revision:V6_BO/server.js"
done
node -p 'process.version'
node fayo-operator-authority.cjs --selftest > "$out/auth.json"
node fayo-dual-write-gate.cjs --selftest > "$out/gate.json"
node authority-regression.cjs > "$out/authority.json"
node writer-regression.cjs > "$out/writer.json"
cp fayo-operator-authority.cjs fayo-two-defects-targeted-test.cjs "$out/scripts/"
node "$out/scripts/fayo-two-defects-targeted-test.cjs" > "$out/targeted.txt"
DR_RECEIPT="$out/backup.json" node fayo-backup-selftest.cjs > "$out/backup.txt"
node - <<'JS'
const {prepare}=require('./authority-stage.cjs'),fs=require('fs'),assert=require('node:assert/strict');
const source=fs.readFileSync('../../docs/operations/fayo-gateway-168-baseline-20261216/reference/guardian.js');
const patched=prepare('guardian.js',source);
assert.equal(require('crypto').createHash('sha256').update(patched).digest('hex'),require('../evidence/third-guardian.json').patched);
assert.throws(()=>prepare('guardian.js',patched),/BASELINE/);
assert.throws(()=>prepare('gateway.js',source),/BASELINE/);
JS
for test in terminal_regression guardian_drill watchdog_drill scheduler_regression offline_drill release_drill; do
  echo "$test"
  python3 "$test.py" > "$out/$test.json"
done
python3 offline_drill.py --historical > "$out/historical.json"
python3 snapshot_receipt.py --selftest > "$out/snapshot.json"
(cd "$repo"; node scripts/ci/release-compatibility.cjs) > "$out/compat.tap" 2>&1
python3 - "$out" <<'PY'
import json,sys,re
from pathlib import Path
root=Path(sys.argv[1])
def read(p):
    return json.loads((root/(p+'.json')).read_text())
reports={n:read(n)['passed'] for n in ['auth','gate','backup']}
reports['targeted']=json.loads(next((root/'evidence').glob('*.json')).read_text())['passed']
reports['adversarial']=sum(read('authority')['cases'].values())
reports['scheduler']=read('scheduler_regression')['counts']['pass']
reports['compatibility']=int(re.search(r'^# pass (\d+)',(root/'compat.tap').read_text(),re.M)[1])
reports['historicalFiles']=read('historical')['files']
reports['candidateFiles']=read('offline_drill')['files']
reports['auditEntries']=read('guardian_drill')['audit']['count']
reports['afterRollbackRevision']=read('release_drill')['afterRollbackRevision']
if read('guardian_drill')['patched']!=read('watchdog_drill')['patched']:raise SystemExit('different Guardian sources')
(root/'summary.json').write_text(json.dumps(reports,indent=2)+'\n')
print(json.dumps(reports))
PY
