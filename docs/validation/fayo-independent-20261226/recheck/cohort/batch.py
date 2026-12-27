"""Trace batch relationships in the archived 2026-12-02 report. No replay of network, UI or messages."""
import hashlib,collections,csv,json,re,sys,socket,decimal,datetime as dt
from pathlib import Path
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
folder=Path(sys.argv[1]).resolve()/'docs/validation/fayo-product-closure-20261202'
hashes={}
def read(f):
 data=(folder/f).read_bytes()
 hashes[f]=hashlib.sha256(data).hexdigest()
 return data.decode()
def load(label):return json.loads(read(label+'.json'))
def ms(iso):return int(dt.datetime.fromisoformat(iso.replace('Z','+00:00')).timestamp()*1000)
def iso(value):return dt.datetime.fromtimestamp(value/1000,tz=dt.timezone.utc).isoformat(timespec='milliseconds')
r=load('roster-comparison');rec=load('quote-recovery');ann=load('suspension-comparison');p=load('prescreen')
tsv=list(csv.DictReader(read('exchange-members-20261202.tsv').splitlines(),delimiter='\t'))
exchange={'深市主板':'SZSE','创业板':'SZSE','科创板':'SSE','沪市主板':'SSE','北交所':'BSE'}
original=collections.Counter(exchange[v['板块']] for v in tsv if v['腾讯样本包含']=='是')
assert r['quoteInputSha256']==p['inputSha256']=='0497c81188998368cbbc5aa03903b3fce798dee53e28d1a84373ca45bd30d3e4'
assert p['received']==p['dated']==r['matched']==sum(original.values())==5573 and p['sourceCounts']=={'tencent':5573}
assert p['flowKnown']==r['sourceRowsWithFunds']==r['freshTradingQuotes']==0 and r['tradableCount'] is None
assert p['before']['eligibleScope']==p['after']['eligibleScope']==2035
assert p['before']['prescreened']==699 and p['after']['prescreened']==552 and p['onlyOld']==147 and p['onlyNew']==0
c=p['coverage'];f=c['funnel'];g=c['groups']
assert c['expectedListed'] is None and c['positivePrices']==5573 and f['uniqueReceived']==5573 and f['scored']==0
assert not p['historyEvaluationRun'] and not f['rejectionCauseVerified']
assert f['exclusions']['not-prescreened']==5021 and f['exclusions']['not-scored']==552
for dimension in {v['dimension']for v in g}:
 unit=[v for v in g if v['dimension']==dimension]
 assert all(not v['scored'] and not v['duplicates'] for v in unit)
 assert sum(v['received'] for v in unit)==5573 and sum(v['prescreened'] for v in unit)==552
assert {v['name']:v['received'] for v in g if v['dimension']=='exchange'}==original
assert [v['name']for v in g if v['dimension']=='listingDate']==['无上市日期']
sectors=[v for v in g if v['dimension']=='sector'];assert len(sectors)==1 and sectors[0]['name']=='未知'
screen=dict(inputSHA256=p['inputSha256'],firstReceiptUTC=iso(r['firstQuoteReceivedAt']),lastReceiptUTC=iso(r['lastQuoteReceivedAt']),
 observed=original,screenedByVenue={v['name']:v['prescreened']for v in g if v['dimension']=='exchange'},
 eligible=p['after']['eligibleScope'],prescreened=p['after']['prescreened'],scored=f['scored'],identityOfPrescreened=None,historyEvaluationRun=p['historyEvaluationRun'],fundsKnown=p['flowKnown'])
study=load('strategy-replay')
assert ms(study['executedAt'])<r['firstQuoteReceivedAt']
n=study['nativeSourceReplay'];o=study['originalProspectiveProtocol']
assert n['provider']=='sina' and n['symbol']==o['symbol']=='600000' and n['asOf']=='2026-11-27' and o['originalDecisionDay']=='2026-11-30'
assert n['bars']==120 and n['nativeDecisions']==480 and len(n['systems'])==4 and n['matchedFeasibleSecurityDates']==0
assert not study['actualPerformanceVerified'] and not o['canTrade'] and not o['canNotify']
enroll=load('../fayo-intelligence-quality-20261130/live-intake/consumer-receipt')
assert o['runId']==enroll['runId'] and o['originalDecisionDay']==enroll['tradeDate']
assert o['asOf']==enroll['asOf'] and enroll['symbol']==o['symbol'] and enroll['provider']=='tencent'
groups=enroll['evaluation']['groups']
assert o['allHorizonAttempts']==len(groups)==sum(v['total'] for v in groups)==16 and sum(v['modeledCount'] for v in groups)==0
assert collections.Counter(v['horizon']for v in groups)=={1:4,5:4,20:4,60:4}
assert [v['horizon']for v in o['byHorizon']]==[5,20,60]
assert sum(h['unknown']for h in o['byHorizon'])==12
assert all(not h['modeled']and all(k['mean']is None for k in h['groupedNetReturnPct']) for h in o['byHorizon'])
assert not o['tradeRequestsIssuedByThisReplay'] and not study['newGrossObservationProtocol']['newRealReceiptsEvaluated']
native=dict(executedBeforeFirstQuote=True,executedUTC=study['executedAt'],source=n['provider'],code=n['symbol'],through=n['asOf'],bars=n['bars'],decisions=n['nativeDecisions'],matchedFeasibleSecurityDates=0,
  originalDecisionDay=o['originalDecisionDay'],priorEnrolled=16,priorAttemptsUnknownListedInReplay=12,day1NotListedInReplay=4,priorModeledAtEnrolment=0,newRealReceipts=0,tradeRequests=0,linksToPrescreened=None)
op=load('opening-prints')['results']
assert [v['code'] for v in op]==['600000','000001','600182']
assert all(len(v['inputs'])==2 and all(re.fullmatch(r'[0-9a-f]{64}',a['sha256'])for a in v['inputs']) for v in op)
assert [e['code'] for e in op if e['confirmedOpening'] is None]==['600000','600182']
q=op[1]['confirmedOpening']
assert q['day']==r['day'] and q['quoteAt']==ms('2026-12-02T09:25:00+08:00') and q['knownAt']==op[1]['knownAt']
assert q['knownAt']>rec['finishedAt'] and q['code']=='000001'
assert decimal.Decimal(str(q['price']))*q['lots']*100==q['amountYuan']
prints=dict(confirmed=q['code'],quoteUTC=iso(q['quoteAt']),receiptUTC=iso(q['knownAt']),receiptDelayMs=q['knownAt']-q['quoteAt'],unconfirmed=['600000','600182'],lotToShareAmountMatched=True,predecisionKnown=False)
views=load('counts-browser')
for unit,count in [(views['views'],5573),(views['afterRecovery']['views'],5581)]:
 assert {v['width']for v in unit}=={1440,390}
 for v in unit:
  assert len(v['entries'])==12
  buf=' '.join(v['entries'])
  assert f'名册内取得行情记录{count}' in buf and f'原时点在 15 秒内 0'in buf and f'缺记录 {5581-count}' in buf
  assert '主池已评分 待核验' in buf
  if count==5581:assert f'停复牌披露涉及 {len(ann["runtimeReadback"]["codes"])}' in buf
iv=load('intraday-browser');sv=load('strategy-browser')
assert iv['scope']=='synthetic isolated session; local loopback only' and iv['gatewayAcceptedAt']is None
assert [v['width']for v in sv]==[1366,390,320] and all(v['totalCandidateSignals']==89 and v['allUnassessed']and not v['actualFills']for v in sv)
rr=load('roster-recovery')
assert rr['sourcesReplayed'] and rr['sourcePages']==22 and rr['originalCount']==rr['restoredCount']==5581
assert rr['afterCorruptPage']==rr['afterMembershipMutation']==rr['olderManifestWithChangedMember']==rr['invalidMemberDigest']['degraded']==rr['missingPageAndReceipt']['afterFix']=='unknown'
ui=dict(scope='archived readbacks only',countsWidths=[1440,390],receivedBefore=5573,receivedAfter=5581,within15Seconds=0,gatewaysAcceptedAt=iv['gatewayAcceptedAt'],intradaySource='synthetic',strategyWidths=[1366,390,320],strategyCandidateRecordsPerView=89,unassessed=True,oldRosterRecovery=dict(pages=rr['sourcePages'],damaged='unknown',restored=rr['restoredCount']))
print(json.dumps(dict(hashes=hashes,screen=screen,native=native,opening=prints,archivedUI=ui,
 scope='Digest equality joins the 5573 source counts and roster coverage. Neither 552 prescreened identities, 12/02 per-stock evaluations nor contemporary trading outcomes can be reconstructed. No messages sent.'),indent=2))
