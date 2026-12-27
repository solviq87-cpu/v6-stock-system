"""Offline checks. Optional positional argument is the immutable 3e29ad44 source tree.
This script reads evidence and tracked files only. No browser, credentials or transport.
"""
from pathlib import Path
from collections import Counter
import csv, json, hashlib, os, re, subprocess, sys
assert __debug__
here=Path(__file__).resolve().parents[1]
raw=here/'raw'
def J(name):return json.loads((raw/(name+'.json')).read_bytes())
def H(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def C(path):
 with path.open(encoding='utf-8-sig') as f:return list(csv.DictReader(f))
def isfile(key):return (here/key).is_file()
def check(x,**kv):
 for k,v in kv.items():assert x[k]==v,(k,x[k],v)
rows=C(here/'rows.csv');scope=C(here/'scope.csv')
assert list(rows[0])==['id','decision','evidence','next']
assert list(scope[0])==['id','impact','previous','new_scope','next']
for records,n in ((rows,73),(scope,484)):
 assert len(records)==len({r['id'] for r in records})==n
 assert all(v and v.strip() for r in records for v in r.values())
for r in rows:
 for fn in re.findall(r'\b(?:raw|patches)/[\w./-]+(?:\.jsonl?|\.tap|\.patch)',r['evidence']+' '+r['next'],flags=re.ASCII):assert isfile(fn),fn
assert Counter(r['decision'] for r in rows)=={'建议通过':15,'保留':58}
assert {r['id']:r['decision'] for r in rows if r['id'] in ['ACT14','SITE01','SYS47']}=={'ACT14':'建议通过','SITE01':'保留','SYS47':'保留'}
act=json.loads((here/'scope-next/act14.json').read_bytes())
check(act,id='ACT14',decision='建议通过',formalDelta=0,livePushCalls=0,rawPhoneEmulated=True,continuousFridaySession=False)
assert H(here/'scope-next/controls.txt')==act['controls']['sha256']and act['controls']['selected']==10
assert len({r['codesSHA256']for r in act['paths']})==1 and {r['width']for r in act['paths']}=={390,1440}
assert all(r['archivedVisible']==19 and r['livePrices']==r['before']['active']==r['after']['active']==0 for r in act['paths'])
dual=json.loads((here/'scope-next/dual.json').read_bytes())
check(dual,done=True,sameBothBooks=True,allPaperFieldsValid=True,externalBlocked=0,privateProbeRequests=0,forgotRequests=0)
assert all(s['refresh']==s['reconnectedRefresh']==200 and s['failedOffline'] for s in dual['sessions'])
assert {r['id'] for r in scope if r['impact']=='取消原查看专用能力'}=={'FN060','FD050','FD084'}
assert sum(r['previous'].startswith('已签历史保留') for r in scope)==388
versions=J('versions')['versions']
assert [v['sha'][:8]for v in versions]==['40186199','7e33433a','362a0802','b530f8bf','3e29ad44']
if len(sys.argv)>1:
 repo=Path(sys.argv[1]).resolve()
 latest=versions[-1]
 for f,digest in latest['files'].items():assert H(repo/f)==digest,f
 p=repo/'docs/validation/fayo-unified-20261226'
 opened=C(p/'open.csv');items=C(p/'ids.csv')
 assert len(opened)==276 and sum(r['互斥结论']=='正式签收' for r in items)==953
 required={r['编号'] for r in opened if r['工作包'].split()[0] in ('14','16','18','21','22','29','31') or r['编号'] in ('FN043','STR06','ACT14','SITE01')}
 assert required=={r['id'] for r in rows}
 assert len({r['id']for r in scope}&{r['编号']for r in opened})==96
 subprocess.run(['git','apply','--check',*map(str,sorted((here/'patches').glob('*.patch')))],cwd=repo,check=True,
  env={**{k:v for k,v in os.environ.items() if not k.startswith('GIT_')},'GIT_OPTIONAL_LOCKS':'0'})
for p in raw.rglob('*.json'):
 obj=json.loads(p.read_bytes())
 assert not re.search(r'https?://(?:localhost|127[.]0[.]0[.]1)|/workspace/|open[.]feishu[.]cn/open-apis/bot/v2/hook/|github_pat_',p.read_text())
for p in raw.rglob('*.jsonl'):
 for line in p.read_text().splitlines():assert isinstance(json.loads(line),dict)
taps={}
for p in raw.rglob('*.tap'):
 s=p.read_text(); rec={k:int(v)for k,v in re.findall(r'^# (pass|fail|cancelled|skipped|todo) (\d+)$',s,re.M)}
 assert rec.pop('pass')>0 and not any(rec.values()),p
 taps[p.name]=int(re.search(r'^# pass (\d+)$',s,re.M)[1])
assert len(taps)==12 and taps['manual-patch.tap']==56 and taps['updater.tap']==50
check(J('7e33433a/release'),boots=3,executions=0,externalMessages=0,ok=True)
check(J('paper-ui-receipt'),realTrades=0,realExternalMessages=0,externalRequests=[])
check(J('archive'),externalDispatches=0)
check(J('runtime-plan'),transportCalls=0)
for k in ('devices','notifications'):check(J('recovery/'+k),encrypted=True,verified=True,overwriteRefused=True,archiveHeadMatched=True)
check(J('recovery/notifications'),recoveryCalls=0,originalEvents=4)
for k in ('readout','7e33433a/readout'):
 o=J(k);assert o['ok'] and not o['externalRequests'] and not o['serverWrites']
assert {e['mode'] for e in J('7e33433a/crash')['stages'] if e['signal']=='SIGKILL'}=={'before-write', 'after-commit', 'during-write'}
for k in ('b530f8bf/upgrade','b530f8bf/upgrade-patch'):
 o=J(k);assert o['deployments']==0 and len(o['guard'])==8
 assert all('packaging-blocked' not in x['calls'] for x in o['guard'][:-1])
 assert o['guard'][-1]['calls'][-1]=='packaging-blocked'
 assert [(r['name'],r['exit'])for r in o['tests']]==[('normal',0),('scan',1),('strategy',1),('restored',0),('scoring',0)]
ad=J('adjacent');assert len(ad['observations'])==8 and len(ad['ci'])==4 and set(ad['comparison'].values())=={1}
for r in ad['observations']:
 f=raw/r['version']/('operator'+str(r['width'])+'.json');assert H(f)==r['receipt']
 assert list(json.loads(f.read_bytes())['roles'])==['edit']
for r in ad['ci']:check(r['totals'],**{'tests':203,'pass':203,'fail':0})
check(J('3e29ad44/state')['matrix'],pathCount=66,affectedFields=205,cardsWithAffectedFields=18,notifications=0,writes=0)
check(J('362a0802/review456')['ledger'],perSignalWindows=2280,due=2064,notDue=216,independent=0,weightsChanged=False)
check(J('362a0802/late456')['summary'],due=2064,notDue=216,withSupportedEvent=63,otherwiseUnknown=2001,affectedResearchIds=33)
check(J('362a0802/matches109'),n=109,reportRows=2616,hits=476,storePages=275,closePages=275,storeStaleRejected=74,sameDay=75,fullStrategyEngineCases=0)
check(J('362a0802/daily')['checks'],barCount=1620,ohlcSohu=40,ohlcSzse=15,rootSymbolsAvailable=7)
check(J('venue')['summary'],pairs=11622,changed=13,matchedEx=13,szseCloseAndPctAgreed=32)
check(J('limit'),completeMatches=66,openPositive=39,openTotal=223,explicitCauseUnknown=True)
faults={'dayOrder','expired','auction','lunch','subCent','subCentPriceOnly'}
before,after=[{r['id']:r for r in J(k)['cases']} for k in ('orders','orders-patch')]
assert before.keys()==after.keys() and len(before)==13
assert {k for k,a in before.items() if a['filled']!=after[k]['filled']}==faults
for k in faults:
 a=after[k];assert before[k]['filled'] and not a['filled'] and a['priorCash']==a['cash'] and a['priorRevision']==a['revision']
e=J('3e29ad44/execution')
assert len(e['workbooks'])==23 and sum(w['matched'] for w in e['workbooks'])==654
check(e['checks'],ohlcWithSohu=2616,ohlcWithSzse=654,referenceMatchedSzse=654)
check(e['arms']['candidate'],buys=135,sells=132,TPlusOne=132,openPriceMatched=267,alignsLotAndBoardMinimum=267,exDateReferenceChanged=2,limitGateChanged=0)
for name,closed,early in (('limitfix',132,4),('combined',128,0)):
 t=J('3e29ad44/'+name);assert t['overlaidRows']==654 and len(t['negativeRejected'])==12
 x=t['arms']['candidate'];check(x,closedTrades=closed,early=early,proxyVsReferenceSameExceptDiagnostics=True)
 assert {r['code'] for r in x['withReferences']['corrected']}=={'002594','300750'}
 assert not x['withReferences']['verifiedAtOpen']
u=J('3e29ad44/owner')
check(u,done=True,setup=1,unlocks=2,privateProbeRequests=0,forgotRequests=0,externalBlocked=0,deniedWrites=0,
 accountsWritten=0,legacyListCallsBlocked=4,signedOutNoPrivateDom=True,signedOutNoSession=True,delayedStatusHeld=True,
 cancelPreserves=True,singleOwnerIntegrated=False)
assert all(v['distinctChoices']and v['recoveryClosed']and not v['probeActivated']and v['pageErrors']==0 for v in u['sessions'][1:])
assert u['otherAfterReload']['active'] and all(u['beforeLogin'].values()) and all(u['afterExit'].values())
assert u['sha']==J('owner-status')['reference']==versions[-1]['sha']
z=J('3e29ad44/split');assert len(z['domains'])==3 and z['scratchRemoved']and z['restored']['combinedLedgerExact']
assert all(t['encrypted'] and t['matchedBytes'] and t['overwriteRefused'] and t['otherCategoryFiles']==0 for t in z['domains'])
l=J('legacy');assert l['uniqueBlobs']==22620 and l['treeListing']['entries']==3512479 and not sum(l['treeListing']['names'].values())
assert l['flatTables']['possible4354']==0 and l['containerStats']['members']==1895
bo=J('bo');assert bo['entries']==4354 and [x['counts']['same']for x in bo['trees']]==[1361,1345,1361,1312]
assert all(t['counts']['missing']==2684 and t['rootScriptsAbsent']==32 and t['common']==1670 for t in bo['trees'])
bs=J('bs');check(bs,common=1702,same=1691,newExcludingEmbeddedBOManifest=11,mainChanges=11,files=1714)
assert bo['manifestSHA256']==bs['manifestSHA256']
assert [t['all']['same'] for t in bs['comparisons']]==[1373,1356,1373,1322]
for t in bs['comparisons']:
 check(t,missingVersionScripts=26,missingHtmlScripts=6)
 assert t['all']['missing']==32 and not t['bsAdded'].get('missing') and not t['bsChanged'].get('missing')
for t,archived,current in zip(bs['research'],[27,23,22],[27,32,34]):
 orig={x['test']:x for x in t['tests'] if x['variant']=='original'}
 now={**orig,**{x['test']:x for x in t['tests'] if x['variant']=='current'}}
 assert len(orig)==len(now)==5
 assert sum(x['pass']for x in orig.values())==archived and sum(x['pass']for x in now.values())==current
 assert all(x['tests']==x['pass'] and x['exit']==0 for x in now.values())
 assert all(not x['fail'] or x['test']=='paper-original-quote-time' for x in t['tests'])
 assert t['catalog']['registered']==14 and t['catalog']['verifiedLiveFeeds']is None
for src,ok in [('paper-clock-e8541a86',5),('paper-clock-9afcee50',2),('3e29ad44/paper-clock',2)]:
 rows_=J(src)['samples'];assert len(rows_)==8 and all(r['cache']==r['direct'] for r in rows_)
 assert sum(r['cache']==10 for r in rows_)==ok
muse=here/'muse'
summary=json.loads((muse/'summary.json').read_bytes())
assert summary['sha']==versions[-1]['sha']
assert summary['patchSHA256']==H(here/'patches/muse-contract.patch')
assert summary['selected']['sha256']==H(muse/'targeted.tap')
check(summary['original']['counts'],tests=3140,**{'pass':3126,'fail':13,'skipped':1})
check(summary['selected']['counts'],tests=16,**{'pass':16,'fail':0,'skipped':0,'cancelled':0,'todo':0})
assert len(summary['historicalFailuresInScope'])==10 and all(r['rejected'] for r in summary['testControls'])
assert set(r['id']for r in summary['testControls'])=={122,843}
geometry=json.loads((muse/'negative.json').read_bytes())
assert len(geometry)==2 and sum(len(set(v['blocked'])) for v in geometry.values())==48 and all(v['base']and not v['realDeviceVerified']for v in geometry.values())
pages=json.loads((muse/'browser.json').read_bytes())
check(pages,sha=summary['sha'],writes=0,outbound=0,unexpected=0)
assert {(r['file'],r['width']) for r in pages['pages']}=={(page,width) for page in geometry for width in (1440,390)}
for r in pages['pages']:
 check(r,done=True,pageErrors=0,primaryReads=1,issuerReads=1,klineReads=1,devices=1,waitingCalls=0,cardRows=40,archived=True,stale=True,mismatch=True)
 assert all(r['lostAuthority'].values()) and r['sameDestinations']and r['otherSecurityDeclined']and r['noKlineReplay']
 assert r['narrowWideTable']['contained']and r['narrowWideTable']['local']and r['wideControl']['overflow']>0 and r['clippedControl']['globalCrop']
 assert not r['withOverview']['overflow']and not r['withOverview']['globalCrop']
owner=J('3e29ad44/c37-owner');cache=J('3e29ad44/c37-cache');calendar=J('3e29ad44/producer-calendar')
assert owner['sha']==cache['sha']==calendar['sha']==versions[-1]['sha']
check(owner,setup=1,logins=2,externalBlocked=0,blockedWrites=0,dispatchAttempts=0,pageErrors=0,journalUnchanged=True,done=True)
check(owner['uncompressed'],http=200,identity=True,noStore=True,private=True,agreesOriginal=True)
check(owner['summary'],nativeReads=24,exactArchiveMatches=24,noStore=24,gzip=24,private=0,privateOnIdentity=True,priorArchiveWithheld=True)
assert [entry['width'] for entry in owner['layouts']]==[1440,390]
for layout in owner['layouts']:
 assert layout['owner']and layout['ownerOnlyGateOpen']and len(layout['review'])==4
 for i,item in enumerate(layout['review']):
  assert item['render']['brokerUnknown']and item['render']['scopeSeparated'] and item['render']['noFalseDelivery']and not item['render']['overflow']
  if i:assert item['resetBeforeRead']
  if i<3:
   assert all(item['details'].values())and item['render']['allWindows']and item['render']['frozen']and item['backToDay']
   assert item['rowReturn'][('up','down','unknown')[i]]
  else:assert item['noSelectionInvented']and item['render']['noCohort']
  if i==1:assert item['pairedSameSelection']and item['learningSeparate']
  for field in ['daily','card']+(['reread']if i<3 else [])+(['paired']if i==1 else []):
   check(item[field],http=200,noStore=True,private=False,gzip=True,onDay=True,agreesOriginal=True)
assert cache['sourceSha']==owner['sources']['server.js'] and cache['patchSha']==H(here/'patches/c37-cache.patch')
for label,n in [('baseline',14),('proposal',16)]:
 a=cache[label]
 assert len(a['cases'])==16 and sum(x['matches']for x in a['cases'])==n
 assert all(x['out']['exact']and x['out']['code']==200 for x in a['cases'])
check(calendar,collections=0,outbound=0,forwardCounts=0)
check(calendar['summary'],earlierPending=16,earlierCalendarUnknown=24,newlyComputableTargets=3,laterPending=40,originalRegistrationsAdded=0)
for k in ('early','late'):check(calendar[k],allTasks=40,distinctTaskIds=40,verbatimOnReread=True,originalJournalUnchanged=True)
assert [x['target'] for x in calendar['availableNow']]==['2026-12-28','2026-12-30','2027-01-04','2027-01-11','2027-01-25']
if len(sys.argv)>1:
 for record in (owner,calendar):
  for name,digest in record['sources'].items():assert H(repo/'V6_BO'/name)==digest,name
 for page,digest in summary['pristinePagesSHA256'].items():assert H(repo/'V6_BO/public/nova'/page)==digest
print(json.dumps(dict(rows=73,recommend=15,retain=58,scope=484,signedReopened=0,versionedSourceCheck=len(sys.argv)>1,
 importedTAPFiles=len(taps),museSelected=16,museNegative=50,reviewReads=24,headerTrials=32,externalSends=0,officialSignoffs=0),ensure_ascii=False))
