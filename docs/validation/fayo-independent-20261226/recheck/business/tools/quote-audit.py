"""Local-only extract of WB122 Shenzhen equities from existing exchange workbooks.
Do not distribute this script's output. Only summary hashes and event comparisons leave storage."""
from pathlib import Path
from hashlib import sha256
from decimal import Decimal as D
import sys,re,json,zipfile,xml.etree.ElementTree as ET
repo,web,cache=map(Path,sys.argv[1:4])
x=json.loads((repo/'docs/validation/fayo-wb122-real-market-input-20261225.json').read_bytes())
days=set(x['tradeDates'][x['splitDay']:]);assert len(days)==109
symbols=sorted(s['symbol'] for s in x['stocks'] if s['symbol'].startswith(('0','3')))
target={s:{} for s in symbols}
wanted=re.compile(b'<c r="B[0-9]+"[^>]*><is><t>('+b'|'.join(s.encode() for s in symbols)+b')</t>')
sources=[]
files=sorted(web.glob('quotes2026-*.xlsx'))+sorted(cache.glob('quotes2026-*.xlsx'))
for f in files:
 m=Path(str(f)+'.meta');m=m if m.exists() else Path(str(f)+'.json')
 z=json.loads(m.read_bytes());assert z['status']==200 and z['sha256']==sha256(f.read_bytes()).hexdigest()
 assert z['url'].startswith('https://www.szse.cn/api/report/ShowReport?SHOWTYPE=xlsx&CATALOGID=1815_stock_snapshot')
 with zipfile.ZipFile(f) as book:
  assert book.getinfo('xl/worksheets/sheet1.xml').file_size<30000000
  data=book.read('xl/worksheets/sheet1.xml')
 def row(s):
  r=ET.fromstring(s);assert r.tag=='row'
  return [t.text for t in r.iter('t')]
 table=re.findall(br'<row\s[^>]*>.*?</row>',data,re.S)
 assert row(table[0])[:10]==['交易日期','证券代码','证券简称','前收','开盘','最高','最低','今收','涨跌幅（%）','成交量(万股)']
 selected=0
 for r in table[1:]:
  if not wanted.search(r):continue
  cells=row(r);day,s,n=cells[:3];assert s in target and day not in target[s]
  if day not in days:continue
  pre,o,h,l,c,p,v=[D(q.replace(',','')) for q in cells[3:10]]
  assert l<=min(o,c)<=max(o,c)<=h and v>0
  target[s][day]=dict(pre=int(pre*100),open=int(o*100),high=int(h*100),low=int(l*100),close=int(c*100),publishedPct=float(p),displayedShares=int(v*10000),riskName=bool(re.search(r'ST|退',n)))
  selected+=1
 sources.append(dict(url=z['url'],name=f.name,sha256=z['sha256'],knownAt=z.get('knownAt',z.get('receivedAt')),matched=selected))
for s,rows in target.items():assert set(rows)==days,(s,len(rows),sorted(days-set(rows)))
print(json.dumps(dict(sources=sources,rows=target),ensure_ascii=False))
