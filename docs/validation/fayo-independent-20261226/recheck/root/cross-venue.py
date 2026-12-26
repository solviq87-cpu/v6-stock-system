"""Independent read-only workbook check for authorised SZSE source copies. Only aggregate receipts leave the local cache.
python cross-venue.py CHECKOUT PRIVATE_MARKET PRIVATE_STUDY REPORT_DIR
PRIVATE_MARKET has raw/*.xlsx and .meta, plus local/*.csv prepared by market/convert.py. The private input.json was made separately by prepare-window.py.
"""
from pathlib import Path
from datetime import datetime
from collections import Counter
import csv,json,sys,re,hashlib,warnings,openpyxl
from decimal import Decimal
base,market,local,out=map(Path,sys.argv[1:])
raw=market/'raw'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_bytes())
cal=base/'V6_BO/config/research-calendar-2026.json'
days=[s['date'] for s in read(cal)['sessions'] if s['open'] and '2026-08-24'<=s['date']<='2026-12-25']
assert len(days)==84
out.mkdir(exist_ok=True);local.mkdir(mode=0o700,exist_ok=True)
summary=[];book={day:{} for day in days}; master={}
def check(f):
 meta=read(Path(str(f)+'.meta'))
 assert meta['status']==200 and sha(f)==meta['sha256'] and meta['url'].startswith('https://www.szse.cn/')
 assert datetime.fromisoformat(meta['knownAt']).tzinfo
 src=market/'local'/(f.stem+'.csv')
 with warnings.catch_warnings():
  warnings.simplefilter('ignore',UserWarning)
  wb=openpyxl.load_workbook(f,read_only=True,data_only=True)
  try:
   s=wb.active;s.reset_dimensions();it=iter(s.values)
   clean=lambda row:[str(a or '').strip() if a!=0 else '0' for a in row]
   header=clean(next(it))
   with src.open(encoding='utf-8-sig',newline='') as f2:
    rr=csv.reader(f2)
    assert next(rr)==header+['line']
    n=0
    for n,(a,b) in enumerate(zip(it,rr,strict=True),1):
     a=clean(a)
     if len(a)<len(header):a+=['']*(len(header)-len(a))
     assert a==b[:-1] and int(b[-1])==n+1,(f,n,[(i,x,y)for i,(x,y)in enumerate(zip(a,b)) if x!=y][:1])
     yield dict(zip(header,a,strict=True))
   summary.append({'file':f.name,'received':meta['knownAt'],'url':meta['url'],'sha256':meta['sha256'],'matchedRows':n,'matchedColumns':len(header),'csvSha256':sha(src)})
   print(f.stem,n,flush=True)
  finally:wb.close()
def ash(c):return bool(re.fullmatch(r'(00[0123]|30[012])\d{3}',c))
for f in ['szroster','delisted']:
 for r in check(raw/(f+'.xlsx')):
  c=r.get('A股代码') or r.get('证券代码')
  if not ash(c):continue
  k=[r.get('A股上市日期') or r['上市日期'],r.get('终止上市日期')]
  assert c not in master and k[0] and (f=='szroster' or k[1])
  master[c]=k
def val(r,k,scale=100):
 s=r[k].strip().replace(',','').rstrip('%')
 if s in ('-','--',''):return None
 v=Decimal(s)*scale
 assert v.is_finite() and int(v)==v
 return int(v)
for f in sorted(raw.glob('quotes2026-*.xlsx')):
 if f.stem[-20:-10]<'2026-08-24' or f.stem[-10:]>'2026-12-25':continue
 for r in check(f):
  t,c=r['交易日期'],r['证券代码']
  assert t in book and f.stem[-20:-10]<=t<=f.stem[-10:]
  if not ash(c):continue
  assert c in master and c not in book[t]
  q=[r['证券简称'].replace(' ',''),*[val(r,k) for k in ('前收','开盘','最高','最低','今收','涨跌幅（%）')],val(r,'成交量(万股)',10000)]
  book[t][c]=q
inp=read(local/'input.json'); assert days[-80:]==inp['days']
tot=Counter();last=None
for day,rows in book.items():
 expected={c for c,(a,b) in master.items() if a<=day and (not b or day<b)}
 assert set(rows)==expected,(day,len(set(rows)^expected))
 assert rows and (day not in inp['quotes'] or rows==inp['quotes'][day]),day
 tot['days']+=1;tot['equityDays']+=len(rows)
 for c,q in rows.items():
  assert None not in q and min(q[1:6])>0 and q[7]>=0 and q[4]<=min(q[2],q[5])<=max(q[2],q[5])<=q[3],(day,c)
  tot['noVolume']+=q[7]==0
  tot['laterDelisted']+=bool(master[c][1])
  if last and c in last:tot['changedReference']+=last[c][5]!=q[1];tot['adjacent']+=1
 last=rows
fp=local/'venue.json'
fp.write_text(json.dumps(dict(days=days,quotes=book,master=master),separators=(',',':'),ensure_ascii=False))
result={'calendar':sha(cal),'totals':tot,'receipts':summary,'matched80DayInputSha256':sha(local/'input.json'),'cacheSha256':sha(fp),'scope':'SZSE equity A-shares only. Retrospective, no fabricated first knowledge. Volume in shares derived from published 10k units, two decimals.'}
(out/'cross-venue.json').write_text(json.dumps(result,ensure_ascii=False,indent=1)+'\n')
print(dict(tot))
