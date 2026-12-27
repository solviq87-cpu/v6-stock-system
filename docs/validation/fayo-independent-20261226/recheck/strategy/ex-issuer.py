"""Verify the 11 marked actions in the original reporting period independently. Never edit the simulator or adjust the original history."""
import os,sys,hashlib,subprocess,json,re
from pathlib import Path
from decimal import Decimal as Q,ROUND_HALF_UP
from datetime import datetime as DT,date
if not __debug__:raise RuntimeError('Enable assertions')
O=Path(__file__).parent;C=Path(sys.argv[1]);D=Path(os.environ['FAYO_PRIVATE']);E=D/'ex-issuer'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
read=lambda p:json.loads(p.read_bytes())
actions=read(O/'actions.json');sources=read(O/'action-source.json');known=read(O/'disclosures.json')
wb=C/'docs/validation/fayo-wb122-real-market-input-20261225.json'
assert sha(wb)=='0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6'
prices=read(wb);byCode={s['symbol']:{b['date']:Q(str(b['close']))for b in s['bars']}for s in prices['stocks']}
# Per-share dividend entitled and reference-price deduction, separately.
cash={k:Q(v)for k,v in zip(('600004','002594','300750','601899','601318','601857','600009','000001','600028','601988','600519'),('.285','.358','1.411','.42','.98','.26','.27','.249','.105','.1190','25.60'))}
deduction={**cash,'300750':Q('1.4019358')}
items=[r for r in sources['events']if not r['beforeReporting']]
assert len(items)==11 and set(x['symbol']for x in items)==cash.keys()
def manifest(p):
 m=read(Path(str(p)+'.meta'))
 assert str(m.get('http',m.get('status')))=='200' and m['bytes']==p.stat().st_size and m['sha256']==sha(p)
 return {k:m[k]for k in ['url','knownAt','sha256','bytes','form']if k in m}
receipts=[]
for a in items:
 c=a['symbol'];d=a['day'];record=a['bookDay'];sz=c[0]!='6'
 if sz:
  item,=[x for x in known['szse']if x['exDate']==d and x['symbol']==c]
  p=D/('notice-'+c+'.pdf');pdf=manifest(p);assert pdf['sha256']==item['attachment']['sha256']
  directory=[item['directory']];fid=str(item['announcementId']);pub=item['directoryDay']
 else:
  if c=='600519':p=D/'fn093/issuer.pdf';paths=[D/'fn093/issuer.json']
  else:p=E/(c+'.pdf');paths=[E/(c+'.json')];extra=E/(c+'.company.json')
  directory=[manifest(q)for q in paths]
  candidates=lambda q:[r for r in read(q)['announcements']if r['secCode']==c and re.search('权益分派实施公告|A股分红派息实施公告',r['announcementTitle'])]
  rows=candidates(paths[-1])
  if not rows:
   assert c!='600519'
   directory.append(manifest(extra));rows=candidates(extra)
  r,=rows;fid=r['announcementId'];pub=r['adjunctUrl'].split('/')[1];pdf=manifest(p)
  assert pdf['url'].endswith(r['adjunctUrl'])and fid in pdf['url']
 text=subprocess.check_output(['pdftotext','-layout',str(p),'-']).decode()
 pages=[re.sub(r'\s','',x)for x in text.split('\f')if x.strip()]
 t=''.join(pages)
 def compact(s):
  z=date.fromisoformat(s)
  return '%d年%d月%d日'%(z.year,z.month,z.day) if sz else '%d/%d/%d'%(z.year,z.month,z.day)
 datePages=[i+1 for i,x in enumerate(pages)if compact(record)in x and compact(d)in x]
 assert pub<record<d and datePages and c in pages[0],(c,datePages)
 if sz:
  word={'002594':'每10股派发现金红利人民币3.58元','300750':'每10股派发现金分红人民币14.11元','000001':'每10股派2.4900元人民币现金'}[c]
  if c=='300750':assert '14.019358' in t and '1.4019358' in t
 else:
  word=re.search('每股(?:派发)?现金红利(?:人民币)?'+re.escape(str(cash[c]))+'元',t).group(0)
  differential=c in ['600009','601899']
  assert '差异化分红送转：'+('是'if differential else '否')in t
  if c=='601899':
   assert '20,524,318,548' in t and '20,601,793,140'in t and '前收盘价格-0.42' in t
  if c=='600009':
   assert '2,488,313,040' in t and '144,351' in t and '≈0.27' in t
 amountPages=[i+1 for i,x in enumerate(pages)if word in x]
 assert amountPages and word in t and str(cash[c] if not sz else (cash[c]*10).normalize()) in word,(c,word)
 q=D/('sohu'+c+'.json');qmeta=read(D/('sohu'+c+'.meta'));assert sha(q)==qmeta['sha256']
 data={row[0]:row for row in json.loads(q.read_bytes().decode('gb18030'))[0]['hq']}
 prev=Q(data[record][2]);close=Q(data[d][2]);reported=close-Q(data[d][3])
 assert byCode[c][record]==prev and byCode[c][d]==close
 calc=(prev-deduction[c]).quantize(Q('.01'),rounding=ROUND_HALF_UP)
 assert calc==reported,(c,calc,reported)
 receipts.append(dict(symbol=c,record=record,ex=d,directoryDay=pub,filing=fid,directories=directory,pdf=pdf,bodyPages=len(pages),amountPages=amountPages,datePages=datePages,cashEntitledPerShare=str(cash[c]),referenceDeduction=str(deduction[c]),dilutionFormula=c in ('601899','600009','300750'),halfTick=(prev-deduction[c])!=calc and abs(prev-deduction[c]-calc)==Q('.005'),referenceAfterRounding=str(calc),referenceAgrees=True,sameWBCloses=True,comparisonSha256=sha(q)))
# Coverage of the 456 frozen historical observations, never reclassify a forward observation.
impacts={}
for h,m in actions['impact'].items():
 rows=[r for r in actions['warnings']if str(r['h'])==h];assert len(rows)==m['exDateOverlap']
 changes=[];flips=0;missed=[]
 for y in rows:
  stamp=y['id'][6:16];symbol=y['id'][-6:]
  a0=byCode[symbol][stamp];z=byCode[symbol][y['target']]
  matched=[q for q in receipts if q['symbol']==symbol and stamp<q['ex']<=y['target']]
  assert [q['ex']for q in matched]==y['exDates'] and matched
  cashAmount=sum(Q(q['cashEntitledPerShare'])for q in matched)
  raw=(z/a0-1)*100;gross=((z+cashAmount)/a0-1)*100;changes.append((raw,gross))
  if (raw>0)!=(gross>0):flips+=1;missed.append(y['id'])
 total=len(changes);pre=sum(a for a,b in changes)/total;post=sum(b for a,b in changes)/total
 assert abs(float(pre)-m['flaggedGrossPct'])<1e-9
 impacts[h]=dict(sample=m['reported'],crossed=total,unadjustedPct=float(pre),withGrossCashPct=float(post),nonPositiveToPositive=flips,ids=missed,allSampleMeanSensitivityBp=float((post-pre)*100*total/m['reported']))
carry={}
for key,row in actions['paperFillScope'].items():
 holdings=[]
 for q in row['closedAcrossEx']:
  c=q['symbol'];event,=[z for z in receipts if z['symbol']==c and z['ex']in q['exDates']]
  assert q['buy']<=event['record']<event['ex']<=q['sell']
  amt=cash[c]*q['quantity'];holdings.append({**q,'conditionalGrossCashCNY':float(amt)})
 carry[key]=dict(scopedTo='Original pre-fix paper simulation',holdings=holdings,totalGrossCNY=sum(v['conditionalGrossCashCNY']for v in holdings))
summary=dict(pin='649386b78cd12f41f0698da6368d01a2973d6f23',report='2026-07-20 to 2026-12-25 inclusive',wbSha256=sha(wb),sources=sha(O/'action-source.json'),earlier=sha(O/'actions.json'),notices=receipts,coverage=len(receipts),marked=sum(v['crossed']for v in impacts.values()),counterfactual=impacts,unchangedOriginalBooks=carry,scope='Issuer filings for previously marked cash events only. Retrospective pre-tax hypothetical cash sensitivity, without reinvestment. Does not prove any actual payout, complete event absence, historical receipt, admission or future return.')
assert summary['marked']==91
(O/'ex-issuer.json').write_text(json.dumps(summary,indent=2,ensure_ascii=False)+'\n')
print(impacts);print(carry)
