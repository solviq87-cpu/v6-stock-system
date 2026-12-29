"""Private historical replay. Run in the sample directory with pyarrow 27.
Default offline. --read-missing-ranges requests only the pinned missing ranges.
Local OHLC is private and is not a signal, strategy input or live snapshot.
"""
import datetime, hashlib, json, os, sys, tempfile, urllib.request, urllib.error
from collections import Counter, defaultdict
from pathlib import Path
from zoneinfo import ZoneInfo
import pyarrow.parquet as pq, pyarrow.compute as pc

if not __debug__: raise RuntimeError('Run with assertions enabled')
os.umask(0o077)
source='https://huggingface.co/datasets/cooronxon/AShareTickData/resolve/cf50faff46a1118524c83b386f32e47d710441f4/TickData/Transaction.parquet'
manifest=json.loads(Path(__file__).with_name('slices.json').read_text())
spans=manifest['slices']
assert manifest['url']==source and manifest['size']==332057898
assert len(spans)==15 and sum(b-a+1 for a,b,_ in spans)==30095035
if sys.argv[1:] not in [[],['--read-missing-ranges']]:raise SystemExit('Invalid arguments')
def read(a,b,digest):
 f=Path(f'{a}-{b}.bin')
 if f.exists():data=f.read_bytes()
 else:
  if not sys.argv[1:]:raise SystemExit('Missing local slices. Offline by default.')
  req=urllib.request.Request(source,headers={'Range':f'bytes={a}-{b}','Accept-Encoding':'identity'})
  try:
   with urllib.request.urlopen(req,timeout=20) as h:
    if h.status!=206 or h.getheader('Content-Range')!=f'bytes {a}-{b}/332057898': raise SystemExit('Range unavailable')
    data=h.read(b-a+2)
  except urllib.error.HTTPError as e:raise SystemExit(f'HTTP {e.code}') from None
 assert len(data)==b-a+1 and hashlib.sha256(data).hexdigest()==digest
 if not f.exists():f.write_bytes(data)
 return data

code='000651.XSHE'
day=datetime.date(2026,5,6)
zone=ZoneInfo('Asia/Shanghai')
ticks=[]
checked=Counter()
with tempfile.TemporaryFile(dir='.') as f:
 # Sparse Parquet reader container. Only the required column chunks are present.
 f.write(b'PAR1')
 for a,b,d in spans:
  f.seek(a)
  f.write(read(a,b,d))
 f.flush()
 pf=pq.ParquetFile(f)
 assert pf.metadata.num_row_groups==29
 for i in range(pf.metadata.num_row_groups):
  stats=pf.metadata.row_group(i).column(2).statistics
  assert stats.has_min_max
  if not stats.min<=code<=stats.max:continue
  assert i<7
  fields=['channel','message_number','code','time','price','volume','deal_type']
  if i==0:fields+=['buy_number','sell_number']
  t=pf.read_row_group(i,columns=fields)
  t=t.filter(pc.equal(t['code'],code))
  t=t.filter(pc.equal(pc.day(t['time']),day.day))
  for r in t.to_pylist():
   assert r['code']==code and r['time'].astimezone(zone).date()==day
   if i==0:
    a,b=r['buy_number'],r['sell_number']
    assert (a>0 and b>0) if r['deal_type']=='F' else ((a==0)^(b==0))
    checked[r['deal_type']]+=1
   ticks.append(r)
ticks.sort(key=lambda r:r['message_number'])
assert len(set(r['message_number'] for r in ticks))==len(ticks)
assert len(set(r['channel'] for r in ticks))==1
assert all(r['time']<=s['time'] for r,s in zip(ticks,ticks[1:]))
count=Counter(r['deal_type'] for r in ticks)
assert count=={'4':32290,'F':144733}
opening=[];closing=[];buckets=defaultdict(list);prices={}
for r in ticks:
 t=r['time'].astimezone(zone)
 p=r['price']
 assert r['volume']>0 and r['volume']%1==0
 if r['deal_type']=='4':
  assert p==0
  continue
 assert p>0 and p*100%1==0
 if t.time()==datetime.time(9,25):
  opening.append(p)
  continue
 m=t.hour*60+t.minute
 if t.time()==datetime.time(15,0):
  closing.append(p)
  end=900
 elif 570<=m<690 or 780<=m<897:
  end=m+1
  assert t.microsecond%1000==0
  # Last actual trade by ascending source sequence in this exact millisecond.
  prices[(m*60+t.second)*1000+t.microsecond//1000]=int(p*100)
 else:raise ValueError('Unexpected event time for this fixed archive')
 buckets[end].append(float(p))
assert len(opening)==560 and len(closing)==580 and len(set(opening))==len(set(closing))==1
grid=[*range(571,691),*range(781,901)]
assert set(grid)-set(buckets)=={898,899}
out={'scope':'historical-order-events-only','url':source,'bytes':30095035,'ranges':len(spans),
 'symbol':code,'date':str(day),'eventCounts':dict(count),'firstGroupOrderIdsChecked':dict(checked),
 'excludedOpeningAuction':len(opening),'includedClosingAuction':len(closing),
 'priceScale':'source decimal as-is','quantityUnit':None,'adjustment':None,'receivedAt':None,
 'emptyMinuteEndLabels':['14:58','14:59'],'independentCoverageVerified':False,
 'verifiedLive':False,'canTrade':False,'canNotify':False,'directTradeWindows':{}}
out['historicalTradeChanges']={'nativeSpeed':False,'distinctTradeMs':len(prices)}
for width in (60000,300000):
 pairs=[(t-width,t,(px-prices[t-width])*100/prices[t-width]) for t,px in prices.items() if t-width in prices]
 assert pairs
 a,b,ret=next((v for v in pairs if v[2]),pairs[0])
 def label(ms):return str(datetime.timedelta(milliseconds=ms))
 out['historicalTradeChanges'][str(width)]={'pairs':len(pairs),'nonzero':sum(r!=0 for _,_,r in pairs),
    'example':{'start':label(a),'end':label(b),'returnPct':round(ret,6)}}
for w in [1,5,15,30,60]:
 rows=[]
 for end in grid:
  if (end-(570 if end<=690 else 780))%w:continue
  vals=[p for m in range(end-w+1,end+1) for p in buckets.get(m,[])]
  if vals:rows.append(dict(date=f'{day} {end//60:02}:{end%60:02}',open=vals[0],high=max(vals),low=min(vals),close=vals[-1]))
 data=json.dumps(rows).encode()
 if w>=5:Path('direct-'+str(w)+'.local.json').write_bytes(data)
 if w<=5:Path('minutes.local.json' if w==1 else 'five.local.json').write_bytes(data)
 out['directTradeWindows'][str(w)]={'bars':len(rows),'sha256':hashlib.sha256(data).hexdigest()}
print(json.dumps(out,indent=2))
