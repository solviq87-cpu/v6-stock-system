"""Verify signed-off boundaries from original source objects without repeating a signed item."""
import hashlib,json,subprocess,sys,re
import gzip
from pathlib import Path
assert __debug__
root=Path(sys.argv[1]).resolve();D=Path(__file__).resolve().parent
pin='aa526144453b477752f72deb06c00f3418e3e3d7'
def git(*args):return subprocess.check_output(['git','-C',root,*args])
assert git('rev-parse','HEAD').decode().strip()==pin
H=lambda b:hashlib.sha256(b).hexdigest()
sources={}
def load(p):
 b=(root/p).read_bytes();assert b==git('show',pin+':'+p);sources[p]=H(b);return json.loads(b)
doc=lambda n:load('docs/validation/fayo-'+n+'.json')
def local(n):return json.loads((D/(n+'.json')).read_bytes())
arch=local('archive')
touched=git('diff','--name-only',arch['sha'],pin,'--',*arch['trees']).decode().splitlines()
assert len(touched)==2 and all(v.endswith('/README.md')for v in touched)
assert not any(git('diff',arch['sha'],pin,'--',k)for k in arch['sources'])
candidate=arch['possiblePriceFiles']
assert len(candidate)==1 and candidate[0]['mentions']==['603009']
def checked_object(record):
 path=record['path'];blob=record['blob']
 assert git('rev-parse',pin+':'+path).decode().strip()==blob
 raw=(root/path).read_bytes();assert raw==git('show',pin+':'+path);sources[path]=H(raw)
 return gzip.decompress(raw)if path.endswith('.gz')else raw
old=json.loads(checked_object(candidate[0]))['data']
assert old['symbol']=='600000'and old['tradeDate']==old['bars'][-1]['date']=='2026-11-30'
dated=arch['causeTerms']['sameObjectDate']
assert len(dated)==2
for f in dated:
 lines=checked_object(f).decode().splitlines()
 if f['path'].endswith('server.js.gz'):
  assert '现价触及跌停价'in lines[20390]
 else:
  assert f['path'].endswith('fayo-wb129-technical-174-batch-submission-20261226.md')
  assert all('跌停成因'in lines[k-1]for k in [181,745])
A=doc('wb122-original-archive-restoration-20261225')
B=doc('1149-control-review');C=doc('1149-review-core');D22=doc('1149-pick-journal');F=doc('1149-frozen-stage-route')
U=doc('1149-review-entry');V=doc('1149-review-cohort');W=doc('1149-review-price-windows')
D25=doc('1151-browser/10584ca5/pick-review');I=doc('1151-browser/10584ca5/journal-checks')
T=doc('1149-pm-20261223');Y=doc('1151-browser/review-82203c67/ev15')
typed=arch['typedFiles']
assert len(typed)==2 and typed[0]['path']==typed[1]['path']
J=load(typed[0]['path'])
assert not J['dailyPickFindings']['observedOutcomeTotal']
early=[]
for group in J['journalGroups']:
 if not group['relativeSource'].startswith('daily-pick-research/'):continue
 r=group['rows']
 assert group['verification']=='verified'and group['events']==len(r)
 assert [p['sequence']for p in r]==list(range(1,len(r)+1))
 assert all(f['type']=='daily-pick-freeze'and f['status']=='unavailable'and f['selectedCount']==f['controlCount']==0 for f in r[:-1])
 assert r[-1]['type']=='daily-pick-outcomes'and set(r[-1]['counts'].values())=={0}and r[-1]['factCount']==r[-1]['scenarioCount']==r[-1]['fillCount']==0
 early.append({'date':r[-1]['day'],'unavailable':len(r)-1,'selectionRows':0,'controls':0,'outcomeReceipts':1,'observed':0})
assert sum(r['unavailable']for r in early)==4
assert set(x['day']for x in B['views'])=={'2026-12-18','2026-12-21'}
assert all(r['status']=='no-freeze'and r['counts']is None for r in B['views'])
scan=B['independentScan']['publication']
assert sum(scan['skipped'].values())==scan['excluded']==scan['scanned']==27 and scan['n']==scan['unjudged']==0
R=A['restoredArchives'];p=R['pagePresentation']
assert p['reviewEntry']==U['views']and U['synthetic']and V['synthetic']
assert len(p['reviewEntry'])==4 and all(x['selected']==1 and x['mature']==int(not x['conflict'])for x in U['views'])
assert p['journalViews']==D22['views']and p['reviewCoreCards']==['C23','C37']
assert sorted(R['freezeHashes'])==sorted(C['centralUnavailable']+C['independentHashes']) and len(set(R['freezeHashes']))==9
assert set(C['independentHashes'])==set(D22['producers'])
assert R['frozenDay']==C['day']==D22['day']==F['day']=='2026-12-22'
for v in C['views']:
 assert v['entries']==['reviewSelections','reviewContinuity','reviewStrategies','reviewWatch','reviewArchive']
 assert v['visibleGroups']==6 and v['cards']==p['reviewCoreCards']and v['dateReset']and v['extraMenuQueries']==0
 assert '独立发布样本 48 · 已读 40 / 40 日 · 无发布冻结 38 日 · 不可读 0 日'in v['strategySummary']
assert R['closeScanDay']=='2026-12-18' and R['centralFreezes']==5
for v in F['views']:
 assert {x['code']:x['stage']for x in v['rows']}=={'000837':'published','600884':'not-prescreened'}
assert F['freezeHash']in C['independentHashes']and D22['producers'][F['freezeHash']]['producer']=='candidate-pool'
s=F['selection']
assert s['price']==R['realPriceExamples']['frozenStagePrice']==11.61 and not s['canTrade']and not s['canNotify']
assert s['quoteAt']==R['realPriceExamples']['frozenStageQuoteAt']
assert s['receivedAt']==R['realPriceExamples']['frozenStageReceivedAt']
assert s['evaluatedAt']-s['quoteAt']==451415
assert T['rawIndexSHA256']==I['runs']['2026-12-23/pm']['index'] and T['journalFiles']==1057
assert Y['index']==I['runs']['2026-12-25/am']['index']
assert D25['indexSha256']==I['runs']['2026-12-25/pm']['index']
journal=[]
for tag,j in I['runs'].items():
 x=j['signals'];assert sum(x['types'].values())==x['rows']==x['status']['partial']
 assert x['tradePermitted']==0 and x['within15s']<=x['clocksAndSource']<=x['rows']
 journal.append({'session':tag,'partialSignals':x['rows'],'sourcedAndTimed':x['clocksAndSource'],'within15s':x['within15s'],'tradePermitted':x['tradePermitted']})
independent=[]
for j in [D22,D25]:
 assert j['centralStatus']=='coverage-incomplete'and j['unchanged']and not j['notifications']
 producers={x['producer']:x['count']for x in j['producers'].values()}
 assert all(v['versions']==sum(producers.values())and v['windows']==5*v['versions']for v in j['views'])
 assert all(z['signals']==sum(producers.values())for z in j['windows'])
 independent.append({'day':j['day'],'centralFreezes':j['centralFreezes'],'status':j['centralStatus'],'producers':producers,
  'versions':sum(producers.values()),'calendarKnown':sum(w['signals']for w in j['windows']if w['target']),'noDateAsFrozen':sum(w['signals']for w in j['windows']if not w['target'])})
assert len(set(D25['views'][0]['checked']))==8
assert W['attributedReturns']==0 and W['inputHash']==A['priceWindowCrossCheck']['inputHash']
assert sum(g['rows']for s in W['samples']for g in s['samplesByDays'].values())==4110
assert sum(g['flat']for s in W['samples']for g in s['samplesByDays'].values())==104
extra={}
for name in touched:
 b=(root/name).read_bytes();extra[name]=H(b);assert not re.search(rb'"type"\s*:\s*"daily-pick-',b)
 ids=[D22['indexSha256'],D25['indexSha256'],*C['centralUnavailable'],*C['independentHashes'],*D25['producers'].keys(),*D25['views'][0]['checked'],F['selection']['signalId'],F['journalHash']]
 assert not any(t.encode()in b for t in ids)
print(json.dumps({'sha':pin,'previous':arch['sha'],'scope':'Read-only record reconstruction. Published independent signals remain distinct from central merit-list records, empty original journals and demonstration widgets. No new observation, permission or sign-off.','sources':sources,'addedDocs':extra,
 'retainedTextCheck':{'objectsWithPhrases':arch['causeTerms']['objects'],'sameObjectDate':len(dated),'requirementOrSourceCode':2,'possiblePriceHits':1,'excludedPriceHit':{'instrument':old['symbol'],'lastBar':old['bars'][-1]['date']},'directCausesInCheckedHits':0},'early':early,'historicalNoFreeze':{'dates':['2026-12-18','2026-12-21'],'views':len(B['views']),'unknownSelected':True,'separateScan21':{'scanned':27,'excludedByRule':scan['skipped'],'published':0}},
 'summaryArchive':{'combinedFreezeDigests':len(R['freezeHashes']),'unavailable22':5,'independent22':4,'originalCountByDay':False,'derivedUIRows':len(U['views']),'synthetic':U['synthetic'],'syntheticCohort':V['synthetic'],'retainedCards':p['reviewCoreCards'],'entriesPerView':5,'independentFortyDayDisplay':{'versions':48,'readDays':40,'noPublicationDays':38,'unreadableDays':0}},
 'stageOnly':{'day':F['day'],'code':'000837','publishedInIndependentBatch':True,'elapsedFromQuoteMS':s['evaluatedAt']-s['quoteAt'],'receivedLagMS':s['receivedAt']-s['quoteAt'],'thresholdCleared':s['score']>=s['threshold'],'trade':s['canTrade'],'notify':s['canNotify'],'otherCodeNotPrescreened':'600884'},
 'perSessionOnly':journal,'independentOnly':independent,'observedOwnerScheduleLink':0,'combinedFormalCount':None},indent=2))
