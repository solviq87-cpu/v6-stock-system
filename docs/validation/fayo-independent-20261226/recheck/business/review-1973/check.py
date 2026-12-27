"""Check sanitized receipts against aa526144. Optional Node rerun writes only temporary research journals."""
import argparse,csv,json,hashlib,os,subprocess,sys,tempfile
from pathlib import Path
assert __debug__
parser=argparse.ArgumentParser()
parser.add_argument('candidate',type=Path)
parser.add_argument('--windows',action='store_true',help='repeat the WB122 4,110-window verifier with Node 22')
parser.add_argument('--web',type=Path,help='existing local supplier directory for close replay; no network')
args=parser.parse_args()
root=args.candidate.resolve();here=Path(__file__).resolve().parent
pin='aa526144453b477752f72deb06c00f3418e3e3d7';base='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
env={'PATH':os.environ['PATH'],'GIT_NO_LAZY_FETCH':'1','GIT_OPTIONAL_LOCKS':'0','TZ':'UTC'}
def git(*args):return subprocess.check_output(['git','-C',root,*args],env=env)
assert git('rev-parse','HEAD').decode().strip()==pin
def j(n):return json.loads((here/(n+'.json')).read_bytes())
H=lambda b:hashlib.sha256(b).hexdigest()
inputs={}
def load(n):
 b=(here/(n+'.json')).read_bytes()
 assert all(t not in b for t in [b'/workspace/',b'http://',b'https://',b'webhook',b'queryToken',b'127.0.0.1'])
 r=json.loads(b);assert r['sha']==(base if n in ['archive','streak']else pin)
 for k,h in (r['sources']|r.get('addedDocs',{})).items():
  assert inputs.setdefault(k,h)==h
 return r
a,s,d,l,c,w=map(load,['archive','streak','adjacent','lineage','closing','windows'])
for k,h in inputs.items():assert H((root/k).read_bytes())==h
assert not git('diff','--name-only',pin,'--',*list(inputs))
assert not git('diff','--name-only',base,pin,'--',*list(a['sources']|s['sources']))
assert a['targets']==32==len(a['matches']) and all(a['matches'].values())
assert not any(a[k]for k in ('skipped','wholeByteMatches','candidateEventContainers'))
assert a['scanned']=={'head':8337,'older':1028,'gzip':1094,'zip':20,'members':788,'unpacked':10133}
assert len(a['typedFiles'])==2 and a['typedMarkers']=={'daily-pick-freeze':1,'daily-pick-outcomes':1}
assert a['causeTerms']['objects']==28 and len(a['causeTerms']['sameObjectDate'])==2 and len(a['possiblePriceFiles'])==1
assert l['retainedTextCheck']['directCausesInCheckedHits']==0
assert l['retainedTextCheck']['excludedPriceHit']==dict(instrument='600000',lastBar='2026-11-30')
assert [(v['date'],v['unavailable'],v['observed'])for v in l['early']]==[('2026-12-04',1,0),('2026-12-07',3,0)]
assert l['historicalNoFreeze']['views']==6 and l['historicalNoFreeze']['unknownSelected']
assert all(v['status']=='coverage-incomplete'for v in l['independentOnly'])
assert [(v['centralFreezes'],v['versions'],v['calendarKnown'],v['noDateAsFrozen'])for v in l['independentOnly']]==[(5,27,81,54),(18,8,16,24)]
assert [x['partialSignals']for x in l['perSessionOnly']]==[370,450,364]
assert l['combinedFormalCount']is None and l['observedOwnerScheduleLink']==0
assert l['stageOnly']['elapsedFromQuoteMS']==451415 and l['stageOnly']['receivedLagMS']==4711
assert l['summaryArchive']['synthetic']and l['summaryArchive']['syntheticCohort']
assert l['summaryArchive']['independentFortyDayDisplay']==dict(versions=48,readDays=40,noPublicationDays=38,unreadableDays=0)
t=j('../trigger/linkage')['totals']
assert (t['versions'],t['reviewWindows'],t['knownDue'],t['knownNotDue'],t['calendarUnknownAtFreeze'])==(35,175,54,43,78)
assert w['distinctRawInputs']and w['bars']==900 and w['symbols']==10
assert w['checkGroups']==w['matchingGroupDigests']==w['matchingTerminalRows']==50
assert w['rows']==4110 and w['flat']==104 and w['attributed']==0 and not w['mismatches']
for k,r in w['horizons'].items():assert r['groups']==r['digestMatch']==10 and r['rows']==10*(90-int(k))
assert sum(r['flat']for r in w['horizons'].values())==104
assert s['uniqueDayChecks']==186 and s['codes']==78
records=[q['counts']for q in s['groups']]
for r,x in zip(records,c['stats']):
 assert x['rows']==x['priceAndPercentAgree']==x['impliedLimitTicksAgree']==x['hasSealTime']==r['rows']
 assert x['reasonVerified']==r['mismatches']==0 and x['maxDeviationCents']<.001
assert [r['consecutiveClaimed']for r in records]==[19,20,97]
assert [r['terminalTickMatched']for r in records]==[9,8,66]
assert [r['consecutiveDayTicksMatched']for r in records]==[16,17,97]
assert [r['streakIncludingPredecessor']for r in records]==[9,7,64]
assert [r['breaks']for r in c['stats']]==[67,11,223]
assert [r['openedSymbols']for r in c['stats']]==[8,2,39]
assert c['adjacent18to21']['impliedPreEqualsPriorClose']==s['overlap'][0]['sameSymbols']==5
assert all(q['durationConflict']==0 for q in s['overlap'])
assert d['local'][0]['sha256']==j('../raw/venue')['memos']['halts']['xlsx']['sha256']
assert d['local'][1]['sha256']==s['localReceipts'][3]['sha256']
assert d['afterHalt']['noVolume']and d['afterHalt']['referenceAgrees']and d['afterHalt']['cause']is None
assert d['priorNonMemberOnly']['subsequentConfirmed']==5 and d['priorNonMemberOnly']['directPreviousCloseOnFile']is False
assert d['poolHash']==c['retainedPacket']['sha256']==s['localReceipts'][0]['sha256']==j('../raw/limit')['receipt']['sha256']
v=c['archive25']
assert v['displayedQuotes']==v['matched']==66 and not v['canTrade']and not v['canNotify']
assert v['afterRestart']and v['firstReceiptPreserved']and c['retainedPacket']['priorReceiptDifferent']
assert [len(v[k])for k in ['storeRejects','serverRejects','pageRejects']]==[8,9,7]
def readrows(p):
 with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
prior={v['id']:v for v in readrows(here.parent/'continuity/rows.csv')}
changes=readrows(here/'updates.csv')
assert len(prior)==73 and len(changes)==6
assert [v['id']for v in changes]==['REVIEW04','REVIEW09','REVIEW10','REVIEW11','REVIEW12','REVIEW13']
for v in changes:assert prior[v['id']]['decision']==v['decision']=='保留'and v['next']and v['evidence']
def rerun(name,old,*argv):
 with tempfile.TemporaryDirectory(prefix='independent-review-')as tmp:
  e=env|{'HOME':tmp,'TMPDIR':tmp,'AUDIT_SHA':pin}
  b=subprocess.check_output(['node','--require',here.parent/'head-522f/offline.cjs',here/(name+'.cjs'),root,*argv],cwd=root/'V6_BO',env=e)
  new=json.loads(b)
 assert new['node'].startswith('v22.')
 for k in ['node','replayReceivedAt','replayAt']:
  if k in old:assert new.pop(k)and old.pop(k)
 assert new==old
if args.windows:rerun('windows',w)
if args.web:rerun('closing',c,args.web.resolve())
print('OK,',len(inputs),'pinned source files, 88 pool entries, 24 rejection controls, 4,110 windows, 6 retained IDs, no status change')
