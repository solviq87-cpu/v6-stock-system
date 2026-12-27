"""Recalculate all 17 research-pattern states of that POST from integer cents, shares and CNY."""
from pathlib import Path
from collections import defaultdict,Counter
from statistics import mean
import os,sys,json,gzip
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);O=Path(sys.argv[1])
read=lambda f:json.loads(gzip.decompress((D/f).read_bytes()))
X=read('exchange.json.gz');s=read('learning.json.gz')['raw']['scan']['response']
p=defaultdict(list)
for r in X['rows']:p[r[0]].append(r)
from pattern_math import calculate
counts=Counter();ids=Counter();mismatches=[];errors=[]
for r in s['result']['items']:
 rows=p[r['symbol']];calc=calculate(rows);q=r['quality']
 assert q['historical'] and not q['simulated'] and q['source']=='imported' and q['usable']
 assert r['patternDate']=='2026-12-25' and rows[-1][1]=='2026-12-25'
 check={k['id']:k['status'] for k in r['patterns']['checks']};assert set(check)==set(calc)
 for k,v in calc.items():
  exp={None:'insufficient_data',True:'matched',False:'not_matched'}[v];det=check[k]
  counts[det]+=1
  if det=='matched':ids[k]+=1
  if exp!=det:mismatches.append({'code':r['symbol'],'id':k,'expected':exp,'native':det})
summary=dict(total=len(s['result']['items']),fromDay=X['series'][0]['date'],toDay=X['series'][-1]['date'],configHash=s['result']['strategyBinding']['configHash'],checked=sum(counts.values()),status=counts,matches=ids,mismatches=mismatches,limitUnknownReason='Uploaded daily history did not declare a fixed 10% board. No invented limit regime.')
(O/'scan-check.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n');print(summary)
