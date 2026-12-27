"""Cross-check already delivered intraday evidence. No live observation or requests."""
import collections,csv,hashlib,json,sys
from pathlib import Path
from datetime import datetime,timezone,timedelta
from decimal import Decimal as D, ROUND_HALF_UP
from fractions import Fraction as F
root=Path(sys.argv[1]);dest=Path(sys.argv[2])
base='docs/validation/fayo-1149-'
digests={};source={}
def sha(b):return hashlib.sha256(b).hexdigest()
def raw(file):
 b=(root/file).read_bytes();digests[file]=sha(b);return b
def get(name):
 if name not in source:source[name]=json.loads(raw(base+name+'.json'))
 return source[name]
def cn(x):return datetime.fromtimestamp(x/1000,timezone(timedelta(hours=8))).isoformat(timespec='milliseconds')
def summary(a):return dict(count=len(a),min=min(a),max=max(a)) if a else dict(count=0,min=None,max=None)
def write(file,rows):
 with (dest/file).open('w',newline='') as f:
  w=csv.DictWriter(f,list(rows[0]),lineterminator='\n')
  w.writeheader();w.writerows(rows)
def walk(v,parent=''):
 if isinstance(v,dict):
  if 'base10m'in v:yield parent,v
  for k,x in v.items():
   if isinstance(x,(dict,list)):yield from walk(x,parent+'/'+k)
 elif isinstance(v,list):
  for n,x in enumerate(v):
   if isinstance(x,(dict,list)):yield from walk(x,parent+'/'+str(n))
files='intraday-108 published-age scan-storage pool-session live-pressure afternoon-base focus-afternoon focus-order history-circuit closing-window final-hour pm-20261223 opening-108 market-priority'.split()
index={};points=[];extra=[];windows={}
for name in files:
 for route,row in walk(get(name)):
  key=row['snapshotVersion'];fields=['snapshotVersion','rosterSha256','startedAt','stockSnapshotAt','publishedAt','base10m','rosterQuality','baseInputs']
  if key in index:
   original=index[key];same=[k for k in fields if row[k]==original[k]]
   assert set(fields)==set(same),(name,route,same)
   extra.append(dict(file=name,path=route,version=key,same=same));continue
  index[key]=row
  old=row['base10m'];q=row['rosterQuality'];rawInputs=row['baseInputs']
  batch=row.get('batches',[]);compare=row.get('sourceComparison')
  first=[a for a in batch if a.get('provider')=='eastmoney']
  day=cn(row['publishedAt'])[:10];assert day in ['2026-12-22','2026-12-23']
  count=old['expected'];reported=old['eligible'];accepted=q['usableTime']
  assert row['startedAt']<=row['stockSnapshotAt']<=row['publishedAt']==old['checkedAt']
  assert old['maxAgeMs']==600000 and count==reported+old['unverified'] and q['absent']==old['unverified']
  assert rawInputs['sameRound']==rawInputs['missingSpeed']==reported and rawInputs['complete']==0
  assert sum(q[k] for k in ['beforeReceipt','afterReceipt','usableTime','incomplete','unknown','unclassified'])==reported
  assert q['outside']==q['duplicate']==q['conflict']==0 and old['expired']==old['priorReceipt']==old['missingPct']==0
  cadence=row.get('cadence')
  if cadence:
   assert [cadence[k] for k in ['baseMs','focusMs','focusMaxGapMs','instantMaxAgeMs']]==[600000,5000,10000,15000]
   assert cadence['elapsedMs']==row['publishedAt']-row['startedAt'] and cadence['rosterComplete']==(reported==count)
  if compare:
   assert compare['outcome']=='failed' and compare['returned']==compare['primaryFresh']==0
   assert compare['absent']==count and old['primaryEligible']==0
   assert compare['backupRescued']==accepted==compare['backupPublished'] and old['backupRecovered']==reported
   outcome='reported-failed'
  else:
   assert old['backupRecovered'] is None and old['primaryEligible'] is None
   outcome='held' if row.get('primarySkipped') else 'unresolved'
  if 'replay' in row:
   replay=row['replay'];assert replay['expiredGranted']==0 and replay['recent']==accepted
  if first and outcome=='held':assert first[0]['outcome']=='circuit-held'
  group=name+('/'+route.split('/')[1] if name in ['focus-afternoon','history-circuit','closing-window'] else '')
  prior=windows.get(group)
  gap=(row['publishedAt']-prior['publishedAt']) if prior else None
  if cadence and gap is not None:assert gap==cadence['publicationGapMs']
  windows[group]=row
  points.append(dict(group=group,path=route,version=key,rosterHash=row['rosterSha256'],start=cn(row['startedAt']),save=cn(row['stockSnapshotAt']),publication=cn(row['publishedAt']),publicationIntervalWithinGroupMs=gap,expected=count,reportedBase10m=reported,absent=q['absent'],beforeReceipt=q['beforeReceipt'],afterReceipt=q['afterReceipt'],reported15s=accepted,completeInputs=rawInputs['complete'],missingSpeed=rawInputs['missingSpeed'],primaryClassification=outcome,attemptSummary=first[0]['outcome'] if first else None,backupBase10m=old['backupRecovered'],backup15s=compare and compare['backupRescued']))
write('prior-batches.csv',points)
def daily(date):
 a=[p for p in points if p['publication'].startswith(date)]
 roster={x['rosterHash'] for x in a};assert len(roster)==1
 g=[p['publicationIntervalWithinGroupMs'] for p in a if p['publicationIntervalWithinGroupMs'] is not None]
 return dict(versions=len(a),roster=next(iter(roster)),full=sum(p['reportedBase10m']==p['expected'] for p in a),deficient=sum(p['absent']>0 for p in a),primary=collections.Counter(p['primaryClassification'] for p in a),sumByStockVersion={k:sum((p[k] or 0) for p in a) for k in 'expected reportedBase10m absent reported15s missingSpeed completeInputs'.split()},withinTrialPublicationGaps=summary(g),above600s=sum(x>600000 for x in g),comparisonsOnly={k:sum(p[k] for p in a if p['primaryClassification']=='reported-failed') for k in ['backupBase10m','backup15s']})
dailyRoll={date:daily(date) for date in ['2026-12-22','2026-12-23']}
order=get('focus-order');stats=order['order']['stats'];rounds=order['order']['rounds'];noms=order['order']['nomination']
assert order['roundColumns']==['startedAt','checkedAt','requested','speedProbes','continued','eligible']
assert len(rounds)==len(set(r[0] for r in rounds))==26
assert sum(r[2] for r in rounds)==stats['requested'] and sum(r[5] for r in rounds)==stats['eligible']==stats['returned']
dispatch=[r for r in rounds if r[2]]
delays=[y[0]-x[0] for x,y in zip(dispatch,dispatch[1:])]
for n in noms:
 r=next(r for r in rounds if r[0]==n['startedAt'])
 assert r[1]==n['checkedAt'] and n['nominated']==r[3]
 assert n['publishedAt']==index[n['version']]['publishedAt']<=n['startedAt']
 assert n['missingSpeed']==n['nominated']==n['pending'] and n['admitted']==n['missingDispatch']==0
t=order['timing']['timing'];assert t['eligible']==t['withoutPrevious']+t['receivedGapMs']['count'] and stats['advances']==t['sourceAdvanceMs']['count'] and stats['repeats']==t['sourceRepeated']
orderRoll=dict(rounds=len(rounds),emptyOrderSlots=len(rounds)-len(dispatch),requestedRounds=len(dispatch),requested=stats['requested'],returned=stats['returned'],shortages=[dict(round=i+1,requested=r[2],eligible=r[5]) for i,r in enumerate(rounds) if r[2]>r[5]],scheduleGapMs=summary(delays),nominations=len(noms),laterFresh=sum(r['laterFresh'] for r in noms),continued=sum(r[4] for r in rounds),timing=t)
final=get('final-hour');late=get('closing-window')['updated']
nom=[];previous=set();blocks=[]
for n in final['nominations']['byPublication']:
 row=index[n['version']];group=n['firstOnTimeReceipts'];codes={r['code'] for r in group};counts=n['counts']
 assert len(codes)==len(group)==n['unique']
 assert counts['nominated']==n['rounds']*len(group)==counts['missingSpeed']==counts['withdrawn']+counts['pending']
 assert n['sameSourceReceiptGapMs']['count']==counts['sourceAdvanced']+counts.get('sourceRepeated',0)==(n['rounds']-1)*len(group)
 assert counts['admitted']==counts['rejected']==counts['missingDispatch']==counts['over15s']==0
 assert n['quoteAgeMs']['count']==counts['nominated'] and n['quoteAgeMs']['max']<=15000
 for x in group:
  assert x['baseAt']==row['stockSnapshotAt']<=row['publishedAt']<=x['roundStarted']<=x['sent']<=x['received']<=x['checkedAt']
  assert x['source']=='tencent' and x['admitted'] is False and x['quoteAt']<=x['received']
  d=x['sent']-x['roundStarted'];lag=x['received']-x['sent'];age=x['checkedAt']-x['quoteAt']
  for k,v in [('dispatchDelayMs',d),('transportMs',lag),('quoteAgeMs',age)]:assert n[k]['min']<=v<=n[k]['max']
  nom.append(dict(version=n['version'],code=x['code'],source=x['source'],baseAt=x['baseAt'],publishedAt=row['publishedAt'],roundStart=x['roundStarted'],dispatch=x['sent'],quote=x['quoteAt'],received=x['received'],checked=x['checkedAt'],dispatchDelayMs=d,transportMs=lag,sourceAgeAtCheckMs=age,sourceNewerThanBasePublication=x['quoteAt']>row['publishedAt'],admitted=x['admitted']))
 blocks.append(dict(version=n['version'],summary={k:v for k,v in n.items() if k not in ['version','firstOnTimeReceipts']},firstReceipts=summary([x['sourceAgeAtCheckMs'] for x in nom if x['version']==n['version']]),sameCodeAsPreviousVersion=len(codes&previous),sourceNewerThanPublication=sum(x['quoteAt']>row['publishedAt'] for x in group)))
 previous=codes
assert len(nom)==131;write('first-on-time.csv',nom)
radar={};screens=[]
for tag,j in [('closing-window/updated',late),('final-hour',final)]:
 rows=j['publicRadar'];assert len({r['sha256'] for r in rows})==len(rows)
 projection={}
 for kind in sorted({x['kind'] for x in rows}):
  group=[r for r in rows if r['kind']==kind];m=[r for r in group if r['confirmedQuote']]
  assert all(r['score'] is None for r in group)
  for r in m:assert r['confirmedQuote']['quoteAt']<=r['lastConfirmedAt']<=r['recordedAt'] and r['confirmedQuote']['source']=='tencent'
  age=[r['lastConfirmedAt']-r['confirmedQuote']['quoteAt'] for r in m]
  if kind=='observed':assert len(m)==len(group) and max(age)<=15000
  projection[kind]=dict(records=len(group),withRules=sum(bool(r['ruleIds']) for r in group),priorConfirmationAgeMs=summary(age),storedMoreThan15sAfterConfirmedPrice=sum(r['recordedAt']-r['confirmedQuote']['quoteAt']>15000 for r in m))
 radar[tag]=dict(symbols=len({r['code'] for r in rows}),revisions=len(rows),byState=projection)
for s in final['radarScreens']:
 assert s['matched'] and s['sameVersion'] and len(s['rules'])==1
 q=s['rules'][0];r=next(r for r in final['publicRadar'] if r['code']==s['code'] and r['revision']==s['revision'])
 assert s['lastConfirmedAt']==r['lastConfirmedAt'] and s['firstQuoteAt']==r['firstQuoteAt']
 assert q['source']==r['confirmedQuote']['source'] and q['id'] in r['ruleIds']
 assert r['recordedAt']>=q['quoteAt'] and all(v['at']>=r['recordedAt'] for v in s['views'])
 views={}
 for v in s['views']:
  assert v['visible'] and v['confirmed'] and v['code']==s['code'] and len(v['lines'])==1
  for field in [q['version'],q['id'],q['source'],cn(q['quoteAt'])[:19].replace('-','/').replace('T',' ')]:assert field in v['lines'][0]
  views[str(v['width'])]=dict(viewAt=v['at'],currentRuleAgeMs=v['at']-q['quoteAt'],priorConfirmedPriceAgeMs=v['at']-r['confirmedQuote']['quoteAt'])
 screens.append(dict(code=r['code'],revision=r['revision'],state=r['kind'],source=q['source'],quoteAt=q['quoteAt'],confirmedQuoteAt=r['confirmedQuote']['quoteAt'],recordedAt=r['recordedAt'],timeToRecordMs=r['recordedAt']-q['quoteAt'],views=views))
scope=['A retained snapshot version is counted once across files. Different trial windows, versions or software revisions are not combined into a continuous record. A version can represent a partial roster. Counters are from the original receipt aggregates. No raw per-row reconstruction.','Backup counts require a reported comparison. Failed is the archived attempt status, not independent packet delivery evidence. A missing comparison or held primary has no known net rescue. A 10-minute eligible count and a 15-second eligible count have different bases. No admission or source licence inferred.','The original final-hour.remaining note references 14:20 and 14:30. Those versions belong to closing-window/baseline. The final-hour scans themselves published at 14:43 and 14:50, both with reported failed primary attempts.','Each nomination row is the first timely receipt for one symbol and one publication only. Later repetitions in aggregate are not additional per-symbol raw records. Nominee count differs from focus-stock count. Scheduling, dispatch, arrival, publication and source age are distinct.','A Radar confirmation has no source receipt timestamp. Its confirmation age cannot certify arrival cadence. Delayed waiting, unknown and invalid versions retain earlier confirmation evidence. A visible confirmation label does not certify a fresh price at display.']
result=dict(ids='MD07 MD13 MD14 MD15 MD30 MD36 C12',inputs=digests,duplicates=extra,originalVersions=len(points),daily=dailyRoll,order=orderRoll,firstOnTime=blocks,radar=radar,radarScreens=screens,scope=scope)
(dest/'prior-clocks.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print('versions',len(points),'timely first',len(nom),'screens',len(screens))
