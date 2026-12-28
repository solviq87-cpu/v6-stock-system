"""Frozen archival replay. Run from repository root. Never emit broker/account actions."""
import sys,json,hashlib,random,statistics as stat,datetime as dt,collections as co,math
from pathlib import Path
D=Path(__file__).resolve().parents[1]/'proof'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(D/'plan.json')==(D/'freeze').read_text().splitlines()[1].split()[0]
plan=json.loads((D/'plan.json').read_text())
path=Path(plan['data']);assert sha(path)==plan['sha256']
data=json.loads(path.read_bytes());cal=Path('V6_BO/config/research-calendar-2026.json')
days=[e['date'] for e in json.loads(cal.read_bytes())['sessions'] if e['open']]
assert len(days)==242 and days==sorted(set(days))
sample=[s for s in data['stocks'] if s['symbol'].startswith(('60','000','001','002','003'))]
assert len({s['symbol'] for s in sample})==len(sample)
bars={}
for stock in sample:
 assert stock['priceBasis']=='unadjusted' and [b['date'] for b in stock['bars']]==data['tradeDates']
 b={x['date']:x for x in stock['bars']};assert len(b)==len(stock['bars'])
 bars[stock['symbol']]=[b.get(d) for d in days]
def valid(b):
 return b and b['closed'] is True and b['priceBasis']=='unadjusted' and all(type(b[k]) in (float,int) and math.isfinite(b[k]) and b[k]>0 for k in ['open','high','low','close','volume']) and b['low']<=min(b['open'],b['close'])<=max(b['open'],b['close'])<=b['high']
def feature(prefix):
 w=prefix[-21:]
 if len(w)!=21 or not all(map(valid,w)):return None
 a=w[-1];return a['close']/max(x['high'] for x in w[:-1])-1,a['volume']/stat.mean(x['volume'] for x in w[:-1]),a['close']/w[-6]['close']-1
def cents(v):return round(v*100)
def limits(b):
 c=cents(b['close']);return (9*c+5)//10,(11*c+5)//10
def window(lo,hi,h):
 events=[];reason=co.Counter();corr=[];features=0
 for code,b in bars.items():
  last=-100
  for i in range(lo,hi+1):
   f=feature(b[:i+1])
   if not f:reason['no_complete_prefix']+=1;continue
   features+=1;corr.append(f)
   if f[0]<=0:continue
   if i-last<=5:reason['same_symbol_cooldown']+=1;continue
   last=i
   if i+h>hi:reason['purge']+=1;continue
   future=b[i+1:i+h+1]
   if not all(map(valid,future)):reason['missing_future']+=1;continue
   # Conservative proxies only. ST, suspensions, ex-rights and actual orders are absent.
   if any(cents(b[j]['high'])>limits(b[j-1])[1] or cents(b[j]['low'])<limits(b[j-1])[0] for j in range(i+1,i+h+1)):
    reason['outside_ordinary_limit']+=1;continue
   entry=future[0]['open'];exit=future[-1]['close']
   if cents(entry)>=limits(b[i])[1] or cents(exit)<=limits(b[i+h-1])[0] or min(future[0]['volume'],future[-1]['volume'])<100:
    reason['execution_uncertain']+=1;continue
   events.append(dict(code=code,day=days[i],entry=days[i+1],exit=days[i+h],ratio=f[1],rawBp=1e4*(exit/entry-1),adverseBp=1e4*(min(x['low'] for x in future)/entry-1)))
 assert all(days[lo]<=e['day']<e['entry']<=e['exit']<=days[hi] for e in events)
 def group(xs):
  ys=co.defaultdict(list)
  for e in xs:ys[e['day']].append(e['rawBp'])
  return {d:stat.mean(a) for d,a in ys.items()}
 baseline=group(events);trials=[]
 for v in plan['ratios']:
  chosen=[e for e in events if e['ratio']>v]
  daily=group(chosen);ds=list(daily)
  diffs={d:daily[d]-baseline[d] for d in ds}
  def m(xs):return round(stat.mean(xs),3) if xs else None
  ci=None
  if v==plan['primaryRatio'] and h==5 and len(ds)>=5:
   rng=random.Random(168);vals=[];dates=days[lo:hi+1]
   for _ in range(1000):
    seq=[]
    while len(seq)<len(dates):
     j=rng.randrange(len(dates)-4);seq.extend(dates[j:j+5])
    out=[diffs[d] for d in seq[:len(dates)] if d in diffs]
    if out:vals.append(stat.mean(out))
   vals.sort();ci=[round(vals[int((len(vals)-1)*q)],3) for q in [.025,.975]]
  losses=[e['rawBp']-20 for e in chosen if e['rawBp']<20]
  positive=[e['rawBp']-20 for e in chosen if e['rawBp']>20]
  trials.append(dict(id=plan['id']+'-'+str(lo)+'-'+str(hi)+'-'+str(h)+'-'+str(v),ratio=v,n=len(chosen),days=len(ds),
    symbolN=len({e['code'] for e in chosen}),netDailyBp=[m([b-c for b in daily.values()]) for c in plan['costBp']],pairedVsBreakoutBp=m(list(diffs.values())),block95=ci,
    meanLossBp=m(losses),meanPositiveBp=m(positive),positiveFraction=round(len(positive)/len(chosen),4) if chosen else None,
    worstExcursionBp=round(min(e['adverseBp'] for e in chosen),3) if chosen else None,
    status='underpowered' if len(chosen)<100 or len(ds)<40 else 'exploratory'))
 return dict(period=[days[lo],days[hi]],horizon=h,features=features,excluded=reason,correlation=[round(stat.correlation([r[0] for r in corr],[r[j] for r in corr]),4) for j in (1,2)] if len(corr)>1 else None,
    trials=trials,ledger=events if h==5 else None)
assert len(plan['ratios'])==plan['budget']
folds=[]
for lo,hi,l,r in plan['windows']:
 assert hi+plan['embargo']<l and r+plan['embargo']<plan['holdout'][0]
 train=window(lo,hi,5);test=window(l,r,5)
 assert not set((e['code'],e['day']) for e in train['ledger'])&set((e['code'],e['day']) for e in test['ledger'])
 folds.append(dict(train=train,validation=test))
# Fault injection after T must not change the feature at T.
b=next(iter(bars.values()));a=feature(b[:61]);copy=b[:];copy[61]=dict(b[61],high=1e8,volume=1e12);assert a==feature(copy[:61]) and a
out=dict(freeze=sha(D/'plan.json'),calendar=sha(cal),symbols=list(bars),lastInput=data['tradeDates'][-1],costs=plan['costBp'],folds=folds,negativeControl=dict(at=days[60],feature=a,mutateFuture=days[61],prefixUnchanged=True),
 final=[window(*plan['holdout'],h) for h in plan['diagnostic']],cashBp=0,formalImpact=False,executionVerified=False,decision='insufficient-PIT-and-execution-evidence')
with open(sys.argv[1],'x') as f:json.dump(out,f,ensure_ascii=False,indent=2)
for w in [x['validation'] for x in folds]+[out['final'][2]]:
 print(w['period'],w['excluded'],[(s['ratio'],s['n'],s['days'],s['netDailyBp'],s['pairedVsBreakoutBp'],s['block95']) for s in w['trials']])
