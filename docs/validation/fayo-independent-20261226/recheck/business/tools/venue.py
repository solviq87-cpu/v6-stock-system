"""Read the two original anchors; independently reconcile public SZSE closes.
Usage: python venue.py CHECKOUT EXCHANGE_MEMO_DIR QUOTES_XLSX >venue.json
The SZSE market workbook has its own adjacent .meta receipt (market/fetch.py).
"""
from decimal import Decimal as D,ROUND_HALF_UP
from pathlib import Path
from hashlib import sha256
from collections import Counter,defaultdict
from datetime import datetime
from sys import argv
import json,re,openpyxl
def digest(p):return sha256(p.read_bytes()).hexdigest()
def j(p):return json.loads(p.read_bytes())
def wk(p):
 sheet=openpyxl.load_workbook(p,read_only=True,data_only=True).active
 sheet.reset_dimensions()
 return list(sheet.values)
def stamp(s):return int(round(datetime.fromisoformat(s).timestamp()*1000))
def num(a):return D(a.replace(',',''))
def percent(x,y):return float(((D(str(x))/D(str(y))-1)*100).quantize(D('0.000001'),rounding=ROUND_HALF_UP))
root,web,bars=map(Path,argv[1:]);d=root/'docs/validation'
q=j(Path(str(bars)+'.meta'));assert q['sha256']==digest(bars) and q['status']==200
out=dict(scope='Secondary reconciliation, reviewed after close. No live permission, provider substitution, corporate certification or simulated order. Values in CNY. Quote volume is a rounded lot observation only.',quotes=q,memos={},securities={},anchors=[],comparison={})
when=stamp(q['knownAt'])
known=when;ex={};halted=set();exStock=set()
for label in ['ex22','ex23','ex24','ex25','halts']:
 meta,x=(web/(label+ext) for ext in ['.txt','.xlsx'])
 a,b=[j(Path(str(file)+'.json')) for file in (meta,x)]
 for file,h in [(meta,a),(x,b)]:
  assert h['status']==200 and h['sha256']==digest(file)
  known=max(known,stamp(h['receivedAt']))
 js=j(meta)[0];m=js['metadata'];table=wk(x)
 records=table[1:]
 assert len(records)==m['recordcount'] and len(set(records))==len(records)
 assert len(js['data'])==min(len(records),m['pagesize'])
 data=dict(json=a,xlsx=b,rows=len(records),sourceDay=m['subname'],firstPage=len(js['data']))
 out['memos'][label]=data
 if label=='halts':
  keys=['zqdm','zqjc','tpkssj','fpkssj','tpsj','tpyy']
  assert m['name']=='停复牌提示'
  assert all('2026-12-22'<=(r[2] or r[3])[:10]<='2026-12-25' and (r[2] or r[4]=='取消停牌') for r in records)
  data['cancellationRows']=sum(r[4]=='取消停牌' for r in records)
  halted={r[0] for r in records}
 else:
  keys=['sjzlparent','zqdm','zqjc','sjzl']
  day='2026-12-'+label[-2:];assert m['subname']==day and m['name']=='交易特别提示'
  assert all(r[0]=='除权除息' for r in records)
  ex[day]=set(r[1] for r in records)
  data['stockCodes']=sorted(c for c in ex[day] if c.startswith(('0','3')))
  exStock.update(data['stockCodes'])
 data['firstPageMatches']=all(x[0]==x[1] for x in zip(records,[tuple(r[k] or '' for k in keys) for r in js['data']]))
 assert data['firstPageMatches'],(label,records[:2],js['data'][:2])
day='2026-12-25';check=d/'fayo-1151-browser/review-79330c88/relay/down.json'
down=j(check)
assert len(down['paths'])==2
one,two=down['paths'];all_rows=one['rows']
assert all_rows==two['rows'] and len(all_rows)==66 and one['bodyHash']==two['bodyHash']
review=dict(path=str(check.relative_to(root)),sha256=digest(check),count=len(all_rows),identical=True,explicitCauseUnknown=one['explicitCauseUnknown'] and two['explicitCauseUnknown'],szse=[],missing=[],discrepancies=[])
out['downPool']=review
raw_rows=wk(bars)
assert list(raw_rows[0][:10])==['交易日期','证券代码','证券简称','前收','开盘','最高','最低','今收','涨跌幅（%）','成交量(万股)']
tape=defaultdict(dict)
for row in raw_rows[1:]:
 date,code,name=row[:3]
 if not code.startswith(("0","3")):continue
 assert date not in tape[code]
 try: pre,o,h,l,c,pct,v=map(num,row[3:10])
 except Exception:continue
 assert l<=min(o,c)<=max(o,c)<=h
 tape[code][date]=dict(date=date,preclose=float(pre),open=float(o),high=float(h),low=float(l),close=float(c),publishedPct=float(pct),reportedWanShares=str(v),exInMemo=code in ex.get(date,set()))
for code,text in all_rows.items():
 m=re.search(r'连续跌停 (\d+) 天 · 开板 (\d+) 次 · 末封 (\d\d:\d\d:\d\d).*?腾讯收盘 ([.\d]+) 元 · ([-.\d]+)%',text,re.S)
 assert m and text.startswith(code+' ') and '2026/12/25 ' in text
 if not code.startswith(('0','3')):continue
 if day not in tape[code]: review['missing'].append(code);continue
 q=tape[code][day]
 r=dict(code=code,days=int(m[1]),reopens=int(m[2]),lastSeal=m[3],pageClose=float(m[4]),pagePct=float(m[5]),szseClose=q['close'],szsePct=q['publishedPct'],szsePrior=q['preclose'])
 r['agrees']=r['pageClose']==r['szseClose'] and r['pagePct']==r['szsePct']
 if not r['agrees']:review['discrepancies'].append(code)
 review['szse'].append(r)
review['denominator']=sum(c.startswith(('0','3')) for c in all_rows)
assert len(review['szse'])+len(review['missing'])==review['denominator']
for code in ['000795','000796','000837','002475','002242']:
 rows=tape[code];seq=[rows[k] for k in sorted(rows)];assert len(seq)==5
 out['securities'][code]=dict(rows=seq,haltNoticeInWindow=code in halted,priceReferenceBreaks=[b['date'] for a,b in zip(seq,seq[1:]) if a['close']!=b['preclose']],exDates=[r['date'] for r in seq if r['exInMemo']])
ref=d/'fayo-1149-radar-daily-roots.json';a=j(ref);r=a['views'][0]['pending']
assert a['views'][1]['pending']==r and r['code']=='000795' and r['day']=='2026-12-22'
stage=d/'fayo-1149-frozen-stage-route.json';s=j(stage);g=s['selection']
assert s['unchanged'] and all(any(i['code']=='000837' and i['stage']=='published' for i in v['rows']) for v in s['views'])
assert s['day']==r['day']
for source,code,ID,z,at in [(ref,r['code'],r['rootSignalId'],r,r['discoveredAt']),(stage,'000837',g['signalId'],g,g['evaluatedAt'])]:
 rows=out['securities'][code]['rows']
 assert rows[1]['date']=='2026-12-22' and rows[1]['low']<=z['price']<=rows[1]['high']
 item=dict(code=code,path=str(source.relative_to(root)),sha256=digest(source),id=ID,price=z['price'],source=z.get('quoteSource') or z['source'],quoteAt=z['quoteAt'],receivedAt=z['receivedAt'],eventAt=at,lagMs=at-z['quoteAt'],officialDayClose=rows[1]['close'],observations=[])
 for horizon in [1,3]:
  bar=rows[1+horizon]
  item['observations'].append(dict(days=horizon,date=bar['date'],close=bar['close'],rawPct=percent(bar['close'],z['price']),fromOfficialClosePct=percent(bar['close'],rows[1]['close']),originalReview='provider-mismatch',netReturn=None))
 out['anchors'].append(item)
out['checksAsOf']=known
dates=sorted(ex); previous={d:'2026-12-21' if not i else dates[i-1] for i,d in enumerate(dates)}
checks=Counter()
breaks=[]
for code,bydate in sorted(tape.items()):
 for date,prior in previous.items():
  if date not in bydate or prior not in bydate: continue
  checks[date]+=1
  if bydate[date]['preclose']==bydate[prior]['close']: continue
  breaks.append(dict(code=code,day=date,preclose=bydate[date]['preclose'],priorClose=bydate[prior]['close'],officialEx=code in ex[date]))
out['scope']+=' Consecutive available bars in 0/3 prefixes only. SZSE note rows include funds. Only distinct 0/3 prefix matches are used for price breaks.'
out['summary']=dict(comparablePairs=checks,referenceBreaks=breaks,officialExRows=sum(len(x) for x in ex.values()),stockCodes=len(exStock),officialHaltRows=out['memos']['halts']['rows'],szseCloseAndPctAgreed=sum(x['agrees'] for x in review['szse']),exReferenceChanges=sorted(b['code'] for b in breaks if b['officialEx']))
print(json.dumps(out,ensure_ascii=False,indent=2))
