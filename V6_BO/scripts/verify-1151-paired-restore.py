"""Two existing isolated restore drills, tied to the server actually used."""
import datetime
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]).resolve()
out.mkdir(mode=0o700, parents=False, exist_ok=False)
def identity():
    return hashlib.sha256((root/'server.js').read_bytes()).hexdigest()

def exercise(name, command):
    before = identity()
    with tempfile.TemporaryDirectory() as tmp:
        probe = Path(tmp)/'report.json'
        subprocess.run([sys.executable, *command, str(probe)], cwd=root, check=True, timeout=240)
        result = json.loads(probe.read_text())
    if before != identity() or not all(result.get(k) is True for k in
            ['encrypted','verified','archiveHeadMatched','emptyTarget','overwriteRefused']):
        raise RuntimeError('server changed or incomplete restore')
    if name=='devices':
        if (result['restorationPushCalls']!=0 or result['sent']!=0 or result['privateReadsDenied']!=3
            or result['restoredRoles']!=['edit'] or result['sameDevices']!=2 or result['ownerWidths']!=[390,1440]
            or result['retiredCredentialDenied'] is not True or result['removedPreferenceDenied'] is not True
            or result['ownerPreference']!='digestSilent' or result['expiredShortSessions']!=1):
            raise RuntimeError('device restore invariants')
    elif result['recoveryCalls']!=0 or result['externalDelivery'] is not False:
        raise RuntimeError('unexpected delivery')
    result.update(serverSha256=before, verifiedAt=datetime.datetime.now(datetime.timezone.utc).isoformat())
    with (out/(name+'.json')).open('x') as f:
        json.dump(result,f,ensure_ascii=False,indent=2)
        f.write('\n')
    return before

first = exercise('devices', ['scripts/verify_restore61.py','--fresh'])
second = exercise('notifications', ['scripts/verify-notification-restore.py'])
if first != second:
    raise RuntimeError('inconsistent restore versions')
print(first)
