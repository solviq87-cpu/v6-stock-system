"""Check the preserved audit result, or repeat it with a pre-existing local daily response."""
from pathlib import Path
import hashlib,subprocess,os,json,sys,tempfile
assert __debug__
root=Path(sys.argv[1]).resolve();base=Path(__file__).resolve().parent
j=lambda p:json.loads(p.read_bytes())
out=j(base/'chain.json');sha=out['sha'];H=lambda b:hashlib.sha256(b).hexdigest()
env={'PATH':os.environ['PATH'],'TZ':'UTC','GIT_OPTIONAL_LOCKS':'0','GIT_NO_LAZY_FETCH':'1','AUDIT_SHA':sha}
def git(*args):return subprocess.check_output(['git','-C',root,*args],env=env)
assert sha=='aa526144453b477752f72deb06c00f3418e3e3d7'and git('rev-parse','HEAD').decode().strip()==sha
for k,h in out['sources'].items():assert H((root/k).read_bytes())==h
assert not git('diff','--name-only',sha,'--',*out['sources'])
old=j(base.parent/'raw/362a0802/daily.json')
r=out['raw'];assert any(x['symbol']=='000837'and x['sha256']==r['sha256']for x in old['receipts'])
assert r['independentBatchCount']==10 and r['quoteToEvaluationMs']==451415
assert r['orders']==r['notifications']==0 and not r['originalPriceBasisRecorded']
runs={v['name']:v for v in out['runs']}
assert len(runs)==len(out['runs'])==15 and all(v['firstRegistrationRetained'] and v['distinctFromOriginal'] for v in runs.values())
assert runs['open-boundary']['firstOutcome']==runs['late-cutoff']['firstOutcome']==['late-observation']*3+['calendar-unknown']*2
assert runs['open-minus-1ms']['originalTaskStatus']==['registered']*3+['calendar-unknown']*2
assert runs['undeclared-basis']['reportedMissing']==['ORIGINAL_PRICE_BASIS_UNVERIFIED']
assert not runs['declared-fixture']['atSelection']
assert out['missingRule']['invalidOriginalRows']==1
report=out['replay'];rounds=report['rounds'];checks=report['checks']
assert report['taskIDsStable']and report['duplicateReviewReused']and not report['originalSignalRestored']and report['officialObservationCount']==0
assert [v['rawChangePct']for v in checks]==[v['rawChangePct']for v in old['anchors']if v['symbol']=='000837']
assert all(v['atReceipt']=='corporate-action-unknown'and v['netReturn']is None and v['attributable']is None for v in checks)
assert [v['journalRows']for v in rounds]==[2,3,3]and rounds[0]['reviewDigest']!=rounds[1]['reviewDigest']==rounds[2]['reviewDigest']
for v in rounds:
 w=v['summary']
 assert v['workerRereadMatches']and v['additionalDemand']==1
 assert w['centralCounts']is None and w['versions']==1 and w['windows']==5 and w['observed']==w['measuredReturns']==0
 assert w['pending']==1 and w['unknown']==4 and not(w['ranking']or w['orders']or w['notifications'])
assert [v['summary']['observed']for v in out['controlledLifecycle']]==[0,2,1]
assert [v['third']for v in out['controlledLifecycle']]==['corporate-action-unknown','observed','conflict']
assert [v['entries']for v in out['controlledLifecycle']]==[2,3,4]
assert all(v['summary']['centralCounts']is None and not v['summary']['ranking'] for v in out['controlledLifecycle'])
assert all(v['receiptReused']for v in out['alteredInputsOnly'].values())
assert {k:v['third']for k,v in out['alteredInputsOnly'].items()}=={
 'missing-middle':'awaiting-original-evidence','middle-no-volume':'suspended-or-no-volume',
 'middle-suspended':'suspended-or-no-volume','middle-action':'corporate-action-present',
 'action-known-after':'corporate-action-unknown','declared-no-action':'observed','changed-identity':'invalid-bar'}
assert [v['beforeReceipt']for v in checks]==[v['atTargetClose']for v in checks]==['awaiting-original-evidence']*2
assert [v['unknownActionDays']for v in checks]==[1,3]
if len(sys.argv)>2:
 web=Path(sys.argv[2]).resolve()
 with tempfile.TemporaryDirectory(prefix='chain-audit-')as tmp:
  e=env|{'TMPDIR':tmp,'HOME':tmp}
  new=json.loads(subprocess.check_output(['node','--require',base.parent/'head-522f/offline.cjs',base/'chain.cjs',root,web],cwd=root/'V6_BO',env=e))
 for obj in [new,out]:
  assert obj.pop('node').startswith('v22.')
  rounds=obj['replay']['rounds']
  assert rounds[0]['reviewDigest']!=rounds[1]['reviewDigest']==rounds[2]['reviewDigest']
  for v in rounds:del v['reviewDigest']
 assert new==out
print('OK,',len(runs),'isolated runs, 5 task IDs stable across 3 worker reads, 0 new official observations')
