"""Offline review of already retained readings and of the collector's source. Never imports or launches a collector."""
import ast,csv,sys,hashlib,json,datetime as dt
from pathlib import Path
repo=Path(sys.argv[1]);dest=Path(sys.argv[2])
v='docs/validation/';b=v+'fayo-1151-browser/';s=b+'review-79330c88/schedule/';u=b+'10584ca5/'
hashes={}
def raw(path):
 data=(repo/path).read_bytes();hashes[path]=hashlib.sha256(data).hexdigest();return data
def read(path):return json.loads(raw(path))
def china(epoch):
 return dt.datetime.fromtimestamp(epoch/1000,dt.timezone(dt.timedelta(hours=8))).isoformat(timespec='milliseconds')
files={}
for n in ('verify-1149-next-session','verify-1149-intraday','verify-sys11-detached','check-close-workbench','exchange-roster'):
 source=raw('V6_BO/scripts/'+n+'.py').decode()
 nodes=[z for z in ast.parse(source).body if isinstance(z,ast.FunctionDef)]
 choices={'service_start','retain_roster','retain_journals','run','main','focus_screen','c12_readout','collect','observe','read_pair','snapshot','tracking','review_file','gaps','launch'}
 files[n]={z.name:[z.lineno,z.end_lineno] for z in nodes if z.name in choices}
 if n=='verify-1149-next-session':
  journal=next(z for z in ast.parse(source).body if isinstance(z,ast.Assign) and z.targets[0].id=='JOURNALS')
  kept=ast.literal_eval(journal.value)
  required=["'watch.lock'","LOCK_EX|fcntl.LOCK_NB","if not args.arm:return","if args.date.weekday()>=5","at(9,30),at(11,30)","at(13,0),at(14,57)","dt.timedelta(minutes=17)","stop.replace(hour=14,minute=44)","if block=='pm' and (daydir/'am/market-requests').exists():seed=daydir/'am'","'report.json'","'partial.json'"]
  for term in required:assert term in source,term
 if n=='verify-1149-intraday':
  for term in ['notificationArchive','lastSuccessAt','lastFailureAt','receiverDeliveryCertified','response.body()','runAllDetect','readout=c12_readout(view,response.value,diag)']:assert term in source,term
 if n=='verify-sys11-detached':
  assert 'hour=16,minute=0' in source
  for term in ['sys11.json','sys11-stocks.json','sys11-review.json']:assert term in source
collector=dict(files=files,retains=kept,captured='Code locations only. No process, schedule, order, message or login. A per-directory lock protects only that working directory on that filesystem. Another machine or another working root cannot be ruled out by a local check.',settings='The existing script separates 09:13 auction start from 09:30–11:30 validation and 13:00–14:57 validation, Asia/Shanghai. In its explicit SYS11 mode an early enough PM start can detach by 14:44 and observe the same process up to 16:00. Window planning or an existing folder is not evidence of collection.',sources='The ordinary focus readout now extracts notification archive status and a digest from the same diagnostic response. The first retained Dec 25 collector had no such fields. Do not infer recipient delivery or apply the newer collector retroactively.')
diag=read(s+'checks.json')
for name,h in diag['evidence'].items():
 raw(name);assert hashes[name]==h
artifacts=[];absent=[]
for name,h in diag['artifacts'].items():
 if (repo/s/name).is_file():
  raw(s+name);assert hashes[s+name]==h;artifacts.append(name)
 else:absent.append(name)
observed=read(s+'observed.json')['windows'];views=read(s+'live.json')
hold=read(u+'exchange-batches.json')
notes=read(u+'radar-checks.json')['naturalPM']
quote=read(b+'review-79330c88/quotes/checks.json')
gaps=read(b+'focus-gaps.json')['sessions']
backing=read(b+'review-79330c88/closing/comparison.json')
assert backing['roster']==notes['roster']==hold['rosterHash'] and hold['roster']==notes['listed']==5584
assert notes['versions']==notes['terminals']==len(hold['rounds'])==12
assert notes['source']==views[1]['source']
assert notes['evaluated']==0 and notes['matched']==notes['codeRevisions']
assert hold['transitions']['advanced']==hold['roster']*(len(hold['rounds'])-1)
assert hold['reportHash']==observed[1]['hash']
for venue,x in hold['turnover'].items():
 assert x['equalAt2dp']+x['smallDifference']+x['beyondReference']==x['checked']
 if 'notEligible' in x:assert x['serviceReconciled']+x['notEligible']==x['checked']
 else:assert x['serviceReconciled']==x['checked']
assert sum(x['beyondReference'] for x in hold['turnover'].values())==hold['discrepancies']
full=[];per=[];keys=set()
for win,live,proof,g in zip(observed,views,quote['sessions'],gaps):
 name=win['part']
 assert name==live['session']==proof['name']==g['session']
 assert win['hash']==live['reportHash']==proof['reportHash']==g['reportSha256']
 assert proof['sourceHash']==live['sourceHash']
 assert len(win['seen'])==proof['base']['checked']
 skipped=[i if isinstance(i,str) else i['snapshotVersion'] for i in win['omitted']]
 assert skipped==proof['omitted']
 assert len(win['seen'])+len(skipped)==win['versioned']
 prev=None;startIntervals=[];publicationIntervals=[];saveToPublish=[];rx=[]
 for idx,row in enumerate(win['seen']):
  start,snap,saved,pub,readAt=[row[k] for k in ('startedAt','stockSnapshotAt','savedAt','publishedAt','observedAt')]
  assert start<=row['collectedAt']<=snap<=saved<=pub<=readAt
  assert row['accepted']==5584 and row['snapshotVersion'] not in keys
  keys.add(row['snapshotVersion'])
  st=start-prev['startedAt'] if prev else None;gap=pub-prev['publishedAt'] if prev else None
  if gap is not None:startIntervals.append(st);publicationIntervals.append(gap)
  saveToPublish.append(pub-saved);rx.append(row['collectedAt']-start)
  measured={}
  if name=='pm':
   other=hold['rounds'][idx]
   assert other['hash']==row['hash'] and other['file']=='stocks-'+str(snap)+'.json'
   assert other['startedAt']==start and other['publishedAt']==pub and other['elapsed']==pub-start
   assert other['startInterval']==st and other['publicationInterval']==gap
   assert other['received']==other['orderedWithin10mAtPublication']==other['reportedBaseEligible']==other['providers']['tencent']==5584
   measured={k:other[k] for k in ['orderedWithin10mAtPublication','reportedBaseEligible','nativeSpeed','starVolume','starNonRoundLots']}
  full.append(dict(session=name,number=idx+1,version=row['snapshotVersion'],rawSnapshotSHA256=row['hash'],start=china(start),collected=china(row['collectedAt']),snapshot=china(snap),save=china(saved),publication=china(pub),sampleRead=china(readAt),durationMs=pub-start,collectionToPublishMs=pub-row['collectedAt'],startGapMs=st,publishedGapMs=gap,over600sMs=max(0,gap-600000) if gap is not None else None,count=row['accepted'],**measured))
  prev=row
 assert sum(q['count'] for q in full if q['session']==name)==proof['base']['rankInputRows']
 per.append(dict(session=name,commit=live['source']['commit'],serviceStart=china(live['source']['serviceStart']),reportHash=win['hash'],rows=proof['base']['rankInputRows'],reportedBatches=win['versioned'],publishedRecordsObserved=len(win['seen']),omitted=win['omitted'],checkedIntervals=len(publicationIntervals),startMinMaxMs=[min(startIntervals),max(startIntervals)],collectionMinMaxMs=[min(rx),max(rx)],savedToPublishedMs=[min(saveToPublish),max(saveToPublish)],publishedOver600s=sum(n>600000 for n in publicationIntervals),publishedMaxMs=max(publicationIntervals),elapsedOver600sMs=sum(max(n-600000,0) for n in publicationIntervals),journalRecords=proof['validatedJournalRecords'],f22=proof['f22'],focus=proof['focus'],focusRollingWindows=g['samples'],maxEmpty=g['emptyPairedWindow'],overruns=g['overruns']))
with (dest/'intraday-batches.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,full[-1].keys(),lineterminator='\n')
 w.writeheader();w.writerows(full)
consumers=[]
for path in [b+'matches-25.json',b+'pools-25.json',b+'wash-deadline.json',u+'stock-lookup.json']:
 x=read(path)
 assert x.get('rosterSha256',x.get('rosterHash'))==hold['rosterHash'] and x['live'] is False
 one=[z for z in hold['rounds'] if z['file']==x.get('source',x.get('batch')) and z['hash']==x.get('sourceSha256',x.get('batchHash'))]
 assert len(one)==1
 consumers.append(dict(file=path,snapshot=one[0]['file'],delayFromPublicationMs=x['replayAt']-one[0]['publishedAt'],scope='archive replay only'))
original=read(v+'fayo-1149-market-publication.json')
r=original['response'];bdy=r['analysis']['breadth']
assert r['matched']+r['missing']==bdy['universeSize']==5582
assert r['matched']-sum(r['excluded'].values())==bdy['observed']==2316
assert bdy['coverage']==round(2316/5582,4) and not bdy['decisionUsable']
for row in original['screens']:
 for key in ['名册 5582 家','收到 2400 家','缺失 3182 家','有效观测 2316 家','决策合格 2316 家']:assert key in row['label']
pressure=read(v+'fayo-1149-live-pressure.json')
a,z=pressure['pairedCheckpoint'].values()
assert a['day']==z['day']=='2026-12-22'
assert a['pairedBatches']==z['pairedBatches'] and a['requested']==z['requested'] and a['pairedEmpty']==z['pairedEmpty']
sector=read(u+'sector-readback.json')
assert sector['post']==200 and not sector['complete'] and sector['records']==0 and all(r['httpStatus']==503 for r in sector['failures'])
summary=dict(ids='C12 MD02 MD07 MD13 MD14 MD15 MD21 MD23 MD30 MD36 FN082 FN111 SYS11',inputs=hashes,collector=collector,
  observedSessions=per,verifiedC12=dict(pinnedCoreEvidence=len(diag['evidence']),availableArtifacts=artifacts,notInThisTree=absent,missing=diag['gap']),
  tencentAfternoon=dict(reportHash=hold['reportHash'],rosterHash=hold['rosterHash'],matchingVersions=len(hold['rounds']),aggregatedRows=sum(x['received'] for x in hold['rounds']),orderedWithin600sAtPublication=sum(x['orderedWithin10mAtPublication'] for x in hold['rounds']),nativeSpeed=sum(x['nativeSpeed'] for x in hold['rounds']),transitions=hold['transitions'],priorRadar=notes,turnover=hold['turnover'],discrepancies=hold['discrepancies'],consumerChecks=consumers),
  historical22=dict(publicationMode=original.get('mode'),marketReceipt=r['marketReceipt'],coverage=bdy['coverage'],denominator=bdy['universeSize'],observed=bdy['observed'],matched=r['matched'],missing=r['missing'],excluded=r['excluded'],decisionUsable=bdy['decisionUsable'],widths=[x['width'] for x in original['screens']],pairedCheckpoint=pressure['pairedCheckpoint'],maxEmpty=pressure['empty'],overruns=pressure['overruns']),
  sectorPost=dict(httpStatus=sector['post'],complete=sector['complete'],records=sector['records'],failures=sector['failures']),
  scope='Raw market rows and original capture root were not available. The December snapshots are historical measurements, not a deployment or new live observation. The 12 PM market publication aggregates with 67,008 observations are matched by SHA and time. Per-row source timestamps cannot be reconstructed from those counts. Publication timing does not certify scan completion, source quality or strategy opportunity. Snapshot hash, report hash and batch version retain their distinct meanings.')
(dest/'intraday.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
