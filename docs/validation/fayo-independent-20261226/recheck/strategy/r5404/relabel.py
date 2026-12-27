"""Exact within-list enumeration for an after-the-fact descriptive check. No tuning."""
from pathlib import Path
import csv,json,hashlib,math,itertools as it,bisect
from decimal import Decimal
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent
read=lambda n:json.loads((O/n).read_bytes());h=lambda n:hashlib.sha256((O/n).read_bytes()).hexdigest()
original=read('cohort.json')
rows=[r for r in csv.DictReader((O/'cohort.csv').open())if r['status']in ('ranked','excluded')]
assert len(rows)==len({r['code']for r in rows})==50 and original['details']==h('cohort.csv')
assert read('lineage.json')['gate']['matches']==50
selected=lambda r:r['status']=='ranked'
a,b=[[r for r in rows if r['lane']==k]for k in ('first','relay')];assert (len(a),len(b),sum(map(selected,a)),sum(map(selected,b)))==(40,10,5,4)
M=math.comb(40,5)*math.comb(10,4)
def evaluate(k):
 def val(r):
  if k=='sealed':return int(r['nextPriceStatus']=='sealed')
  if k=='belowOpen':return int(r['closeBelowOpen']=='1')
  if k=='highFails':return int(r['plus3CloseBelowOpen']=='1')
  return int(Decimal(r[k])*10**6) if k.endswith('Bp')else int(r[k])
 va,vb=map(lambda q:list(map(val,q)),(a,b))
 obs=sum(val(r)for r in rows if selected(r));total=sum(va)+sum(vb)
 average=5*sum(va)+16*sum(vb)
 # mean selected sum is (5/40)*sum(first) + (4/10)*sum(relay)
 distance=abs(40*obs-average)
 upper=(average+distance+39)//40;lower=(average-distance)//40
 from collections import Counter
 counts=Counter(map(sum,it.combinations(va,5)))
 second=sorted(map(sum,it.combinations(vb,4)))
 assert sum(counts.values())*len(second)==M
 below=above=far=0
 for u,n in counts.items():
  below+=n*bisect.bisect_right(second,obs-u)
  above+=n*(len(second)-bisect.bisect_left(second,obs-u))
  far+=n*(bisect.bisect_right(second,lower-u)+len(second)-bisect.bisect_left(second,upper-u)) if distance else n*len(second)
 assert below+above>M and 0<far<=M
 div=10**6 if k.endswith('Bp')else 1
 return dict(selectedMean=round(obs/9/div,6),rejectedMean=round((total-obs)/41/div,6),meanUnderFixedCounts=round(average/40/9/div,6),asLow=below,asHigh=above,same=below+above-M,twoSidedAtLeastAsFar=far,twoSidedFraction=round(far/M,9))
out=dict(pin=original['pin'],cohort=h('cohort.csv'),lineage=h('lineage.json'),combinations=M,assumption='After observing labels. Compare every 5-of-40 and 4-of-10 selection. Exchangeability within the two lists is only a hypothetical reference. No sector, exposure or common day adjustment. No causal or forward claim. Returns in basis points on 12/18 close. Binary endpoints as fractions. Absolute deviation from the composition-adjusted mean with ties included.',tests={k:evaluate(k) for k in ['gap3','gap5','sealed','belowOpen','highFails','t1Bp','t3Bp','t5Bp']})
for x in out['tests'].values():x['bonferroni8']=min(1,round(x['twoSidedAtLeastAsFar']*8/M,9))
(O/'relabel.json').write_text(json.dumps(out,indent=2)+'\n')
print(M,[(k,x['twoSidedFraction'],x['bonferroni8'])for k,x in out['tests'].items()])
