"""Private, offline accounting audit. Read existing originals only. No market or account requests."""
import os,sys,hashlib,json,re,csv
from decimal import Decimal as Q,ROUND_HALF_UP as HU
from pathlib import Path
from datetime import datetime as T
if not __debug__:raise RuntimeError('Enable assertions')
P=Path(os.environ['FAYO_PRIVATE'])/'fields'; O=Path(__file__).parent
H=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
plan=json.loads((O.parent/'increment-plan.json').read_bytes());verified=json.loads((O.parent/'increment-input.json').read_bytes());assert verified['verifiedAgainstXlsx']
bars=json.loads((P/'bars.json').read_bytes(),parse_float=Q)
assert H(P/'bars.json')==verified['privateBarsSha256']
out=dict(pin='19739e0ab5c7fef6c40ec41002877c2fe1c30e89',marketIndexSha256=H(O.parent/'increment-input.json'),raw={},symbols={})
def read(n,raw=False):
 f=P/n;m=json.loads((P/(n+'.meta')).read_bytes());assert m['http']=='200'and m['sha256']==H(f)and m['bytes']==f.stat().st_size
 assert T.fromisoformat(m['knownAt'])>=T.fromisoformat(m['start'])>T.fromisoformat('2026-12-26T00:00:00+08:00')
 out['raw'][n]=m
 return f.read_bytes()if raw else json.loads(f.read_bytes())
def tick(x):return str(x.quantize(Q('.000001'),rounding=HU))
info=read('info000586.html',True);index=read('definition.html',True);legend=read('legend.raw',True)
assert b'vip.stock.finance.sina.com.cn/moneyflow/#!ssfx!sz000586'in info
assert b'n.sinaimg.cn/finance/cnstock/pc/zjlx.z.js?ver=1.1'in index
text=re.sub(r'\\u([0-9a-fA-F]{4})',lambda m:chr(int(m[1],16)),legend.decode('ascii'))
def labels(api,names):
 j=text.index('MoneyFlow.'+api);k=text.rfind('this.aFields=',0,j)
 assert 0<=k<j and j-k<2300
 x=text[k:j];rows={}
 for key,(label,exponent)in names.items():
  m=re.search('f:"'+key+'",t:"([^"]+)"([^}]+)',x);assert m and m.group(1)==label
  e=re.search(r'\bo:(-?\d+)',m.group(2));assert int(e.group(1)if e else 0)==exponent
  rows[key]=[label,exponent]
 return dict(service=api,decodedPositions=[k,j],fieldsAndDecimalScale=rows)
out['definitions']=[labels('ssl_qsfx_zjlrqs',{'netamount':('净流入/万',-4),'r0_net':('主力净流入/万',-4),'ratioamount':('净流入率',2),'r0_ratio':('主力净流入率',2),'turnover':('换手率',-2),'r0x_ratio':('主力罗盘',0)}),
 labels('ssl_qsfx_lscjfb',{'netamount':('全部',-4),'r0_net':('超大单',-4),'r1_net':('大单',-4),'r2_net':('小单',-4),'r3_net':('散单',-4)}),
 labels('ssl_bkzj_ssggzj',{'amount':('成交额/万',-4),'inamount':('流入资金/万',-4),'outamount':('流出资金/万',-4),'r0_in':('主力流入/万',-4),'r0_out':('主力流出/万',-4)})]
for needle in ['(g.turnover/100)','(g.volume/100)','(g.r0x_ratio*1).toFixed(2)+"\\xB0"','((g.r0_in-g.r0_out)/10000)','g["r"+f+"_in"]-g["r"+f+"_out"]']:assert needle in text,needle
rank=read('rank.json');assert len(rank)==len({r['symbol']for r in rank})==20
ratioErrors=[];highErrors=[]
for item in rank:
 a=lambda k:Q(item[k])
 assert a('inamount')-a('outamount')==a('netamount')and a('r0_in')-a('r0_out')==a('r0_net')and a('amount')>0
 ratioErrors.append(abs(a('netamount')/a('amount')-a('ratioamount')))
 highErrors.append(abs(a('r0_net')/a('amount')-a('r0_ratio')))
assert max(ratioErrors+highErrors)<Q('5e-7')
out['topTable']={'rows':20,'equalNet':20,'equalR0Net':20,'denominator':'reported amount, CNY','maxNetRatioDifference':str(max(ratioErrors)),'maxR0RatioDifference':str(max(highErrors)),'hasTime':any('ticktime'in r or 'opendate'in r for r in rank)}
prev=read('session000837.json')
times=[f'{j//60:02}:{j%60:02}:00'for a,b in [(570,690),(781,897)]for j in range(a,b+1)]
assert len(times)==238
sign=lambda v:(v>0)-(v<0)
total={k:0 for k in ['paired','tierIdentity','residualNotLarge','mainSignConflict','netRatioOverOne','vendorPriceMismatch','directMinuteIdentity','directNondecreasingInAndOut','eligiblePointInTime']}
for c in plan['tickers']:
 a,b,s,m,f=[read(k+c+'.json')for k in ['flow','detail','snap','muse','full']]
 assert all('sz'+c in out['raw'][k+c+'.json']['url']for k in ['flow','detail','snap','muse','full'])
 assert m==a[:2]and len(a)==len(b)==60 and len({r['opendate']for r in b})==60
 assert int(f[0])==len(f[1])==238 and[f'{x["opendate"]}/{x["ticktime"]}'for x in f[1]]==['2026-12-25/'+t for t in times[::-1]]
 if c=='000837':assert f[1][:20]==prev[1] and f[0]==prev[0]
 for row in f[1]:assert Q(row['inamount'])-Q(row['outamount'])==Q(row['netamount'])
 for newer,older in zip(f[1],f[1][1:]):
  assert all(Q(newer[k])>=Q(older[k])for k in ('inamount','outamount'))
 endpoint=f[1][0];e=a[0];assert all(endpoint[k]==e[k]for k in ('trade','changeratio','netamount','ratioamount','opendate'))
 assert abs(Q(endpoint['r0_ratio'])-Q(e['r0_ratio']))<=Q('0.0000005')
 assert all(s[k]==e[k]for k in ['trade','changeratio','netamount','turnover','r0x_ratio'])
 assert all(sum(Q(s['r'+str(i)+'_'+k])for i in range(4))==Q(endpoint[k+'amount'])for k in ('in','out'))
 for i in range(4):
  q='r'+str(i)
  assert Q(s[q])==Q(b[0][q])and Q(s[q+'_in'])-Q(s[q+'_out'])==Q(b[0][q+'_net'])
 last=bars[c][e['opendate']];assert s['name']==last['name']
 mismatched=[];different=[];off=[];ratioAnomaly=[];core=0;scope=0;grossAbnormal=[]
 assert Q(s['volume'])<last['volume']
 total['directMinuteIdentity']+=len(f[1]);total['directNondecreasingInAndOut']+=len(f[1])-1
 for q,r in zip(a,b):
  day=q['opendate'];z=bars[c][day]
  assert all(q[k]==r[k]for k in ['opendate','trade','netamount','ratioamount','r0_net','turnover','changeratio'])
  n=[Q(r['r'+str(i)+'_net'])for i in range(4)];u=[Q(r['r'+str(i)])for i in range(4)]
  assert sum(n)==Q(q['netamount']);total['paired']+=1;total['tierIdentity']+=1
  if any(abs(j)>h for j,h in zip(n,u)):grossAbnormal.append(day)
  if Q(q['netamount'])-n[0]!=n[1]:core+=1;total['residualNotLarge']+=1
  if n[0]*sum(n)<0:different.append(day);total['mainSignConflict']+=1
  if abs(Q(q['r0_ratio']))>1 or abs(Q(q['ratioamount']))>1:
   total['netRatioOverOne']+=1;ratioAnomaly.append({'day':day,'r0NetYuan':str(n[0]),'r0ReportedGrossYuan':str(u[0]),'r0Ratio':q['r0_ratio'],'allMethodAmountYuan':z['amount'],'r0VsReportedR0':tick(n[0]/u[0]),'r0OverAllMethods':tick(n[0]/z['amount']),'impliedVendorAmount':tick(n[0]/Q(q['r0_ratio']))})
  if Q(q['trade'])!=z['close']:mismatched.append(day);total['vendorPriceMismatch']+=1
  if Q(q['ratioamount'])and sum(u)and abs(sum(n)/Q(q['ratioamount'])/sum(u)-1)>Q('.02'):off.append(day)
  if n[0]and abs(n[0]/Q(q['r0_ratio'])/(sum(n)/Q(q['ratioamount']))-1)<=Q('.001'):scope+=1
 t=sum(Q(s['r'+str(i)])for i in range(4));d=dict(matchedRows=len(b),equalFourTierSum=len(b),residualNotLarge=core,oppositeSign=different,netRatioException=ratioAnomaly,
  absTierNetOverReportedTier=grossAbnormal,estimatedDenominatorVsSumTiersOutside2pct=off,nonzeroR0WithOverlappingEstimatesWithin10bp=scope,terminalCloseMismatch=mismatched,
  intraday=dict(day='2026-12-25',first=times[0],last=times[-1],count=len(times),historyIndexOffset=1,dailyMatchesMinute=True,allMinuteInOutNetEqual=True,turnPctVendor=str(Q(s['turnover'])/100),turnoverOverFloatRecomputedApproxPct=tick(Q(s['volume'])/Q(s['curr_capital'])/100),vendorVolumeShares=int(Q(s['volume'])),allMethodMinusSnapshotShares=last['volume']-int(Q(s['volume'])),tradeVsCloseFen=int((Q(e['trade'])-last['close'])*100),netVsR0SignEqual=sign(Q(e['netamount']))==sign(Q(e['r0_net'])),impliedAmountMinusAllMethodCNY=tick(Q(e['netamount'])/Q(e['ratioamount'])-last['amount']),minuteR0NetReported='r0_net'in endpoint,minuteR0RatioReported='r0_ratio'in endpoint,eligibleAsClose=False))
 if c=='000837':
  record=next(k for k in rank if k['symbol']=='sz000837')
  assert all(record[k]==endpoint[k]for k in ['trade','changeratio','inamount','outamount','netamount','ratioamount','r0_ratio','r3_ratio'])
  assert Q(record['r0_net'])==Q(e['r0_net'])
  d['rankLink']=dict(vendorYuan=record['amount'],allMethodYuan=last['amount'],sumOfReportedTiersYuan=str(t),grossClassifiedInOutYuan=str(Q(record['inamount'])+Q(record['outamount'])),r0RatioErrorInDaily=str(abs(Q(e['r0_net'])/Q(record['amount'])-Q(e['r0_ratio']))))
 out['symbols'][c]=d
out['total']=total;out['notes']=['Only ssx_ggzj_fszs includes both date and minute. Other times are linked by agreement, never invented first-known times.','Historical r0 denominators are inferred except explicit same-record amounts. A sum of reported order bins is not treated as turnover.','Late originals, vendor-linked cumulative observations only. No proof of full exchange scope, close auction inclusion, counterparty identity or trade execution.']
(O/'flow-source.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print(total)
