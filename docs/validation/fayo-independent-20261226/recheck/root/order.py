"""Compare same-session bar endpoints and daily exchange prices for 18.a. No quote or order publication.
python order.py PRIVATE_STUDY PRIVATE_INTRADAY OUT
"""
import csv,json,sys,hashlib,re
from pathlib import Path
from decimal import Decimal as D
from collections import defaultdict,Counter
from urllib.parse import urlparse,parse_qs
from datetime import datetime,timezone
assert __debug__
store,raw,out=map(Path,sys.argv[1:])
def read(p):return json.loads(p.read_bytes())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def utc(t):return datetime.fromtimestamp(t/1000,timezone.utc).isoformat(timespec='milliseconds')
def cents(s):
 x=D(s)*100
 assert x==int(x) and x>0
 return int(x)
def csvwrite(name,rows):
 with (out/name).open('w',encoding='utf8',newline='') as fp:
  f=csv.DictWriter(fp,fieldnames=list(rows[0]),lineterminator='\n')
  f.writeheader();f.writerows(rows)
src=read(out/'overnight.json')
assert src['sources']['venue']==sha(store/'venue.json')
v=read(store/'venue.json');days=v['days'][-60:];quotes=v['quotes']
assert len(days)==60
def required(scale):
 values=[t for m in (570,780) for t in range(m+scale,m+121,scale)]
 return [f'{t//60:02}:{t%60:02}' for t in values]
def parse(f):
 m=read(f);c=m['code'];scale=m['scale']
 assert re.fullmatch('00[0-9]{4}',c) and scale in (5,15,30)
 u=urlparse(m['url']);q=parse_qs(u.query,strict_parsing=True)
 assert u.scheme=='https' and u.netloc=='quotes.sina.cn' and u.path.endswith('/CN_MarketDataService.getKLineData')
 assert q['symbol']==['sz'+c] and q['scale']==[str(scale)] and q['ma']==['no']
 if m.get('status')!=200:
  assert 'failedAt' in m and m['request']<=m['failedAt']
  failures.append(dict(symbol=c,scale=scale,http=m.get('http'),end=utc(m['failedAt']),reason=m['error']))
  return
 b=f.with_suffix('')
 assert sha(b)==m['sha256'] and b.stat().st_size==m['bytes'] and m['receivedAt']>=m['request']
 j=read(b)['result'];r=j['data'];assert j['status']['code']==0 and m['rows']==len(r)<=int(q['datalen'][0])
 assert m['startDay']==r[0]['day'] and m['endDay']==r[-1]['day'] and m['endDay'][:10]<=days[-1]
 assert all(a['day']<b['day'] for a,b in zip(r,r[1:]))
 sources.append(dict(symbol=c,scale=scale,request=utc(m['request']),received=utc(m['receivedAt']),rows=len(r),
              first=m['startDay'],last=m['endDay'],sha256=m['sha256'],sameDayExchangePrices=0,priceMismatches=0,volumeEqual=0,missingSessions=0))
 ref=sources[-1]
 ds=defaultdict(list)
 for a in r:
  d,ts=a['day'].split(' ')
  if d not in days:continue
  assert ts.endswith(':00')
  o,h,l,z=[cents(a[k]) for k in ['open','high','low','close']]
  vol=D(a['volume'])
  assert vol==int(vol)>=0 and l<=min(o,z)<=max(o,z)<=h
  ds[d].append((ts[:-3],o,h,l,z,int(vol)))
 window=days if scale==30 else [d for d in days if d>=r[0]['day'][:10]]
 for day in window:
  key=c,day,scale
  assert key not in groups
  a=ds.get(day)
  if not a:
   ref['missingSessions']+=1
   absent['zeroVolume' if quotes[day].get(c,[1])[-1]==0 else 'other']+=1
   continue
  assert [item[0] for item in a]==required(scale)
  n,p,o,h,l,z,pct,v=quotes[day][c]
  aligned=(a[0][1],max(x[2] for x in a),min(x[3] for x in a),a[-1][4])==(o,h,l,z)
  ref['sameDayExchangePrices' if aligned else 'priceMismatches']+=1
  qty=sum(x[5] for x in a)
  ref['volumeEqual']+=int(qty==v)
  groups[key]=dict(bars=a,aligned=aligned,zero=sum(x[5]==0 for x in a),delta=qty-v)
groups={};sources=[];failures=[];absent=Counter()
for f in sorted(raw.glob('*.json.receipt')):parse(f)
def classify(c,day,scale):
 key=c,day,scale
 if key not in groups:return {'status':'unavailable'}
 first=groups[key]; a=first['bars']
 if not first['aligned']:return {'status':'differentDailyPrices'}
 n,p,o,h,l,z,pct,v=quotes[day][c]
 u,d=(p*11+5)//10,(p*9+5)//10
 upper=[x for x in a if x[2]==u and x[5]>0]
 lower=[x for x in a if x[3]==d and x[5]>0]
 # Minutes marked zero volume do not prove an actual boundary print.
 if not upper or not lower:
  order='oneSideOrUnknown'
 elif upper[0][0]==lower[0][0]:
  op=upper[0][1]
  order='upperFirst' if op==u else 'lowerFirst' if op==d else 'sameBarUnknown'
 else:order='upperFirst' if upper[0][0]<lower[0][0] else 'lowerFirst'
 return dict(status='matched',order=order,firstUpperBarEnd=upper[0][0] if upper else None,
  firstLowerBarEnd=lower[0][0] if lower else None,positiveBars=len(a)-first['zero'],
  closeOfFirstUpperAtUpper=upper[0][4]==u if upper else None,closeOfFirstLowerAtLower=lower[0][4]==d if lower else None,
  aggregateQuantityMatches=first['delta']==0)
rows=[]
for e in src['extremes']:
 day=e['day'];c=e['symbol']
 assert day in days and quotes[day][c][3:5]==[e['upper'],e['lower']]
 r=classify(c,day,30);refine=None
 if r.get('order')=='sameBarUnknown' and (c,day,15) in groups:
  refine=classify(c,day,15)
  x=groups[(c,day,30)]['bars'];y=groups[(c,day,15)]['bars']
  for i,b in enumerate(x):
   left,right=y[2*i:2*i+2]
   assert b[0:5]==(right[0],left[1],max(left[2],right[2]),min(left[3],right[3]),right[4])
 if e['order']!='unknownOrder' and r.get('status')=='matched':assert e['order']==r['order']
 r2=refine if refine and refine['status']=='matched' else r
 rows.append(dict(day=day,symbol=c,closeAt=e['closeAt'],dailyOrder=e['order'],status=r2['status'],
   base30=r.get('order'),scale=15 if r2 is refine else 30,order=r2.get('order','unknown'),
   **{k:r2.get(k) for k in ['firstUpperBarEnd','firstLowerBarEnd','positiveBars','closeOfFirstUpperAtUpper','closeOfFirstLowerAtLower','aggregateQuantityMatches']}))
touch=[]
for c in src['comparison']['disagreement']:
 day=src['comparison']['day'];p=quotes[day][c][1]
 assert quotes[day][c][3]==(p*11+5)//10 and quotes[day][c][5]<quotes[day][c][3]
 obs=classify(c,day,5)
 touch.append(dict(day=day,symbol=c,**obs))
proof=dict(scope='Retrospective. Identity by request plus exact same-day exchange OHLC. No per-bar code, stated unit, original auction, queue, execution or live signal. Bar-end clock is not a tick timestamp.',
 source=sha(out/'overnight.json'),sourceFiles=len(sources),sourceBars=sum(r['rows'] for r in sources),failures=failures,
 overlaps=len(groups),missingSessions=absent,aligned=sum(v['aligned'] for v in groups.values()),
 check30=Counter(r['status'] for r in rows),order30=Counter(r['base30'] for r in rows),
 direction=Counter(r['order'] for r in rows),closes=Counter(r['order']+'-'+r['closeAt'] for r in rows),
 newResolved=sum(r['dailyOrder']=='unknownOrder' and r['order'] in ('upperFirst','lowerFirst') for r in rows),timeUnit='Asia/Shanghai bar end',
 quantityMatched=sum(r['aggregateQuantityMatches'] is True for r in rows),poolDisagreement=touch)
assert len(rows)==len(src['extremes'])
csvwrite('order.csv',rows);csvwrite('order-inputs.csv',sources)
(out/'order.json').write_text(json.dumps(proof,ensure_ascii=False,indent=1)+'\n')
print(proof['check30'],proof['direction'],proof['closes'],proof['newResolved'],proof['overlaps'],proof['aligned'])
