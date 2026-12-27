"""Check sealed input by Git object identity. Push receipts were read separately with the GitHub connector and are explicit provenance references."""
import subprocess,json,sys
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from hashlib import sha256
if not __debug__:raise RuntimeError('Enable assertions')
root=Path(sys.argv[1]);out=Path(sys.argv[2]);p='docs/validation/fayo-1149-forward-seal.json'
git=lambda *args:subprocess.check_output(['git','-C',str(root),*args])
source='d8f19a27aac604c119e65e7d4ecc2b575af0b833';pin='362a0802b64468a437e8b1f29bafefee45adb5f1';blob='1887b4c0d219b7626e4d172b1e81472ae315152f'
r='https://github.com/solviq87-cpu/v6-stock-system/'
for commit in [source,pin]:assert git('rev-parse',commit+':'+p).decode().strip()==blob
b=git('cat-file','blob',blob);assert len(b)==33664
orig=json.loads((Path(__file__).resolve().parent/'forward.json').read_bytes())['forecast']
assert sha256(b).hexdigest()==orig['archiveSha256']
runs=['50684213784','50684213786'];created='2026-12-20T21:46:27Z'
d=datetime.fromisoformat(created).astimezone(ZoneInfo('Asia/Shanghai'));assert d.timestamp()*1000<orig['deadline']
j=dict(path=p,source=source,pin=pin,versionUrl=r+'blob/'+source+'/'+p,blob=blob,bytes=len(b),sha256=sha256(b).hexdigest(),gitCommitAt=git('log','-1','--format=%cI',source,'--',p).decode().strip(),workflowRuns=[r+'actions/runs/'+id for id in runs],pushRunCreatedAt=created,originOfPushClock='GitHub API workflow metadata independently checked by coordinating auditor, not a clock reconstructed by this local script.',upperBoundChina=d.isoformat(),nextSessionOpenChina=datetime.fromtimestamp(orig['deadline']/1000,d.tzinfo).isoformat(),secondsBeforeOpen=orig['deadline']/1000-d.timestamp(),runId=orig['runId'],forecastId=orig['forecastId'],model=orig['model'],warning='This bounds the archived forecast before market open. It cannot establish trading, accuracy, real-time feed provenance or an original trading-system recommendation.')
(out/'git-clock.json').write_text(json.dumps(j,indent=2)+'\n')
