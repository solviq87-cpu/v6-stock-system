"""Read-only verification. Optionally repeat the four pure paper computations on the verified candidate."""
import sys,hashlib,json,subprocess,re,tempfile,os
from pathlib import Path
assert __debug__
D=Path(__file__).resolve().parent
root=Path(sys.argv[1]).resolve()
acts=Path(sys.argv[2]).resolve()if len(sys.argv)>2 else D.parent.parent/'strategy/ex-issuer.json'
H=lambda b:hashlib.sha256(b).hexdigest()
def git(*args):return subprocess.check_output(['git','-C',root,*args])
base='40186199c07e7bcc1f327a894e38e01da410d8e5'
prior='649386b78cd12f41f0698da6368d01a2973d6f23'
head='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
assert git('rev-parse','HEAD').decode().strip()==head
assert git('rev-parse','HEAD^').decode().strip()==prior
src=root/'V6_BO'
wb='docs/validation/fayo-wb122-real-market-input-20261225.json'
raw=(root/wb).read_bytes()
A=json.loads(acts.read_bytes())
assert len(A['notices'])==A['coverage']==11 and A['pin']==prior
assert A['wbSha256']==H(raw) and git('show',prior+':'+wb)==raw
for n in ['src/core/paper-application-service.js','src/core/corporate-settlements.js','src/core/paper-order-lifecycle.js','src/core/trading-fees.js','public/nova/account-readout.mjs']:
 assert not git('diff',base,head,'--','V6_BO/'+n)
def read(n):
 b=(D/(n+'.json')).read_bytes()
 assert not re.search(rb'https?://|/workspace/|github_pat_|^(?:authorization|cookie)\b',b,re.I|re.M)
 return json.loads(b)
def verify(j,sha=head,patch=None):
 assert j.get('sha',head)==sha and j.get('node','v22.23.4')=='v22.23.4'
 if 'input'in j:assert j['input']==H(raw)and j['issuer']==H(acts.read_bytes())
 for name,h in j.get('sourceFiles',{}).items():
  if patch and name in patch:assert h==patch[name];continue
  b=git('show',sha+':V6_BO/'+name)
  if sha==head:assert b==(src/name).read_bytes()
  assert H(b)==h,name
def cents(n):return round(n*100)
def checkPatch(inputs):
 with tempfile.TemporaryDirectory()as t:
  result={}
  for name,diff in inputs:
   p=Path(t)/'V6_BO'/name;p.parent.mkdir(parents=True,exist_ok=True)
   p.write_bytes((src/name).read_bytes())
   subprocess.run(['patch','-s','--batch','--fuzz=0','-p1','-i',str(diff)],cwd=t,check=True)
   if name==loop:
    original=(src/name).read_bytes()
    assert original[original.index(b'  const candidate = run(true, true)'):] == p.read_bytes()[p.read_bytes().index(b'  const candidate = run(true, true)'):]
    assert p.read_bytes().count(b'for (const r of postCloseSZSE)')==1
   result[name]=H(p.read_bytes())
  return result
service='src/core/paper-application-service.js'
loop='src/core/total-taskbook-closure-runtime.cjs'
patch=checkPatch([(service,D.parent/'patches/manual-fill.patch'),(loop,D/'limit-reference-1973.patch')])
m0,m1=read('manual-before'),read('manual-after')
verify(m0);verify(m1,patch=patch)
allowed={'expiry-minus-now-1','manual-age-179999','manual-age-180000','09:30:00','11:29:59.999','13:00:00','14:56:59.999'}
refused={'suspended','halt-unknown','untradable','conflict','manual-age-180001'}
for m in (m0,m1):
 assert m['completed']and len(m['cases'])==len({r['label']for r in m['cases']})==23
 for r in m['cases']:
  if r['accepted']:assert r['submitted']and r['status']==200 and r['shares']==100 and r['duplicateStable']
  else:assert r['status']==400 and r['unchanged']
assert {r['label']for r in m0['cases']if not r['accepted']}==refused
assert {r['label']for r in m1['cases']if r['accepted']}==allowed
for a,b in zip(m0['cases'],m1['cases']):
 assert a['label']==b['label']
 assert (a==b)==(a['label']in allowed|refused)
q=read('limit-control');verify(q)
assert q['moduleSHA256']==patch[loop]
assert (q['verifiedInputReceipts'],q['overlaidRows'],len(q['negativeRejected']))==(23,654,12)
assert (src/loop).read_text().count('function limitFor(')==1
k=read('costs');verify(k)
for mode,arm,fills,closed,wins,net,early in [('legacy','candidate',267,132,60,-60866.76,4),('legacy','baseline',213,105,43,-74981.03,2),('fixed','candidate',261,128,59,-56939.45,0),('fixed','baseline',209,103,42,-76364.84,0)]:
 verify(k[mode]['source'])
 d=k[mode][arm];g=d['tally'];a=q['arms'][mode+'.'+arm];l=a['withReferences'];r=a['proxy']
 assert d['closed']==g['T1']==closed and g['shorterThanThree']==early and d['wins']==wins
 assert d['openBuys']==fills-2*closed and all(g[x]==fills for x in ('fills','matchedOpen','observedDayVolumeBound','insideReferenceBand','wholeLots'))
 assert cents(d['net'])==cents(net)==cents(d['gross'])-cents(d['fees'])
 assert d['net']==a['realizedPnl']and a['proxyVsReferenceSameExceptDiagnostics']
 assert a['closedTrades']==closed and a['early']==early and a['feeTotal']==d['feesAll']
 assert l['postCloseOnly']and not l['verifiedAtOpen']and not l['eligibilityConfirmed']
 assert l['szseChecks']+l['previousCloseProxyChecks']==r['previousCloseProxyChecks']
 assert [(z['code'],z['day'],z['pre'],z['upper'],z['lower'])for z in l['corrected']]==([('002594','2026-07-31',9584,10542,8626),('300750','2026-08-10',38667,46400,30934)]if arm=='candidate'else [])
 cash=0
 for x in d['linkedCredits']:
  n,=[n for n in A['notices']if n['filing']==x['notice']and n['symbol']==x['symbol']and n['record']==x['record']and n['ex']==x['ex']]
  assert cents(x['beforeTax'])==cents(x['held']*float(n['cashEntitledPerShare']))
  cash+=cents(x['beforeTax'])
 assert cash==cents(d['hypotheticalCreditBeforeTax'])==(328400 if arm=='candidate'else 234000)
 assert cents(d['withGrossCredit'])==cents(d['net'])+cash
 assert [r['shift']for r in d['slippage']]==['none','one-tick','5bp','10bp','20bp']
 for i,v in enumerate(d['slippage']):
  assert cents(v['net'])==cents(d['gross'])-cents(v['adverseNotionalChange'])-cents(v['recomputedFees'])
  assert v['wins']+v['flat']+v['losses']==closed
  if i>0:assert d['slippage'][i-1]['net']>v['net'] and v['outOfBandOrDailyRangeLegs']>0
 if arm!='candidate':continue
 j=read(mode+'-http');verify(j,prior if mode=='legacy'else head)
 x=j['result'];assert j['phase']=='done'and j['starts']==2 and j['posts']==2*fills+38 and j['gets']==0
 assert j['filled']==x['actualFills']==fills and x['coldReadSame']and x['quantityFlowVerified']and not x['external']
 assert x['closed']==closed and x['originalNet']==net and x['originalFeesAllFills']==d['feesAll']
 assert x['reconciliation']=='consistent'and x['assumedGrossCredits']==3284
 dr=d['identicalRatesRounding']
 assert len(j['discrepancies'])==dr['changed']and all(r['side']=='sell'and abs(r['differenceCents'])==1 for r in j['discrepancies'])
 assert sum(r['differenceCents']for r in j['discrepancies'])==dr['netServiceFeeDeltaCents']==x['feeDeltaCents']==cents(net)-cents(x['unadjustedRealizedPnl'])==cents(x['feesAllFills'])-cents(d['feesAll'])
 assert [c['amount']for c in j['settlements']]==[358,420,840,1666]
 assert all(cents(c['before'])+cents(c['amount'])==cents(c['after'])and c['readbackMatches']and not c['verifiedExternal'] for c in j['settlements'])
 assert len(j['controls'])==23 and all(z['unchanged'] for z in j['controls'])
 assert {z['label']for z in j['controls']if z['status']==200}=={'same-fill','exact-repeat-002594-1','exact-repeat-601899-1','exact-repeat-601899-2','exact-repeat-601318-1','oldest-original-after-restart'}
 assert sum(z['status']==400 for z in j['controls'])==17
y=read('authority');verify(y)
assert y['phase']=='done'and y['starts']==2 and y['gets']==12 and y['cashScenario']==2340 and not(y['otherPosts']or y['external']or y['errors'])
assert [(r['width'],r['mode'],r['status'])for r in y['views']]==[(1440,'initial',200),(390,'repeat',200),(390,'conflict',400),(1440,'cold',200)]
for i,r in enumerate(y['views']):
 assert r['previewVersion']and r['cancelledWithoutSettle'] and r['detectedPrior']==r['sameBytes']==bool(i)
 assert r['revision']==5 and r['count']==1 and r['cash']==2540.22 and r['actions'].count('settle')==1
 assert r['conflictReported'] if i==2 else r['successReadback']
assert y['views'][0]['fileChangedNoWrite'] and y['buy']['cash']==200.22 and y['sell']['realizedPnl']==-5152.98
assert y['final']==dict(cash=97187.02,unchangedCount=True,externallyVerified=False,balanced=True,external=False)
if '--compute'in sys.argv:
 with tempfile.TemporaryDirectory()as t:
  env=dict(HOME=t,TZ='UTC',PATH=os.environ['PATH'],AUDIT_SHA=head)
  fresh=subprocess.check_output(['node','--require',D.parent/'head-522f/offline.cjs',D/'costs.cjs',root,acts],cwd=src,env=env)
  assert json.loads(fresh)==k
print('FN043 / STR06: 4 paper runs, 528 HTTP fills, 2 x 23 negative and repeat controls, 2 x 23 manual checks, 4 UI import checks and 654 retrospective references OK')
