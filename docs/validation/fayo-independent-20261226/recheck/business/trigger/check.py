"""Offline structural and source checks. Optional local archives enable exact replay."""
from pathlib import Path
import json,sys,hashlib,subprocess,datetime
D=Path(__file__).resolve().parent
root=Path(sys.argv[1]).resolve()
def H(b):return hashlib.sha256(b).hexdigest()
def read(f):return json.loads((D/f).read_bytes())
r=read('replay.json');l=read('linkage.json')
assert __debug__ and r['sha']==l['sha']==subprocess.check_output(['git','-C',root,'rev-parse','HEAD']).decode().strip()
for k,v in [*r['sources'].items(),*l['sources'].items()]:
 assert H((root/k).read_bytes())==v,k
assert H((root/'V6_BO/src/research/auction-display.js').read_bytes())==r['recalculation']['openingReaderSHA']
assert all(a['transportSHA']==H((root/'V6_BO/src/core/research-curl-bytes.js').read_bytes())for a in r['lateAcquisition'])
fx=json.load(open(root/'docs/validation/fayo-1151-browser/review-4d7a387a/ev05/checks.json'))['verifiedUI'][0]
assert r['links']['triggerSignal']==fx['triggerSignal'] and r['links']['pairedRecord']==fx['pairedRecord']
assert r['links']['pairedRecordTriggerInputs'] is None and r['remaining']['priorIsPairedRecord'] is False
assert r['links']['quoteToClockMs']==dict(quoteAt=0,receivedAt=6542,at=6553,journalAt=6665,radarAt=6741,radarReadAt=7496)
assert r['recalculation']['sample']['conditions']==fx['conditions'] and r['recalculation']['sample']['reference']==fx['risk']['stopLoss']
assert [x['seq']for x in r['priceChecks']]==[2170,1006]
assert [x['minuteRows']for x in r['priceChecks']]==[15,19]
assert all(x['priceMatched'] and x['pctMatched'] and x['boundarySequencesContiguous'] and not x['volumeDifferenceLots'] and abs(x['amountDifferenceCNY'])<1 for x in r['priceChecks'])
assert r['remaining']['formalDelta']==0 and len(r['lateAcquisition'])==6 and not r['search']['matchingBodyHashes']
assert r['remaining']['initialStatus']=='partial' and len(r['remaining']['missing'])==3
assert l['formalDelta']==0 and not l['liveLinkageProven']
observed=subprocess.check_output(['node','--require',str(D.parent/'head-522f/offline.cjs'),str(D/'linkage.cjs'),root])
assert observed==(D/'linkage.json').read_bytes()
print('Two public IDs, 2 price checks, 34 print entries and stored risk arithmetic checked. Recomputed 35 versions / 175 windows.')
if len(sys.argv)>2:
 assert len(sys.argv)==4
 full=subprocess.check_output([sys.executable,'-B',D/'replay.py',root,*sys.argv[2:]])
 assert full==(D/'replay.json').read_bytes()
 print('Original source, private local supplier files and all candidate reference searches reproduced byte for byte.')
else:
 print('Supplier files are local. Without both optional paths this command only checks their summarized results.')
