"""Retrospective paired-window sensitivity. Same names over all dates/scenarios, plus blocked-exit marks on original capital."""
from pathlib import Path
from decimal import Decimal as D,ROUND_HALF_UP,ROUND_CEILING,ROUND_FLOOR
from collections import Counter
import json,csv,hashlib,os,statistics as st
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;P=Path(os.environ['FAYO_PRIVATE'])/'relay'
get=lambda f:json.loads(f.read_bytes());sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
assert sha(O/'cost.csv')==get(O/'cost.json')['rowsSha256']and sha(P/'bars.json')==get(O/'inputs.json')['privateBars']
data=list(csv.DictReader((O/'cost.csv').open()));q=get(P/'bars.json')
book=list(csv.DictReader((O/'cohort.csv').open()))[:50]
members={r['code']:r for r in book};stable={r['code']for r in data}-{r['code']for r in data if not r['netBP']}
capital=D('100000.00');cash=lambda v:v.quantize(D('.01'),rounding=ROUND_HALF_UP)
fees=lambda value,side:max(D('5'),cash(value*D('.0008')))+cash(value*D('.00001'))+(cash(value*D('.0005'))if side=='exit'else D(0))
def valued(r):
 c=r['code'];one=q[c]['2026-12-21'];last=q[c]['2026-12-23'if r['h']=='3'else '2026-12-25'];bps=D(r['slipEachBp'])/10000
 if r['status']in['entryUpper','entrySlippageBeyondLimit','noLot']:return 0.,'cash'
 px=(one['o']*(1+bps)/100).quantize(D('.01'),rounding=ROUND_CEILING)
 k=int(capital//px//100)*100
 while k and k*px+fees(k*px,'entry')>capital:k-=100
 assert k>0
 spent=k*px+fees(k*px,'entry')
 if r['status']in['exitLower','exitSlippageBeyondLimit']:
  return float((k*D(last['c'])/100-spent)*10000/capital),'unsold-mark'
 price=(last['c']*(1-bps)/100).quantize(D('.01'),rounding=ROUND_FLOOR)
 net=(price*k-fees(price*k,'exit')-spent)*10000/capital
 assert net==D(r['netBP'])
 return float(net),'hypothetical-sale'
report=dict(pin=get(O/'inputs.json')['pin'],whole=sha(O/'cost.csv'),intersection=sorted(stable),rows=[],caveat='Additional sensitivity on already-seen outcomes. Stable intersection excludes any non-fill in all eight scenarios, conditioning on future availability. All-name mark-to-close keeps rejected entries in cash and unfilled sales held at the historical close without a sell fee. No queue, actual order, change in weights or cash transfer. Price impact, later unwinds and corporate actions remain uncertified.')
for h in ['3','5']:
 for bp in ['0','5','25','50']:
  part=[r for r in data if r['h']==h and r['slipEachBp']==bp];assert len(part)==50
  marked={r['code']:valued(r)for r in part}
  for name,res in [('stable',{c:m for c,m in marked.items()if c in stable}),('all',marked)]:
   arms={};effects={}
   for group in ['both','first','relay']:
    arms[group]={}
    for role in ['ranked','excluded']:
     stocks=[c for c in res if members[c]['status']==role and (group=='both'or members[c]['lane']==group)]
     vals=[res[c][0]for c in stocks]
     arms[group][role]=dict(n=len(stocks),meanBP=round(st.fmean(vals),6),components=dict(Counter(res[c][1]for c in stocks)))
    effects[group]=round(arms[group]['ranked']['meanBP']-arms[group]['excluded']['meanBP'],6)
   if name=='all':assert arms['both']['ranked']['n']==9 and arms['both']['excluded']['n']==41
   report['rows'].append(dict(h=int(h),slippageEachBp=int(bp),scope=name,arms=arms,differenceBP=effects))
   if bp=='5':print(h,name,arms['both'],effects)
(O/'balanced.json').write_text(json.dumps(report,indent=2)+'\n')
