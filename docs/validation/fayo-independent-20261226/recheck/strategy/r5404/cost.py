"""Per-security sensitivity conditional on observed prices only. No order, fill or account."""
from decimal import Decimal as D,ROUND_CEILING,ROUND_FLOOR,ROUND_HALF_UP
from pathlib import Path
from collections import Counter
import csv,json,hashlib,os,statistics as st
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent
P=Path(os.environ['FAYO_PRIVATE'])/'relay'
read=lambda f:json.loads(f.read_bytes());H=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
base=read(O/'cohort.json');assert H(O/'cohort.csv')==base['details']and H(P/'bars.json')==read(O/'inputs.json')['privateBars']
rows=list(csv.DictReader((O/'cohort.csv').open()))[:50];assert len(rows)==50 and [r['code']for r in rows]==read(O/'plan.json')['selection']
q=read(P/'bars.json');start='2026-12-21'
rounding=lambda v:int(v.quantize(D('1'),rounding=ROUND_HALF_UP))
def fee(cents,buy):
 return max(500,rounding(cents*D('.0008')))+rounding(cents*D('.00001'))+(0 if buy else rounding(cents*D('.0005')))
def bands(c,ref):
 bp=20 if c.startswith(('30','68'))else 10
 return (ref*(100+bp)+50)//100,(ref*(100-bp)+50)//100
def evaluate(c,b,end,t):
 i=q[c][start];o=q[c][end]
 if i['o']==bands(c,i['p'])[0]:return 'entryUpper',None,None
 if o['c']==bands(c,o['p'])[1]:return 'exitLower',None,None
 # No hypothetical slippage may move the price beyond the applicable limit.
 px=int((D(i['o'])*(10000+b)/10000).to_integral_value(rounding=ROUND_CEILING))
 sell=int((D(o['c'])*(10000-b)/10000).to_integral_value(rounding=ROUND_FLOOR))
 if px>bands(c,i['p'])[0]:return 'entrySlippageBeyondLimit',None,None
 if sell<bands(c,o['p'])[1]:return 'exitSlippageBeyondLimit',None,None
 capital=10_000_000
 shares=100*(capital//(px*100))
 while shares>0 and px*shares+fee(px*shares,True)>capital:shares-=100
 if not shares:return 'noLot',None,None
 gross=sell*shares-px*shares
 charges=fee(px*shares,True)+fee(sell*shares,False)
 profit=gross-charges
 assert (px*(shares+100)+fee(px*(shares+100),True))>capital
 return 'scenarioAfterRiskChange'if c=='603360'else 'scenario',profit/1000,charges/1000
results=[]
for r in rows:
 for h,d in [(3,'2026-12-23'),(5,'2026-12-25')]:
  for b in [0,5,25,50]:
   k,v,c=evaluate(r['code'],b,d,h);results.append(dict(code=r['code'],lane=r['lane'],arm=r['status'],reason=r['rejectionBasis'],h=h,slipEachBp=b,status=k,netBP=v,feeBP=c))
assert len(results)==400
def mean(v):return round(st.fmean(v),6)if v else None
def stats(rs):
 v=[r['netBP']for r in rs if r['netBP']!=None]
 return dict(claimed=len(rs),status=dict(Counter(r['status']for r in rs)),n=len(v),positive=sum(x>0 for x in v),zero=v.count(0),negative=sum(x<0 for x in v),mean=mean(v),median=st.median(v)if v else None,fees=mean([r['feeBP']for r in rs if r['feeBP']!=None]))
out=dict(pin=base['pin'],inputs=H(O/'cohort.csv'),scope='Nominal CNY 100,000 for each security separately. Charge both legs and add no interest on residual cash. Slippage rounded away from trader to cents. Upper-open or lower-close and beyond-band prices unfilled. A subsequent ST designation is tagged, not removed before the decision. No validated intraday queue, fill, auction allocation, split adjustment or realized P&L.',fees=dict(commissionEachBp=8,floorCNY=5,transferEachBp=.1,stampSellBp=5,rounding='each fee to nearest cent half up',lot=100),analysis=[])
for h in [3,5]:
 for b in [0,5,25,50]:
  sub=[r for r in results if r['h']==h and r['slipEachBp']==b]
  m={'all':sub}
  for a in ['ranked','excluded']:
   m[a]=[r for r in sub if r['arm']==a]
   for lane in ['first','relay']:m[lane+'-'+a]=[r for r in m[a]if r['lane']==lane]
  for k in ['score','weak-mainline']:m[k]=[r for r in sub if r['reason']==k]
  z={k:stats(v)for k,v in m.items()}
  assert z['ranked']['n']+z['excluded']['n']==z['all']['n']
  diffs={l:z[l+'ranked']['mean']-z[l+'excluded']['mean']for l in ['','first-','relay-']}
  out['analysis'].append(dict(h=h,slippageEachBp=b,groups=z,acceptedLessExcludedBP={k or 'all':round(v,6)for k,v in diffs.items()}))
  print(h,b,[(s,z[s]['n'],z[s]['mean'])for s in ['all','ranked','excluded']],out['analysis'][-1]['acceptedLessExcludedBP'],z['all']['status'])
csvf=O/'cost.csv'
with csvf.open('w')as f:
 w=csv.DictWriter(f,fieldnames=list(results[0]),lineterminator='\n');w.writeheader();w.writerows(results)
out['rowsSha256']=H(csvf)
(O/'cost.json').write_text(json.dumps(out,indent=2)+'\n')
