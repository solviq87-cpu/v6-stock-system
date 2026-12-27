"""Add SZSE prehistory only, including original observation clocks. All unit values stay private."""
from pathlib import Path
from hashlib import sha256
from datetime import datetime
from decimal import Decimal
from urllib.parse import parse_qs,urlparse
import os,sys,json,gzip,warnings,openpyxl
if not __debug__:raise RuntimeError('Enable assertions')
C,S,B=map(Path,sys.argv[1:4]);D=Path(os.environ['FAYO_PRIVATE']);O=Path(__file__).resolve().parent
read=lambda p:json.loads(p.read_bytes())
digest=lambda p:sha256(p.read_bytes()).hexdigest()
assert digest(O/'warm-plan.json')=='12095d6efeb5f39fec2eae243b4fd8bf1f8b52e6ea743b48fb60e13d6398bdd3'
assert digest(D/'extended.json.gz')=='63e4754b6fbcdfb979b80cb241db6c5f368f24f314d5b0ffaa3cce94e0cb2112'
X=json.loads(gzip.decompress((D/'extended.json.gz').read_bytes()));cal=[s['date'] for s in read(C/'V6_BO/config/research-calendar-2026.json')['sessions'] if s['open'] and '2026-06-01'<=s['date']<'2026-08-24']
assert len(cal)==59
warnings.filterwarnings('ignore',category=UserWarning,module='openpyxl')
sources=[]
def number(t,mult=100):
 if t in ('','--','-',None):return None
 v=Decimal(str(t).replace(',',''))*mult
 assert v.to_integral()==v
 return int(v)
data={c:{}for c in X['codes']}
for suffix in ['06-01','06-08','06-15','06-22','06-29','07-06','07-13','07-20','07-27','08-03','08-10','08-17']:
 name='events-stock'+suffix+'.xlsx'if suffix!='08-17'else 'window-stock.xlsx'
 p=(D if suffix<'06-22'else S)/name
 if suffix=='07-20':
  name='quotes2026-07-202026-07-24.xlsx';p=B/name;m=read(Path(str(p)+'.json'));m.update(knownAt=m['receivedAt'],bytes=m['size'])
 else:m=read(Path(str(p)+'.meta'))
 assert m['name']==name and m['sha256']==digest(p) and m['status']==200 and m['bytes']==p.stat().st_size
 u=urlparse(m['url']);q=parse_qs(u.query)
 assert u.scheme=='https' and u.hostname=='www.szse.cn'and q['CATALOGID']==['1815_stock_snapshot']and q['TABKEY']==['tab1']and q['txtBeginDate']==['2026-'+suffix]
 start=q['txtBeginDate'][0];stop=q['txtEndDate'][0]
 assert datetime.fromisoformat(m['knownAt']).date().isoformat()>X['calendar'][-1]
 wb=openpyxl.load_workbook(p,read_only=True,data_only=True);s=wb.active;s.reset_dimensions();rows=iter(s.values)
 head=next(rows);assert head[:11]==('交易日期','证券代码','证券简称','前收','开盘','最高','最低','今收','涨跌幅（%）','成交量(万股)','成交金额(万元)')
 count=0;dates=set();hit=0
 for line,t in enumerate(rows,2):
  d,c,n=t[:3];assert start<=d<=stop and d in cal
  dates.add(d);count+=1
  if c not in data:continue
  assert d not in data[c];hit+=1
  data[c][d]=[n]+[number(v)for v in t[3:9]]+[number(t[9],10000),number(t[10],10000),line]
 wb.close()
 assert dates==set(d for d in cal if start<=d<=stop)
 sources.append({k:m[k] for k in ('name','sha256','knownAt','url','bytes')}|dict(total=count,hits=hit,days=sorted(dates)))
 print(name,count,hit,flush=True)
assert sorted(day for s in sources for day in s['days'])==cal
for c,prices in X['prices'].items():
 if c in data:X['prices'][c]=[data[c].get(day)for day in cal]+prices
X['prices']={c:X['prices'][c]for c in X['codes']}
X['sources']=sources+X['sources'];X['calendar']=cal+X['calendar']
dest=D/'warm.json.gz';dest.write_bytes(gzip.compress(json.dumps(X,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
r=dict(sources=sources,plan=digest(O/'warm-plan.json'),earliest=cal[0],through=cal[-1],added=len(cal),total=len(X['calendar']),missing=sum(sum(not b for b in prices)for prices in X['prices'].values()),digest=digest(dest))
(O/'warm-receipts.json').write_text(json.dumps(r,indent=2)+'\n')
print(r['missing'],r['digest'])
