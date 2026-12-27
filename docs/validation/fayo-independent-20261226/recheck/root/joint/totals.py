"""Audit the 201-item intersection, the rejected list and a conditional probability table.
Rebuild the five binary control distributions using exact hypergeometric masses.
No CLI requests, raw quote access, parameter refit or writes.
"""
import csv,json,sys,subprocess,hashlib,math
from collections import Counter
from pathlib import Path
from fractions import Fraction as F
from decimal import Decimal as V
assert __debug__
D=Path(__file__).resolve().parents[2];repo=Path(sys.argv[1]).resolve()
def read(f):return json.loads((D/f).read_bytes())
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def rows(f):
 with f.open(encoding='utf-8-sig',newline='') as stream:return list(csv.DictReader(stream))
def index(f):
 seq=rows(D/(f+'.csv'))
 assert all(set(r)=={'id','decision','evidence','next'} and r['decision'] in {'保留','建议通过'} and all(x.strip()for x in r.values()) for r in seq)
 out={r['id']:r for r in seq};assert len(out)==len(seq)
 return out
yes=lambda a:{k for k,r in a.items() if r['decision']=='建议通过'}
pin='897c017768298a331107ed202c4399db5ee67882'
git=lambda *args:subprocess.check_output(['git','-C',repo,*args],text=True).strip()
assert git('rev-parse','HEAD')==pin
u=repo/'docs/validation/fayo-unified-20261226';o=rows(u/'open.csv');i=rows(u/'ids.csv')
assert sha(u/'open.csv')=='c5472d019494110cb166135384b72d6f4995f977da225b3fcead9cca1980c2e8'
assert sha(u/'ids.csv')=='8126069d0338ba2330fa74939ea315318e717562b7d911cb0604aa4399dcc862'
assert len(i)==len({r['编号']for r in i})==1229
remaining={r['编号']for r in i if r['互斥结论']!='正式签收'}
assert len(remaining)==len(o)==276 and remaining=={r['编号']for r in o}
carry={r['编号']for r in i if r['互斥结论']=='技术通过待签收'}
assert len(carry)==29
allRows={};groups={}
for before,after,delta,count in [
 ('business/continuity','business/rolling-897c','changes',25),
 ('post1973','increment','changes',14),
 ('strategy','strategy/r5404','updates',11)]:
 original=index(before+'/rows');prior=original.copy();latest=index(after+'/rows')
 if before=='strategy':
  changes=index('strategy/raa52/updates')
  assert len(changes)==14 and set(changes)<=prior.keys()
  prior.update(changes)
 changes=index(after+'/'+delta);assert len(changes)==count
 assert prior.keys()==latest.keys() and prior|changes==latest
 assert {k for k in prior if latest[k]!=prior[k]}==changes.keys()
 assert not allRows.keys()&latest.keys() and latest.keys()<=remaining
 assert yes(latest)-yes(original)==({'09.o','16.a'} if before=='strategy' else set())
 assert not yes(original)-yes(latest)
 allRows.update(latest)
 groups[after]=dict(sha256=sha(D/after/'rows.csv'),scope=len(latest),technical=len(yes(latest)),held=len(latest)-len(yes(latest)))
assert (len(allRows),len(yes(allRows)),len(yes(allRows)&carry))==(201,50,21)
folder=D/'strategy/r5404'
full=rows(folder/'cohort.csv')
assert len(full)==len(set(q['code']for q in full))==67
by={k:[x for x in full if x['status']==k]for k in ('ranked','excluded','broken-unranked')}
assert list(map(len,by.values()))==[9,41,17]
assert Counter(r['rejectionBasis']for r in by['excluded'])=={'weak-mainline':34,'score':7}
assert all((r['status']=='ranked')==(r['rejectionBasis']=='ranked') for r in full)
group=by['ranked']+by['excluded'];assert len(group)==50
assert sum(int(r['gap3']) for r in by['excluded'])==6
assert sum(int(r['gap5']) for r in by['excluded'])==1
assert sum(r['nextPriceStatus']=='sealed'for r in by['excluded'])==6
assert sum(r['nextPriceStatus']=='sealed'for r in by['ranked'])==3
assert read('strategy/r5404/lineage.json')['gate']['matches']==50
published=read('strategy/r5404/relabel.json');res={}
for metric,measure in {
 'sealed':lambda x:x['nextPriceStatus']=='sealed',
 'gap3':lambda x:int(x['gap3']),'gap5':lambda x:int(x['gap5']),
 'belowOpen':lambda x:int(x['closeBelowOpen']),'highFails':lambda x:int(x['plus3CloseBelowOpen'])
}.items():
 pmf=Counter({0:1});N=1;E=F(0)
 for lane,total,draw in [('first',40,5),('relay',10,4)]:
  subset=[t for t in group if t['lane']==lane]
  assert len(subset)==total and sum(t['status']=='ranked' for t in subset)==draw
  hits=sum(map(measure,subset));N*=math.comb(total,draw);E+=F(hits*draw,total)
  tmp=Counter()
  for m,w in pmf.items():
   for n in range(draw+1):
    tmp[m+n]+=w*math.comb(hits,n)*math.comb(total-hits,draw-n)
  pmf=tmp
 assert sum(pmf.values())==published['combinations']==N==138181680
 assert F(sum(k*v for k,v in pmf.items()),N)==E
 actual=sum(map(measure,by['ranked']))
 p=sum(v for k,v in pmf.items() if abs(k-E)>=abs(actual-E))
 report=published['tests'][metric]
 assert report['same']==pmf[actual] and report['twoSidedAtLeastAsFar']==p
 assert abs(float(E/9)-report['meanUnderFixedCounts'])<=0.00000051
 assert abs(p/N-report['twoSidedFraction'])<0.00000000051
 res[metric]=dict(occurrences=actual,exactExpected=str(E),twoSidedNumerator=p,weights=[pmf[j] for j in range(10)])
m=rows(folder/'minutes.csv')
assert len(m)==len(set(r['code']for r in m))==16
a,=[r for r in m if r['code']=='603069']
assert int(a['indicativeBars'])>0 and V(a['signalToOpeningBp'])==0
assert [round(V(a[k])/100,2) for k in ('openingGapBp','openTo0935Bp','openTo1000Bp','openToCloseBp')]==list(map(V,['10.02','-1.47','-4.94','-6.25']))
print(json.dumps(dict(head=pin,tree=git('rev-parse','HEAD^{tree}'),scope='Technical recommendations by original ID only, excluding 75 items handled separately. Formal counts inherited from the referenced export, verified against #168 independently.',groups=groups,technical=sorted(yes(allRows)),held=sorted(allRows.keys()-yes(allRows)),priorIntersection=sorted(yes(allRows)&carry),auditOnly=sorted(remaining-allRows.keys()),permutationMass=published['combinations'],binaryChecks=res),indent=1,ensure_ascii=False))
