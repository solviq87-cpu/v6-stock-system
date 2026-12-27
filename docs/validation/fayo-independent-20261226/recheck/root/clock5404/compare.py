"""Independent signed-volume rank IC. Raw inputs stay in the pinned tree."""
from pathlib import Path
from fractions import Fraction
from datetime import datetime
from math import sqrt
from hashlib import sha256
import json,sys,subprocess
assert __debug__
here=Path(__file__).parent.resolve()
def load(f):return json.loads(f.read_bytes())
t=load(here/'contrast.json')
checkout=Path(sys.argv[1])
def h(b):return sha256(b).hexdigest()
pins=['aa526144453b477752f72deb06c00f3418e3e3d7','54040488e65584a4ce80c9a1e77ad3088028864d']
source='docs/validation/fayo-wb122-real-market-input-20261225.json'
def git(tag,p):return subprocess.check_output(['git','-C',checkout,'show',tag+':'+p])
for pin in pins:
 for f,v in t['files'].items():assert h(git(pin,f))==v
 assert git(pin,source)==(checkout/source).read_bytes()
a=load(checkout/source)
names=[s['symbol']for s in a['stocks']]
d=a['tradeDates'];T=d.index(t['feature']);start=a['splitDay']
assert len(d)==len(set(d))==389 and sorted(d)==d
assert len(names)==len(set(names))==24 and t['middle']==d[T-1] and t['next']==d[T+1]
vol=[];prices=[]
for s in a['stocks']:
 bars=s['bars']
 assert [b['date']for b in bars]==d
 assert all(b['closed'] and b['priceBasis']=='unadjusted' and b['volume']>0 and b['close']>0 for b in bars)
 vol.append([b['volume']for b in bars]);prices.append([b['close']for b in bars])
# Rank from pairwise comparisons, including the midrank contribution of ties.
def ranks(v):
 return [sum((x>y)-(x<y) for y in v) for x in v]
def corr(a,b):
 x,y=ranks(a),ranks(b)
 return sum(i*j for i,j in zip(x,y))/sqrt(sum(z*z for z in x)*sum(z*z for z in y))
def compare(pair,j,omitted,exact=False):
 rows=[];levels=[];returns=[]
 for idx,(v,p) in enumerate(zip(vol,prices)):
  if idx in omitted:continue
  scale=sum(abs(v[k]-v[k-1]) for k in range(j-19,j+1))
  if scale<=0:continue
  # The signed sum telescopes. No code from the candidate ranking implementation.
  levels.append(Fraction(v[j]-v[j-20],scale))
  returns.append(Fraction(str(p[j+1]))/Fraction(str(p[j])) if exact else p[j+1]/p[j]-1)
  rows.append(names[idx])
 assert pair[0]==len(rows),(j,pair[0],len(rows))
 val=corr(levels,returns)
 if not exact:assert abs(val-pair[1])<1e-12,(j,pair,val)
 return val
diff=[]
for j,(day,next,n,ic) in enumerate(t['original'],start):
 assert [day,next]==d[j:j+2]
 pair=(n,ic)
 compare(pair,j,[])
 other=compare(pair,j,[],True)
 if abs(other-ic)>1e-12:diff.append([day,ic,other])
assert len(t['original'])==len(d)-1-start==108
assert [r[0]for r in t['toggles']]==list(range(64))
for mask,n,ic in t['toggles']:compare((n,ic),T,{i for i in range(6)if mask&(1<<i)})
for at,n,ic,drop,r in t['boundary']:
 cut=datetime.fromisoformat(d[T-1]+'T15:10:01+08:00')
 first=datetime.fromisoformat(d[T-1]+'T15:00:00+08:00')
 eligible=at and first<=datetime.fromisoformat(at)<=cut
 compare((n,ic),T,{0,1,2,4,5} if eligible else set(range(6)))
 compare((drop,r),T,set(range(6)))
for pos,n,ic in t['positions']:compare((n,ic),T,[] if pos==-20 else [3])
for i,n,ic,late,r in t['exact']:
 compare((n,ic),T,[])
 compare((late,r),T,[i])
assert [len(t[x])for x in ('boundary','positions','exact')]==[7,22,24]
print(json.dumps(dict(sourceSHA=h((checkout/source).read_bytes()),componentHashes=t['files'],crossSections=108,pairs=sum(x[2]for x in t['original']),binaryAgreements=108,precisionDifferences=diff,isolatedCases={'subsets':64,'clockValues':7,'excludedReference':7,'locations':22,'symbolsAtBoundary':24,'symbolsLate':24},promotion=False),indent=1))
