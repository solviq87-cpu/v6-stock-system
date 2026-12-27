"""Create private rows from existing exchange files and public flow. No archived prices or raw source bodies in the output folder."""
import os,hashlib,sys,json,csv,math,re
from pathlib import Path
from datetime import datetime as T
from decimal import Decimal as Q,ROUND_HALF_UP as HU
if not __debug__:raise RuntimeError('Enable assertions')
C,M,parser=map(Path,sys.argv[1:4]);sys.dont_write_bytecode=True;sys.path.insert(0,str(parser.resolve()));import exchange as ex
P=Path(os.environ['FAYO_PRIVATE'])/'fields';O=Path(__file__).parent
H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
read=lambda f:json.loads(f.read_bytes())
plan=read(O/'increment-plan.json');assert all(H(P/k)==v for k,v in plan['sources'].items())
assert all(H(C/'V6_BO'/k)==v for k,v in plan['code'].items())
symbols=plan['tickers'];series={s:{}for s in symbols}
cal=C/'V6_BO/config/research-calendar-2026.json';dates=[v['date']for v in read(cal)['sessions']if v['open']and'2026-07-06'<=v['date']<='2026-12-25']
assert len(dates)==119 and dates[59]=='2026-09-28'
def integer(v,k):
 x=ex.number(str(v))*k;assert x==int(x);return int(x)
def checked(f):
 z=read(Path(str(f)+'.meta'));assert z['status']==200 and H(f)==z['sha256']and z['bytes']==f.stat().st_size
 return {k:z[k]for k in ['name','url','sha256','knownAt','bytes']}
def t(v):return math.ceil(T.fromisoformat(v).timestamp()*1000)
def d(v):return str(v.quantize(Q('.000001'),rounding=HU))
verify='--verify' in sys.argv
files=[M/'raw'/('events-stock'+x+'.xlsx')for x in ['07-06','07-13','07-20','07-27','08-03','08-10']]+[M/'raw/window-stock.xlsx']+sorted((M/'raw').glob('quotes2026-*.xlsx'))
src=[]
for f in files:
 prov=checked(f);assert '1815_stock_snapshot'in prov['url']
 csvPath=M/'local'/(f.stem+'.csv')
 with csvPath.open(encoding='utf-8-sig')as stream:rows=[r for r in csv.DictReader(stream)if r['证券代码']in symbols]
 assert rows and len(rows)<=15;prov['localSha256']=H(csvPath);prov['rows']={};src.append(prov)
 if verify:
  original=[{k:str(v)for k,v in r.items()}for r in ex.table(f)if r['证券代码']in symbols]
  assert original==rows,(f.name,original[0],rows[0])
  print(f.name,len(rows),flush=True)
 for r in rows:
  dt=r['交易日期'];s=r['证券代码'];assert dt in dates and dt not in series[s]
  p,o,h,l,c,pct=(integer(r[k],100)for k in ['前收','开盘','最高','最低','今收','涨跌幅（%）'])
  v=integer(r['成交量(万股)'],10000);a=integer(r['成交金额(万元)'],10000)
  assert 0<l<=min(o,c)<=max(o,c)<=h and min(p,v,a)>0 and not re.search('ST|退',r['证券简称'])
  prov['rows'][s+'/'+dt]=int(r['line'])
  series[s][dt]=dict(code=s,symbol=s,name=r['证券简称'],date=dt,open=o/100,close=c/100,high=h/100,low=l/100,pct=pct/100,prevClose=p/100,volume=v,amount=a,priceBasis='unadjusted',amountMethod='reported',volumeUnit='shares',amountUnit='CNY',knownAt=t(prov['knownAt']))
rfile=M/'raw/szroster.xlsx';roster=ex.roster(rfile)
report={'pin':plan['pin'],'planSha256':H(O/'increment-plan.json'),'sourceScript':H(Path(ex.__file__)),'calendarSha256':H(cal),'quotes':src,'roster':checked(rfile),'verifiedAgainstXlsx':verify,'series':{}}
for s in symbols:
 assert sorted(series[s])==dates
 b=series[s];f=P/('flow'+s+'.json');m=read(Path(str(f)+'.meta'));raw=read(f);assert m['sha256']==H(f)and m['http']=='200'and 'daima=sz'+s+'&'in m['url']
 assert [r['opendate']for r in raw]==list(reversed(dates[59:]))and all(r.get('daima','sz'+s)=='sz'+s for r in raw)
 delta=[];maths=[];cls=0;diffs=[];disagree=[];fields=[];turn=[]
 for i,r in enumerate(raw[::-1],59):
  dt=r['opendate'];a=Q(b[dt]['amount']);u=Q(r['trade']);z=Q(str(b[dt]['close']));n=Q(r['netamount']);k=Q(r['ratioamount']);n0=Q(r['r0_net']);k0=Q(r['r0_ratio']);x=Q(r['turnover'])
  if abs(x)>1000:turn.append(dt)
  if i>0 and b[dt]['prevClose']!=b[dates[i-1]]['close']:delta.append(dt)
  if n*n0<0:disagree.append(dt)
  if u!=z:diffs.append(dict(day=dt,deltaFen=integer(u-z,100)))
  if k*k0:
   e1=abs(n/k/a-1);e0=abs(n0/k0/a-1)
   maths.append((e1,e0))
   if e1>Q('.02') or e0>Q('.05'):fields.append(dict(date=dt,netError=d(e1),xlargeError=d(e0)))
  else:fields.append(dict(date=dt,reason='zero-ratio'))
  assert t(m['knownAt'])>T.fromisoformat(dt+'T23:59:59.999+08:00').timestamp()*1000
 latest=b[dates[-1]];shares=integer(roster[s]['A股流通股本'],1)
 diff=lambda vals:{'medianFraction':d(sorted(vals)[(len(vals)-1)//2]),'maxFraction':d(max(vals))}
 report['series'][s]={'flow':m,'count':len(raw),'earliest':dates[59],'latest':dates[-1],'sameName':len({r['name']for r in b.values()})==1,
  'referenceBreaks':delta,'sharesAndUnitCheckAtEnd':dict(rosterLine=roster[s]['line'],allMethodTurnPct=d(Q(latest['volume'])*100/shares),vendorTurnUnspecified=raw[0]['turnover']),
  'closeDiffs':diffs,'independentImpliedAmountCount':len(maths),'mainVsOfficialError':diff([v[0]for v in maths]),'xlargeVsOfficialError':diff([v[1]for v in maths]),
  'amountFlags':fields,'oppositeMainVsXlargeSign':disagree,'turnoverRawOver1000':turn}
 print(s,len(diffs),len(fields),len(disagree),len(turn),delta,flush=True)
dst=P/('bars-checked.json'if verify else'bars.json');dst.write_text(json.dumps(series,ensure_ascii=False,separators=(',',':')))
report['privateBarsSha256']=H(dst)
if verify:assert H(dst)==H(P/'bars.json')
((O/'increment-input.json')if verify else(P/'study.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
