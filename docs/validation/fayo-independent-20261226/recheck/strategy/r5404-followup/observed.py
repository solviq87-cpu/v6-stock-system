"""Reconcile the original 43-stock universe with retained raw signals, sparse prices, and next-day labels."""
from pathlib import Path
from decimal import Decimal as D,ROUND_HALF_UP
from datetime import datetime as T,timezone,timedelta
from collections import Counter
import os,sys,json,csv,hashlib,statistics as st
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;S=O.parent/'r5404';R=Path(sys.argv[1]);P=Path(os.environ['FAYO_PRIVATE'])/'relay'
J=lambda p:json.loads(p.read_bytes());H=lambda f:hashlib.sha256(f.read_bytes()).hexdigest();plan=J(O/'plan.json')
def get(k):
 f=R/'docs/validation'/('fayo-1149-'+k+'.json')
 assert H(f)==plan['source'][k]
 return J(f)
def cents(v):
 x=D(str(v))*100;assert x==int(x);return int(x)
def bp(a,b):return round(10000*(a/b-1),6)
def t(x):return T.fromtimestamp(x/1000,timezone(timedelta(hours=8))).strftime('%H:%M:%S.%f')[:12]
def cut(x):return int(T.fromisoformat('2026-12-21T'+x+'+08:00').timestamp()*1000)
q=J(P/'bars.json');assert H(P/'bars.json')==J(S/'inputs.json')['privateBars']
symbols=plan['originalSorted'];assert len(symbols)==len(set(symbols))==43 and sorted(set(q)&set(symbols))==plan['previouslyHeld']
dates=['2026-12-'+str(i)for i in range(21,26)]
receipts=[];last=T.fromisoformat(J(P/'sh4.raw.json')['receivedAt'])
for i,codes in enumerate(plan['shanghaiBatches'],5):
 f=P/('sh'+str(i)+'.raw');m=J(Path(str(f)+'.json'))
 assert m['status']==200 and m['validBatch']and m['sha256']==H(f)and m['size']==f.stat().st_size
 start,end=[T.fromisoformat(m[k]) for k in ('requestAt','receivedAt')];assert start>=T.fromisoformat(plan['at']) and (start-last).total_seconds()>=20 and end>=start;last=end
 receipts.append({k:m[k]for k in ('status','requestAt','receivedAt','sha256','size')})
 rr=json.loads(f.read_bytes().decode('gb18030'));assert sorted(v['code'][3:]for v in rr)==codes
 for e in rr:
  c=e['code'][3:];assert c not in q and e['status']==0
  q[c]={}
  for d,o,z,delta,pct,l,h,v,*rest in e['hq']:
   assert d not in q[c]and D(v)>0 and 0<cents(l)<=min(cents(o),cents(z))<=max(cents(o),cents(z))<=cents(h)
   q[c][d]=dict(p=cents(z)-cents(delta),o=cents(o),c=cents(z),h=cents(h),l=cents(l))
  assert sorted(q[c])==dates
absent=[(s,d) for s in symbols for d in dates if d not in q[s]]
assert absent==[('603360','2026-12-22')]
series=[]
for c in symbols:
 last=None
 for d in dates:
  if d not in q[c]:continue
  r=q[c][d]
  if last and last!=r['p']:series.append([c,d])
  last=r['c']
assert not series,series
fresh=get('auction199');old=get('review181');a={r['code']:r for r in fresh['rows']};v={r['code']:r for r in old['rows']}
overlap=sorted(set(a)&set(v))
assert len(overlap)==10 and all(a[x]==v[x]for x in overlap)
sig={**v,**a}
assert len(sig)==26
ids=get('pool183')['rows'][0]
pools=set(ids['codes']);assert len(pools)==16 and set(sig)&pools=={'603383'}
again=get('followup201')['batches']
assert [len(b['points'])for b in again]==[24,42,42] and set(again[1]['points'])==set(again[2]['points'])==set(symbols)-{'603069'}
out=dict(pin=plan['pin'],plan=H(O/'plan.json'),earlier=H(S/'inputs.json'),receipts=receipts,slots=len(symbols)*len(dates),absent=absent,previousCloseBreaks=series,older=len(v),subset=len(a),identical=overlap,signalRows=len(sig),byPhase=Counter(x['auctionSignalEvidence']['phase']for x in sig.values()),onlyScreen=sorted(pools-set(sig)),onlyFollow=sorted(set(symbols)-set(sig)-pools),screenAt=ids['data']['auctionEvidence']['publishedAt'],archiveNote='The 25-row earlier log has a different digest. The ten overlaps agree. Remaining records from that log establish earlier evidence, not byte identity with the missing members of the later 43.')
pts={c:[]for c in symbols};snap=[];out['checks']=[];prints={};off=[];comparisons=0
for j,b in enumerate(again):
 assert b['hashes']['auction_log.json']==plan['originalArchive'] and not b['live'] and not b['verifiedOutcome'] and b['pushCalls']==0
 choices=b['points'];block=[]
 for c,x in choices.items():
  m=x.get('matchedPrint');day=dates[0];z=q[c][day];pr=cents(x['price'])
  assert x['code']==c and x['status']=='historical-observation'and x['day']==day and x['priceBasis']=='unadjusted'and x['source']=='tencent'
  assert x['researchOnly'] and not x['canTrade'] and not x['canNotify'] and x['snapshotVersion']==b['version']
  assert cut('09:30:00')<=x['quoteAt']<=x['receivedAt']<=x['publishedAt']==b['at']
  assert x['availableAt']==max(b['at'],m['knownAt'] if m else 0)
  assert x['direction']==('above'if x['price']>x['open']else 'below'if x['price']<x['open']else 'flat')
  assert abs(x['fromOpenPct']-(x['price']/x['open']-1)*100)<=0.00000051 and abs(x['openingGapPct']-(x['open']/x['preClose']-1)*100)<=0.00000051
  quoteChecked,costChecked=z['o']==cents(x['open'])and z['p']==cents(x['preClose']),z['l']<=pr<=z['h']
  if not quoteChecked or not costChecked:off.append(dict(code=c,batch=j,priceBaseOK=quoteChecked,insideDay=costChecked))
  if c in sig:
   e=sig[c]['auctionSignalEvidence']
   assert x['quoteAt']>e['recordedAt'] and (e['phase']<3)==bool(m)
   if not m:assert e['price']==x['open'] and e['source']==x['source']
   comparisons+=1
  if m:
   assert m['price']==x['open']and m['quoteAt']==cut('09:25:00') and m['knownAt']>=m['quoteAt']
   assert abs(m['price']*100*m['lots']-m['amountYuan'])<=100*m['price']
   assert prints.setdefault(c,m)==m
  point=dict(code=c,batch=j,quote=t(x['quoteAt']),received=t(x['receivedAt']),published=t(b['at']),available=t(x['availableAt']),knownByBatch=x['availableAt']<=b['at'],quoteToAvailabilityMs=x['availableAt']-x['quoteAt'],matchedPrint=bool(m),direction=x['direction'],fromOpenBp=bp(pr,z['o']),referenceMatch=quoteChecked,inDailyRange=costChecked)
  pts[c].append(point);block.append(point);snap.append(point)
 at=[x for x in block if x['knownByBatch']]
 out['checks'].append(dict(index=j,publication=t(b['at']),latestAvailability=max(x['available']for x in block),observed=len(block),knownAtPublication=len(at),matchedPrints=sum(x['matchedPrint']for x in block),delayedPrints=sorted(x['code']for x in block if not x['knownByBatch']),allDirections=Counter(x['direction']for x in block),atPublication=Counter(x['direction']for x in at),within15s=sum(x['quoteToAvailabilityMs']<=15000 for x in block),full15sAndAtPublication=sum(x['quoteToAvailabilityMs']<=15000 for x in at),unavailable=43-len(block),earliestQuote=min(x['quote']for x in block),latestQuote=max(x['quote']for x in block)))
out['conflicts']=off;out['originalClockCompared']=comparisons
out['prints']={c:dict(available=t(m['knownAt']),lagFrom0925ms=m['knownAt']-m['quoteAt'])for c,m in sorted(prints.items())}
print('checks',out['checks']);print('conflicts',off,'clock',comparisons)
assert not off and len(prints)==6
mat=get('auction-mature');assert mat['sourceHash']==plan['source']['auction199'] and sorted(mat['daily'])==sorted(a)
mD={};out['adjustedReference']=dict(source=mat['source'],basis=mat['adjust'],comparison='Numerical comparison only. Equal prices do not turn qfq into a contemporaneous unadjusted receipt.')
for c,p in mat['daily'].items():
 assert p['signal']['date']=='20261221' and p['next']['date']=='20261222'
 same={}
 for side,d in zip(('signal','next'),dates[:2]):
  same[side]=sum(cents(p[side][k])==q[c][d][k[0]]for k in ('open','high','low','close'))
 r0=bp(q[c][dates[1]]['c'],q[c][dates[0]]['c'])
 mD[c]=dict(fields=same,deltaBp=round(100*p['pct']-r0,6),receiptLagAfterCloseMs=p['receivedAt']-cut('15:00:00')-86400000)
out['adjustedReference']['daily']=mD
sides=['a','b','c'];rows=[];out['rawChecks']=[];kind=lambda p,o:'below'if p<o else'above'if p>o else'flat'
for c in symbols:
 x=q[c][dates[0]];p=x['p'];o=x['o'];z=x['c'];assert p and o and z
 e=sig[c]['auctionSignalEvidence'] if c in sig else None
 d=dict(code=c,inEarlier=c in v,inExport=c in a,inScreen=c in pools,phase=e['phase'] if e else None,origin='original'if e else 'screen-only'if c in pools else 'followup-only',directionFirstUnknown=None if e else True,signalBp=None,firstKnown=None,openingBp=bp(o,p),strongOpening=100*o>=103*p,closeFromOpenBp=bp(z,o),closeDirection=kind(z,o),latePrintAtFirst=False)
 if e:
  assert e['quoteAt']<=e['receivedAt']<=e['observedAt']<=e['recordedAt']
  d.update(signalBp=bp(cents(e['price']),p),firstKnown=t(e['recordedAt']),strongSignal=100*cents(e['price'])>=103*p,signalMatchesOpen=cents(e['price'])==o)
  out['rawChecks'].append(dict(code=c,phase=e['phase'],signalPctErrorBp=round(100*sig[c]['auctionPct']-d['signalBp'],6),declaredMatch=abs(d['signalBp']-100*sig[c]['auctionPct'])<=0.500001,recordedBeforeOpen=e['recordedAt']<cut('09:30:00')))
 for j,k in enumerate(sides):
  q0=next((r for r in pts[c]if r['batch']==j),None)
  d[k+'Direction']=q0['direction']if q0 else None
  d[k+'FromOpenBp']=q0['fromOpenBp']if q0 else None
  if j==0 and q0:d['latePrintAtFirst']=not q0['knownByBatch']
 for lag in [1,3,4]:
  cur=q[c].get(dates[lag]);d['t'+str(lag)+'Bp']=bp(cur['c'],z) if cur else None
 d.update(t5='immature',t1='observed'if d['t1Bp']is not None else 'suspended',firstUnobservedReason='opening-required'if c=='603069'else'before-record'if not d['aDirection']else None)
 rows.append(d)
def cohort(rs):
 def directions(f):return Counter(r[f+'Direction'] or 'unknown'for r in rs)
 z=dict(n=len(rs),strongOpen=sum(r['strongOpening']for r in rs),closedBelowOpen=sum(r['closeDirection']=='below' for r in rs),byClock={k:directions(k) for k in sides},closed=Counter(r['closeDirection']for r in rs),meanToCloseBp=round(st.mean(r['closeFromOpenBp']for r in rs),6)if rs else None)
 for lag in [1,3,4]:
  vals=[r['t'+str(lag)+'Bp']for r in rs if r['t'+str(lag)+'Bp']is not None]
  z['t'+str(lag)]=dict(n=len(vals),meanBp=round(st.mean(vals),6)if vals else None,below=sum(v<0 for v in vals),above=sum(v>0 for v in vals))
 return z
subsets={'full':rows,'earlier':[r for r in rows if r['inEarlier']],'raw':[r for r in rows if r['phase']],'priorIndicative':[r for r in rows if r['phase']in(1,2)],'postMatch':[r for r in rows if r['phase']==3],'priorStrong':[r for r in rows if r.get('strongSignal') and r['phase']in(1,2)],'strongSignal':[r for r in rows if r.get('strongSignal')],'opening3':[r for r in rows if r['strongOpening']],'opening3Tracked':[r for r in rows if r['strongOpening'] and r['bDirection']],'openingOther':[r for r in rows if not r['strongOpening']],'tracked':[r for r in rows if r['bDirection']],'common24':[r for r in rows if r['aDirection']],'common20':[r for r in rows if r['aDirection']and not r['latePrintAtFirst']]}
for k in sides:
 for direction in ['above','below','flat']:
  subsets[k+'-'+direction]=[r for r in rows if r[k+'Direction']==direction]
out['groups']={k:cohort(vs)for k,vs in subsets.items()}
out['transitions']={k:Counter((r[i+'Direction']or 'unknown')+'->'+(r[j+'Direction']or 'unknown') for r in rs) for k,rs,i,j in [('firstToSecond',subsets['common24'],'a','b'),('secondToThird',subsets['tracked'],'b','c'),('secondToClose',subsets['tracked'],'b','close'),('thirdToClose',subsets['tracked'],'c','close')]}
def save(n,trace):
 p=O/n;fields=list(dict.fromkeys(k for r in trace for k in r))
 with p.open('w',newline='')as f:
  w=csv.DictWriter(f,fieldnames=fields,lineterminator='\n');w.writeheader();w.writerows(trace)
 return H(p)
out['slotsFile']=save('points.csv',snap);out['symbolsFile']=save('symbols.csv',rows)
out['limitations']='A, B, C are historical batches, not continuous observations. Late prints combined only at the latest receipt. 15 s groups are descriptive only. Earlier signals and the 16-name screen are separate snapshots. Missing signals do not inherit a phase or a decision. The high-open grouping uses actual daily prices, not always a known input. Returns are raw close-to-close changes, not transactions or cost-adjusted performance.'
(O/'observed.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print('groups',[(k,v['n'],v['strongOpen'],v['closedBelowOpen'])for k,v in out['groups'].items()])
print(out['transitions']);print('maturity',sum(sum(v['fields'].values())for v in mD.values()),[r for r in out['rawChecks']if not r['declaredMatch']])
