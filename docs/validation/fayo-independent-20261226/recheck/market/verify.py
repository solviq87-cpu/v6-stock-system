"""Offline market package checks. No collector or upstream requests. Verify against a separate read-only #1151 checkout."""
import csv,hashlib,json,re,sys,collections
from pathlib import Path
from fixes.check import check,HEAD
BASE=Path(__file__).resolve().parent
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def load(name):return json.loads((BASE/(name+'.json')).read_bytes())
def read(name):
 with open(BASE/name,encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def tap(path):
 text=path.read_text()
 stats={k:int(n) for k,n in re.findall(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$',text,re.M)}
 assert stats and stats['tests']==sum(stats[k] for k in ['pass','fail','cancelled','skipped','todo']),path
 return stats
def verify(repo):
 assert __debug__, 'run without -O'
 opened=repo/'docs/validation/fayo-unified-20261226/open.csv'
 with open(opened,encoding='utf-8-sig',newline='') as f:
  src=list(csv.reader(f))[1:]
 wanted=[row[0] for row in src if row[1][:2] in '02 03 04 05 06 17 24'.split() and row[0] not in 'FN043 STR06 STR08 ACT14'.split()]
 rows=read('rows.csv')
 assert len(src)==276 and len(wanted)==len(set(wanted))==50 and [r['id'] for r in rows]==wanted
 for r in rows:
  first=r['evidence'].split()[0]
  assert r['next'].strip() and first.startswith('market/') and (BASE/first[7:]).is_file(),r
 decisions=dict(collections.Counter(r['decision'] for r in rows))
 assert decisions=={'保留':35,'建议通过':15}
 receipts=read('sources.csv');receipt={r['file']:r for r in receipts}
 assert len(receipt)==len(receipts)==load('sources')['receipts']==241
 assert sum(r['status']=='200' and r['bytesVerified']=='True' for r in receipts)==load('sources')['bytesRechecked']==234
 assert len([r for r in receipts if r['file'].startswith('study-')])==12
 for r in receipts:
  assert r['receivedUTC'] and r['requestUTC'] and r['URL'].startswith(('https://','http://')) and r['use']
  if r['status']=='200':assert re.fullmatch('[0-9a-f]{64}',r['bodySHA256'])
 hashes={}
 def bind(path,expected):
  if path in ['sse_2027.html','szse_2027.html']:
   assert expected==receipt[path]['bodySHA256']
   return
  assert sha(repo/path)==expected,path
  hashes[path]=expected
 for f,k in [('catalog','hashes'),('clock','inputs'),('intraday','inputs'),('prior-clocks','inputs'),('price-check','files'),('focus-route','files'),('focus','paths')]:
  for file,h in load(f)[k].items():bind(('docs/validation/' if f=='focus' else '')+file,h)
 for f,h in load('sector-contract')['originalFiles'].items():
  bind('V6_BO/docs/validation/digital-twin-20261211/original-scope-acceptance-20261215/recovery-current/'+f,h)
 assert load('catalog')['registryUniqueAndMatched']==126
 assert load('focus')['checked']==240
 batches=read('intraday-batches.csv');hist=load('intraday')
 assert len(batches)==23 and {r['count'] for r in batches}=={'5584'}
 for part,win in zip(('am','pm'),hist['observedSessions']):
  records=[r for r in batches if r['session']==part]
  gaps=[int(r['publishedGapMs']) for r in records if r['publishedGapMs']]
  assert len(gaps)==win['checkedIntervals'] and max(gaps)==win['publishedMaxMs']
  assert sum(g>600000 for g in gaps)==win['publishedOver600s']
  assert sum(max(0,g-600000) for g in gaps)==win['elapsedOver600sMs']
 assert sum(w['publishedOver600s'] for w in hist['observedSessions'])==11
 pm=hist['tencentAfternoon']
 assert pm['aggregatedRows']==pm['orderedWithin600sAtPublication']==67008 and pm['nativeSpeed']==0
 assert all(x['olderBlocked'] and not x['newerBlocked'] and x['centMismatchBlocked'] for x in load('price-check')['controlled']['bothDirections'])
 assert [x['receivedGapMs'] for x in load('focus-route')['runs'][0]['trace']]==[None,5851,4025,5288]
 assert load('steady-summary')['samples']==len(read('steady-series.csv'))==91
 assert load('steady-summary')['certifiedTradingInputs'] is False and load('steady-summary')['reopened'] is None
 days=read('daily.csv');rg=read('regime-daily.csv');totals=load('panel')['total']
 assert len(days)==len(rg)==totals['sessions']==84 and totals['a']==243905 and [x['day'] for x in days]==[x['day'] for x in rg]
 for k in days[0]:
  if k in totals:assert totals[k]==sum(int(r[k]) for r in days),k
 for k,v in load('regime')['all'].items():assert v==sum(int(r[k]) for r in rg),k
 assert sum(load('panel-native')['rejected'].values())==2*totals['a']
 assert len(load('regime')['reportedFlatBelowReference'])==4
 assert load('events')['windows']==len(read('event-prices.csv'))==28
 assert len(load('revised')['pages'])==6 and len(load('revised')['probes'])==12
 assert len(read('relations.csv'))==load('relations')['pairs']==91
 assert load('links')['pricesMatchedTX']==39
 assert len(read('prior-batches.csv'))==load('prior-clocks')['originalVersions']==33
 assert len(read('first-on-time.csv'))==131
 a=load('head522f/check')
 assert a['marketOriginalIDs']==50 and not a['marketOriginalChanges'] and a['cachedSourceRecheck']
 assert load('head522f/news')['original']['compared']==97 and load('head522f/quote-clock')['archived21']['publishedWithin15s']==43
 assert load('head522f/turnover')['original23']['boundaryStockVersions']==40
 assert load('head522f/move')['proposed']['reportedHits']==len(load('head522f/move')['proposed']['all']['entries'])==6
 assert sha(BASE/'head522f/C38-clock.diff')==a['C38Proposal']
 old=load('sector-legacy');new=load('sector-series');rank=load('sector-order')
 assert old['themeSlots']==108 and old['observedSlots']==17
 assert old['fullSameThemeSeries']==0 and max(abs(p['deltaPp']) for p in old['coreObserved'])<.005
 assert new['planHash']==rank['planSHA256']==sha(BASE/'sector-contract.json')
 assert len(new['indicators'])==14 and len(new['firstDayAbsent'])==5 and new['observations']==1176
 assert len(read('sector-indices.csv'))==14*26 and len(read('sector-market.csv'))==19*12
 assert rank['summary']['original|close']=={'not-recovered-in-window':2,'recovered-observed':11,'no-dip':1}
 assert rank['nativeCases']==97 and rank['refusedBackdated']==rank['missingRejected']==96
 assert load('recovery-order')['extension']['002771']['confirmedBy']=='2026-12-11'
 q0=load('queue-before');q1=load('queue-after')
 assert sum(r['onePriceMarkedFillable'] for r in q0['days'])==sum(r['onePrice'] for r in q1['days'])==52
 assert all(r['unknown']==r['rows'] and r['markedFillable']==0 for r in q1['days'])
 assert all(r['fillable'] is False for r in q1['bounds'])
 assert load('board-extra-before')['check']['repairReader']['bars']==0 and load('board-extra-after')['check']['repairReader']['bars']==80
 assert load('precision')['projection']['lessControls']==dict(up=1,down=1,flat=2)
 assert load('precision-after')['projection']['lessControls']==dict(up=1,down=2,flat=1)
 recorded=load('fixes/combined');ob=check(repo)
 assert all(v==recorded[k] for k,v in ob.items()) and recorded['targeted']['result']['pass']==112
 for f,h in recorded['targeted']['fixtures'].items():bind(f,h)
 tests={p.name:tap(p) for p in sorted(BASE.glob('*-checks.tap'))}
 assert all(x['pass']==x['tests'] for x in tests.values())
 rejected={p.name:tap(p) for p in sorted((BASE/'rejected').glob('*.tap'))}
 return dict(candidate=HEAD,supplement=a['candidate'],C38=tap(BASE/'head522f/c38.tap'),originalOpenSHA256=sha(opened),originalTotal=len(src),assigned=len(wanted),decisions=decisions,recommendations=[r['id'] for r in rows if r['decision']=='建议通过'],otherCandidateInputs=len(hashes),uniqueSourceReceipts=len(receipt),bodyHashesReadAtCollection=234,szseAShareDays=totals['a'],marketBatches=len(batches),proposedFiles=ob['files'],targetedOnly=tests,combined=recorded['targeted']['result'],earlierAttempts=rejected,scope='Offline joins of retained observations, receipts and pinned candidate files. Source bodies remain in the private archive. Test groups overlap. No formal acceptance, runtime collection, signing, delivery or trading.')
def inventory():
 return {str(p.relative_to(BASE)):sha(p) for p in sorted(BASE.rglob('*')) if p.is_file() and p.name!='sha256.csv' and '__pycache__' not in p.parts}
if __name__=='__main__':
 report=verify(Path(sys.argv[1]).resolve())
 if '--index' in sys.argv[2:]:
  (BASE/'checks.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
  with open(BASE/'sha256.csv','w',newline='') as f:
   w=csv.writer(f,lineterminator='\n');w.writerow(['path','sha256']);w.writerows(inventory().items())
 assert report==load('checks')
 got=inventory();want={r['path']:r['sha256'] for r in read('sha256.csv')}
 assert got==want,[p for p in sorted(set(got)|set(want)) if got.get(p)!=want.get(p)]
 print(report['candidate'],report['assigned'],report['decisions'],'indexed',len(got),'SHA256',sha(BASE/'sha256.csv'))
