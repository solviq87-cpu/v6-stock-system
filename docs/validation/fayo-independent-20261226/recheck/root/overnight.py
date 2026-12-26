"""Fixed historical protocol: SZSE main-board limit-close vs intraday-touch. No runtime signals or dependencies on subsequent membership.
python overnight.py PRIVATE_STUDY MARKET_PRIVATE_DIRECTORY OUT
"""
from pathlib import Path
from collections import Counter,defaultdict
from datetime import datetime
from decimal import Decimal as D
import statistics as st
import json,re,sys,hashlib,random,math,csv,base64
cache,market,out=map(Path,sys.argv[1:])
def read(f):return json.loads(f.read_bytes())
def sha(b):return hashlib.sha256(b).hexdigest()
def check(o):return sha(json.dumps(o,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode())
def writecsv(name,lines):
 with (out/name).open('w',newline='') as fp:
  f=csv.DictWriter(fp,list(lines[0]),lineterminator='\n')
  f.writeheader();f.writerows(lines)
def num(x):return None if x is None else round(x,6)
def avg(a):return num(st.fmean(a)) if a else None
def qtile(a,p):
 if not a:return None
 a=sorted(a);k=p*(len(a)-1);i=int(k)
 return num(a[i]+(k-i)*(a[min(len(a)-1,i+1)]-a[i]))
def pct(a,b):return 100*(a-b)/b
assert __debug__
plan=sha((out/'overnight-plan.md').read_bytes())
assert plan==(out/'overnight-freeze.txt').read_text().split()[0]
assert read(out/'cross-venue.json')['cacheSha256']==sha((cache/'venue.json').read_bytes())
assert read(out/'memo.json')['events']==sha((cache/'memo.json').read_bytes())
src=read(cache/'venue.json')
days=src['days'];dates=days[-60:];q=src['quotes'];master=src['master']
assert len(days)==84 and dates[0]=='2026-09-28' and dates[-1]=='2026-12-25'
memo=read(cache/'memo.json')
assert memo['days']==days
disclosed={day:set(a) for day,a in memo['events'].items()}
changed={day:set(a['changed']) for day,a in memo['details'].items()}
all_events={day:disclosed[day]|changed[day] for day in days}
assert sum(len(set(changed[d])-disclosed[d]) for d in days)==1
def bands(pre):return (pre*11+5)//10,(pre*9+5)//10
def reason(day,c):
 if c not in q[day]:return 'absent'
 n,p,o,h,l,z,pct0,v=q[day][c]
 if re.match(r'^(?:S)?\*?ST|^(?:SST|PT)',n,re.I):return 'risk'
 if '退' in n:return 'delist'
 if c not in master or not master[c][0]:return 'listingUnknown'
 idx=days.index(day)
 first=master[c][0]
 if n.startswith(('N','C')) or (first>=days[0] and first>days[max(0,idx-5)]):return 'ipo'
 if not v:return 'noVolume'
 if None in (p,o,h,l,z,v) or min(p,o,h,l,z)<=0 or l>min(o,z) or h<max(o,z):return 'invalid'
 u,d=bands(p)
 if h>u or l<d:return 'outOfBand'
 return None
def cohort(end):
 events=[];summ=[];ext=[]
 for day in dates:
  if day>end:break
  prev=days[days.index(day)-1];ca=Counter()
  for c,row in sorted(q[day].items()):
   if not c.startswith('00'):continue
   ca['main']+=1
   why=reason(day,c)
   if why:ca[why]+=1;continue
   ca['eligible']+=1
   n,p,o,h,l,z,pct0,v=row
   u,d=bands(p)
   if h!=u:continue
   ca['touch']+=1
   group='sealed' if z==u else 'broken';ca[group]+=1
   if l==d:
    order='upperFirst' if o==u else 'lowerFirst' if o==d else 'unknownOrder'
    ext.append({'day':day,'symbol':c,'open':o,'upper':u,'lower':d,'order':order,'closeAt':'upper' if z==u else 'lower' if z==d else 'between'})
   # The categorical prefix only uses bars available up to the signal date.
   # Ex-date notices are joined later for outcome comparability, never as a feature.
   pq=q[prev].get(c)
   streak=vol='unknown'
   if pq and reason(prev,c) is None and pq[5]==p:
    streak='repeat' if bands(pq[1])[0]==p else 'notRepeat'
    vol='higher' if v>pq[7] else 'lower' if v<pq[7] else 'same'
   events.append(dict(day=day,symbol=c,group=group,price=z,streak=streak,volume=vol,singlePrice=h==l))
  assert ca['touch']==ca['sealed']+ca['broken'] and ca['eligible']<=ca['main']
  summ.append({k:day if k=='day' else ca[k] for k in ('day','main','risk','delist','listingUnknown','ipo','noVolume','invalid','outOfBand','eligible','touch','sealed','broken')})
 return events,summ,ext
events,stats,ext=cohort(dates[-1])
assert len(events)==len({(e['day'],e['symbol']) for e in events})
saved=q
q={k:v for k,v in saved.items() if k<=dates[39]}
early=cohort(dates[39])
assert early[0]==[e for e in events if e['day']<=dates[39]]
q=saved
signature=check(events)
def after(e):
 day=e['day'];c=e['symbol'];k=dates.index(day)
 if k==59:return dict(status='unmatured')
 if k==39:return dict(status='crossBoundary')
 target=dates[k+1]
 if c not in q[target]:return dict(status='absent')
 row=q[target][c]
 why=reason(target,c)
 if why:return dict(status=why)
 n,p,o,h,l,z,pct0,v=row
 if c in all_events[target]:return dict(status='corporateOrPriceChange')
 if p!=e['price']:return dict(status='referenceBreak')
 u,d=bands(p)
 # Exact cents for all endpoint comparisons. No gap or low is a trade.
 return dict(status='observed',target=target,gap3=int(100*o<=97*p),gap5=int(100*o<=95*p),
    opening=pct(o,p),adverseFromClose=min(0,pct(l,p)),adverseFromOpen=pct(l,o),closeReturn=pct(z,p),
    recovered=int(z>=p),singleDown=int(h==l==d),underwater3=int(100*l<=97*p),underwater5=int(100*l<=95*p))
labels=[dict(e,**after(e)) for e in events]
assert check(events)==signature
assert all(r['gap5']<=r['gap3']<=r['underwater3'] and r['gap5']<=r['underwater5'] for r in labels if r['status']=='observed')
tally=Counter(r['status'] for r in labels)
def summary(rows):
 o=[r for r in rows if r['status']=='observed'];n=len(o)
 hit=lambda key:sum(r[key] for r in o)
 frac=lambda k:num(hit(k)*100/n) if n else None
 lo=[r for r in o if r['gap3']]
 return dict(touches=len(rows),securities=len({r['symbol'] for r in rows}),observed=n,days=len({r['day'] for r in o}),
    gap3=hit('gap3'),pct3=frac('gap3'),gap5=hit('gap5'),pct5=frac('gap5'),
    under3=hit('underwater3'),under5=hit('underwater5'),recovered=hit('recovered'),gap3Recovered=sum(r['recovered'] for r in lo),
    avgOpenPct=avg([r['opening'] for r in o]),meanAdverseFromClosePct=avg([r['adverseFromClose'] for r in o]),
    p10AdverseFromClosePct=qtile([r['adverseFromClose'] for r in o],.1),meanAdverseFromOpenPct=avg([r['adverseFromOpen'] for r in o]),
    closeChangePct=avg([r['closeReturn'] for r in o]),singleDown=hit('singleDown'))
metrics=('gap3','gap5','adverseFromClose','adverseFromOpen','closeReturn','recovered')
def paired(period,groups):
 def differences(day):
  a,b=groups[day]
  if not a or not b:return None
  def mean(rows,k):return st.fmean(r[k] for r in rows)*(100 if k in ('gap3','gap5','recovered') else 1)
  return [mean(a,k)-mean(b,k) for k in metrics]
 diff=[differences(t) for t in period]
 n=sum(x is not None for x in diff)
 if not n:return dict(pairedDays=0)
 rng=random.Random(20261226);cloud=[[] for _ in metrics]
 for _ in range(2000):
  arr=[]
  while len(arr)<len(diff):
   j=rng.randrange(len(diff)-4);arr.extend(diff[j:j+5])
  sample=[x for x in arr[:len(diff)] if x is not None]
  if not sample:continue
  for i,col in enumerate(zip(*sample)):cloud[i].append(st.fmean(col))
 stats={key:dict(deltaPP=avg([r[i] for r in diff if r is not None]),block95=[qtile(cloud[i],.025),qtile(cloud[i],.975)]) for i,key in enumerate(metrics)}
 return dict(pairedDays=n,draws=len(cloud[0]),sealedMinusBroken=stats)
daily=defaultdict(lambda:[[],[]])
for r in labels:
 if r['status']=='observed':daily[r['day']][int(r['group']=='broken')].append(r)
for a in stats:
 day=a['day']
 for j,key in enumerate(['sealed','broken']):
  counts=summary(daily[day][j])
  for metric in ['observed','gap3','gap5','under3','under5','gap3Recovered','singleDown','meanAdverseFromClosePct','meanAdverseFromOpenPct']:
   a[key+'_'+metric]=counts[metric]
slices=[];blocks={}
for name,period in [('all',dates),('first40',dates[:40]),('last20',dates[40:])]:
 inRange=[r for r in labels if r['day'] in period];blocks[name]={'start':period[0],'end':period[-1],'status':Counter(r['status'] for r in inRange),'paired':paired(period,daily)}
 for g in ('sealed','broken'):
  rows=[r for r in inRange if r['group']==g]
  for filt,vals in [('all',['all']),('streak',['repeat','notRepeat','unknown']),('volume',['higher','lower','same','unknown'])]:
   for which in vals:
    subset=rows if filt=='all' else [r for r in rows if r[filt]==which]
    slices.append(dict(period=name,group=g,subset=filt,value=which,**summary(subset)))
assert len(stats)==60 and sum(r['touch'] for r in stats)==len(events)
totals={k:sum(r[k] for r in stats)for k in stats[0] if k!='day' and '_mean' not in k}
assert totals['main']==sum(totals[k] for k in ('risk','delist','listingUnknown','ipo','noVolume','invalid','outOfBand','eligible'))
def compare():
 day=dates[-1];file=market/'local/public-context.json'
 p=read(file)
 assert sha(file.read_bytes())==read(market/'out/public-context.json')['rawResultHash']
 assert p['tradeDate']==p['requestedDate']==day and p['limitPools']['complete'] and not p['limitPools']['overlapDetected']
 pairs={};proof=[]
 for item in p['rawEvidence']:
  if 'getTopicZ' not in item['url']:continue
  b=base64.b64decode(item['data'],validate=True);assert sha(b)==item['sha256']
  data=json.loads(b)
  key='sealed' if 'getTopicZTPool' in item['url'] else 'broken'
  assert data['rc']==0 and str(data['data']['qdate'])==day.replace('-','') and len(data['data']['pool'])==data['data']['tc']
  records=p['limitPools'][key]['records']
  for x,y in zip(data['data']['pool'],records,strict=True):
   c=x['c'];assert c==y['symbol'] and D(str(y['price']))*1000==D(str(x['p']))
   if not c.startswith('00'):continue
   assert q[day][c][5]*10==x['p'] and c not in pairs
   assert str(x['fbt']).zfill(6)==y['firstSealTime']
   if key=='sealed':assert str(x['lbt']).zfill(6)==y['lastSealTime']
   pairs[c]=key
  proof.append(dict(scope=key,allMarkets=len(records),sha=item['sha256'],receivedAt=item['receivedAt']))
 our={r['symbol']:r['group'] for r in events if r['day']==day}
 return dict(day=day,proof=proof,observed=Counter(pairs.values()),calc=Counter(our.values()),matches=sum(our.get(k)==v for k,v in pairs.items()),
  disagreement=[k for k in sorted(our.keys()|pairs.keys()) if our.get(k)!=pairs.get(k)],missingLiveEvidence=True)
cross=compare()
writecsv('overnight-days.csv',stats);writecsv('overnight-groups.csv',slices)
excl={k:Counter(r['status'] for r in labels if r['group']==k)for k in ('sealed','broken')}
data=dict(scope='Only retrospective SZSE ordinary main-board 00. First 40 vs last 20. Late data. Neither ranking nor trading or calibrated predictions.',planSHA256=plan,
  sources={'venue':sha((cache/'venue.json').read_bytes()),'notices':sha((cache/'memo.json').read_bytes())},days=60,totals=totals,states=tally,statusByGroup=excl,
  cohortHash=signature,first40Hash=check(early[0]),first40TruncatedInputsIdentical=True,outcomesHash=check(labels),
  overall=[s for s in slices if s['subset']=='all'],pairedByPeriod=blocks,bootstrap='2000 moving 5-session blocks, noncircular, paired days only, seed 20261226. Gross adverse move and descriptive percentages only.',
  extremeOrder=Counter(r['order'] for r in ext),extremes=ext,comparison=cross,formalSignals=0,addedForwardDays=0)
(out/'overnight.json').write_text(json.dumps(data,ensure_ascii=False,indent=1)+'\n')
(cache/'overnight.json').write_text(json.dumps(labels,ensure_ascii=False)+'\n')
print(totals,excl,cross)
