"""Recheck held receipts and historical request counters. Offline only."""
from pathlib import Path
import csv,hashlib,json,sys,socket,subprocess,re,collections
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
root,market,terms,temp=map(lambda a:Path(a).resolve(),sys.argv[1:])
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
read=lambda p:json.loads(p.read_bytes())
assert root!=temp
candidate='aa526144453b477752f72deb06c00f3418e3e3d7'
# rights.py checks each registry row + permission sheet + the 40 code paths.
right=read(terms/'rights.json')
fresh=json.loads(subprocess.check_output([sys.executable,'-B',str(terms/'rights.py'),str(root),str(market),str(temp)]))
assert right==fresh and (temp/'scope.csv').read_bytes()==(terms/'scope.csv').read_bytes()
layer=read(terms/'contract.json')
source=root/'V6_BO/src/core'
for k,h in layer['hashes'].items():assert sha(source/k)==h
focus=read(market/'focus-route.json')
for k,h in focus['files'].items():assert sha(root/k)==h
routes=list(csv.DictReader((terms/'scope.csv').open()))
main={x['id']:{k:x[k] for k in ('upstream','review','configAccess','legalReceiptIDs','publisherApiQuota','publisherApiSLAMs')} for x in routes if x['staticRole']=='mainline-quote'}
assert len(main)==3 and all(e['configAccess']=='permission-pending' for e in main.values())
baselines=[market/p for p in ['catalog.json','gov.json','focus-route.json']]+[terms/p for p in ['scope.csv','rights.json','legal.json','contract.json','route.json','starts.json','rights.py']]
result=dict(candidate=candidate,retained={p.name:sha(p) for p in baselines},permissionChecks=dict(routeCount=len(routes),registryRowsUnchanged=right['registryMatches'],configured=right['catalogEntries'],reviewCodeUnchanged=right['sourceCodeReferences'],primary=main,registeredGroups=right['upstreamGroups'],usageExclusions=right['notes']))
# Same governor as the actual local lock/queue experiments. No upstream request.
g=read(market/'gov.json');assert sha(source/'market-request-governor.js')==g['hash']==layer['hashes']['market-request-governor.js']
live,crash=g['attempts']
assert not live['crash'] and crash['crash']
assert all(a['lockVisibleAfterState'] and a['during']['stateUnavailable'] for a in (live,crash))
assert not live['residual'] and all(live['probes'][i]['ok'] for i in ('oldTx','newTx')) and live['probes']['newEm']['status']==429
assert g['orphanPreserved'] and all(x['blocked'] for x in crash['probes'].values()) and g['corrupt']['error']['blocked']
late=g['afterCooldown'];assert late['oldEm']['ok'] and late['when']>=late['resumeAt']
result['localState']={'governor':g['hash'],'baselineCommit':g['sha'],'requests':g['networkRequests'],'status429':'simulated','locksObservedHeld':2,'oldAndNewOtherProviderResumedAfterPublication':True,'unpublishedCrashStillBlocked':True,'oldProcessRecoveredAfterMsPastResume':late['when']-late['resumeAt']}
# Retained live summaries from the Dec 22 afternoon only. Recent telemetry is a
# rolling sample. Cumulative screenshots must not be added to each other.
path=root/'docs/validation/fayo-1149-history-circuit.json'
r=read(path);a=r['after']
assert a['live'] and a['session']==['2026-12-22','afternoon-continuous-window']
assert len(a['windows'])==a['windowCount']==19
case={'path':str(path.relative_to(root)),'sha256':sha(path),'sample':r['sample'],'date':r['day'],'base':r['base'],'originalSources':r['sources'],'currentEM':sha(root/'V6_BO/em.js'),'session':a['session'],'start':a['start'],'end':a['end'],'providers':{},'telemetryReferencesOnly':a['telemetrySHA256']}
for p,status in [('eastmoney',503),('tencent',501)]:
 t=a['transport'][p];s=t['starts']
 hold=t['firstHistoryHold'];x=hold['lastThreeHTTP']
 assert len(x)==3 and all(q[1:4]==[p,'history',status] for q in x)
 trip=x[-1][0];rows=hold['following30s']
 assert all(trip<q[0]<trip+30000 and q[1]==p and q[2]!='history' for q in rows)
 first=next(w for w in a['readTimings'] if w['at']>=trip)
 h=first['recent'][p]['historyCircuit']
 assert h['resumeAt']==trip+30000 and h['refused']==hold['localRefused30s']['history']
 probes=[q for q in t['probes'] if q[2]=='history']
 assert all(q[0]>=h['resumeAt'] and q[5] for q in probes)
 assert all(w['recent'][p]['responses429']==0 for w in a['readTimings'])
 after=next(w for w in a['readTimings'] if w['at']>=probes[0][0])
 recovered=after['recent'][p]['historyCircuit']['recoveries']
 assert recovered==int(p=='tencent')
 assert (after['recent'][p]['historyCircuit']['resumeAt'] is None)==bool(recovered)
 assert 1000<=s['minGapMs'] and 0<s['maxPer60s']<=60
 screens=[]
 for v in a['focusScreens']:
  screen=v['providers'][p];clock=screen['timing']
  assert screen['health']['historyCircuit']['recoveries']==recovered
  assert clock['eligible']==clock['withoutPrevious']+clock['abnormalOrder']+clock['receivedGapMs']['count']
  assert clock['receivedGapMs']['count']==clock['sourceRepeated']+clock['sourceAdvanceMs']['count']
  screens.append(dict(width=v['width'],screenAt=v['at'],asOf=screen['asOf'],batches=screen['batches'],eligible=clock['eligible'],advanced5to10=clock['advancedReceived5To10'],gapPairs=clock['receivedGapMs'],sourceRepeated=clock['sourceRepeated'],abnormalOrder=clock['abnormalOrder'],sourceAdvanced=clock['sourceAdvanceMs'],delay=clock['receiveDelayMs'],history=screen['health']['historyCircuit']))
 assert [v['width'] for v in screens]==[1440,390]
 case['providers'][p]=dict(triple=x,firstReadAt=first['at'],firstCounter=h,following30s=dict(tasks=len(rows),types=collections.Counter(q[2] for q in rows),transportComplete=sum(q[4] for q in rows),status200=sum(q[3]==200 for q in rows),localRefusedByType=hold['localRefused30s']),historyProbes=probes,firstProbeDelayToCompletionMs=probes[0][0]-trip,firstReadAfterProbe=after['at'],counterAfterProbe=after['recent'][p]['historyCircuit'],startsAsReported=s,totalTransportResults=sum(t['results'].values()),screens=screens)
assert case['providers']['tencent']['firstProbeDelayToCompletionMs']==114186
result['historical']=case
# Reconstruct intervals between screen reads without inventing per-batch pairing.
deltas=[]; prior={k:0 for k in ['batches','requested','notDispatched','unavailable']}
for w in a['windows']:
 e=w['providers']['eastmoney'];t=w['providers']['tencent']
 assert e['asOf']==t['asOf'] and e['batches']==e['pairedBatches']==t['batches']==t['pairedBatches']
 if not e['batches']:continue
 assert e['requested']==t['requested']==e['unavailable']+e['notDispatched']==t['inWindow']+t['staleAtReceipt']
 d={k:e[k]-prior[k] for k in prior}
 assert all(n>=0 for n in d.values());deltas.append({'asOf':e['asOf'],**d})
 prior={k:e[k] for k in prior}
assert all(v['notDispatched']>0 for v in deltas)
assert [v['unavailable'] for v in deltas if v['unavailable']]==[91,67,82,5]
result['pairedFocus']={'intervals':deltas,'last':{'eastmoney':e,'tencent':t},'observedRoute':None,'scope':'Paired cumulative counters are not the provider pair tokens or per-batch receipts. Undispatched observations cannot prove primary failure. Widths captured at different times. No natural switch asserted.'}
# Inventory limited to literal keys in plaintext JSON. No traversal of links
# and no assumption that compressed or external private evidence is covered.
index={}; hits={};statuses={};lastRoute=[];switch=[];count=0
for sub in ['docs/validation','V6_BO/docs/validation','V6_BO/integration']:
 n=0
 for f in sorted((root/sub).rglob('*.json')):
  if not f.is_file() or f.is_symlink():continue
  n+=1
  b=f.read_bytes();name=str(f.relative_to(root))
  if b'429' in b:
   codes=re.findall(rb'"([^"]{0,25}(?i:http|status|code|restriction|cooldown|response)[^"]{0,25})"\s*:\s*"?429"?(?:\s*[,}\]])',b)
   if codes:statuses[name]={'matches':len(codes),'sha256':sha(f)}
  if b'"responses429"' in b:
   values=list(map(int,re.findall(rb'"responses429"\s*:\s*(\d+)',b)))
   count+=len(values)
   if any(values):hits[name]={'positiveCounters':sum(v>0 for v in values),'sha256':sha(f)}
  if re.search(rb'"lastRoute"\s*:',b):lastRoute.append(name)
  if b'three-paired-recoveries' in b:switch.append(name)
 index[sub]=n
assert sum(v['positiveCounters'] for v in hits.values())==15 and all('digital-twin-20261211/' in k for k in hits)
loop='docs/validation/fayo-intelligence-skills-1.2/B18-B34-B48-local-acceptance.json'
gov='docs/validation/fayo-unified-20261226/proof/second/governor.json'
assert set(statuses)==set(hits)|{gov,loop}
assert 'All physical transport evidence is loopback only.' in (root/loop).read_text()
assert read(root/gov)['networkRequests']==0 and read(root/gov)['hash']==g['hash']
result['scan']={'plainJSONFiles':index,'statusLikeKeys429':statuses,'literal429Counters':count,'positive429Evidence':hits,'lastRoute':lastRoute,'explicitPreferenceReason':switch,'scope':'Positive counts in the two named digital twin cases were injected faults. Additional code-like keys matched only loopback B34 or the offline governor. Absence from these plaintext summaries does not prove no other 429 occurred.'}
result['limits']=['Observed before this build. Original and current governor digests differ.','The history transport hold is independent of a provider-wide 429. Status 200 alone does not prove a usable quote.','Start minima are summary values. Start arrays were only referenced by digest. Transport result counts include a different number of records.','Static terms recheck does not grant a new usage right, quota or service guarantee.']
print(json.dumps(result,ensure_ascii=False,indent=2))
