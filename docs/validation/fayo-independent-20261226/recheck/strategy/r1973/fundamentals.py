"""Offline issuer-directory, issuer filings, exchange and supplier cross-check. Aggregate private evidence only."""
import json,hashlib,re,subprocess,os
from pathlib import Path
from decimal import Decimal as D,ROUND_HALF_UP
from datetime import datetime as T,timedelta,timezone
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).parent;P=Path(os.environ['FAYO_PRIVATE'])/'fields'
H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
local=timezone(timedelta(hours=8));code='000837'
plan=json.loads((O.parent/'increment-plan.json').read_bytes());idx=json.loads((O.parent/'increment-input.json').read_bytes())
assert H(P/'bars.json')==idx['privateBarsSha256'] and idx['verifiedAgainstXlsx']
bars=json.loads((P/'bars.json').read_bytes(),parse_float=D)[code]
out=dict(pin='19739e0ab5c7fef6c40ec41002877c2fe1c30e89',code=code,marketIndex=H(O.parent/'increment-input.json'),raw={},firstFailures={},notices={},reports={},growth={},cashEvent={})
for n in ['000837-period.transport.meta','000837-ex.pdf.meta']:
 if(P/n).is_file():out['firstFailures'][n]=json.loads((P/n).read_bytes())
def read(short):
 f=P/(code+'-'+short);m=json.loads((P/(f.name+'.meta')).read_bytes());assert int(m['http'])==200 and m['sha256']==H(f) and m['bytes']==f.stat().st_size
 if f.name in plan['sources']:assert plan['sources'][f.name]==m['sha256']
 if 'knownAt'in m:assert T.fromisoformat(m['knownAt'])>=T.fromisoformat(m['start'])
 else:assert m['code']==code and m['receivedAt']>=m['started']
 out['raw'][f.name]=m
 if short.endswith('.pdf'):
  assert f.read_bytes()[:4]==b'%PDF'
  return subprocess.run(['pdftotext','-layout',str(f),'-'],capture_output=True,check=True,timeout=15).stdout.decode('utf-8')
 return json.loads(f.read_bytes(),parse_float=D)
ann={k:read(k+'.json')['announcements']for k in ['directory','prior-directory']};ex='ex-again.pdf'if(P/'000837-ex-again.pdf').exists()else'ex.pdf'
docs={};labels={'q3.pdf':('1225644443','2026年三季度报告','2026-47'),'q3prior.pdf':('1224724860','2025年三季度报告','2025-60'),ex:('1225718470','2026年前三季度分红派息实施公告','2026-55')}
for f,(nid,name,no) in labels.items():
 records=ann['prior-directory' if 'prior'in f else 'directory']
 matches=[(j,r)for j,r in enumerate(records)if r['announcementId']==nid];assert len(matches)==1
 j,r=matches[0];assert r['secCode']==code and r['secName']=='秦川机床' and r['orgId']=='gssz0000837' and r['announcementTitle']==name
 day=T.fromtimestamp(r['announcementTime']/1000,local).date().isoformat()
 assert r['adjunctUrl']=='finalpage/'+day+'/'+nid+'.PDF'
 s=read(f);docs[f]=s
 assert out['raw'][code+'-'+f]['url']=='https://static.cninfo.com.cn/'+r['adjunctUrl']
 compact=re.sub(r'\s','',s)
 assert '证券代码：000837证券简称：秦川机床公告编号：'+no in compact and '秦川机床工具集团股份公司'+name.replace('年三季度报告','年第三季度报告')in compact
 out['notices'][f]=dict(index=j,notice=nid,no=no,title=name,publicationDay=day,receiptTime=out['raw'][code+'-'+f]['knownAt'])
def q2(x):return x.quantize(D('0.01'),rounding=ROUND_HALF_UP)
entries={}
for typ in ['period','quarter']:
 obj=read(typ+'.json');vals=obj['result']['data']
 assert obj['success'] and len(vals)==len(set(r['REPORT_DATE']for r in vals))==12
 assert all(r['SECURITY_CODE']==code and r['SECUCODE']==code+'.SZ'for r in vals)
 entries[typ]={r['REPORT_DATE'][:10]:r for r in vals}
assert set(entries['period'])==set(entries['quarter'])
fields={'TOTALOPERATEREVE':'营业收入（元）','PARENTNETPROFIT':'归属于上市公司股东的净利润（元）','ROEJQ':'加权平均净资产收益率'}
data={}
for name,day in [('q3.pdf','2026-09-30'),('q3prior.pdf','2025-09-30')]:
 s=docs[name];compressed=re.sub(r'\s','',s)
 assert '公司是否需追溯调整或重述以前年度会计数据□是\uf052否'in compressed
 rows=s.split('\n');source=out['notices'][name]
 p=entries['period'][day];q=entries['quarter'][day]
 assert p['CURRENCY']=='CNY' and q.get('CURRENCY')in(None,'CNY') and p['NOTICE_DATE'][:10]==source['publicationDay']
 assert q.get('NOTICE_DATE')is None and q.get('UPDATE_DATE')is None
 evidence={};out['reports'][day]=dict(issuer=name,periodUpdateDay=p['UPDATE_DATE'][:10],restatementFlag='no',fields=evidence)
 data[day]={}
 for key,label in fields.items():
  i,row=next((i,row.strip())for i,row in enumerate(rows) if row.strip().startswith(label))
  vs=[D(n.replace(',',''))for n in re.findall(r'-?[\d,]+[.]\d+',row)]
  assert len(vs)==4 and vs[2]==D(p[key])
  if key!='ROEJQ':assert vs[0]==D(q[key])
  data[day][key]=vs
  evidence[key]=dict(issuerTextLine=i+1,issuerPage=s[:s.index(row)].count('\f')+1,unit='percentage points' if key=='ROEJQ' else'CNY',issuerQuarter=str(vs[0]),issuerPeriod=str(vs[2]),sameReportedPeriod=True,sameReportedQuarter=key!='ROEJQ'or None)
for k in fields:
 x,y=data['2026-09-30'][k],data['2025-09-30'][k]
 for kind,i in [('quarter',0),('period',2)]:
  isROE=k=='ROEJQ';v=x[i]-y[i]if isROE else 100*(x[i]-y[i])/y[i]
  assert q2(v)==x[i+1]
  supplied=entries[kind]['2026-09-30'].get(k+'TZ')if not isROE else None
  if not isROE:assert abs(supplied-v)<D('1e-8')
  out['growth'][kind+'-'+k]=dict(method='percentage point change'if isROE else 'YoY percent',published=str(x[i+1]),unrounded=str(v),supplierDelta=str(supplied-v)if supplied is not None else None)
c=re.sub(r'\s','',docs[ex])
assert '每10股派发现金股利0.36元（含税'in c and '本次权益分派股权登记日为：2026年12月17日，除权除息日为：2026年12月18日。'in c
a,b=bars['2026-12-17'],bars['2026-12-18'];dist=D('0.36')/10
assert q2(a['close']-dist)==b['prevClose']!=a['close']
out['cashEvent']=dict(issuer=ex,register='2026-12-17',ex='2026-12-18',grossCashPerShareCNY=str(dist),priorCloseCNY=str(a['close']),exchangeReferenceCNY=str(b['prevClose']),match=True,sourceLines=[62,84,86])
out['limits']=['Report dates are not initial timestamps. Both provider receipts are late.','Monthly and annual revisions outside these three notices are not certified.','The compared quarter and cumulative amounts, ROE and changes do not certify other fields, valuations, peers or forecasts.']
(O/'fundamentals.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print(out['growth']);print(out['cashEvent'])
