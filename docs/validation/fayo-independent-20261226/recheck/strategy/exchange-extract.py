"""Extract a bounded, hash-checked subset from the market workstream's SZSE original xlsx."""
from pathlib import Path
from decimal import Decimal
from hashlib import sha256
from datetime import datetime
from collections import Counter,defaultdict
import csv,sys,openpyxl,json,warnings,gzip
if not __debug__:raise RuntimeError('Enable asserts')
C,S,O=map(Path,sys.argv[1:4]);here=Path(__file__).resolve().parent
read=lambda p:json.loads(p.read_bytes())
root=C/'docs/validation'
warnings.filterwarnings('ignore',category=UserWarning,module='openpyxl')
cal=[i['date'] for i in read(C/'V6_BO/config/research-calendar-2026.json')['sessions'] if i['open'] and i['date']<='2026-12-25'][-60:]
roster=read(root/'fayo-data-capability-20261211/real-intake-20261212/securities.json')['rows']
wb={i['symbol'] for i in read(root/'fayo-wb122-real-market-input-20261225.json')['stocks']}
choices=[i['symbol'] for i in roster if i['exchange']=='SZSE' and i.get('boardAtObservation')=='主板' and i.get('shareClass')=='A' and i['reportedStatus']=='listed' and i['symbol'] not in wb and i.get('declaredListingDate') and i['declaredListingDate']<'2023-01-01' and not any(s in i['nameAtObservation'].upper() for s in ['ST','退'])]
choices.sort(key=lambda code:sha256(('independent-168|'+code).encode()).hexdigest())
assert choices[:24]==read(here/'selection-codes.json')['selection']
codes=choices[:192];selected=set(codes)|wb
exchange=[];inputs=[];breadth=defaultdict(Counter);records=set();indices={}
def integer(x,shift=2):
 if not x or x in ('--','-'):return None
 val=Decimal(x.replace(',',''))*10**shift
 assert val.to_integral()==val
 return int(val)
for p in sorted(S.glob('*2026-*.xlsx')):
 if not p.name.startswith(('quotes','indices')):continue
 md=read(p.with_suffix('.xlsx.meta'))
 if not any(md['name'][-25:-15]<=day<=md['name'][-15:-5] for day in cal):continue
 assert md['sha256']==sha256(p.read_bytes()).hexdigest()
 at=round(1000*datetime.fromisoformat(md['knownAt']).timestamp())
 src=openpyxl.load_workbook(p,read_only=True);s=src.active;s.reset_dimensions();lines=iter(s.values);head=next(lines);add=0;num=0
 assert head[3:8]==('前收','开盘','最高','最低','今收')
 if p.name.startswith('quotes'):assert head[9:11]==('成交量(万股)','成交金额(万元)')
 for row in lines:
  num+=1
  d,code,name=row[:3]
  if d not in cal:continue
  if p.name.startswith('indices'):
   if code!='399001':continue
   assert d not in indices and name=='深证成指'
   indices[d]=integer(row[8])/100;add+=1;continue
  if not code.startswith(('00','30')):continue
  assert (d,code) not in records;records.add((d,code))
  b=breadth[d];b['aRows']+=1
  pre,op,hi,lo,cl,pct=map(integer,row[3:9]);v=integer(row[9],4);am=integer(row[10],4)
  if code in selected:
   exchange.append([code,d,name,pre,op,hi,lo,cl,pct,v,am,at]);add+=1
  if any(i is None or i<=0 for i in (pre,op,hi,lo,cl,v,am)) or not hi>=max(op,cl)>=min(op,cl)>=lo:
   b['invalid']+=1;continue
  b['valid']+=1;b['advancers' if cl>pre else 'decliners' if cl<pre else 'flat']+=1;b['turnover']+=am
  if pct is not None and pct<=-970:b['down970']+=1
 src.close();inputs.append(dict(name=p.name,sha256=md['sha256'],knownAt=md['knownAt'],url=md['url'],allRows=num,extracted=add))
print('sources',len(inputs),'quotes',len(breadth),'indices',len(indices),'missing',set(cal)-breadth.keys(),set(cal)-indices.keys())
assert list(sorted(breadth))==cal==list(sorted(indices))
series=[]
for d in cal:
 b=breadth[d];assert b['advancers']+b['decliners']+b['flat']==b['valid']==b['aRows']-b['invalid']
 series.append(dict(date=d,indexReturnPct=indices[d],**{k:b[k] for k in ('aRows','valid','invalid','advancers','decliners','flat','turnover','down970')}))
result=dict(source='SZSE historical only 2026-12-26 retrieval',inputs=inputs,series=series,learnCodes=codes,fields=['code','date','name','prevC','openC','highC','lowC','closeC','retBp','volShares','amtYuan','knownAtMs'],rows=sorted(exchange))
(O/'exchange.json.gz').write_bytes(gzip.compress(json.dumps(result,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
print(len(exchange),sum(s['valid'] for s in series))
