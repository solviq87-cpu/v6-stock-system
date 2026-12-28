"""Offline, read-only cross-check of original receipts. Counts stay within each archive."""
import json,hashlib
from pathlib import Path
from collections import Counter
from decimal import Decimal,ROUND_HALF_UP
root=Path('docs/validation')
here=Path(__file__).resolve().parent
out={'mode':'archived-receipts-only','references':{},'findings':{}}
def read(p):
 b=p.read_bytes()
 out['references'][p.name]=hashlib.sha256(b).hexdigest()
 return json.loads(b)
def get(s):return read(root/('fayo-1149-'+s+'.json'))
def emit(k,**arg):out['findings'][k]=arg
z=get('family203')
assert not z['live'] and not z['pushCalls']
assert z['paths'][0]['evidence']==z['paths'][1]['evidence']
r=z['retained']
for x in r:
 a,b=x['rules']
 assert set([a['id'],b['id']])=={'radar/limit-observation','native/涨停'}
 assert all(a[k]==b[k] for k in ('source','version','quoteAt','price'))
 assert a['quoteAt']<=x['recordedAt']<=z['cutoff']
assert len({x['digest'] for x in r})==len(r)
emit('R16',symbols=len({x['code'] for x in r}),revisions=len(r),originalsOnBothViews=len(z['paths'][0]['evidence']),families=1,independentResonance=False)
z=get('transition221')
assert not z['live'] and not z['limitPathVerified'] and not z['pushCalls']
assert z['paths'][0]['shown']==z['paths'][1]['shown']
assert all(x['elapsedMs']>0 for x in z['transitions'])
emit('R23',files=z['files'],symbols=z['symbols'],transitions=len(z['transitions']),transitionStocks=len({x['code'] for x in z['transitions']}),limitPath=z['limitPathVerified'])
z=get('focus-route');w=get('focus-order')['windows'][-1]['providers']
assert all(x['trace']['reason']=='insufficient-history' and x['trace']['samePublicSample'] for x in z['rows'])
for p in ['eastmoney','tencent']:
 x=w[p]
 assert sum(x[k] for k in ['inWindow','notDispatched','unavailable','noRow','staleAtReceipt','expiredWaiting'])==x['requested']
emit('MD06',insufficientHistory=len(z['rows']),focusOnly=True,finalWindow=w)
z=get('focus-comparison')
a={x['provider']:x for x in z['sources']}
for k in ('quoteAt','observedPrice'):assert a['sina'][k]==a['tencent'][k]
assert a['eastmoney']['failureKind']=='redirect-refused' and a['eastmoney']['httpStatus']==302
assert not(z['canTrade'] or z['certifiedLive'] or z['canNotify'])
emit('MD08',sample=z['code'],status=z['status'],ageAtReceiptMs={k:v['receivedAt']-v['quoteAt'] for k,v in a.items() if v['quoteAt']},price=a['sina']['observedPrice'],independenceCertified=False)
h=get('history242');z=get('amount243')
a,b,d=(z[k]['counts'] for k in ['before','after','decimal'])
assert len(set(h['missingCodes']))==h['remaining']==b['missingHistory']
assert a['evaluated']+a['invalidHistory']==b['evaluated']==h['requested']-h['remaining']
assert b['invalidHistory']==0 and a['matched']==b['matched']==d['matched']
emit('MD18',roster=b['roster'],requested=h['requested'],before=a['evaluated'],after=b['evaluated'],missing=h['remaining'],short=h['shortListings'],sameNight=d['evaluated'],matched=d['matched'])
for x in [z['decimal'],get('decimal209')]:
 assert all(sum(r.values())==x['counts']['evaluated'] for r in x['rules'].values())
 assert not x['publishedMembershipMismatches'] and not x['live']
emit('STR01 EV04',sixConditions=z['decimal']['rules'],earlierCounts=get('decimal209')['counts'],publicationMismatch=len(z['decimal']['publishedMembershipMismatches']),rankChecks=[x['compared'] for x in z['decimal']['rankChecks']],allStrategies=False)
z=get('bse-turnover')
r=z['independent']['differences']
assert len(r)==z['bse']['different']==z['bse']['observed']-z['bse']['consistent']
for x in r:
 recomputed=(Decimal(x['lots'])*10000/Decimal(x['floatShares'])).quantize(Decimal('.01'),rounding=ROUND_HALF_UP)
 assert recomputed==Decimal(x['calculated'])!=Decimal(x['reported'])
w=get('turnover222');c=Counter()
for x in w['samples']:
 for v in x['stats'].values():
  c.update({k:len(n) if isinstance(n,list) else n for k,n in v.items()})
assert not w['decisionUsable'] and not w['verifiedLive']
emit('MD23',bseObserved=z['bse']['observed'],disputesRecalculated=len(r),afternoon=len(w['samples']),computable=c['consistent']+c['different'],counts=dict(c))
z=get('match249')
assert not z['allStrategies'] and z['historicalOnly'] and z['sameContent']
assert z['staleWrite']=='superseded' and z['acrossDay']==z['afterRestart']=='snapshot-changed'
emit('SYS42',matched=sum(r['matched'] for r in z['batches']),pages=sum(r['pages'] for r in z['batches']),days=[r['day'] for r in z['batches']],oldCursors=[z['acrossDay'],z['afterRestart']],allStrategies=z['allStrategies'])
z=get('strategy-scope')['windows']
for k in ['inSample','outOfSample']:
 r=z[k]
 assert r['resonance']['opportunities']==r['resonance']['unknownDecisions']
 assert not r['resonance']['comparable'] and all(not x['signals'] and not x['matured'] for x in r['strata'])
 emit('STR04 STR05 '+k,strata=r['strata'],unknown=r['resonance']['unknownDecisions'],comparable=r['resonance']['comparable'])
z=get('chart-marks');u=get('chart-retry');v=z['views'][0]['cases']
assert z['snapshot']==u['snapshot'] and z['views'][1]['cases']==v
assert all(x['wrongChartRejected'] and x['lateSearchIgnored'] for x in u['results'])
assert all(x['low']>0 and x['high']>=x['low'] and x['amp']>=0 for r in v for x in r['checked'])
emit('EV06',charts=len(v),barCount=sum(r['bars'] for r in v),intervals=sum(len(r['checked']) for r in v),views=[x['width'] for x in z['views']],archivedRoles=[x['role'] for x in z['views']])
z=get('move257')
assert z['syntheticOnly'] and z['notifications']==0
emit('EV11',syntheticOnly=True,tests=z['tests'],original3006=False)
z=get('signal235');v=get('mix208')['inputs'];r=get('rule224')['publication']
assert z['originalsEqual'] and v['signals']==z['total'] and v['day']==z['day']
assert all(sum(q[k] for q in z['totals'])==z['total'] for k in ['added','reused'])
assert r['candidates']==r['withoutInputs']+r['evaluated'] and r['undecided']==r['evaluated'] and r['reported']==0
emit('SYS06',radarRecords=z['total'],radarSymbols=v['codes'],sameOriginals=z['originalsEqual'],rule14={k:r[k] for k in ('candidates','withoutInputs','evaluated','undecided','reported')})
z=get('retention223')
assert not z['removedComparisons'] and all(not x['missing'] for x in z['modules'])
emit('SYS50',historical=z['current'],paths=z['paths'],modules=len(z['modules']),originalExports=sum(x['original'] for x in z['modules']),presentAtCheck=sum(Path(x['file']).is_file() for x in z['modules']),oldRoutes=z['oldRoutes'],thenRoutes=z['currentRoutes'])
z=read(here/'trials.json')
m=read(root/'fayo-1151-evidence/study/study-local.json')
assert z['archive']==m['archive'] and z['engine']==m['versions']['taskbook-real-verification-runtime.cjs']
assert all(not x['bad'] and x['missing']==z['unsupportedMeanShift'] for x in m['views'].values())
assert all(z['replay'][k] for k in ['budgetPreserved','chainPreserved','dataPreserved'])
assert all(not r['promoted'] for r in z['records'])
emit('STR10 STR13',days=z['days'],inspected=len(z['checked']),ledger=z['entries'],changedWeights=False,shadowWarnings=z['warnings'],firstKnownProjection=m['views'],prospective=False)
print(json.dumps(out,indent=2,ensure_ascii=False))
