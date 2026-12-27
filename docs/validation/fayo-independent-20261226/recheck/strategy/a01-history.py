"""Historical T+1/5/20/60 extension. Independent fixed rule and cooldown. No historical result is a forward record."""
from pathlib import Path
from hashlib import sha256
from collections import Counter,defaultdict
from statistics import mean,median
import sys,os,csv,json,gzip,numpy as np
if not __debug__:raise RuntimeError('Enable assertions')
O=Path(__file__).resolve().parent;D=Path(os.environ['FAYO_PRIVATE'])
def z(n):return json.loads(gzip.decompress((D/(n+'.json.gz')).read_bytes()))
sha=lambda p:sha256(p.read_bytes()).hexdigest()
X=z('warm');W=z('warm-panel');dates=X['calendar'];codes=X['codes'];end=len(dates)
assert end==143 and W['summary']['archive']==sha(D/'warm.json.gz')
def primary(b):return b[-1][7]*100>6*sum(t[7]for t in b[:-1])
def fee(v):return max(500,(8*v+5000)//10000)+(v+50000)//100000
def result(i,h,series,path):
 if i+h>=end:return {'status':'unmatured'}
 issue=next((t for t in path[i+1:i+h+1] if t),None)
 if issue:return {'status':issue}
 a=series[i+1];b=series[i+h];o=a[2];c=b[5];entry=series[i][5];volume=min(a[7],b[7])
 out=dict(signalCloseReturnBp=10000*(c/entry-1))
 if o>=(11*a[1]+5)//10:return out|{'status':'opening_limit_up'}
 if c<=(9*b[1]+5)//10:return out|{'status':'closing_limit_down'}
 n=100*(10**7//(o*100))
 if not n:return out|{'status':'lot_unaffordable'}
 if volume<100:return out|{'status':'no_lot_volume'}
 out.update(status='T1-price-only'if h==1 else 'conditional-price',grossBp=10000*(c/o-1),participation=n/volume,worstBp=10000*(min(t[4]for t in series[i+1:i+h+1])/o-1))
 if h>1:
  A=n*o;B=n*c;cost=fee(A)+fee(B)+(5*B+5000)//10000
  for k in [0,5,25,50]:out['net'+str(k)]=1e4*(B-A-cost-sum((k*v+5000)//10000 for v in (A,B)))/A
 return out
def summarize(records):
 def stat(k):
  vals=[r[k]for r in records if k in r]
  if not vals:return None
  byDay=defaultdict(list)
  for r in records:
   if k in r:byDay[r['date']].append(r[k])
  av=[mean(t)for t in byDay.values()]
  return dict(n=len(vals),days=len(av),positive=sum(v>0 for v in vals),negative=sum(v<0 for v in vals),meanPerDay=round(mean(av),6),meanPerEvent=round(mean(vals),6),quantileByEvent=np.percentile(vals,[0,5,25,50,75,95,100]).round(6).tolist())
 return dict(signals=len(records),symbols=len(set(r['code']for r in records)),signalDays=len(set(r['date']for r in records)),status=Counter(r['status']for r in records),
   overOnePct=sum(r.get('participation',0)>.01 for r in records),adverse500=sum(r.get('worstBp',0)<=-500 for r in records),
   **{k:stat(k)for k in ['signalCloseReturnBp','grossBp','net0','net5','net25','net50']})
def replay(start,label):
 issues=Counter();allEvents=[];prim=[];initial={}
 for code,flags in zip(codes,W['paths'],strict=True):
  src=X['prices'][code];last=-100
  for i in range(start,start+60):
   path=flags[i-20:i+1];bars=src[i-20:i+1];issue=next((x for x in path if x),None)
   if issue:issues[issue]+=1;continue
   if bars[-1][5]<=max(b[3]for b in bars[:-1]):issues['noBreak']+=1;continue
   if i-last<=5:issues['cooldown']+=1;continue
   last=i;issues['event']+=1
   flag=primary(bars)
   rec=dict(code=code,date=dates[i],primary=flag)
   initial[code,dates[i]]=flag
   for h in [1,5,20,60]:
    row=rec|result(i,h,src,flags)|dict(h=h)
    allEvents.append(row)
    if flag:prim.append(row)
 assert sum(issues.values())==70020
 report=dict(first=dates[start],last=dates[start+59],paths=issues,primary=sum(initial.values()),allH5=summarize([r for r in allEvents if r['h']==5]),horizons={str(h):summarize([r for r in prim if r['h']==h])for h in [1,5,20,60]})
 if label=='recent':
  prior={(r['code'],r['day']):r['primary']=='True'for r in csv.DictReader((D/'extended-signals.csv').open(encoding='utf-8-sig'))}
  assert all(prior[k]==initial[k]for k in prior.keys()&initial.keys())
  report.update(withdrawn=sorted(prior.keys()-initial.keys()),added=sorted(initial.keys()-prior.keys()),overlap=len(initial.keys()&prior.keys()))
 return report
recent=replay(end-60,'recent');matured=replay(end-120,'matured')
assert matured['horizons']['60']['status'].get('unmatured',0)==0
assert recent['horizons']['60']['status']['unmatured']==recent['primary']
summary=dict(plan=sha(O/'warm-plan.json'),source=sha(D/'warm.json.gz'),panel=sha(D/'warm-panel.json.gz'),recent=recent,historical=matured,
 eligibility='Fixed prior20 breakout and >1.2 volume, rolling 5-day same-symbol cooldown after every initial breakout. Older 60 days ends exactly 60 sessions before the cutoff. Separate cooldown reset at each study start. Last 60 observations are all immature at T+60. No contemporaneous member or eligibility claims.',
 path='Additional 06/01 through 08/21 use preceding-close against published reference change only. The subsequent 84 days also use ex-day memo. Exclude flagged dates anywhere in signal and horizon. Price basis unadjusted, no distribution income. Survivorship-affected. No claim of executable post-cost return, capacity, representativeness or forward result.')
(O/'a01-history.json').write_text(json.dumps(summary,indent=2)+'\n')
for s in (matured,recent):
 print(s['first'],s['last'],s['primary'],s['horizons']['5']['net0'],s['horizons']['60']['net0'])
examples={}
for r in W['changed']:
 k,d=r['code'],r['date'];idx=dates.index(d);src=X['prices'][k][idx-59:idx+1];v=[b[5]for b in src]
 info=examples.setdefault((k,d),dict(code=k,day=d,szseRow=src[-1][9],closeTimes60Fen=60*v[-1],maTimes60Fen={str(q):sum(v[-q:])*60//q for q in (5,10,20,60)},drawdownMarginFen=5*v[-1]-4*max(t[3]for t in src),changes={}))
 info['changes'][r['id']]=r['actual']+'>'+r['expected']
assert len(examples)==W['summary']['changedWindows']
(O/'warm-cases.json').write_text(json.dumps(list(examples.values()),indent=2)+'\n')
