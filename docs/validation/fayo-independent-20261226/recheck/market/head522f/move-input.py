"""Narrow derived study input using the original quote, daily report and independent arrival clocks. No upstream call."""
import json,csv,hashlib,sys,datetime
from pathlib import Path
from decimal import Decimal as D
raw,local,other=map(Path,sys.argv[1:4])
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def ms(t):return int(datetime.datetime.fromisoformat(t).timestamp()*1000+0.5)
data='quotes2026-12-212026-12-25.xlsx'
m=json.loads((raw/(data+'.meta')).read_bytes())
assert sha(raw/data)==m['sha256']
assert m['status']==200
rows=list(csv.DictReader((local/data.replace('.xlsx','.csv')).open()))
tx=json.loads((local/'paired-quote.bin.meta').read_bytes())
assert sha(local/'paired-quote.bin')==tx['sha256']
q=json.loads((local/'paired-quote.json').read_bytes())
dl=other/'daily-000795.raw'
source=json.loads((other/'daily-000795.raw.json').read_bytes())
assert sha(dl)==source['sha256']
bars=json.loads(dl.read_bytes())['data']['sz000795']['day'][-4:]
assert ms(m['knownAt'])<tx['receivedAt']<ms(source['requestAt'])<ms(source['receivedAt'])
entries=[];skipped={}
for code,quote in q.items():
 if not code.startswith(('0','3')):continue
 day=[r for r in rows if r['证券代码']==code and r['交易日期']>='2026-12-22'][::-1]
 assert len(day)==4 or (code=='301639' and len(day)==3)
 if any(D(a['今收'])!=D(b['前收']) for a,b in zip(day,day[1:])) or any(D(r['成交量(万股)'].replace(',',''))<=0 for r in day):
  skipped[code]='Zero-volume day or reference discontinuity';continue
 assert D(quote['price'])==D(day[-1]['今收']) and D(quote['change'])==D(day[-1]['涨跌幅（%）'])
 assert quote['stamp'].startswith('20261225')
 if code=='000795':
  for row,b in zip(day,bars):
   assert row['交易日期']==b[0] and all(D(row[k])==D(v) for k,v in zip(['开盘','今收','最高','最低'],b[1:5]))
 quoteAt=int(datetime.datetime.strptime(quote['stamp']+'+0800','%Y%m%d%H%M%S%z').timestamp())*1000
 stock=dict(code=code,name=quote['name'],price=float(quote['price']),pct=float(quote['change']),floatCap=int(D(quote['floatYi'])*10**8),tradeDate='2026-12-25',quoteAt=quoteAt,receivedAt=tx['receivedAt'],quoteSource='tencent',priceBasis='unadjusted')
 close=[r['今收'] for r in day];gain=(D(close[-1])/D(close[0])-1)*100 if len(day)==4 else None
 thr=30 if code.startswith('30') else 20
 entries.append(dict(code=code,stock=stock,lines=[int(r['line']) for r in day],close=close,meetsExistingFloatRule=stock['floatCap']>=40*10**8,threshold=thr,exactGainRounded6=str(round(gain,6)) if gain is not None else None,expectedHit=gain>=D('0.8')*thr if gain is not None else None))
print(json.dumps(dict(venueReceipt=m['sha256'],venueAt=ms(m['knownAt']),quoteReceipt=tx['sha256'],quoteAt=tx['receivedAt'],laterTX=source,skipped=skipped,historicalOnly=True,entries=entries,scope='Four actual unadjusted closes, with unchanged basis at the three adjacent reference comparisons. No claim that a qfq archive existed at registration, no provider request or live source, no order, no issuer data backdated.'),ensure_ascii=False,indent=2))
