"""Separate arithmetic only for 4 retrospective observations at the original clocks. No synthetic scores or execution."""
from pathlib import Path
from decimal import Decimal as Q,ROUND_HALF_UP as HU
import os,json,hashlib
if not __debug__:raise RuntimeError('Enable assertions')
O=Path(__file__).parent;D=Path(os.environ['FAYO_PRIVATE'])/'four';sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
src=json.loads((O/'four-source.json').read_bytes());http=json.loads((O/'four-http.json').read_bytes())
assert src['privateFileSha256']==http['evidenceSha256']==sha(D/'input.json')
x=json.loads((D/'input.json').read_bytes(),parse_float=Q)
obs=[]
def mean(v):return sum(v)/Q(len(v))
def q(v,k=1):return v.quantize(Q(1).scaleb(-k),rounding=HU)
def delta(x,y):return q((x/y-1)*100)
for st,e in zip(x['history']['stocks'],x['extra']):
 for rows in [st['bars'],st['bars']+[e]]:
  z=rows[-1];assert z['symbol']in ['000586','002045']and all(r['isST']==False and r['volume']>0 for r in rows)
  amt=[Q(r['volume'])for r in rows];prices=[r['close']for r in rows];p=prices[-1]
  ma=[mean(prices[-k:])for k in [5,10,20,60]];mi=min(ma[:-1]);mx=max(ma[:-1]);n20=ma[2]
  # OLS in centered coordinates, t=0,...,19.
  t=[Q(i)-Q('9.5')for i in range(20)];w=[v-n20 for v in prices[-20:]]
  xx=sum(i*i for i in t);yy=sum(i*i for i in w);xy=sum(i*v for i,v in zip(t,w));r2=xy*xy/(xx*yy)
  bull=ma[0]>ma[1]>ma[2]>ma[3];through=(mx-mi)*100<5*mi and p>mx;channel=xy>0 and r2>=Q('.6')
  hit=sum(r['pct']>=Q('9.7')for r in rows[-40:]);k=mean(amt[-6:-1])/mean(amt[-21:-1])
  top20=max(r['high']for r in rows[-21:-1]);top60=max(r['high']for r in rows[-61:-1])
  answers={2:p<40,3:bull or through or channel,4:bool(hit and 2*k>=3),10:p>top20,13:p>top60 and 5*amt[-1]>=9*amt[-2]}
  start=50;m=q(n20,2);hi=max(r['high']for r in rows[-60:]);dd=-delta(p,hi);bias=delta(p,m);r5=delta(p,prices[-6])
  accelerating=r5>=15 or bias>=18
  if accelerating:start-=28 if dd<=6 else 10
  relative=q(amt[-1]/mean(amt[-20:]),2)
  breakout=p>top20*Q('1.005')and(dd>12 or dd<=6 and not accelerating)
  # These cases never enter consolidation or breakdown, so no other stages are imputed.
  assert (accelerating or breakout) and p>n20
  if breakout:start+=20+(6 if relative>=Q('1.3')else -6 if relative<1 and z['pct']<Q('9.7')else 0)
  last=rows[-10:];dn=[r['volume']for r in last if r['pct']<Q('-.5')];up=[r['volume']for r in last if r['pct']>Q('.5')]
  assert min(len(dn),len(up))>=2;dv=mean(dn)/mean(up);support=50+(16 if dv<Q('.8')else -14 if dv>Q('1.2')else 0)
  level=min(r['low']for r in last)/m;support+=12 if level>=Q('.98')else -10 if level<Q('.92')else 0
  shade=lambda r:100*(min(r['open'],r['close'])-r['low'])/r['high']
  if z['high']>z['low']:
   loc=(p-z['low'])/(z['high']-z['low']);support+=14 if loc>=Q('.7')and shade(z)>=Q('1.5')else -12 if loc<=Q('.3')else 0
  count=sum(shade(r)>=2 for r in last);support+=10 if count>=3 else 0
  orig=next(a for a in http['single']if (a['identity']['symbol'],a['identity']['date'])==(z['symbol'],z['date']))
  assert orig['passed']==[k for k,b in answers.items()if b]and orig['failed']==[k for k,b in answers.items()if not b]
  assert [(t['id'],t['score'])for t in orig['bazi']if t['status']=='pass']==[('position',start),('support',support)]
  obs.append(dict(symbol=z['symbol'],date=z['date'],questions=answers,trendBranches=dict(bull=bull,glue=through,channel=channel,r2=str(q(r2,6))),limitSignalCount=hit,pile=str(q(k,6)),volumeVsPrior=str(q(amt[-1]/amt[-2],6)),closeAbovePrev60=p>top60,position=start,support=support,supportCheck=dict(up=len(up),down=len(dn),downVsUp=str(q(dv,6)),lowerShadows=count),allMatch=True))
assert len(obs)==4 and len(http['controls'])==16 and all(not t['ok']for t in http['controls'].values())
assert http['serverNetworkDenied']==0
for b in http['browser']:
 assert b['viewport']['inner']==b['viewport']['document']==b['width'] and b['errors']==0
 assert sum(a.get('alignedRows',0)for a in b['iterations'])==56
 assert sum(a.get('exactRows',0)for a in b['iterations'])==1520
 assert all(not a.get('prior')for a in b['iterations'])
out={'pin':src['pin'],'retrospectiveOnly':True,'anchors':obs,'knownRuleDecisions':20,'knownDimensionScores':8,'browserRowsPerOriginal':760,'repeatedAfterReject':760,'sourceReceiptSha256':sha(O/'four-source.json'),'apiReceiptSha256':sha(O/'four-http.json')}
(O/'four-independent.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print('Verified',len(obs),len(http['controls']))
