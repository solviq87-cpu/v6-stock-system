"""Cross-check 12/21 original opening readouts against later 5-minute blocks. No earlier open signals invented."""
from pathlib import Path
import os,csv,json,hashlib,sys,statistics as st
from datetime import datetime as T,timezone
from decimal import Decimal as D
from collections import Counter
from urllib.parse import urlsplit,parse_qs
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;R=Path(sys.argv[1]);P=Path(os.environ['FAYO_PRIVATE'])/'relay';read=lambda f:json.loads(f.read_bytes());H=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
def cents(s):
 v=D(str(s))*100;assert int(v)==v and v>0
 return int(v)
def digest(o):return hashlib.sha256(json.dumps(o,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def utc(t):return T.fromtimestamp(t/1000,timezone.utc).isoformat(timespec='milliseconds')
idx=read(O/'inputs.json');manifest=read(P/'intraday-request-list.json');assert manifest['trigger']==H(O/'cohort.csv')
assert H(P/'bars.json')==idx['privateBars'];q=read(P/'bars.json')
assert H(R/'V6_BO/src/core/research-curl-bytes.js')==manifest['boundSource'] and H(R/'V6_BO/src/core/market-request-governor.js')==manifest['governor']
def get(n):
 f='fayo-1149-'+n+'.json';p=R/'docs/validation'/f;assert H(p)==idx['sourceBytes'][f]
 return read(p)
native=get('auction199');nativeBy={r['code']:r for r in native['rows']};traces=list(csv.DictReader((O/'cohort.csv').open()))
matched={r['code']:r for r in traces if int(r['plus3CloseBelowOpen'])};mismatches=read(O/'cohort.json')['poolMismatches']
assert set(manifest['names'])==set(nativeBy)|set(matched)|{r['code']for r in mismatches}
day='2026-12-21';assert day==manifest['target']
expected=[f'{m//60:02d}:{m%60:02d}:00'for start in [570,780] for m in range(start+5,start+121,5)]
assert len(expected)==48 and expected[5]=='10:00:00'
def bp(x,y):return round(10000*(x-y)/y,6)
def compare(c,s):
 row=q[c][day];o,h,l,z,r=[row[k]for k in 'ohlcp'];a=nativeBy.get(c);ret=dict(code=c,inNative=a is not None,plus3CloseBelow=c in matched,priorDiscrepancy=any(k['code']==c for k in mismatches))
 if a:
  e=a['auctionSignalEvidence'];phase=e['phase'];assert e['quoteAt']<=e['receivedAt']<=e['observedAt']<=e['recordedAt']
  sig=cents(e['price']);computed=bp(sig,r);assert abs(computed/100-a['auctionPct'])<=.005000001
  t=a.get('ticks');count=0;reversal=None
  if t:
   assert cents(t['preClose'])==r
   seq=t['bars'];count=len(seq)
   assert [f['t']for f in seq]==[f'09:{i:02}'for i in range(15,15+count)]
   for k in seq:assert cents(k['low'])<=cents(k['price'])<=cents(k['high'])
   reversal=bp(cents(seq[-1]['price']),max(cents(k['high'])for k in seq if k['t']<'09:20'))
  ret.update(phase=phase,originalObservation=e['status'],indicativeBars=count,signalGapBp=computed,signalToOpeningBp=bp(o,sig),sameAsOpen=sig==o,trap=a['trap'],pre0920HighToLastIndicativeBp=reversal,quoteDelayMs=e['receivedAt']-e['quoteAt'],observedDelayMs=e['observedAt']-e['quoteAt'],archiveDelayMs=e['recordedAt']-e['quoteAt'],quoteAt=e['quoteAt'],observedAt=e['observedAt'],recordedAt=e['recordedAt'])
  assert (phase==3)==(e['kind']=='provider-opening-field-before-continuous')
  if phase==3:assert o==sig
 if not s:return dict(**ret,quality='missing-minutes')
 metrics=[]
 for v in s:
  px=tuple(cents(v[k])for k in ('open','high','low','close'));assert px[2]<=min(px[0],px[3])<=max(px[0],px[3])<=px[1];metrics.append(px)
 x=[metrics[0][0],max(k[1]for k in metrics),min(k[2]for k in metrics),metrics[-1][3]]
 diff=[key for key,a0,b0 in zip('ohlc',x,(o,h,l,z)) if a0!=b0]
 if diff:return dict(**ret,quality='daily-conflict-' + ''.join(diff))
 upper=(r*110+50)//100
 touched=[v['day'][11:16]for v,k in zip(s,metrics)if k[1]==upper]
 return dict(**ret,quality='matched',openingGapBp=bp(o,r),openingAtLimit=o==upper,openTo0935Bp=bp(metrics[0][3],o),openTo1000Bp=bp(metrics[5][3],o),openToCloseBp=bp(z,o),closeToPriorBp=bp(z,r),firstHalfHourWorstBp=bp(min(k[2]for k in metrics[:6]),o),firstUpperIntervalEnd=touched[0]if touched else None,lastUpperIntervalEnd=touched[-1]if touched else None,intervalsTouchingUpper=len(touched))
receipts=[];details=[];previous=0
for code in manifest['names']:
 sym=('sh'if code.startswith('6')else'sz')+code
 f=P/(sym+'-m5.raw');rec=Path(str(f)+'.json')
 if not f.exists()or not rec.exists():details.append(compare(code,None));continue
 m=read(rec);assert m['symbol']==sym and m['status']==200 and m['valid'] and H(f)==m['sha256']and f.stat().st_size==m['bytes']
 url=urlsplit(m['url']);assert url.scheme=='https'and url.hostname=='quotes.sina.cn'and parse_qs(url.query)==dict(symbol=[sym],scale=['5'],ma=['no'],datalen=['240'])
 assert m['requestAt']>=previous+20000;previous=m['receivedAt']
 data=read(f)['result']['data'];assert len(data)==m['n'] and len({a['day']for a in data})==len(data)
 assert all(m['first']<=row['day']<=m['last']for row in data)
 s=[a for a in data if a['day'].startswith(day)];assert not s or [a['day'][11:]for a in s]==expected
 details.append(compare(code,s));receipts.append(dict(symbol=sym,requestAt=utc(m['requestAt']),receivedAt=utc(previous),rows=m['n'],targetRows=len(s),sha256=m['sha256'],bytes=m['bytes']))
def desc(rows):
 usable=[v for v in rows if v['quality']=='matched']
 return dict(observations=len(rows),matched=len(usable),unusable=len(rows)-len(usable),atUpper=sum(v['openingAtLimit']for v in usable),belowAt0935=sum(v['openTo0935Bp']<0 for v in usable),belowAt1000=sum(v['openTo1000Bp']<0 for v in usable),belowAtClose=sum(v['openToCloseBp']<0 for v in usable),openingAbove3=sum(v['openingGapBp']>=300 for v in usable),gap3CloseBelow=sum(v['openingGapBp']>=300 and v['openToCloseBp']<0 for v in usable))
out=dict(pin=idx['pin'],source=H(O/'inputs.json'),manifest=manifest,receipts=receipts,quality=Counter(r['quality']for r in details),archivedTotal=native['total'],rowsAvailable=len(native['rows']),unavailable=native['total']-len(native['rows']),groups={},bias='The 11 archived decisions are a partial sample. The extra high-open and miss cases are outcome-selected checks. Neither group estimates a market-wide rate. Signals at phases 1 and 2 are indicative. Late receipt times are never moved to the original clock.')
natives=[a for a in details if a['inNative']]
for label,rs in [('native',natives),('trap',[x for x in natives if x['trap']]),('noTrap',[x for x in natives if not x['trap']]),('markedFive',[x for x in details if x['plus3CloseBelow']]),('poolDisagreement',[x for x in details if x['priorDiscrepancy']])]+[('phase'+str(i),[x for x in natives if x['phase']==i])for i in (1,2,3)]:out['groups'][label]=desc(rs)
output=O/'minutes.csv'
with output.open('w')as file:
 fields=list(dict.fromkeys(k for row in details for k in row));writer=csv.DictWriter(file,fieldnames=fields,lineterminator='\n');writer.writeheader();writer.writerows(details)
out['derived']=H(output);out['indicativeBars']=sum(x['indicativeBars']for x in natives);out['observedWithin15s']=sum(x['observedDelayMs']<=15000 for x in natives)
out['recordedWithin15s']=sum(x['archiveDelayMs']<=15000 for x in natives);out['sameAsOpen']=sum(x['sameAsOpen']for x in natives)
(O/'minutes.json').write_text(json.dumps(out,indent=2)+'\n')
print(len(receipts),out['quality'],out['groups']['native'],out['groups']['markedFive'],out['observedWithin15s'],out['recordedWithin15s'])
