"""Checks archived failures, recoveries and current probe output without contacting the product."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
from sys import argv
import json
root=Path(argv[1]);out=Path(__file__).resolve().parents[1]/'raw'/argv[2]
state=root/'docs/validation/fayo-1151-browser/review-79330c88/state'
def digest(p):return sha256(p.read_bytes()).hexdigest()
def data(p):return json.loads(p.read_bytes())
page=root/'V6_BO/public/nova/tianshu.html'
html=page.read_text()
assert 'if(!binding&&d.currentQuote===null&&!st.quoteConflict)' in html and 'price:null,pct:null,quoteAt:null,quoteSource:null,measurement:null,canTrade:false,canNotify:false' in html
report=dict(scope='Historical DOM records examined only. Single temporary operator used for both layouts. No physical device, live quote or authenticated receipt claim.',page=digest(page),prior={},latest={})
for name in ['before.json','after.json','recovery.json','delta.json']:
 report['prior'][name]=digest(state/name)
for case in data(state/'checks.json')['cases']:
 for e in case['evidence']:
  if e['path'] in report['prior']:assert report['prior'][e['path']]==e['sha256']
for name in ['before','after']:
 d=data(state/(name+'.json'));assert len(d['paths'])==2 and d['sourceDay']=='2026-12-25' and d['live']==False and d['notifications']==0
 for event in d['paths']:
  order=[s['phase'] for s in event['phases']]
  assert order==['aged','withdrawn','conflict','oneSide','restored']
  a,w,c,o,r=event['phases']
  assert all(item['status']=='stale' and item['canTrade']==item['canNotify']==False and item['price']==9.76 for item in a['receipts'].values())
  assert all(item['price']==None for item in w['receipts'].values())
  if name=='before':
   assert w['dom']['stockPrice']=='9.76'
   continue
  assert w['dom']['stockPrice']==w['dom']['stockPct']=='未知' and not w['dom']['stockVolume']
  assert all(c['receipts'][k]['review']=='conflict' for k in ['analysis','chart'])
  assert all(x['dom']['stockPrice']==x['dom']['stockPct']=='—' and not x['dom']['stockVolume'] and '冲突' in x['dom']['stockQuoteConflict'] for x in [c,o])
  assert r['dom']['stockPrice']=='9.75' and r['dom']['stockPct']=='+0.52%' and '15200700' in r['dom']['stockVolume']
  assert r['receipts']['analysis']['quoteAt']>a['receipts']['analysis']['quoteAt']
report['historicalPhases']=order;report['historicalScreens']=len(d['paths'])
r=data(state/'recovery.json')
x=r['each'];assert all(row[3:5]==['missing','missing'] for row in x)
assert len({tuple(row[:3]) for row in x})==len(x)==r['affectedFields']==205
assert r['restored']==Counter(row[5] for row in x)
assert len({row[0] for row in x})==r['cardsWithAffectedFields']==18
assert r['notifications']==r['writes']==0
assert not any(m['delta'] for m in data(state/'delta.json')['modes'])
report['matrix']={k:r[k] for k in ('pathCount','affectedFields','cardsWithAffectedFields','restored','notifications','writes')}
report['matrix']['distinctPathsWithFields']=len({row[1] for row in x})
for width in [390,1440]:
 p=out/('operator%d.json'%width);raw=data(p);assert raw['pageSHA']==digest(page) and raw['sha'].startswith(argv[2])
 d=raw['roles']['edit'];assert not d['requestsPrevented'] and not d['clientErrors']
 e=d['errors'];assert len(e)==8 and len(d['directory'])==40
 assert all(not v['echo'] and v['status']=='error' and v['digest']==int(k in ('offline','503')) for k,v in e.items())
 assert d['read']['C03']['unknown'] and d['withoutStock']=='CONTEXT_MISSING' and d['identityRetained']
 report['latest'][width]=dict(hash=digest(p),failures=list(e),fallback=[k for k,v in e.items() if v['digest']],catalog=len(d['directory']))
print(json.dumps(report,indent=2))
