"""Read exact FN115/116 ticker pair. Compare original clocks and later official history without reassigning original availability."""
import csv,json,hashlib,warnings,gzip,sys,os,re,math
from pathlib import Path
from datetime import date,datetime as DT,timezone
from urllib.parse import parse_qs,urlparse
from decimal import Decimal as Q
import openpyxl
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);C,M,B=map(Path,sys.argv[1:4]);O=Path(__file__).parent;V=C/'docs/validation'
P=D/'four';P.mkdir(exist_ok=True,mode=0o700)
get=lambda p:json.loads(p.read_bytes())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
codes=['000586','002045']
dates=[x['date']for x in get(C/'V6_BO/config/research-calendar-2026.json')['sessions']if x['open']and '2026-07-30'<=x['date']<='2026-12-18']
rosterFile=V/'fayo-data-capability-20261211/real-intake-20261212/securities.json'
roster={x['symbol']:x for x in get(rosterFile)['rows']if x['symbol']in codes}
assert set(roster)==set(codes)
prov=[];byCode={c:{}for c in codes}
warnings.filterwarnings('ignore',category=UserWarning,module='openpyxl')
def integer(t,mult=100):
 v=Q(str(t).replace(',',''))*mult;assert v==int(v);return int(v)
files=[M/'raw'/('events-stock'+k+'.xlsx')for k in ['07-27','08-03','08-10']]+[M/'raw/window-stock.xlsx']+sorted((M/'raw').glob('quotes2026-*.xlsx'))
for p in files:
 meta=get(Path(str(p)+'.meta'));pars=parse_qs(urlparse(meta['url']).query)
 a=pars['txtBeginDate'][0];b=pars['txtEndDate'][0]
 if a>dates[-1]or b<dates[0]:continue
 assert pars['CATALOGID']==['1815_stock_snapshot']and sha(p)==meta['sha256']and meta['status']==200 and p.stat().st_size==meta['bytes']
 t=math.ceil(DT.fromisoformat(meta['knownAt']).timestamp()*1000)
 assert t>DT.fromisoformat('2026-12-19T00:00:00+08:00').timestamp()*1000
 src=openpyxl.load_workbook(p,read_only=True,data_only=True);sheet=src.active;sheet.reset_dimensions();it=iter(sheet.values)
 head=next(it);assert head[:11]==('交易日期','证券代码','证券简称','前收','开盘','最高','最低','今收','涨跌幅（%）','成交量(万股)','成交金额(万元)')
 ids={}
 for line,row in enumerate(it,2):
  day,c,name=row[:3]
  if day not in dates or c not in codes:continue
  assert a<=day<=b and day not in byCode[c]
  prev,o,h,l,close,pct=map(integer,row[3:9]);vol=integer(row[9],10000);amt=integer(row[10],10000)
  assert h>=max(o,close)>=min(o,close)>=l>0 and vol>0 and amt>0 and prev>0
  flag=bool(re.search('ST|退',name,re.I))
  byCode[c][day]=dict(symbol=c,code=c,name=name,date=day,open=o/100,high=h/100,low=l/100,close=close/100,prevClose=prev/100,pct=pct/100,volume=vol,amount=amt,amountMethod='reported',amountUnit='CNY',volumeUnit='shares',priceBasis='unadjusted',knownAt=t,observedAt=t,availableAt=t,complete=True,closed=True,isST=flag,suspended=False)
  ids[c+'/'+day]=line
 src.close()
 prov.append({k:meta[k]for k in ['url','name','knownAt','sha256','bytes']}|dict(rows=ids));print(p.name,len(ids),flush=True)
assert all(sorted(q)==dates for q in byCode.values())
report=dict(pin='649386b78cd12f41f0698da6368d01a2973d6f23',start=dates[0],end=dates[-2],extension=dates[-1],sessions=len(dates)-1,stocks={},rosterSha256=sha(rosterFile),sources=prov)
for c in codes:
 bars=[byCode[c][d]for d in dates]
 q=roster[c];assert q['declaredListingDate']<dates[0] and q['reportedStatus']=='listed'
 for f in ['renames','halts']:
  rows=list(csv.DictReader((M/'out'/(f+'.csv')).open(encoding='utf-8-sig')))
  assert not [x for x in rows if x['symbol']==c]
  report[f]=sha(M/'out'/(f+'.csv'))
 stockFile=B/'review-000586.raw'if c=='000586'else D/'fn093/sz002045.sina.json';meta=get(Path(str(stockFile)+('.json'if c=='000586'else'.meta')))
 assert meta['sha256']==sha(stockFile)
 raw=get(stockFile)['result']['data'];prices={v['day']:v for v in raw}
 fields=['open','high','low','close'];diff=[];names=sorted({b['name']for b in bars})
 gaps=[b['date']for b,z in zip(bars[1:],bars)if b['prevClose']!=z['close']]
 for b in bars:
  d=b['date'];r=prices[d]
  for k in fields:
   if Q(str(b[k]))!=Q(r[k]):diff.append([d,k])
 report['stocks'][c]=dict(count=len(bars),listing=q['declaredListingDate'],rosterKnownAt=q['firstKnownAt'],quotedNames=names,st=sum(b['isST']for b in bars),positiveVolume=len(bars),priorReferenceBreaks=gaps,unadjustedOHLCChecked=4*len(bars),unadjustedDifference=diff,volumeSharesOver100Difference=sum(abs(int(prices[b['date']]['volume'])-b['volume'])>100 for b in bars),secondary=dict(url=meta['url'],knownAt=meta.get('knownAt',meta.get('receivedAt')),sha256=meta['sha256']))
 assert not diff
anchor=V/'fayo-168-20261217/close-rule-window-20261218.json';proof=get(anchor)['decimal']['000586']
evidence=get(anchor)['actual']['cases'][0]['evidence'][0]
prior=V/'fayo-168-20261217/stock-detail-20261218.json';origin=next(x for x in get(prior)['inputs']if x['code']=='000586')
assert evidence['sym']=='000586' and evidence['history']==proof['historyReceived']==origin['receivedAt']
assert proof['signedDates']==dates[-6:]and proof['publishedAt']==evidence['available'] and origin['adjust']=='qfq'
assert get(D/"tencent000586.meta")["sha256"]==sha(D/"tencent000586.json")
qq=get(D/'tencent000586.json')['data']['sz000586']['day'];td={r[0]:r for r in qq}
tx=[integer(td[d][5])for d in dates[-6:]]
txratio=(Q(tx[-1])*5/sum(tx[:-1])).quantize(Q('.0001'));assert str(txratio)==proof['ratio']
alt=[byCode['000586'][d]['volume']for d in dates[-6:]]
report['anchor']=dict(originalScope='Tencent qfq history and close quote, authentic six-day volume receipt only. Do not transplant its clock to a later file.',receiptSha256=sha(anchor),historyReceiptSha256=sha(prior),oldHistory=origin,clocks=proof,quoteHash=evidence['quoteHash'],currentRawSha256=sha(D/'tencent000586.json'),rawMeta=get(D/'tencent000586.meta'),sixDaysSameOHLC=all(Q(str(byCode['000586'][d][k]))==Q(td[d][j])for d in dates[-6:]for k,j in zip(fields,[1,3,4,2])),lateTencentRatio=str(txratio),lateSZSEAllMethodsRatio=str((Q(alt[-1])*5/sum(alt[:-1])).quantize(Q('.0001'))))
history=dict(source='imported',provider='SZSE',datasetId='SZSE1815-all-methods',priceBasis='unadjusted',stocks=[dict(symbol=c,bars=[byCode[c][d]for d in dates[:-1]])for c in codes])
(P/'input.json').write_text(json.dumps(dict(history=history,extra=[byCode[c][dates[-1]]for c in codes]),ensure_ascii=False,separators=(',',':')))
report['privateFileSha256']=sha(P/'input.json')
(O/'four-source.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n');print(report['sessions'],report['stocks'])
