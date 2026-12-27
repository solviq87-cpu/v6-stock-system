"""Full 12/21 high-opening subset, grouped on the actual open. Price paths observed in five-minute bars only."""
from pathlib import Path
import os,hashlib,sys,statistics as st,json,csv
from datetime import datetime as T,timezone,timedelta
from collections import Counter
from decimal import Decimal as D
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;S=O.parent/'r5404';P=Path(os.environ['FAYO_PRIVATE'])/'relay'
R=Path(sys.argv[1]);J=lambda f:json.loads(f.read_bytes());H=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
plan=J(O/'plan.json');obs=J(O/'observed.json');prev=J(S/'minutes.json')
assert obs['plan']==H(O/'plan.json') and obs['symbolsFile']==H(O/'symbols.csv') and prev['derived']==H(S/'minutes.csv')
old=J(P/'bars.json');assert H(P/'bars.json')==J(S/'inputs.json')['privateBars']
rows={r['code']:r for r in csv.DictReader((O/'symbols.csv').open())}
prior=J(P/'high-open-minutes.json');assert prior['trigger']==H(O/'symbols.csv') and prior['archive']==plan['source']['followup201']
assert prior['governor']==H(R/'V6_BO/src/core/market-request-governor.js')and prior['boundSource']==H(R/'V6_BO/src/core/research-curl-bytes.js')
high=sorted(k for k,v in rows.items() if v['strongOpening']=='True')
assert len(high)==8 and set(high)-set(prior['names'])=={'603069'} and len(prior['names'])==7
groups=set(k for k,v in rows.items()if v['inExport']=='True')|set(high)
assert len(groups)==18
au=R/'docs/validation/fayo-1149-followup201.json';assert H(au)==plan['source']['followup201'];sparse=J(au)['batches']
utc=lambda x:T.fromtimestamp(x/1000,timezone.utc).isoformat(timespec='milliseconds')
def cents(x):
 v=D(str(x))*100;assert v==int(v);return int(v)
def bp(a,b):return round(10000*(a-b)/b,6)
def idx(x):return T.fromtimestamp(x/1000,timezone(timedelta(hours=8))).strftime('%H:%M:%S')
def clock(m):return f'{m//60:02d}:{m%60:02d}'
day='2026-12-21'
expected=[clock(m) for start in (570,780)for m in range(start+5,start+121,5)]
all5=[];headers=[];off=[];tests=[];daily=[];paths=[]
last=max(T.fromisoformat(x['receivedAt']).timestamp()*1000 for x in prev['receipts'])
extra={}
for part,names in enumerate(plan['shanghaiBatches']):
 f=P/('sh'+str(part+5)+'.raw');assert H(f)==obs['receipts'][part]['sha256']
 for v in json.loads(f.read_bytes().decode('gb18030')):
  c=v['code'][3:];m=next(r for r in v['hq']if r[0]==day)
  extra[c]=dict(o=cents(m[1]),c=cents(m[2]),p=cents(m[2])-cents(m[3]),l=cents(m[5]),h=cents(m[6]))
for c in list(prior['names'])+sorted(groups-set(prior['names'])):
 symbol=('sh'if c[0]=='6'else'sz')+c;f=P/(symbol+'-m5.raw');m=J(Path(str(f)+'.json'))
 assert m['symbol']==symbol and m['valid'] and m['status']==200 and H(f)==m['sha256']and f.stat().st_size==m['bytes']
 if c in prior['names']:
  assert m['requestAt']-last>=20000 and m['receivedAt']>=m['requestAt'];last=m['receivedAt']
 else:assert next(v for v in prev['receipts']if v['symbol']==symbol)['sha256']==m['sha256']
 data=J(f)['result']['data'];assert len(data)==m['n']
 ticks={k['day'][11:16]:k for k in data if k['day'].startswith(day+' ')}
 headers.append(dict(code=c,sha256=m['sha256'],bytes=m['bytes'],requestAt=utc(m['requestAt']),receiptAt=utc(m['receivedAt']),rows=m['n'],target=len(ticks),new=c in prior['names']))
 if list(ticks)!=expected:
  off.append(dict(code=c,cause='minute-coverage',rows=len(ticks)));continue
 prices={k:{a:cents(t[a]) for a in ('open','high','low','close')}for k,t in ticks.items()}
 assert all(0<r['low']<=min(r['open'],r['close'])<=max(r['open'],r['close'])<=r['high']for r in prices.values())
 d=old[c][day]if c in old else extra[c]
 if not (prices['09:35']['open']==d['o']and prices['15:00']['close']==d['c']and max(r['high']for r in prices.values())==d['h']and min(r['low']for r in prices.values())==d['l']):
  off.append(dict(code=c,cause='daily-mismatch'));continue
 for j,b in enumerate(sparse):
  if c not in b['points']:continue
  r=b['points'][c];at=idx(r['quoteAt']);end=next(k for k in expected if at<=k+':00')
  test=cents(r['price']);assert cents(r['open'])==d['o']
  tests.append(dict(code=c,slot=j,at=at,intervalEnd=end,inInterval=prices[end]['low']<=test<=prices[end]['high']))
 if c not in high:continue
 o=d['o'];basis=d['p'];assert o*100>=basis*103
 def first(key,ref,after=None):
  return next((k for k,r in prices.items()if (not after or k>after)and r[key]<ref),None)
 late=first('close',o)
 def recover(ref):return next((k for k,r in prices.items()if late and k>late and r['close']>=ref),None)
 touched=first('low',o);atLow=min(v['low']for v in prices.values());atHigh=max(v['high']for v in prices.values())
 g=dict(code=c,originalSignal=rows[c]['origin'],openingAtLimit=o==(basis*110+50)//100,openingBp=bp(o,basis),firstLowBelowOpen=touched,firstCloseBelowOpen=late,firstCloseBackToOpen=recover(o),firstLowBelowReference=first('low',basis),firstCloseBelowReference=first('close',basis),troughFromOpenBp=bp(atLow,o),peakFromOpenBp=bp(atHigh,o),countBelow=sum(v['close']<o for v in prices.values()),countFlat=sum(v['close']==o for v in prices.values()))
 for end in ['09:35','09:40','10:00','11:20','11:30','14:00','15:00']:g[end]=bp(prices[end]['close'],o)
 paths.append(g)
def save(n,rs):
 f=O/n
 with f.open('w',newline='')as t:
  w=csv.DictWriter(t,fieldnames=list(rs[0]),lineterminator='\n');w.writeheader();w.writerows(rs)
 return H(f)
out=dict(pin=plan['pin'],original=H(O/'observed.json'),oldMinutes=H(S/'minutes.json'),subset=prior,receipts=headers,total=len(groups),traceEligible=len(tests),inside=sum(x['inInterval']for x in tests),outside=[x for x in tests if not x['inInterval']],missing=off,high=len(high),usable=len(paths))
obsOrder=['09:35','09:40','10:00','11:20','11:30','14:00','15:00']
out['highByFiveMinuteClose']={k:dict(below=sum(x[k]<0 for x in paths),above=sum(x[k]>0 for x in paths),flat=sum(x[k]==0 for x in paths),meanBp=round(st.mean(x[k]for x in paths),6))for k in obsOrder}
out['openingAtLimit']=[x['code']for x in paths if x['openingAtLimit']]
out['firstLower']={k:Counter(x[k]or 'not-seen'for x in paths)for k in ['firstLowBelowOpen','firstCloseBelowOpen','firstCloseBackToOpen','firstLowBelowReference','firstCloseBelowReference']}
out['files']={'turns.csv':save('turns.csv',sorted(paths,key=lambda v:v['code'])),'overlap.csv':save('overlap.csv',sorted(tests,key=lambda v:(v['slot'],v['code'])))}
out['bias']='Eight names chosen from the 43 on actual high opening (at least 3%). Prior outcomes and sparse intraday flags already seen. No unbiased estimate. The first low and first lower five-minute close are different. The bar end is not the first tick timestamp or first availability. Opening at the limit does not establish a fill. Quotes compared only to the corresponding intraday range.'
(O/'turns.json').write_text(json.dumps(out,indent=2)+'\n')
print(out['traceEligible'],out['inside'],out['missing'],out['firstLower'],out['highByFiveMinuteClose'])
