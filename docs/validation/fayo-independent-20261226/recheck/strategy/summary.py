"""Independent HTTP result checks and retrospective sensitivity. No quote rows are copied to Git."""
from pathlib import Path
from collections import defaultdict,Counter
from hashlib import sha256
from statistics import mean,median
from datetime import datetime,timezone
import math,sys,csv,gzip,os,json,random
if not __debug__:raise RuntimeError('Use assertions')
C,O=map(Path,sys.argv[1:3]);D=Path(os.environ['FAYO_PRIVATE']);here=Path(__file__).resolve().parent
def digest(f):return sha256(f.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_bytes())
def dump(name,x):(O/name).write_text(json.dumps(x,indent=2,ensure_ascii=False,allow_nan=False)+'\n')
def archive(p):return json.loads(gzip.decompress((D/p).read_bytes()))
def fromcsv(f):return list(csv.DictReader((D/f).open(encoding='utf-8-sig')))
r6=lambda x:round(x,6)
avg=lambda a:r6(mean(a)) if a else None
X=archive('exchange.json.gz');L=archive('learning.json.gz');Q=archive('sina-24.json.gz')
assert L['exchangeSHA256']==digest(D/'exchange.json.gz')
bars={(r[0],r[1]):dict(zip(X['fields'],r,strict=True)) for r in X['rows']}
days=[r['date'] for r in X['series']];dayset=set(days)
allcodes=X['learnCodes'];cohort=allcodes[:24];assert cohort==read(here/'selection-codes.json')['selection']
assert sorted(dayset)==days and len(days)==60
A=L['raw'];Z=L['stored'];status={};stockset=[c for c in allcodes if L['coverage'][c]['include']]
for name,r in A.items():
 x=r['response'];z={k:r[k] for k in ('api','method','status','cache','requestSha256','responseSha256')};z['ok']=x['ok'];status[name]=z
 if name in ('empty','seed','repeat','read','restarted'):
  z.update(counts=x['status']['counts'],seeded=x.get('seeded'),operation=x['status']['operation'],liveSamples=x['samples'])
  assert z['ok'] and z['status']==200 and not z['liveSamples']
  assert not z['counts']['matured'] and not z['counts']['live'] and z['counts']['backtest']==(0 if name=='empty' else len(Z['rows']))
 if name in ('ledger','scan'):
  ev=x['cacheEvidence'];z.update(verifiedLive=x['verifiedLive'],stocks=len(ev),sameDay=sum(t['firstObservations']['sameDay'] for t in ev),late=sum(t['firstObservations']['late'] for t in ev),missing=sum(t['firstObservations']['missing'] for t in ev))
  assert z['late']==z['stocks']*60 and z['verifiedLive']==False
  b=x['result']
  if name=='scan':
   z['stages']=[{k:v for k,v in s.items() if k!='samples'} for s in b['screeningFunnel']['steps']]
   z.update({k:b[k] for k in ('total','eligible','rejected','simulated')})
  else:
   z.update(researchOnly=b['researchOnly'],canTrade=b['canTrade'],strict=x['strictLedgerEvidence'],equityRows=len(b['equity']),orders=len(b['orders']),trades=len(b['trades']),metrics=b['metrics'],boundary=b['dataProvenance']['historicalEvidence'])
   assert all(a['value']==b['metrics']['initialCash'] and a['marketValue']==0 for a in b['equity'])
 if name=='factors':
  z.update(statusCounts=dict(Counter(t['status'] for t in x['result']['observations'])),reasons=dict(Counter(y for t in x['result']['observations'] for y in t['reasons'])))
 if name=='strict':z['error']=x.get('error')
 if name=='probe':
  z.update({k:x['result'][k] for k in ('canTrade','canNotify','overall','model','checkedAt','eligibleForPromotion','productionWeightsChanged')})
 if name=='attribution':
  z.update({k:x[k] for k in ('candidatePoolSize','explicitUnique','unresolvedRows','attributionBinding','items')})
assert Z['seedSHA']==Z['repeatSHA']==Z['restartSHA'] and not L['deniedAttempts']
expect={(c,d) for c in stockset for d in days[1:-1] if bars[c,d]['retBp']>=970}
seen=set();one=Counter();bound=Counter();checks=Counter()
for r in Z['rows']:
 c,d=r['code'],r['date'];pair=(c,d)
 assert pair in expect and pair not in seen;seen.add(pair)
 entry=bars[pair];tgt=days[days.index(d)+1];b=bars[c,tgt];x=r['nd']
 assert r['hist'] and r['type']=='histzt' and r['price']==entry['closeC']/100
 assert r['resolved']['mode']=='历史回测' and r['resolved']['date']==tgt
 assert x['date']==tgt.replace('-','') and x['integrity']['targetDate']==tgt
 assert x['nextPct']==b['retBp']/100 and x['open']==b['openC']/100
 assert x['integrity']['receivedAt']>=max(b['knownAtMs'],entry['knownAtMs'])
 for key,col in [('closeGain','closeC'),('openGap','openC'),('maxGain','highC')]:
  assert abs(x[key]-(b[col]/entry['closeC']-1)*100)<=.0050000001
  checks[key]+=1
 assert x['limitUp']==(b['retBp']>=970) and x['hit']==(x['maxGain']>=3)
 assert r['resolved']['hit']==x['hit']
 assert abs(x['fallback']-max(0,x['maxGain']-x['closeGain']))<1e-8
 q='strong' if x['maxGain']>=5 and x['closeGain']>=3 and x['fallback']<=3 else 'ok' if x['maxGain']>=3 and x['closeGain']>=1 and x['fallback']<=5 else 'fake' if x['maxGain']>=3 else 'miss'
 assert q==x['quality'];one[q]+=1
 bound['signalClosesAtRounded10Pct' if entry['closeC']==(11*entry['prevC']+5)//10 else 'signalNearOnly']+=1
 bound['nextOneLine']+=int(x['oneLine']); bound['nextReached3Pct']+=int(x['hit'])
assert expect==seen
proof=dict(learningArchiveSHA=digest(D/'learning.json.gz'),exchangeArchiveSHA=digest(D/'exchange.json.gz'),selected=len(allcodes),used=len(stockset),excluded=len(allcodes)-len(stockset),previousCloseBreaks=sum(bool(x['event'])for x in L['coverage'].values()),checkedOHLC=checks,expected=len(expect),stored=len(Z['rows']),days=len(set(d for c,d in seen)),securities=len(set(c for c,d in seen)),classes=one,limits=bound,blockedAttempts=L['deniedAttempts'],storedSHA={a:Z[a] for a in ('seedSHA','repeatSHA','restartSHA')},http=status)
dump('http-summary.json',proof)
print('Learning POST',len(seen),len(stockset),one,bound)
# Old WB panel and independent holdout. Aggregate only.
old=read(C/'docs/validation/fayo-wb122-real-market-input-20261225.json')
prior={(s['symbol'],b['date']):b for s in old['stocks'] for b in s['bars'] if b['date'] in dayset}
fresh={(p['meta']['symbol'],b['day']):b for p in Q for b in json.loads(p['raw'])['result']['data']}
def cross(v):
 z=Counter();bad=[]
 for pair,b in v.items():
  c,d=pair
  if d not in dayset or not c.startswith(('00','30')):continue
  if pair not in bars:z['absent']+=1;continue
  a=bars[pair];z['total']+=1
  if all(round(float(b[k])*100)==a[k+'C'] for k in ['open','high','low','close']):z['ohlcAgreed']+=1
  else:bad.append(pair)
  z['volWithin300Shares']+=int(abs(a['volShares']-float(b['volume']))<=300)
  z['flatOrZeroVolume']+=int(a['volShares']==0 or a['openC']==a['lowC']==a['highC']==a['closeC'])
  if d!=days[0]:z['referenceBreaks']+=int(a['prevC']!=round(float(v[c,days[days.index(d)-1]]['close'])*100))
 return dict(counts=z,ohlcDisputes=bad)
def gaps(codes,fromday=None):
 z=Counter()
 for c in codes:
  for d in days[1:]:
   if fromday and d<fromday:continue
   a=bars[c,d];pc=a['prevC'];op=a['openC']
   if not pc or not op or not a['volShares']:z['missing']+=1;continue
   z['pairs']+=1
   if pc!=bars[c,days[days.index(d)-1]]['closeC']:z['referenceChanged']+=1
   diff=100*(op-pc)
   for p in (3,5):
    if diff<=-p*pc:
     z[f'low{p}']+=1;z[f'low{p}Lifted']+=int(a['closeC']>op);z[f'low{p}Flat']+=int(a['closeC']==op)
     z[f'low{p}ClosedAbovePrevious']+=int(a['closeC']>pc)
    if diff>=p*pc:z[f'high{p}']+=1;z[f'high{p}Slipped']+=int(a['closeC']<op)
 return z
wide=X['series'];w=L['breadth'];assert w['knownSessions']==60 and w['status']=='descriptive-unverified'
weak=[s['date'] for s in wide if s['decliners']>s['valid']/2]
other=[d for d in days if d not in weak]
B={k:w[k] for k in ('mode','status','knownSessions','unknownSessions','divergenceDays','weightSupportPatternDays','earningEffect','longWindow')}
B.update(total=sum(s['aRows'] for s in wide),valid=sum(s['valid'] for s in wide),invalid=sum(s['invalid'] for s in wide),declinersAboveHalf=len(weak),declinersAbove80Pct=sum(s['decliners']>.80*s['valid'] for s in wide),mostDecliners=max(wide,key=lambda s:s['decliners']),mostDeclined970bp=max(wide,key=lambda s:s['down970']))
for s,a in zip(wide,w['sessions'],strict=True):
 assert abs(a['advShare']-s['advancers']/s['valid'])<.00000051
 assert a['divergence']==((s['indexReturnPct']>0 and s['advancers']<s['valid']/2)or(s['indexReturnPct']<0 and s['advancers']>s['valid']/2))
R=fromcsv('securities.csv')
assert len(R)==1440
hits=read(here/'effects.json')['research36CompleteSubset']
catalog=read(C/'V6_BO/strategies/research36.json')['strategies']
def nf(r):return len({s['family']for i,s in enumerate(catalog) if s['id'] in hits and r['research36'][i]=='p'})
def stats(y):
 z=[s for s in y if s['status']=='price_only']
 return dict(n=len(y),pending=sum(s['status']=='pending'for s in y),uncertain=len(y)-len(z)-sum(s['status']=='pending' for s in y),quoted=len(z),negative=sum(float(s['netBp'])<0 for s in z),negative500bp=sum(float(s['netBp'])<=-500 for s in z),dailyNetBp=avg([mean(float(s['netBp'])for s in z if s['day']==d) for d in sorted({s['day']for s in z})]),worstBp=min([float(s['netBp']) for s in z],default=None))
def stratify(dates):
 sample=[s for s in R if s['day'] in dates]
 return {'sessions':len(dates),'all':stats(sample),'sixAny':stats([s for s in sample if 'p'in s['six']]),'oneFamily':stats([s for s in sample if nf(s)==1]),'multipleFamilies':stats([s for s in sample if nf(s)>1])}
# Preserve the original pre-specified A01 0/1.1/1.2/1.3 choices for sensitivity. No tuning.
ref=read(C/'docs/validation/fayo-unified-20261226/proof/plan.json')
assert ref['ratios']==[0,1.1,1.2,1.3] and ref['primaryRatio']==1.2 and ref['horizon']==5
a01=fromcsv('a01.csv')
def sensitivity(a):
 by={}
 for ratio in ref['ratios']:
  rows=[s for s in a if float(s['ratio'])>ratio]
  gross={d:mean(float(s['grossBp'])for s in rows if s['day']==d) for d in sorted({s['day']for s in rows})}
  net={d:mean(float(s['netBp'])for s in rows if s['day']==d)for d in gross}
  by[str(ratio)]=dict(events=len(rows),sessions=len(gross),positiveDays=sum(n>0 for n in net.values()),dailyGrossBp=avg(gross.values()),dailyCostCasesBp={str(bp):avg([v-bp for v in gross.values()])for bp in ref['costBp']},dailyQuotedNetBp=avg(net.values()))
 return by
xcheck=dict(first=days[0],last=days[-1],new=cross(fresh),wb=cross(prior),breadth=B,gap24=gaps(cohort),gapClean=gaps(stockset),gapCleanDec=gaps(stockset,'2026-12-01'),cohort24NoBreak=[c for c in cohort if c in stockset],breadthGroups={'decliningMajority':stratify(weak),'other':stratify(other)},timeGroups={'first30':stratify(days[:30]),'last30':stratify(days[30:]),'december':stratify([d for d in days if d>='2026-12-01'])},a01Predefined=sensitivity(a01),a01NoReferenceBreak=sensitivity([s for s in a01 if s['code']in stockset]))
dump('cross-summary.json',xcheck)
print('cross',xcheck['new'],xcheck['wb'])
print('market',B)
print('gaps',xcheck['gap24'],xcheck['gapClean'])
print('sensitivity',xcheck['a01Predefined'])
