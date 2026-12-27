"""Independent retrospective rule math. Check all six and every active price-evaluable subrule; unknown is never a rejection."""
from pathlib import Path
from collections import defaultdict,Counter
from hashlib import sha256
from statistics import mean
import json,gzip,os,sys
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);O=Path(sys.argv[1])
z=lambda name:json.loads(gzip.decompress((D/(name+'.json.gz')).read_bytes()))
X=z('extended');suffix='-after' if '--after' in sys.argv else '';S=z('panel-trend' if suffix else 'panel');E=z('panel-extra')
warm='--warm' in sys.argv
if warm:
 X=z('warm');V=z('warm-panel');S['rows']=V['rows']
 if suffix:
  for r in S['rows']:r.update(r['after'])
 suffix='-warm'+suffix
assert len(S['rows'])==len(E['statuses'])==70020
keys={k:[x['ref']for x in v]for k,v in S['summary']['mapped'].items()}
keys['playbook']=[x['sourceId']for x in E['summary']['registry'] if x['tier']=='playbook']
active=['ma_trend','platform','pullback','new_high','macd','price_volume','engulfing','oversold']
counts=defaultdict(Counter);bad=defaultdict(list);allbad=[]
def check(r,group,want):
 assert len(want)==len(keys[group])
 for key,a,b in zip(keys[group],r[group],want,strict=True):
  v={True:'p',False:'f',None:'?'}[b];name=group+'/'+key;counts[name][a+v]+=1
  if a!=v:
   case=dict(code=r['code'],date=r['day'],id=name,actual=a,expected=v,prefix=r['prefix'])
   if len(bad[name])<5:bad[name].append(case)
   allbad.append(case)
def osc(close):
 fast=slow=close[0]/100;sig=0;hist=[]
 for x in close:
  fast=2*(x/100)/13+(1-2/13)*fast;slow=2*(x/100)/27+(1-2/27)*slow
  dif=fast-slow;sig=2*dif/10+(1-2/10)*sig;hist.append(round(2*(dif-sig),4))
 return hist[-2],hist[-1]
def duck(h,l,c,v):
 t=len(c)-1
 s=lambda k,d:sum(c[d-k+1:d+1])
 gt=lambda d:2*s(5,d)>s(10,d)
 down=next((d for d in range(t-3,t-13,-1)if gt(d-1)and not gt(d)),None)
 if down is None:return False
 rising=gt(t)and not gt(t-1)
 top=max(h[down-5:down]);gap=top-min(l[down:t]);k=t-down
 return rising and all(not gt(d)for d in range(down,t))and all(min(12*s(5,d),6*s(10,d))>s(60,d)for d in range(down-1,t+1))and s(60,t)>s(60,t-5)and 2*top<=100*gap<=15*top and 5*sum(v[down:t])<k*sum(v[down-5:down])and 5*k*v[-1]>=6*sum(v[down:t])and c[-1]*10>max(2*s(5,t),s(10,t))
def evaluate(r,plays):
 r['playbook']=plays
 n=r['prefix'];i=X['calendar'].index(r['day']);q=X['prices'][r['code']][i-n+1:i+1]
 c,h,l,o,v,pct=[[b[k]for b in q]for k in [5,3,4,2,7,6]]
 p=c[-1]if n else None
 a,b,e=4*sum(c[-5:]),2*sum(c[-10:]),sum(c[-20:])
 prev20=sum(c[-21:-1]);prevVol=sum(v[-21:-1])
 glue=bull=trend=ch=None
 if n>=60:
  lo=min(a,b,e);hi=max(a,b,e)
  glue=20*(hi-lo)<lo and 20*p>hi
  bull=a>b>e and 3*e>sum(c[-60:])
  x=[2*j-19 for j in range(20)];y=[20*k-e for k in c[-20:]];xy=sum(t*g for t,g in zip(x,y));z=sum(t*t for t in x)*sum(g*g for g in y)
  ch=xy>0 and z>0 and 5*xy*xy>=3*z
  trend=1000*e>=998*prev20 and 20000*p>=995*b and 5*p>=4*max(h[-60:]) and (a>b or b>e) and max(pct[-60:])>=950 and min(pct[-4:])<950
 left=p>max(h[-61:-1])and 5*v[-1]>=9*v[-2] if n>=61 else None
 gene=max(pct[-40:])>=970 and 8*sum(v[-6:-1])>=3*prevVol if n>=40 else None
 box=25*max(h[-16:-1])<27*min(l[-16:-1]) and p>max(h[-16:-1]) if n>=16 else None
 rev=None
 if n>=7:
  advance=c[-5]-c[-7];depth=c[-5]-min(c[-4:-1]);top=max(h[-7:-4])
  rev=c[-7]<c[-6]<c[-5]and 100*advance>=6*c[-7]and 20*advance<=100*depth<=65*advance and max(h[-4:-1])<=top and min(l[-4:-1])>l[-7]and p>max(top,o[-1])and 15*v[-1]>=6*sum(v[-4:-1])
 forms=[rev,left,glue,box,duck(h,l,c,v) if n>=80 else None,trend]
 check(r,'six',forms)
 price=[None]*14;price[1]=p<4000 if n else None;price[2]=bull or glue or ch if n>=60 else None;price[3]=gene;price[9]=p>max(h[-21:-1]) if n>=25 else None;price[12]=left
 check(r,'fourteen',price)
 if warm:return
 r36={};play=[None]*10
 if n>=27:
  q5,q10,q20=a/20,b/20,e/20
  vr=round(5*v[-1]/sum(v[-6:-1]),4)
  prior,hist=osc(c);gain=sum(max(0,c[i]-c[i-1]) for i in range(-14,0));loss=sum(max(0,c[i-1]-c[i])for i in range(-14,0))
  rsi=round(100*gain/(gain+loss),4)if gain+loss else 50
  r36={'ma_trend':a>b>e and p*20>=e,'platform':p>max(h[-21:-1])and vr>=1.5,
   'pullback':a>b>e and 100*b<=2000*p<=103*b and vr<=1,'new_high':p>max(h[-61:-1])and vr>=1.2 if n>=61 else None,
   'macd':prior<=0<hist and p*20>=e,'price_volume':p>c[-2]and vr>=1.5,'engulfing':c[-2]<c[-3]and p>h[-2]and vr>=1.2,
   'oversold':100*p<=85*max(c[-20:]) and 20<=rsi<=40 and p>c[-2]}
  play[:3]=[p>max(c[-21:-1])and vr>=1.5,a>b>e and b<=20*p and 2000*p<=103*a and vr<1,a>b and hist>0 and 55<=rsi<=80]
 check(r,'research36',[r36.get(k)for k in keys['research36']]);check(r,'playbook',play)
for r,p in zip(S['rows'],E['statuses'],strict=True):evaluate(r,p)
if warm:
 if suffix.endswith('-after'):assert not allbad,allbad[:4]
 else:assert allbad==V['changed'],(len(allbad),len(V['changed']),allbad[:2],V['changed'][:2])
summary=dict(scope='Comparisons use integer prices, reported changes, turnover and volumes. Floating EMA/MACD is recomputed and rounded to original four decimals. For external fields this checks unknown propagation only, never correctness of a missing value.',cells=sum(sum(c.values())for c in counts.values()),mismatches=len(allbad),counts=counts,witness=bad)
(O/('panel-math'+suffix+'.json')).write_text(json.dumps(summary,indent=2)+'\n')
(D/('panel-mismatches'+suffix+'.json')).write_text(json.dumps(allbad,indent=2))
print(summary['cells'],len(allbad),Counter(x['id']for x in allbad))
