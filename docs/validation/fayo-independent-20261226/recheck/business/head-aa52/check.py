"""Validate 19739e0a -> aa526144 business-only delta, original receipts and isolated source changes without contacting a service."""
from pathlib import Path
import hashlib,json,tempfile,re,subprocess,sys
assert __debug__
D=Path(__file__).resolve().parent;root=Path(sys.argv[1]).resolve();src=root/'V6_BO'
sha='aa526144453b477752f72deb06c00f3418e3e3d7';prior='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
def git(*args):return subprocess.check_output(['git','-C',root,*args])
H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def read(n):
 p=D/(n+'.json');j=json.loads(p.read_bytes())
 if not n.startswith('../'):
  assert j['sha']==sha and j.get('node','v22.23.4')=='v22.23.4'
  assert not re.search(rb'https?://|/workspace/|github_pat_|^(?:authorization|cookie)\b',p.read_bytes(),re.I|re.M)
 return j
loop='src/core/total-taskbook-closure-runtime.cjs'
def verify(j,patch=None):
 for f,h in j['sources'].items():assert (patch if patch and f==loop else H(src/f))==h,f
def patched(*names):
 with tempfile.TemporaryDirectory()as t:
  p=Path(t)/'V6_BO'/loop;p.parent.mkdir(parents=True);p.write_bytes((src/loop).read_bytes())
  for n in names:
   subprocess.run(['patch','-s','--batch','--fuzz=0','-p1','-i',D/(n+'.patch')],cwd=t,check=True)
  return H(p)
def cents(n):return round(n*100)
assert git('rev-parse','HEAD').decode().strip()==sha and git('rev-parse','HEAD^^').decode().strip()==prior
q=read('roll');assert q['base']==prior and q['parent']==git('rev-parse','HEAD^').decode().strip()
for k in ['unchanged','changed']:
 for file,h in q[k].items():assert H(src/file)==h
for name,h in q['receipts'].items():assert H(D.parent/'settlement'/name)==h
assert q['input']==H(root/'docs/validation/fayo-wb122-real-market-input-20261225.json')
prev=read('../settlement/costs')
for name,v in q['sameAsPriorCostProof'].items():
 if name.endswith('httpFills'):assert v==(267 if name.startswith('legacy')else 261);continue
 label,arm=name.split('.')
 assert v['identical']and all(prev[label][arm][k]==x for k,x in v.items()if k!='identical')
m=read('limit-control')
assert m['moduleSHA256']==patched('limit-reference') and m['arms']==read('../settlement/limit-control')['arms']
assert len(m['negativeRejected'])==12 and m['overlaidRows']==654
w=read('weight');verify(w)
assert w['cases']==read('../continuity/weight-after')['cases']and len(w['cases'])==17
assert sum(x!=y for x,y in zip(w['cases'],read('../continuity/weight-before')['cases']))==7
f=read('fresh')
assert f['tianshuSHA256']==H(src/'public/nova/tianshu.html')and f['cases']==read('../head-1973/fresh')['cases']
assert f['controls']==4 and f['reads']==15 and f['writes']==f['externalMessages']==0
for n in ['owner','late-list','recovery']:
 x=read(n);verify(x)
 assert x['done'] and x['setup']==x['revocations']==1 and x['unlocks']==2 and x['heldHTTP']==200
 assert x['revoked']==dict(http=200,ok=True,one=True) and x['delayedReleased']and x['cancelledNoWrite']
 assert x['beforeReload']==dict(absent=True,login=n=='owner',privateDOM=False)
 assert x['returnedToLogin']==(n=='owner') and x['bannerAfter']
 assert x['afterReload']==dict(absent=True,privateDOM=False)
 assert x['adminAfterReload']['active']and x['adminAfterReload']['deviceCount']==1 and x['adminAfterReload']['dualPaper']
 assert not any(x[k]for k in ['deniedWrites','externalBlocked','privateProbeRequests','forgotRequests','accountsWritten'])
 assert [(a['width'],a['pageErrors'])for a in x['sessions']]==[(1440,0),(1440,0),(390,1)]
 error,=x['sessions'][-1]['errors'];assert error['kind']=='TypeError'and error['line']=='8481'
 if n!='owner':
  assert error['lines']==['8481','8486','8539']and x['listStatus']==200 and x['listReleased']
 if n=='recovery':
  assert x['followup']==dict(ms=1652,visible=True,absent=True,privateNodes=0)
changed=patched('window-owner','summary-rows')
a=read('summary');b=read('summary-after');verify(a);verify(b,changed)
assert [k for k in a if a[k]!=b[k]]==['sources','controls']
assert len(a['views'])==6 and len({v['summaryHash']for v in a['views']})==1 and all(v['strictFills']==261 for v in a['views'])
for name,r in a['arms'].items():
 original=q['sameAsPriorCostProof'][name]
 assert r['days']==109 and r['verifiedFills']==r['closed']*2+r['unsettled']==original['tally']['fills']
 assert r['fees']==original['feesAll']and r['realized']==original['net']
 if name.endswith('.candidate'):
  http=read('../settlement/'+name.split('.')[0]+'-http')['result']
  assert cents(r['endCashBeforeDistributions'])+cents(http['assumedGrossCredits'])-http['feeDeltaCents']==cents(http['cash'])
assert a['windows']['counts']=={'corporate-action-unknown':614,'insufficient-real-sessions':46,'no-next-session':5}
assert sum(x['notDue']for x in a['windows']['windowStats'].values())==51
assert sum(x['raw']for x in a['windows']['windowStats'].values())==614
assert all(x['observed']==0 for x in a['windows']['windowStats'].values())
assert {r['label']for r in a['controls']if not r['withheld']}=={'lostSaleBalancedCount','lostPhysicalFill','missingWindow'}
assert len(b['controls'])==len(a['controls'])==12 and all(r['withheld']and not r['legacySubstituted']for r in b['controls'])
x=read('boundaries');y=read('boundaries-after')
assert x['module']==H(src/loop)and y['module']==changed
assert x['input']==y['input']==q['input']==a['input']
assert x['leg']==y['leg']==dict(code='688981',buy='2026-07-20',next='2026-07-21',sale='2026-07-23',shares=600)
first={r['tag']:r for r in x['cases']};last={r['tag']:r for r in y['cases']}
assert len(first)==9 and len(last)==4 and first['archived']==last['archived']and first['late-window']==last['late-window']
for key in ('suspended','zero-volume','low-volume'):
 s=first[key];assert s['sold']>'2026-07-23'and s['deferred']
 if key!='low-volume':assert not s['originalSaleValued']and not s['drawdownAvailable']
assert not first['halted-entry']['purchased']and first['exact-volume']['sold']=='2026-07-23'
assert first['archived']['firstRaw']==first['duplicate-window']['firstRaw']==10.344828
assert first['foreign-window']['firstRaw']==802.068966
for key in ('foreign-window','duplicate-window','late-window'):
 assert not first[key]['nextValued']
 assert last[key]['first']==last[key]['third']=='unavailable-archive-window'and last[key]['firstRaw']==last[key]['thirdRaw']==None
print('aa526144: 4 ledgers x 109 days, 6 owner routes, 665 windows, 12 summary controls, 9/4 archive cases, 3 owner revocations and 17 concentration controls verified')
