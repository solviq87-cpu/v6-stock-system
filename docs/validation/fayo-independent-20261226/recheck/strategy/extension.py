"""A01 untouched ratio grid. New securities only. Exact tick arithmetic on archived SZSE releases."""
from pathlib import Path
from hashlib import sha256
from collections import defaultdict,Counter
from statistics import mean,median
import json,gzip,csv,random,math,os,sys
if not __debug__:raise RuntimeError('Enable assertions')
C,O=map(Path,sys.argv[1:3]);D=Path(os.environ['FAYO_PRIVATE']);here=Path(__file__).resolve().parent
digest=lambda p:sha256(p.read_bytes()).hexdigest()
read=lambda p:json.loads(p.read_bytes())
dump=lambda p,x:(O/p).write_text(json.dumps(x,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
def table(p,rows):
 with p.open('w',newline='',encoding='utf-8-sig')as f:
  w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n');w.writeheader();w.writerows(rows)
f=here/'extension-plan.json';assert digest(f)=='a543d68b9499fb44b447729b07727bced20d2161f46f5b0629ac001d827b5b95'
base=C/'docs/validation/fayo-unified-20261226/proof'
plan=read(base/'plan.json');assert digest(base/'plan.json')==read(base/'replay.json')['freeze']
assert plan['ratios']==[0,1.1,1.2,1.3]and plan['primaryRatio']==1.2 and plan['diagnostic']==[1,3,5,10,20]and plan['horizon']==5
source=D/'extended.json.gz'
assert digest(source)=='63e4754b6fbcdfb979b80cb241db6c5f368f24f314d5b0ffaa3cce94e0cb2112'
P=json.loads(gzip.decompress(source.read_bytes()));days=P['calendar'];allcodes=P['codes'];n=len(days);start=n-60
assert n==84 and len(allcodes)==1167 and not set(allcodes)&set(P['reference'])
wide=json.loads(gzip.decompress((D/'exchange.json.gz').read_bytes()))['series']
broad={r['date']:r['decliners']>r['valid']*.5 for r in wide}
def valid(r):
 if not r:return 'absent'
 if not (r[7] and r[7]>0 and r[8] and r[8]>0):return 'suspended_or_no_amount'
 if any(k in r[0].upper()for k in ('ST','退')):return 'flagged'
 if not r[1]or not r[3]>=max(r[2],r[5])>=min(r[2],r[5])>=r[4]>0:return 'invalid'
 if r[3]>(11*r[1]+5)//10 or r[4]<(9*r[1]+5)//10:return 'outside_ordinary_limit'
 return None
def boundary(q):
 if any(a[5]!=b[1] for a,b in zip(q,q[1:])):return True
 return False
def flags(q):
 for row in q:
  a=valid(row)
  if a:return a
 return 'reference_break' if boundary(q) else None
def snapshotcap(code):
 meta=P['capital'][code];r=P['prices'][code][-1]
 if not meta or not r or not r[5] or not meta['total']:return 'unknown'
 value=r[5]*meta['total']
 return 'below50' if value<50*10**10 else '50to300' if value<=300*10**10 else 'above300'
def commission(v):return max(500,(v*8+5000)//10000)+(v+50000)//100000
def event(code,i):
 q=P['prices'][code];b=q[i];past=q[i-20:i];priorAmt=sum(t[8]for t in past)
 vol=sum(t[7]for t in past)
 sec=P['capital'][code]
 big=P['indices']['399330'][days[i]][6];small=P['indices']['399010'][days[i]][6]
 size='largeAhead' if big>small else 'smallAhead' if small>big else 'flat'
 z=dict(code=code,day=days[i],i=i,volumeCurrent=b[7],prior20Total=vol,ratio=b[7]*20/vol,
  primary=b[7]*100>vol*6,cap=snapshotcap(code),liquidity='below1' if priorAmt<20*10**8 else '1to5'if priorAmt<100*10**8 else 'above5',
  industry=sec['industry'] if sec else None,decliningMajority=broad[days[i]],relativeIndex=size,spreadBp=big-small,
  failedInDay=b[3]>max(x[3]for x in past)>=b[5])
 assert z['primary']==(z['ratio']>1.2)
 return z
def measure(s,h):
 code,i=s['code'],s['i'];q=P['prices'][code];out={'signal':s['day'],'code':code,'h':h}
 if i+h>=n:return out|{'status':'unmatured'}
 win=q[i:i+h+1];err=flags(win)
 if err:return out|{'status':err}
 buy=win[1][2];sell=win[-1][5];low=min(x[4]for x in win[1:])
 out.update(entry=days[i+1],target=days[i+h],openGapBp=10000*(buy/win[0][5]-1),closeToCloseBp=10000*(sell/win[0][5]-1))
 if buy>=(11*win[1][1]+5)//10:return out|{'status':'opening_limit_up'}
 if sell<=(9*win[-1][1]+5)//10:return out|{'status':'closing_limit_down'}
 qty=100*(10**7//(buy*100))
 if qty<=0:return out|{'status':'lot_unaffordable'}
 if min(win[1][7],win[-1][7])<100:return out|{'status':'no_lot_volume'}
 a=qty*buy;b=qty*sell
 out.update(status='diagnostic'if h==1 else 'price_only',buyC=buy,sellC=sell,qty=qty,grossBp=10000*(sell/buy-1),
   worstBp=10000*(low/buy-1),participationShare=qty/min(win[1][7],win[-1][7]))
 if h>1:
  fee=commission(a)+commission(b)+(5*b+5000)//10000
  out['feeC']=fee
  for tick in (0,5,25,50):out['net'+str(tick)]=10000*(b-a-fee-sum((v*tick+5000)//10000 for v in (a,b)))/a
 return out
def ratioOK(s,x):return s['volumeCurrent']*200>s['prior20Total']*round(x*10)
avg=lambda xs:round(mean(xs),6)if xs else None
def daily(xs,k):
 d=defaultdict(list)
 for x in xs:d[x['day']].append(x[k])
 return {day:mean(v) for day,v in sorted(d.items())}
def block(series):
 days0=days[start:]
 if len(series)<5:return None
 rng=random.Random(168);values=[]
 for t in range(1000):
  times=[]
  while len(times)<60:
   i=rng.randrange(56);times+=days0[i:i+5]
  sample=[series[d]for d in times if d in series]
  if sample:values.append(mean(sample))
 values.sort();return [round(values[int(q*(len(values)-1))],6) for q in (.025,.975)]if values else None
def paired(a,b,k,match=()):
 def cluster(rows):
  z=defaultdict(list)
  for t in rows:
   key=(t['day'],)+tuple(t[j]for j in match)
   if None in key:continue
   z[key].append(t[k])
  return z
 u,v=cluster(a),cluster(b);pairs=sorted(u.keys()&v.keys())
 by=defaultdict(list)
 for key in pairs:by[key[0]].append(mean(u[key])-mean(v[key]))
 diff={d:mean(y)for d,y in by.items()}
 return dict(days=len(diff),matchedCells=len(pairs),aRows=sum(len(u[y])for y in pairs),bRows=sum(len(v[y])for y in pairs),
  meanDifferenceBp=avg(diff.values()),medianDifferenceBp=round(median(diff.values()),6) if diff else None,positiveDays=sum(x>0 for x in diff.values()),block95=block(diff))
def summary(a,h):
 v=daily(a,'grossBp');z=dict(events=len(a),days=len(v),stocks=len(set(t['code']for t in a)),dailyGrossBp=avg(v.values()),minimumReached=len(a)>=100 and len(v)>=40)
 if h==1:return z
 z.update(fixedCostBp={str(bp):avg([x-bp for x in v.values()])for bp in plan['costBp']},netBp={str(t):avg(daily(a,'net'+str(t)).values())for t in (0,5,25,50)},
   positiveNet=sum(x['net0']>0 for x in a),nonPositiveNet=sum(x['net0']<=0 for x in a),worstNetBp=round(min((x['net0']for x in a),default=0),6) if a else None,
   worstExcursionBp=round(min((x['worstBp']for x in a),default=0),6) if a else None)
 return z
examined=Counter();signals=[];rejections=Counter();fades=[];edge=Counter()
for c in allcodes:
 bars=P['prices'][c];last=-100;lastFail=-100
 for i in range(start,n):
  q=bars[i-20:i+1]
  reason=flags(q)
  if reason:examined[reason]+=1;continue
  hi=max(b[3]for b in q[:-1]);r=q[-1]
  if r[5]<=hi:
   examined['no_break']+=1
   if r[3]>hi and i-lastFail>5:
    lastFail=i;fades.append(event(c,i))
   continue
  if i-last<=5:examined['same_symbol_cooldown']+=1;continue
  last=i;examined['event']+=1;signals.append(event(c,i))
assert sum(examined.values())==len(allcodes)*60 and len(signals)==examined['event']
dump('extension-selection.json',dict(omittedFirst=192,new=len(allcodes),symbols=allcodes))
table(D/'extended-signals.csv',signals)
byH={};h5=[]
for h in plan['diagnostic']:
 allrows=[s|measure(s,h)for s in signals];reasons=Counter(s['status']for s in allrows)
 validrows=[t for t in allrows if 'grossBp'in t]
 groups={str(r):summary([s for s in validrows if ratioOK(s,r)],h) for r in plan['ratios']}
 byH[h]=dict(status=reasons,primaryStatus=Counter(s['status']for s in allrows if s['primary']),groups=groups)
 if h==5:
  h5=validrows
  columns=list(dict.fromkeys(k for r in allrows for k in r))
  table(D/'extended-targets.csv',[{k:r.get(k)for k in columns} for r in allrows])
positive=[t for t in h5 if t['primary']];control=[t for t in h5 if not t['primary']]
comp={}
for label,group in [('allBreakouts',h5),('exclusive',control)]:
 for metric in ['grossBp','net0']:
  comp[label+'_'+metric]=paired(positive,group,metric)
for match in [('liquidity',),('industry',),('industry','liquidity')]:
 comp['exclusive_'+'_'.join(match)]=paired(positive,control,'net0',match)
for t in h5:t['half']='first30' if t['i']<start+30 else 'last30'
strata={}
for key in ('half','decliningMajority','cap','liquidity','relativeIndex'):
 strata[key]={}
 for cat in sorted(set(a[key]for a in h5)):
  items=[a for a in h5 if a[key]==cat];a=[x for x in items if x['primary']];b=[x for x in items if not x['primary']]
  strata[key][str(cat)]={'primary':summary(a,5),'other':summary(b,5),'paired':paired(a,b,'net0')}
proxy=[s for s in positive if s['participationShare']>.01]
unconfirmed=[x|measure(x,5)for x in fades];fades5=[x for x in unconfirmed if 'net0'in x and x['primary']]
fadeControl=dict(all=len(fades),primary=sum(x['primary']for x in fades),statuses=Counter(x['status']for x in unconfirmed if x['primary']),eligible=summary(fades5,5),breakMinusFade=paired(positive,fades5,'net0'))
single=Counter(x['code']for x in positive)
extra=dict(N=len(positive),participationOver1Pct=len(proxy),maxVolumeFraction=round(max(x['participationShare']for x in positive),8),maxSameName=max(single.values()),uniqueSymbols=len(single),feesYuan=sum(x['feeC']for x in positive)/100,adverseAtLeast5Pct=sum(x['worstBp']<=-500 for x in positive))
total=dict(planSha=digest(f),originalPlanSha=digest(base/'plan.json'),sourceSha=digest(source),first=days[start],last=days[-1],priorSessions=start,calendarSessions=n,rows=len(allcodes)*60,
  selectionCount=len(allcodes),selectionSha=digest(O/'extension-selection.json'),allBreakoutStatuses=examined,byHorizon=byH,comparisons=comp,halfAndExposure=strata,highOnlyFades=fadeControl,stressDetails=extra,
  privateLedgerSHA256={p:digest(D/p)for p in ('extended-signals.csv','extended-targets.csv')})
dump('extension-results.json',total)
print('grid',examined)
print('h5',byH[5]['status'],byH[5]['groups']['1.2'])
print('paired',comp['allBreakouts_grossBp'],comp['exclusive_net0'],comp['exclusive_industry_liquidity'])
print('fades',fadeControl)
