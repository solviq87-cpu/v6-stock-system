"""Offline integrity check. Running with WEB only reads the existing historical source bytes."""
import json,sys,hashlib,subprocess
from pathlib import Path
from datetime import datetime
assert __debug__
base=Path(__file__).resolve().parent;root=Path(sys.argv[1]).resolve()
r=json.loads((base/'verify.json').read_bytes())
assert r['sha']=='54040488e65584a4ce80c9a1e77ad3088028864d'and subprocess.check_output(['git','-C',root,'rev-parse','HEAD']).decode().strip()==r['sha']
for p,d in [(root,r['sources']),(base.parent/'review-1973',r['priorControlInputs'])]:
 for n,h in d.items():assert hashlib.sha256((p/n).read_bytes()).hexdigest()==h
m=r['receipt']
assert m['status']==200 and m['sha256']=='26fa63938a13ca5372bc2e9bc45aad496c5d5c062030a60fc4c67e28c69f0bc4'
assert r['delaySeconds']>=20 and (datetime.fromisoformat(m['requestAt'])-datetime.fromisoformat(r['previousChainReceipt'])).total_seconds()==r['delaySeconds']
assert r['rawBars']==r['tickCalculationsAgree']==50 and r['directPreviousPriceAgreements']==45
assert sum(r['earlierRawOverlap'].values())==r['additionalDistinctDateCodes']==10
assert len(r['originalPartialCases'])==7 and all(x['entireStreakAgrees']and x['predecessorNonLimit']and x['closingAgreement']for x in r['originalPartialCases'])
assert [x['rows']for x in r['joined']]==[12,10,66]and [x['matchedStreakTicks']for x in r['joined']]==[19,20,97]
assert sum(x['precedingSessionSuspended']for x in r['joined'])==1
assert sum(x['precedingSessionNonLimit']for x in r['joined'])==87
assert r['rows']==88 and r['claimedStreakTicks']==136 and r['causesVerified']==0
if len(sys.argv)>2:assert r==json.loads(subprocess.check_output([sys.executable,'-B',base/'verify.py',root,Path(sys.argv[2]).resolve()]))
print('OK, 50 late bars, 10 previously missing date-symbol checks, 88 closing prices, 136 claimed streak days, 0 causes attributed')
