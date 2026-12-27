"""Verify the preserved receipts. Add the earlier checkout to rerun the independent local audits sequentially."""
from pathlib import Path
from decimal import Decimal as D
import sys,os,tempfile,subprocess,hashlib,json,re
assert __debug__
folder=Path(__file__).resolve().parent;root=Path(sys.argv[1]).resolve()
env={'PATH':os.environ['PATH'],'GIT_NO_LAZY_FETCH':'1','GIT_OPTIONAL_LOCKS':'0','TZ':'UTC'}
def git(*args):return subprocess.check_output(['git','-C',root,*args],env=env)
def j(f):return json.loads((folder/f).read_bytes())
a=j('stress.json');b=j('readout.json');old=j('../head-aa52/summary.json');details=j('../settlement/costs.json')
H=lambda b:hashlib.sha256(b).hexdigest()
f=lambda x:D(str(x))
sha='54040488e65584a4ce80c9a1e77ad3088028864d';prior='aa526144453b477752f72deb06c00f3418e3e3d7'
assert a['sha']==b['sha']==git('rev-parse','HEAD').decode().strip()==sha
assert a['previous']==old['sha']==prior
inputs=a['sources']|b['archives']
for p,h in inputs.items():assert H((root/p).read_bytes())==h
assert not git('diff','--name-only',sha,'--',*inputs)
path='V6_BO/src/core/wb129-research-evidence.cjs'
assert H(git('show',prior+':'+path))==a['previousModule']
assert git('diff','--name-only',prior,sha,'--',*inputs).decode().splitlines()==[path]
assert len(a['arms'])==4
assert [sum(p[k]for p in a['arms'].values())for k in ['fills','closed','open','days']]==[950,468,14,436]
for name,p in a['arms'].items():
 mode,arm=name.split('.');r=old['arms'][name];e=details[mode][arm]
 assert p['ledgerDigests']==dict(fills=e['digestOriginalFills'],closed=e['digestClosed'],daily=r['hashDaily'])
 assert p['fills']==2*p['closed']+p['open']==r['verifiedFills']
 zero=p['runs'][0];assert [t['multiple']for t in p['runs']]==[1,2,4]
 assert zero['finalEquity']==r['finalEquity']and zero['maxDrawdownPct']==r['drawdown']and zero['netPnl']==r['realized']
 for t in p['runs']:
  assert f(t['feeSum'])==f(t['closedFees'])+f(t['openFees'])==f(t['commission'])+f(t['sellTax'])
  assert f(t['feeDelta'])==f(t['realizedFeeDelta'])+f(t['openFeeDelta'])==f(t['feeSum'])-f(zero['feeSum'])
  assert f(t['netPnl'])==f(t['priorNet'])+f(t['openFeeDelta'])==f(zero['netPnl'])-f(t['realizedFeeDelta'])
  assert f(t['finalEquity'])==f(zero['finalEquity'])-f(t['feeDelta'])==10**6+f(t['netPnl'])+f(t['grossUnrealizedAtEnd'])-f(t['openFees'])
  assert t['cashFloor']>=0 and not t['unpriced']and t['priorFinal']==t['finalEquity']and t['priorMaxDrawdownPct']==t['maxDrawdownPct']
  assert all(re.fullmatch('[a-f0-9]{64}',t[k])for k in ['feeAudit','pairedAudit','dailyAudit'])
assert sum(r['nullCases']for r in a['curveControls'])==436
assert sum(r['allSeriesCells']for r in a['curveControls'])==142572
assert all(r['emptyCurve']and r['otherInvalidVariants']==4 for r in a['curveControls'])
assert len(a['pairControls'])==11 and all(r['realizedUnknown']==3 for r in a['pairControls'])
x,y=a['sourceControls']
assert (x['code'],x['day'],x['moved'])==('688981','2026-07-23','2026-07-27')
assert y['code']=='000858'and y['day']=='2026-12-25'
for row in [x,y]:
 for t in row['runs']:
  assert t['unpriced']==[row['day']]and t['maxDrawdownPct']is None and t['priorMaxDrawdownPct']>=100
  assert (t['finalEquity']is None)==(row is y)
assert all(v[k]==expected for v in [b]for k,expected in [('fixedPerformanceCertified',False),('canTrade',False),('canApprove',False),('formallyPromoted',0)])
for label,ref in [('cost','legacy.candidate'),('businessFixedCost','fixed.candidate')]:
 view=b[label];assert view['arm']==ref and view['paidFeeBps']==8 and view['sellerTaxBps']==5
 for i,t in enumerate(view['stressed']):
  assert t['wholeCurveMatches']and t['days']==109
  assert all(v==a['arms'][ref]['runs'][i][k]for k,v in t.items()if k not in ('days','wholeCurveMatches'))
assert b['riskRefersTo']=='legacy.candidate'and b['originalRiskStressDD']==[10.4884,12.5781,16.8387]
assert [x['maxDrawdownPct']for x in b['businessFixedCost']['stressed']]==[10.4427,12.467,16.594]
if len(sys.argv)>2:
 previous=Path(sys.argv[2]).resolve()
 with tempfile.TemporaryDirectory(prefix='stress-compare-')as t:
  e=env|{'HOME':t,'TMPDIR':t,'AUDIT_SHA':sha}
  for before,cmd in [(a,[sys.executable,'-B',folder/'stress.py',root,previous]),(b,['node','--require',folder.parent/'head-522f/offline.cjs',folder/'readout.cjs',root])]:
   after=json.loads(subprocess.check_output(cmd,cwd=t,env=e))
   assert before.pop('node').startswith('v22.')and after.pop('node').startswith('v22.')and before==after
print('OK, 950 simulated fills, 468 closed pairs, 14 open buys, 1,308 daily marks, 436 missing-mark probes, 11 pairing or realized-value controls, 2 altered candles, 2 cost outputs')
