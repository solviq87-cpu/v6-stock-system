"""Offline conditional integer lot bounds. The actual intraday volume and the provider denominator are unknown."""
from pathlib import Path
from decimal import Decimal as D,ROUND_HALF_UP
import sys,json,hashlib,csv,subprocess
repo,held,raw,out=map(lambda s:Path(s).resolve(),sys.argv[1:5])
sys.path.insert(0,str(held))
from exchange import table
h=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def number(s):return int(s.replace(',',''))
def pct2(q):
 x=D(q)*100
 assert int(x)==x>0
 return int(x)
def fmt(x):return str((D(x)/100).quantize(D('.01')))
def floorLots(y,n):
 # y hundredths of one percent. The upper boundary is open for round-half-up.
 return ((2*y-1)*n+1999999)//2000000,((2*y+1)*n-1)//2000000
def check(k,n):
 r=(k*2000000+n)//(2*n)
 assert D(r)/100==(D(k)*10000/n).quantize(D('.01'),rounding=ROUND_HALF_UP)
 return r
def bound(pairs,F):
 lo=0;hi=10**15
 for reported,computed in pairs:
  x,y=floorLots(computed,F)
  assert 0<x<=y and check(x,F)==check(y,F)==computed and check(x-1,F)<computed<check(y+1,F)
  lo=max(lo,x*2000000//(2*reported+1)+1);hi=min(hi,y*2000000//(2*reported-1))
 return lo,hi
def fit(pairs,reportedDen,calculatedDen):
 prior=0;ok=0
 for reported,computed in pairs:
  x,y=floorLots(computed,calculatedDen);a,b=floorLots(reported,reportedDen)
  if max(a,x,prior)<=min(b,y):
   prior=max(a,x,prior)
   assert check(prior,calculatedDen)==computed and check(prior,reportedDen)==reported
   ok+=1
 return ok
def save(f,q):(out/f).write_text(json.dumps(q,ensure_ascii=False,indent=2)+'\n')
assert subprocess.check_output(['git','-C',repo,'rev-parse','HEAD']).decode().strip()=='aa526144453b477752f72deb06c00f3418e3e3d7'
p=held/'head522f/turnover.json';z=json.loads(p.read_bytes())
for f,s in z['hashes'].items():assert h(repo/f)==s,f
old=list(table(repo/'docs/validation/fayo-data-capability-20261211/real-intake-20261212/sources/szse-xlsx.raw.gz'))
end=list(table(raw/'szroster.xlsx'))
A,B=({v['A股代码']:v for v in data} for data in [old,end])
doc=json.loads((out/'issuer-pages.json').read_bytes())
for c,ids in [('002888',[1225526068,1225619200]),('002139',[1225714621,1225740662]),('301072',[1225692950,1225728112]),('300659',[1225531176]),('003004',[1225732767])]:
 assert all(doc[str(x)]['code']==c for x in ids)
def capital(c,key='A股流通股本'):return [number(q[c][key])for q in [A,B]]
assert capital('002888')==[143666312]*2 and 74923020+68743292==143666312==147643412-3977100
assert 260392378-78030368==182362010
past=[31619428,178848,86400,75060,3300];remaining=[42939826,3053556,21150,52800]
assert sum(past+remaining)==78030368
assert capital('300659')==[214325046]*2 and 182362010+sum(past)==214325046==260392378-sum(remaining)
assert 1071089847-6266600==1064823247 and 1246834988-6266600==1240568388
assert capital('002139')==[1064823247,1050375789] and capital('002139','A股总股本')==[1240568388]*2
assert capital('301072')==[67922173,61547173]
assert capital('003004')==[76517814,76517916] and capital('003004','A股总股本')==[81865014,81865116]
hyp={'002888':{'2026H1Reported':74923020,'proposedOnly':72128920},'300659':{'2026H1Reported':182362010},'002139':{'preDec7':1071089847,'postDec7':1064823247,'proposedUpperBuyback':1050537533,'proposedLowerBuyback':1057680390},'301072':{'Dec12':67922173},'003004':{'Dec12':76517814}}
controls=z['original23']['controls']
assert len(controls)==13 and sum(len(v['intervals'])for v in controls.values())==40
obs=[];evaluations={};neutral=0;count=0
for c,r in controls.items():
 assert capital(c)==r['shares12and25']
 t=r['intervals'];pairs=[(pct2(z['original']),pct2(z['computed']))for z in t]
 assert [q['snapshotAt']for q in t]==sorted(q['snapshotAt']for q in t)
 oldFloat,newFloat=capital(c)
 lo,hi=bound(pairs,newFloat);oldLo,oldHi=bound(pairs,oldFloat)
 assert lo<=hi and oldLo<=oldHi
 assert fit(pairs,newFloat,newFloat)==0 and fit(pairs,oldFloat,oldFloat)==0
 if oldFloat==newFloat:neutral+=1
 obs.append(dict(code=c,versions=len(t),firstSnapshotAt=t[0]['snapshotAt'],lastSnapshotAt=t[-1]['snapshotAt'],oldFloat=oldFloat,endFloat=newFloat,oldAssumedMin=oldLo,oldAssumedMax=oldHi,endAssumedMin=lo,endAssumedMax=hi,sameDenominatorPossible=False))
 if c not in hyp:continue
 tests={}
 for label,value in hyp[c].items():
  score=fit(pairs,value,newFloat)
  tests[label]={'shares':value,'feasibleAssumingEnd':score,'feasibleAssumingOld':fit(pairs,value,oldFloat)}
  if score==len(t):count+=len(t)
 evaluations[c]={'observations':len(t),'totalA12and25':capital(c,'A股总股本'),'tests':tests}
assert count==18
with (out/'bounds.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,fieldnames=obs[0],lineterminator='\n');w.writeheader();w.writerows(obs)
save('bounds.json',dict(baseFileSha256=h(p),originalInputsHashes=z['hashes'],brokerComparisons=40,tickers=13,bothEndpointFloatsEqual=neutral,transitions=3,evaluations=evaluations,conditionalFullyCompatibleObservations=count,scope='Upper and lower bounds on a constant reported float only under integer cumulative lots, half-up hundredths, same numerator and a specified snapshot denominator for recalculation. Exact feasibility checks require one nondecreasing sequence across versions. No actual missing lots are supplied. Endpoint agreement does not prove the intervening effective date. A compatible old number does not identify the provider method or prove stale data.'))
