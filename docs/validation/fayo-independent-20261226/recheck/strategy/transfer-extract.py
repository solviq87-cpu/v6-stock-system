"""Retrospective transport of the locked first study to the disjoint 2023-25 listed main board pool. No data requests."""
from datetime import timezone
from pathlib import Path
from hashlib import sha256
from datetime import datetime
from decimal import Decimal
import os,sys,json,gzip,warnings,openpyxl
if not __debug__:raise RuntimeError('Enable assertions')
C,S=map(Path,sys.argv[1:3]);D=Path(os.environ['FAYO_PRIVATE']);here=Path(__file__).resolve().parent
read=lambda p:json.loads(p.read_bytes())
digest=lambda p:sha256(p.read_bytes()).hexdigest()
assert digest(here/'extension-plan.json')=='a543d68b9499fb44b447729b07727bced20d2161f46f5b0629ac001d827b5b95'
V=C/'docs/validation'
roster=read(V/'fayo-data-capability-20261211/real-intake-20261212/securities.json')['rows']
wb={i['symbol'] for i in read(V/'fayo-wb122-real-market-input-20261225.json')['stocks']}
choices=[i['symbol'] for i in roster if i['exchange']=='SZSE' and i.get('boardAtObservation')=='主板' and i.get('shareClass')=='A' and i['reportedStatus']=='listed' and i['symbol'] not in wb and i.get('declaredListingDate') and i['declaredListingDate']<'2023-01-01' and not any(s in i['nameAtObservation'].upper() for s in ['ST','退'])]
choices.sort(key=lambda code:sha256(('independent-168|'+code).encode()).hexdigest())
first=choices[:192]
assert sha256(','.join(first).encode()).hexdigest()=='c7f2b8ecb93497a0df89400e2cf00b97b84496d6232eea022a632a02bb1d9a6d'
symbols=choices[192:]
assert len(symbols)==1167 and len(set(symbols))==1167

plan=read(here/'transfer-plan.json')
assert digest(here/'transfer-plan.json')=='d5c75fdaaaeecd19f1cf2fb0c45eff88b78fc4a596244a9eae44d9c3dcc90772'
assert all(digest(here/p)==h for p,h in plan['hashes'].items())
time0=datetime.now(timezone.utc).isoformat();assert time0>'2026-12-27T04:55:27'
prior=set(choices);assert len(prior)==1359
original=sorted(x['symbol']for x in roster if x['exchange']=='SZSE'and x.get('boardAtObservation')=='主板'and x.get('shareClass')=='A'and x.get('declaredListingDate')and '2023-01-01'<=x['declaredListingDate']<'2026-01-01')
choices=sorted(i['symbol']for i in roster if i['symbol']in original and i['reportedStatus']=='listed'and i['symbol']not in wb|prior and not any(s in i['nameAtObservation'].upper()for s in['ST','退']))
assert len(choices)==len(set(choices))and len(choices)>=8 and not set(choices)&(wb|prior)
print('locked list',time0,len(choices),flush=True)
cal=[s['date'] for s in read(C/'V6_BO/config/research-calendar-2026.json')['sessions'] if s['open'] and s['date']<='2026-12-25'][-84:]
assert cal[0]=='2026-08-24' and cal[-60]=='2026-09-28'
warnings.filterwarnings('ignore',category=UserWarning,module='openpyxl')
sources=[]
def table(p):
 m=read(p.with_suffix(p.suffix+'.meta'));assert digest(p)==m['sha256'] and m['status']==200
 assert datetime.fromisoformat(m['knownAt']).date().isoformat()>cal[-1]
 src=openpyxl.load_workbook(p,read_only=True);s=src.active;s.reset_dimensions();it=iter(s.values)
 head=next(it);total=0
 for line,r in enumerate(it,2):
  assert len(r)==len(head)
  total+=1;yield line,dict(zip(head,r))
 src.close()
 sources.append({k:m[k] for k in ('name','sha256','knownAt','url','bytes')}|dict(total=total))
def number(row,col,mult=100):
 x=row[col]
 if x in ('','--','-',None):return None
 v=Decimal(str(x).replace(',',''))*mult
 assert v.to_integral()==v
 return int(v)
data={c:{} for c in choices}
allindices={}
for p in sorted(S.glob('quotes2026-*.xlsx')):
 if not any(p.name[-25:-15]<=day<=p.name[-15:-5] for day in cal):continue
 for line,r in table(p):
  c,d=r['证券代码'],r['交易日期']
  if d not in cal or c not in data:continue
  assert d not in data[c]
  data[c][d]=[r['证券简称']]+[number(r,k) for k in ['前收','开盘','最高','最低','今收','涨跌幅（%）']]+[number(r,'成交量(万股)',10000),number(r,'成交金额(万元)',10000),line]
 print('checked',p.name,flush=True)

assert len(sources)==len(set(m['sha256'] for m in sources))
assert all(sum(m['name'][6:16]<=d<=m['name'][16:26] for m in sources)==1 for d in cal)
assert all(c in data for c in choices)
packed=dict(sources=sources,calendar=cal,codes=choices,prices={c:[w.get(d) for d in cal]for c,w in data.items()})
dest=D/'extended.json.gz';dest.write_bytes(gzip.compress(json.dumps(packed,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
out=dict(plan=digest(here/'transfer-plan.json'),pinnedBeforeExecution='3a4c1f375c83619a9fb0259454ee8f4a07b61fc0',blob='61c07570b3eb6e3a131b01094bcb8c8132a08de7',beganUTC=time0,endedUTC=datetime.now(timezone.utc).isoformat(),roster=digest(V/'fayo-data-capability-20261211/real-intake-20261212/securities.json'),priorExcluded=len(prior),wbExcluded=len(wb),priorOverlap=0,wbOverlap=0,originalListings=len(original),ineligible=sorted(set(original)-set(choices)),symbols=choices,count=len(choices),calendar=[cal[0],cal[-1]],expected=84*len(choices),received=sum(len(m)for m in data.values()),source=sources,digest=digest(dest))
(here/'transfer-sources.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(out['received'],out['expected'],digest(dest))
