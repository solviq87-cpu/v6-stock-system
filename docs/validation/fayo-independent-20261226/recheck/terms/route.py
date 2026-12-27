"""MD06, MD10, MD13, MD15. Historical counters and isolation checks only."""
from pathlib import Path
import json,csv,sys,collections,datetime,hashlib
root=Path(sys.argv[1]).resolve();market=Path(sys.argv[2]).resolve()
base=Path(__file__).parent.resolve()
docs=root/'docs/validation'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
files={}
def data(p):
 files[p.name]=sha(p);return json.loads(p.read_bytes())
def csvrows(p):
 files[p.name]=sha(p)
 with p.open(newline='') as f:return list(csv.DictReader(f))
def stats(rows):
 return dict(n=len(rows),minMs=min(rows),maxMs=max(rows),over600s=sum(t>600000 for t in rows))
focus=data(market/'focus.json')
for p,h in focus['paths'].items():assert sha(docs/p)==h
ref=data(docs/'fayo-1149-focus-order.json')
assert ref['live']
w=ref['windows'][-1]['providers'];primary=w['eastmoney'];backup=w['tencent']
assert primary['asOf']==backup['asOf'] and primary['pairedBatches']==backup['pairedBatches']==18
active=[r for r in ref['order']['rounds'] if r[2]]
sample=[r for r in active if r[0]<=primary['asOf']]
assert len(sample)==18 and len(active)==19 and all(x[2]==84 for x in sample) and active[-1][2]==78
assert primary['requested']==sum(r[2] for r in sample)==primary['unavailable']+primary['notDispatched']==backup['requested']==1512
assert primary['unavailable']==168 and backup['inWindow']==1511 and backup['staleAtReceipt']==1
first18=dict(completeBatches=len(sample),requested=primary['requested'],perBatch=84,pairedBatches=primary['pairedBatches'],primaryLocalHold=primary['notDispatched'],primaryUnavailable=primary['unavailable'],maxAllDispatchedBatches=primary['unavailable']//84,backupInWindow=backup['inWindow'],backupLate=backup['staleAtReceipt'],lastBatchOutsideScreen=active[-1][2])
route=data(market/'focus-route.json');assert route['files']['V6_BO/em.js']==sha(root/'V6_BO/em.js')
em=(root/'V6_BO/em.js').read_text()
for s in ['const previous=source.slice(-3);','b.counts.withheld||b.counts.notDispatched','three-paired-recoveries']:assert s in em
def walk(v):
 if type(v)==dict:
  if 'lastRoute' in v:yield v['lastRoute']
  for x in v.values():yield from walk(x)
 elif type(v)==list:
  for x in v:yield from walk(x)
routed=[dict(x) for x in {tuple(sorted(x.items())) for x in walk(data(docs/'fayo-1149-focus-page.json'))}]
assert all(r['first']=='eastmoney' and r['reason']=='insufficient-history' for r in routed)
snapshots=[]
for s in focus['screens']:
 p=s['providers']['eastmoney'];b=s['providers']['tencent']
 a=p['screenCountsOnly'];x=b['screenCountsOnly']
 assert a['逻辑请求股次']==x['逻辑请求股次']==a['未派发股次']+a['请求不可用股次']
 snapshots.append(dict(session=s['session'],width=s['width'],snapshot=s['snapshotTime'],batches=p['windowBatches'],requested=a['逻辑请求股次'],held=a['未派发股次'],unavailable=a['请求不可用股次'],backupHeld=x['未派发股次'],backupInWindow=x['发布时窗内股次'],backupStale=x['到达已过期'],advanced5to10=b['source']['advancedReceived5To10'],last15s=b['latest']))
marketRows=csvrows(market/'intraday-batches.csv')
assert len(marketRows)==len({x['version'] for x in marketRows})==23
summary=[]
for session in ('am','pm'):
 rr=[r for r in marketRows if r['session']==session]
 assert all(int(r['count'])==5584 for r in rr)
 def clock(k):return [datetime.datetime.fromisoformat(r[k]) for r in rr]
 def gaps(k):
  q=clock(k);return [round(1000*(b-a).total_seconds()) for a,b in zip(q,q[1:])]
 start,publish=clock('start'),clock('publication')
 durations=[round((b-a).total_seconds()*1000) for a,b in zip(start,publish)]
 assert [int(r['publishedGapMs']) for r in rr[1:]]==gaps('publication')
 t=[int(r['orderedWithin10mAtPublication']) for r in rr if r['orderedWithin10mAtPublication']]
 assert not t if session=='am' else sum(t)==67008
 summary.append(dict(session=session,versions=len(rr),expectedPerVersion=5584,cycleToPublish=stats(durations),startToStart=stats(gaps('start')),publicationToPublication=stats(gaps('publication')),timestampCheckedObservations=sum(t) if t else None,versionsWithQuoteAge=len(t)))
prior=csvrows(market/'prior-batches.csv')
assert len(prior)==len({x['version'] for x in prior})==33
pstats=[]
for day in ['2026-12-22','2026-12-23']:
 rr=[r for r in prior if r['start'].startswith(day)]
 phys=[r for r in rr if r['primaryClassification']=='reported-failed']
 gaps=[int(r['publicationIntervalWithinGroupMs']) for r in rr if r['publicationIntervalWithinGroupMs']]
 pstats.append(dict(day=day,versions=len(rr),rosters=len({r['rosterHash'] for r in rr}),tenMinuteComplete=sum(r['expected']==r['reportedBase10m'] for r in rr),expected=sum(int(r['expected']) for r in rr),observed10m=sum(int(r['reportedBase10m']) for r in rr),completeInputs=sum(int(r['completeInputs']) for r in rr),maxGapWithinGroupMs=max(gaps),primary=collections.Counter(r['primaryClassification'] for r in rr),backupBase10mIfReported=sum(int(r['backupBase10m'] or 0) for r in phys),backup15sIfReported=sum(int(r['backup15s'] or 0) for r in phys)))
gov=data(market/'gov.json');assert sha(root/'V6_BO'/gov['source'])==gov['hash']
sim=gov['afterCooldown'];assert sim['fileUnchanged'] and all(sim[k]['ok'] for k in ('oldTx','oldEm','noCollisionEm','freshTx'))
starts=data(base/'starts.json');assert starts['sha256']==gov['hash'] and starts['networkRequests']==0
gaps=[q for v in starts['families'].values() for q in v['recordedStartGapsMs']]
assert len(gaps)==12 and min(gaps)>=1000
print(json.dumps(dict(inputs=files,actualLastRoute=routed,focus22=first18,focus25=snapshots,
  triggerControl=[{'scenario':z['variant'],'preferred':[q['preferred'] for q in z['trace']]} for z in route['runs']],
  prior=pstats,day25=summary,localTiming={'recordedStartGapsMs':[min(gaps),max(gaps)],'afterCooldownMs':sim['when']-sim['resumeAt'],'simulatedStatus':429},
  scope='Unavailability without a dispatch mark is not an upstream call. The last 78 requests in the historical focus run are outside its preceding 18-batch screen. The two UI widths are shown separately with their own read times and are never added. Natural publication intervals, actual collection duration and per-quote freshness are separate. Null is unknown. Historical transport and local rate controls do not establish entitlements or a spontaneous failback.'),ensure_ascii=False,indent=2))
