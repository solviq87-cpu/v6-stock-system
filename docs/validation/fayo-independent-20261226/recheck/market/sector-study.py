"""30.d, 30.f, 20.a. Original sources and independent venue studies never mixed."""
from panel import *
from itertools import combinations
from datetime import datetime,timezone,timedelta
def shday(d):
 return datetime.fromisoformat(d.replace('Z','+00:00')).astimezone(timezone(timedelta(hours=8))).date().isoformat()
def legacy(repo,dest,plan):
 folder=Path(repo)/'V6_BO/docs/validation/digital-twin-20261211/original-scope-acceptance-20261215/recovery-current'
 for key,expected in plan['originalFiles'].items():assert H((folder/key).read_bytes())==expected
 prior=json.loads((folder/'RECOVERY_30B_PLAN.json').read_bytes())
 res=json.loads((folder/'recovery30b-held-originals-result.json').read_bytes())
 errata=json.loads((folder/'recovery30b-source-label-errata.json').read_bytes())
 assert errata['targetSha256']==plan['originalFiles']['recovery30b-held-originals-result.json']
 sessions=prior['sourceWindow']['tradeDates']
 rows={r['day']:r for r in res['records']}
 assert list(rows)==sessions and len(sessions)==12
 hist={r['day']:r for r in read(dest,'recovery') if r['period']=='original'}
 assert list(hist)==sessions
 themes=[]
 for row in res['themes']['rows']:
  name=row['identity']['name'];points=row['points']
  assert row['identity']['originalStableId'] is None
  assert points[0]['date']==sessions[0]
  days=[];observed=[];below=[]
  for point in points:
   t=point['date'];a=point['rawActive'];n=point['rawTotal']
   assert rows[t]['sha256']==point['receiptHash'] and rows[t]['indexKnownAt']==point['originalKnownAtMs']
   assert 0<=a<=n and n>0 and abs(point['value']-a/n)<1e-12
   days.append(t);observed.append(f"{a}/{n}")
   if a*points[0]['rawTotal']<points[0]['rawActive']*n:below.append(t)
  assert len(set(days))==len(days)
  assert len(row['issues'])==12-len(days)>0
  missing=[t for t in sessions if t not in days]
  themes.append(dict(name=name,providerID=None,days=days,ratios=observed,observed=len(days),belowBaseline=below,missing=missing,status='unknown'))
 assert len(themes)==9
 fixed=res['coreStocks']['frozenCohort']
 assert [x['code'] for x in fixed]==['002771','603324','603030']
 assert all(x['originalTier']=='3进4' for x in fixed)
 compared=[]
 for row in res['coreStocks']['rows']:
  day=row['date'];assert row['receiptHash']==rows[day]['sha256']
  for obs in row['observations']:
   price=float(hist[day][obs['code']]);diff=round(price-obs['change'],6)
   compared.append(dict(day=day,code=obs['code'],archived=obs['change'],independent=price,deltaPp=diff))
 assert len(compared)==9 and max(abs(x["deltaPp"]) for x in compared)<.005
 d=dict(source=errata['correctOriginalSource'],sourceLabelCorrection=errata['issue'],days=sessions,
    themeSlots=12*len(themes),observedSlots=sum(x['observed'] for x in themes),fullSameThemeSeries=0,
    oldThemePlan=prior['30d'],themes=themes,oldCorePlan=prior['30f'],originalHighest=res['coreStocks']['highestOriginalProgressionTier'],
    frozenProxy=fixed,completeOldCohortDays=len(res['coreStocks']['rows']),coreObserved=compared,
    scope='Original Daban Ke aggregate only. Corrected label from its erratum. No absent member ranked as zero and no substitutions. The newly acquired original quotes constitute a separate study of the same fixed proxy.')
 write_json(dest,'sector-legacy.json',d)
 return sessions
def run(repo,local,raw,dest):
 raw=Path(raw);dest=Path(dest);local=Path(local)
 plan=json.loads((dest/'sector-contract.json').read_text())
 days=legacy(repo,dest,plan)
 extended=[r['day'] for r in read(dest,'recovery') if r['period']!='preceding']
 assert extended[:len(days)]==days
 vdata={};series={};prior={};hashes={}
 sourceDates={};dates=[];allRows=[];quotes={};amounts={};codes={}
 for t,book,p in iter_days(local,'indices','指数代码',origins=True):
  rec=meta(raw,p)
  if p not in hashes:
   assert H((raw/p).read_bytes())==rec['sha256']
   hashes[p]=rec['sha256']
  subset={k:r['指数简称'] for k,r in book.items() if '399231'<=k<='399249'}
  if t==days[0]:codes=subset
  dates.append(t);quotes[t]=book;sourceDates[t]=(p,rec['knownAt'])
  amounts[t]=number(book['399106']['成交金额(亿元)'])*100000000
 assert len(codes)==14 and len(dates)==84 and extended==[t for t in dates if t>=days[0]]
 firstDayAbsent=[str(i) for i in range(399231,399250) if str(i) not in codes]
 other=[];missing=[];revisions=[]
 for t in dates:
  book=quotes[t];p,asOf=sourceDates[t]
  other.extend([dict(t=t,id=k) for k in firstDayAbsent if k in book])
  for k,name in codes.items():
   if k not in book:missing.append([t,k]);continue
   row=book[k]
   if row['指数简称']!=name:revisions.append([t,k,row['指数简称']]);continue
   ref,z,change,amt=[number(row[c]) for c in ['前收','今收','涨跌幅（%）','成交金额(亿元)']]
   assert ref>0 and z>0 and amt>0
   if k in prior: assert prior[k]==ref,(t,k,ref,prior[k])
   prior[k]=z
   sample=dict(day=t,code=k,name=name,reference=str(ref),close=str(z),changePct=str(change),turnoverYi=str(amt),line=int(row['line']),source=p,receivedUTC=asOf)
   allRows.append(sample)
   if t in extended:series.setdefault(k,[]).append(sample)
 assert not missing and not revisions and len(allRows)==84*14
 write_csv(local,'sector-full.csv',allRows)
 def derived(r):
  initial=series[r['code']][0]
  return dict(day=r['day'],code=r['code'],name=r['name'],
   closeMinusFirst=str(D(r['close'])-D(initial['close'])),turnoverYiMinusFirst=str(D(r['turnoverYi'])-D(initial['turnoverYi'])),
   changePct=r['changePct'] if r['day']>='2026-12-04' else '',
   line=r['line'],source=r['source'],receivedUTC=r['receivedUTC'])
 write_csv(dest,'sector-indices.csv',(derived(r) for r in allRows if r['day'] in extended))
 # XLSX industry date is the requested date. Check against two independent dated tables.
 matched={};sectors={};count={};comparison=[]
 wanted=days+[t for t in dates if t>='2026-12-14']
 totals={}
 for t,book in iter_days(local):
  if t in dates:
   filtered=[r for c,r in book.items() if not c.startswith('140')]
   totals[t]=[len(filtered)]+[sum(number(r[k])*10000 for r in filtered) for k in ('成交量(万股)','成交金额(万元)')]
 assert len(totals)==84
 tags={}
 for t in wanted:
  file=('study-' if t in days else 'industry')+t+'.xlsx'
  rec=meta(raw,file)
  assert t in rec['url'] and H((raw/file).read_bytes())==rec['sha256']
  hashes[file]=rec['sha256']
  rows=list(table(raw/file));total=rows.pop()
  assert len(rows)==19 and total['行业名称']=='总计'
  for field in ('股票数(只)','上市公司家数(家)','成交量','总股本','流通股本','成交金额(元)','总市值','流通市值'):
   delta=sum(number(r[field]) for r in rows)-number(total[field])
   assert abs(delta)<= (D('9.5') if field in ['成交金额(元)','总市值','流通市值'] else 0)
  stocks,vol,amount=totals[t]
  assert number(total['股票数(只)'])==stocks
  actual=number(total['成交金额(元)'])
  deltaAmt=actual-amount;deltaVol=number(total['成交量'])-vol
  assert abs(deltaAmt)<=100*stocks and abs(deltaVol)<=100*stocks
  same=[d for d,(n,v,m) in totals.items() if n==stocks and abs(actual-m)<=100*n and abs(number(total['成交量'])-v)<=100*n]
  assert same==[t],(t,same,actual,amounts[t])
  nearest=min(amounts,key=lambda s:abs(actual-amounts[s]))
  matched[t]=dict(stocks=stocks,amountCny=int(actual),amountMinusStockRowsCny=int(deltaAmt),volumeMinusStockRowsShares=int(deltaVol),index399106AmountDifferenceCny=int(actual-amounts[t]),withinHalfDisplayUnit=abs(actual-amounts[t])<=500000,nearestIndexDay=nearest,onlyMatchingStockSession=same[0])
  for i,row in enumerate(rows):
   key=chr(65+i);name=row['行业名称']
   if key in tags:assert tags[key]==name
   tags[key]=name
   reportAmt=number(row['成交金额(元)'])
   sample=dict(day=t,tag=key,industry=name,line=row['line'],amountCny=int(reportAmt),turnoverSharePct=round6(reportAmt/actual*100),issues=int(number(row['股票数(只)'])),source=file,receivedUTC=rec['knownAt'])
   comparison.append(sample)
   if t in days:sectors.setdefault(key,[]).append(sample)
 write_csv(dest,'sector-market.csv',({**{k:v for k,v in r.items() if k!='amountCny'},'amountCnyMinusFirst':r['amountCny']-sectors[r['tag']][0]['amountCny']} for r in comparison if r['day'] in days))
 def evaluate(dates,rows,field,anchor=None):
  assert [r['day'] for r in rows]==dates
  vals=[D(str(r[field])) for r in rows]
  baseline=0 if anchor else vals[0]
  i=dates.index(anchor) if anchor else next((i for i,x in enumerate(vals) if x<baseline),None)
  if i is None:return [None,'no-dip',None,None]
  if i==len(vals)-1:return [dates[i],'no-session-after-trough',None,None]
  n=next((n for n in range(i+1,len(vals)-1) if min(vals[n:n+2])>=baseline),None)
  if n is not None:return [dates[i],'recovered-observed',dates[n],dates[n+1]]
  return [dates[i],'crossing-unconfirmed' if vals[-1]>=baseline else 'not-recovered-in-window',None,None]
 inputs={}
 for period,sessions in [('original',days),('extension',extended)]:
  for k,sequence in series.items():
   for field in ('close','turnoverYi','changePct'):
    x=sequence[:len(sessions)]
    inputs['|'.join([period,k,field])]=evaluate(sessions,x,field,'2026-12-04' if field=='changePct' else None)
 for k,x in sectors.items():
  inputs['original|'+k+'|amountCny']=evaluate(days,x,'amountCny')
 write_json(dest,'sector-series.json',dict(planHash=H((dest/'sector-contract.json').read_bytes()),hashes=hashes,indicators=codes,
     firstDayAbsent=firstDayAbsent,laterOrEarlierAdditions=other,identityChanged=revisions,missingObservations=missing,universeDays=len(dates),
     observations=len(allRows),originalDays=days,extendedDays=extended,reportedCSV='closeMinusFirst and turnoverYiMinusFirst in sector-indices.csv are differences from first-day close and turnover, not absolute values. changePct is the reported day change on and after 12/04. amountCnyMinusFirst in sector-market.csv is the difference from first-day venue industry turnover.',marketTotals=matched,venueIndustryNames=tags,expected=inputs,
     note='Close/day turnover use different metrics. The two turnover panels cover different universes. Requested date of each 19-row XLSX is supported by one and only one individual A+B stock worksheet among 84 sessions with the stated number of issues and totals within one displayed unit per issue (100 shares and 100 CNY). The 399106 index amount is additional context only. Its difference can exceed the initially tested half display unit and is not treated as an exact match. No unobserved dates are inserted.'))
 print('Index rows',len(allRows),'venue rows',len(comparison),'cases',len(inputs),'themes',9)
if __name__=='__main__':run(*sys.argv[1:])
