"""Independent retrospective SZSE membership and original survival check. Private source files required."""
import csv,json,hashlib,runpy,sys,collections,decimal,re,socket
from pathlib import Path
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
repo,market,raw=[Path(p).resolve() for p in sys.argv[1:4]]
folder=repo/'docs/validation/fayo-product-closure-20261202'
old=repo/'docs/validation/fayo-data-capability-20261211/real-intake-20261212/sources'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
ids=lambda items:hashlib.sha256(('\n'.join(sorted(items))+'\n').encode()).hexdigest()
data=lambda p:json.loads(p.read_bytes())
def rows(p,delimiter=','):
 with p.open(newline='') as f:return list(csv.DictReader(f,delimiter=delimiter))
read=runpy.run_path(str(market/'exchange.py'))
day0='2026-12-02';last='2026-12-25'
original=rows(folder/'exchange-members-20261202.tsv','\t')
cohort={r['证券代码']:r for r in original if r['板块'] in ('深市主板','创业板')}
assert len(original)==5581 and len(cohort)==2905
sources={r['file']:r for r in rows(market/'sources.csv')}
receipts={}
def checked(name):
 f=raw/name;meta=data(raw/(name+'.meta'))
 row=sources[name]
 assert meta['sha256']==row['bodySHA256']==sha(f)
 assert row['bytesVerified']=='True' and meta['knownAt']==row['receivedUTC']
 receipts[name]=dict(sha256=meta['sha256'],receivedUTC=meta['knownAt'])
 return f
def table(name):return read['table'](checked(name+'.xlsx'))
num=read['number']
monthEnd=read['roster'](checked('szroster.xlsx'))
dec11=read['roster'](old/'szse-xlsx.raw.gz')
delist={r['证券代码']:r for r in table('delisted')}
retired=delist['002717']
assert retired['上市日期']==cohort['002717']['上市日期'] and retired['终止上市日期']=='2026-12-14'
assert set(monthEnd)-set(cohort)=={'301661','301639'} and set(cohort)-set(monthEnd)=={'002717'}
assert set(dec11)-set(cohort)=={'301661'} and not set(cohort)-set(dec11)
for c,d in [('301661','2026-12-08'),('301639','2026-12-23')]:assert monthEnd[c]['A股上市日期']==d
listed={c:x['A股上市日期'] for c,x in monthEnd.items()};listed['002717']=retired['上市日期']
assert all(listed[c]==x['上市日期'] for c,x in cohort.items())
notice=data(folder/'suspension-comparison.json')
assert notice['day']==day0
halts=rows(market/'halts.csv')
rawHalts={r['line']:r for r in table('haltrange')}
for e in halts:
 if e['lastInWindow']<day0:continue
 for key,field,ref in [('停牌时间','halt','haltOrigin'),('复牌时间','resume','resumeOrigin')]:
  if not e[ref]:continue
  file,n=e[ref].split('#');assert file=='haltrange.xlsx'
  r=rawHalts[int(n)];assert r['证券代码']==e['symbol'] and r[key][:10]==e[field]
renames={(r['变更日期'],r['证券代码']):r for r in table('changeS')}
calendar=data(repo/'V6_BO/config/research-calendar-2026.json')['sessions']
dates=[s['date'] for s in calendar if s['open'] and day0<=s['date']<=last]
books=collections.defaultdict(dict)
for name in ['quotes2026-11-302026-12-04','quotes2026-12-072026-12-11','quotes2026-12-142026-12-18','quotes2026-12-212026-12-25']:
 for r in table(name):
  d=r['交易日期'];c=r['证券代码']
  if d<day0 or not re.fullmatch(r'(?:00[0-3]|30[012])\d{3}',c):continue
  assert c not in books[d]
  books[d][c]=r
assert sorted(books)==dates and len(dates)==18
op=data(folder/'opening-prints.json')['results']
confirmed=[e['confirmedOpening'] for e in op if e['confirmedOpening']]
assert len(confirmed)==1 and confirmed[0]['code']=='000001'
entry=confirmed[0];reported=books[day0][entry['code']];D=decimal.Decimal
actualOpen=D(str(num(reported['开盘'])));prior=D(str(num(reported['前收'])))
assert actualOpen==D(str(entry['price']))
assert ((actualOpen/prior-1)*100).quantize(D('.01'),rounding=decimal.ROUND_HALF_UP)==D(str(entry['openPct']))
assert actualOpen*100*entry['lots']==entry['amountYuan']
openingCheck=dict(symbol=entry['code'],date=day0,sourceRow=reported['line'],matched=['open','openPct'],amountArithmeticMatched=True,
  amountScope='lots x 100 x auction price checked against original record only. The daily report cannot confirm auction quantity or time.')
daily={r['day']:r for r in rows(market/'daily.csv')}
st=lambda s:bool(re.match(r'^(?:S)?\*?ST',s))
profile=[];events=[];timeline=collections.Counter()
for i,d in enumerate(dates):
 sample=books[d];expected={c for c,k in listed.items() if k<=d and (c!='002717' or d<retired['终止上市日期'])}
 assert sample.keys()==expected
 assert ids(sample)==daily[d]['codeSha256']
 if d==day0:
  assert cohort.keys()==expected and all(x['证券简称']==cohort[c]['原简称'] for c,x in sample.items())
  assert all((c.startswith('30') and cohort[c]['板块']=='创业板') or (c.startswith('00') and cohort[c]['板块']=='深市主板') for c in sample)
 if d=='2026-12-11':assert dec11.keys()==expected
 if d==last:assert monthEnd.keys()==expected
 zero={c for c,x in sample.items() if num(x['成交量(万股)'])==0}
 reported={e['symbol'] for e in halts if e['firstInWindow']<=d<=e['lastInWindow']}
 assert zero==reported and len(zero)==int(daily[d]['noTrade']),(d,zero,reported)
 risk={c for c,x in sample.items() if st(x['证券简称'])}
 assert len(risk)==int(daily[d]['st'])
 for c in sample.keys()&books[dates[i-1]].keys() if i else []:
  prior=books[dates[i-1]][c]['证券简称'];current=sample[c]['证券简称']
  if prior==current:continue
  memo=renames[(d,c)]
  assert memo['变更前简称']==prior and memo['变更后简称']==current
  events.append(dict(day=d,code=c,priorST=st(prior),currentST=st(current),sourceLine=memo['line']))
 removed=expected-monthEnd.keys();moved=monthEnd.keys()-expected
 r=dict(date=d,current=len(sample),codesSHA256=ids(sample),zero=len(zero),riskNames=len(risk),survivorMissing=len(removed),futureAdded=len(moved),frozenMissing=len(expected-cohort.keys()),frozenInactive=len(cohort.keys()-expected),nonTradingOmitted=len(removed&zero),retiredObservation='002717'in sample)
 profile.append(r)
 timeline.update({k:v for k,v in r.items() if k not in ['date','codesSHA256']})
events.sort(key=lambda r:(r['day'],r['code']))
known=[]
for x in notice['rows']:
 c=x['code']
 if c not in cohort:continue
 end=x['to'];expected=x['expectedResumption'];start=x['from'][:10]
 overlaps=start<='2026-12-03' and (not end or end[:10]>='2026-12-03')
 actual=num(books['2026-12-03'][c]['成交量(万股)'])==0
 known.append(dict(code=c,reportedIntervalOverlapsNextOpen=overlaps,expectedResume=(expected or '')[:10] or None,
    retrospectiveReportedHalt=any(e['symbol']==c and e['firstInWindow']<='2026-12-03'<=e['lastInWindow'] for e in halts),laterZeroVolume=actual))
assert len(known)==5 and all(x['reportedIntervalOverlapsNextOpen']==x['retrospectiveReportedHalt']==x['laterZeroVolume'] for x in known)
assert sum(x['retrospectiveReportedHalt'] for x in known)==2
summary=dict(studyFrom=day0,through=last,priorFrozenCodes=len(cohort),survivorCodes=len(monthEnd),days=len(dates),activeAndOmitted=timeline,addedAfterStart={c:listed[c] for c in ('301661','301639')},retirement={'code':'002717','lastObservation':'2026-12-11','date':retired['终止上市日期'],'sourceRow':retired['line']},declarationVsNextDay=known,riskChanges=[e for e in events if e['priorST']!=e['currentST']],allNameChanges=len(events))
follow=collections.Counter()
byDate=[]
for d in dates[1:]:
 actual=books[d]
 seen=set(actual)&cohort.keys()
 risk={c for c in seen if st(actual[c]['证券简称'])}
 halt={c for c in seen if num(actual[c]['成交量(万股)'])==0}
 left=cohort.keys()-seen
 assert left==({'002717'} if d>='2026-12-14' else set())
 assert ('002717' in halt)==(d<='2026-12-11')
 counts=dict(observed=len(seen),halt=len(halt),riskNames=len(risk),alreadyDelisted=len(left),noKnownReason=len(left-{'002717'}),absentFromFreeze=len(actual.keys()-seen))
 follow.update(counts);byDate.append(dict(day=d,**counts))
assert follow['observed']==49375 and follow['alreadyDelisted']==10
assert follow['observed']+follow['alreadyDelisted']==len(cohort)*(len(dates)-1)
summary['subsequentFrozenStudy']=dict(
 sessions=len(dates)-1,cohortSize=len(cohort),symbolSessions=len(cohort)*(len(dates)-1),
 outcomes=dict(follow),observed002717WhileHalted=7,journalOrders=0,cost=None,netPnL=None,
 note='Fixed SZSE cohort as of 12/02 after close. Each later exchange worksheet joined on the retained codes. Delisted security retained with an exit status. No execution, cost or returns study, and no retrospective adjustment to 12/02 inputs.',
 bySession=byDate)
assert timeline['survivorMissing']==timeline['nonTradingOmitted']==timeline['retiredObservation']==8
assert not any(e['priorST']==e['currentST'] for e in summary['riskChanges'])
assert min(r['receivedUTC'][:10] for r in receipts.values())>last
print(json.dumps(dict(summary=summary,openingCheck=openingCheck,daily=profile,receipts=receipts,
 scope='Later SZSE reports validate the frozen 12/02 SZSE sub-universe and the five same-venue after-close disclosures. Historical stock-day counts retain zero-volume suspensions. No trading eligibility, net returns, intraday order, prior receipt of later files, or portfolio costs inferred.'),ensure_ascii=False,indent=2))
