"""Inspect the original minute predicates. Outcome columns are retrospective, never decisions."""
from pathlib import Path
from datetime import datetime,timezone,timedelta
import csv,json,hashlib,statistics as st
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent
read=lambda n:json.loads((O/n).read_bytes()); digest=lambda n:hashlib.sha256((O/n).read_bytes()).hexdigest()
m=read('minutes.json');g=read('lineage.json');assert g['inputs']==m['source']==digest('inputs.json') and m['derived']==digest('minutes.csv')
rows={v['code']:v for v in csv.DictReader((O/'minutes.csv').open())if v['inNative']=='True'}
prefixes={r['code']:r for r in g['auctionRows']};assert set(prefixes)==set(rows)and len(rows)==11
for c,v in rows.items():
 assert v['quality']=='matched' and (v['trap']=='True')==prefixes[c]['native']==prefixes[c]['replayed']
 assert prefixes[c]['textEqual']
def time(x):
 return datetime.fromtimestamp(int(x)/1000,timezone(timedelta(hours=8))).strftime('%H:%M:%S.%f')[:12]
def matrix(q):
 result={}
 for end in ['0935','1000','Close']:
  ret={c:float(rows[c]['openTo'+end+'Bp']) for c in q}
  predicted=[c for c in q if q[c]]; actual=[c for c,x in ret.items()if x<0]
  result[end]=dict(hit=sorted(set(predicted)&set(actual)),false=sorted(set(predicted)-set(actual)),miss=sorted(set(actual)-set(predicted)),other=len(q)-len(set(actual)|set(predicted)),actual=len(actual))
 return dict(n=len(q),flag=sum(q.values()),outcome=result)
out=dict(pin=m['pin'],inputs={'minutes':digest('minutes.json'),'lineage':digest('lineage.json')},declared=m['archivedTotal'],missing=m['unavailable'],retained=len(rows),coverage={},byPrefix={},subsets={})
for c,t in prefixes.items():
 end=t['lastBar'];r=rows[c]
 out['coverage'][c]=dict(phase=t['phase'],bars=t['barCount'],clockAtQuote=time(r['quoteAt']),last=end,firstTrap=t['firstHit'],afterQuoteMinute=bool(end and end>t['quoteTime']),observed=time(r['observedAt']),archived=time(r['recordedAt']),archivedBeforeOpen=time(r['recordedAt'])<'09:30',observedWithin15s=int(r['observedDelayMs'])<=15000,archivedWithin15s=int(r['archiveDelayMs'])<=15000,eligible=t['canTestBothSides'])
for i in range(20,26):
 tag=f'09:{i}'
 q={k:t['flag'] for k,v in prefixes.items() for t in v['prefix'] if t['end']==tag}
 out['byPrefix'][tag]=matrix(q)
q={k:t['replayed']for k,t in prefixes.items() if t['canTestBothSides']}
out['subsets']['across0920']=matrix(q)
for label in ('archivedBeforeOpen','observedWithin15s','archivedWithin15s'):
 out['subsets'][label]=matrix({k:t for k,t in q.items()if out['coverage'][k][label]})
for phase in (1,2,3):out['subsets']['phase'+str(phase)]=matrix({k:t for k,t in q.items() if prefixes[k]['phase']==phase})
out['untestable']=sorted(set(rows)-set(q))
assert len(q)==10 and out['untestable']==['002660']
out['caveat']='Conditional associations, no parameter search. A trap is an indicative price drop, not a prediction. The outcome for this check is a strictly lower price than the opening price at each endpoint. Tick prefixes are reconstructed and were not necessarily known at that minute. The archive time and observed time refer to the top-level quote only, not a receipt for each tick. The 15 second partitions are diagnostics, not additional business conditions.'
(O/'window.json').write_text(json.dumps(out,indent=2)+'\n')
print('prefixes',[(k,v['n'],v['flag']) for k,v in out['byPrefix'].items()]);print([(k,v['n'],v['flag']) for k,v in out['subsets'].items()]);print(out['subsets']['across0920'])
