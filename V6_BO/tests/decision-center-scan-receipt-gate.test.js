'use strict';
// Offline, production-shaped candidateScanReceipt injection. No network, no
// real trading, no notification, no 0600/flock environment gates: the freeze
// predicate is read directly instead of writing the private research journal.
const test=require('node:test'),assert=require('node:assert/strict');
const {buildDecisionCenter,scanReceiptEvidenceGate}=require('../src/core/decision-center');
const {completedEmptyScan}=require('../src/core/daily-pick-review');
const {scanCoverage,reconcileScanCoverage,buildScanEvidence}=require('../src/core/candidate-scan-coverage');
const day='2026-11-25',now=Date.parse(day+'T10:00:00+08:00'),version='a'.repeat(64);

function state(){
 return {trading:true,marketClock:{day,trading:true},closeSession:null,pool:[],poolDay:day,
  decisionAccountEvidence:{source:'PAPER.pool / PAPER_CFG.pool',sourceAt:now-500,kind:'server-account-snapshot'},
  marketDistribution:{kind:'market-distribution-intraday',source:'打板客盘中涨跌分布',scope:'沪深京 A 股（含 ST）',
   day,quoteAt:now-30000,knownAt:now-20000,adv:3000,dec:1000,flat:100,observed:4100,total:4100,upLimit:70,downLimit:10},
  dabanke:{day,knownAt:now-20000,ecology:[{label:'当日封板',success:70,total:90}]},
  paper:{pool:{enabled:true,equity:100000,cash:100000,positions:[],executionPolicy:{maxPositions:5,allocationPct:19.6}}},
  dashboard:{snapshotVersion:version},stocksVersion:version};
}
// The same funnel the real scanner produces: two received rows, none
// prescreened, a reconciled scanEvidence with a published count of zero.
function receipt(){
 const universe=[{code:'600000',price:10,amount:1000000,volume:100000},
  {code:'600001',price:11,amount:2000000,volume:200000}];
 const stages=new Map([['600000','not-prescreened'],['600001','not-prescreened']]);
 const coverage=scanCoverage({universe,prescreened:[],scored:[]},stages);
 reconcileScanCoverage(coverage,stages,{published:[]});
 return {day,snapshotVersion:version,receivedAt:now-1000,finishedAt:now-500,
  observed:2,eligible:0,prescreened:0,scored:0,currentHistory:0,evidenceMissing:0,published:0,
  coverage,scanEvidence:buildScanEvidence({coverage,prescreened:0,published:0,day})};
}
function cleanInput(){
 const s=state();s.candidateScanReceipt=receipt();return s;
}
const frozenZero=(board,label)=>assert.equal(
 completedEmptyScan(board.scan,day,now,board.scan.outcome,board.stocksVersion),false,label);

test('a clean production-shaped receipt keeps the existing finished / screened-empty chain',async()=>{
 const input=cleanInput(),before=JSON.stringify(input);
 const board=await buildDecisionCenter(input,{now});
 assert.equal(board.scan.status,'finished');assert.equal(board.scan.outcome,'screened-empty');
 assert.equal(board.scan.receipt,input.candidateScanReceipt);
 assert.equal(board.stocksVersion,version);
 assert.equal(scanReceiptEvidenceGate(input.candidateScanReceipt,{day,stocksVersion:input.stocksVersion}),true);
 assert.equal(completedEmptyScan(board.scan,day,now,board.scan.outcome,board.stocksVersion),true);
 assert.equal(JSON.stringify(input),before);
});

test('adverse provenance, failed envelopes, missing funnel and a different stocks version fail closed in both consumers',async()=>{
 const cases=[
  ['retracted receipt',s=>{s.candidateScanReceipt.retracted=true;}],
  ['withdrawn receipt',s=>{s.candidateScanReceipt.withdrawn=true;}],
  ['superseded receipt',s=>{s.candidateScanReceipt.superseded=true;}],
  ['expired-at receipt',s=>{s.candidateScanReceipt.expiredAt=now-600;}],
  ['simulated receipt',s=>{s.candidateScanReceipt.simulated=true;}],
  ['error envelope',s=>{s.candidateScanReceipt.error='x';}],
  ['ok false envelope',s=>{s.candidateScanReceipt.ok=false;}],
  ['pending envelope',s=>{s.candidateScanReceipt.pending=true;}],
  ['deleted scan funnel',s=>{delete s.candidateScanReceipt.scanEvidence;}],
  ['unvalidated scan funnel',s=>{s.candidateScanReceipt.scanEvidence.funnelReconciled=false;}],
  ['different stocksVersion',s=>{s.stocksVersion='b'.repeat(64);}],
  ['invalid stocksVersion',s=>{s.stocksVersion=null;}]
 ];
 for(const [label,alter] of cases){
  const input=cleanInput();alter(input);
  const board=await buildDecisionCenter(input,{now});
  assert.notEqual(board.scan.status,'finished',label);
  assert.equal(board.scan.status,'stale',label);
  assert.notEqual(board.scan.outcome,'screened-empty',label);
  assert.equal(board.scan.outcome,'incomplete',label);
  assert.equal(board.scan.receipt,input.candidateScanReceipt,label);
  assert.equal(scanReceiptEvidenceGate(input.candidateScanReceipt,{day,stocksVersion:input.stocksVersion}),false,label);
  frozenZero(board,label);
 }
});

test('legacy injected adapters without a declared stocksVersion retain the original dated path',async()=>{
 const input=cleanInput();
 delete input.stocksVersion;delete input.candidateScanReceipt.scanEvidence;
 const board=await buildDecisionCenter(input,{now});
 assert.equal(board.stocksVersion,undefined);
 assert.equal(board.scan.status,'finished');assert.equal(board.scan.outcome,'screened-empty');
 assert.equal(completedEmptyScan(board.scan,day,now,board.scan.outcome,board.stocksVersion),true);
});

test('the legacy dated path still rejects adverse, failed and malformed-funnel envelopes',async()=>{
 const cases=[
  ['legacy retracted',s=>{s.candidateScanReceipt.retracted=true;}],
  ['legacy error',s=>{s.candidateScanReceipt.error='x';}],
  ['legacy ok false',s=>{s.candidateScanReceipt.ok=false;}],
  ['legacy pending',s=>{s.candidateScanReceipt.pending=true;}],
  ['legacy malformed funnel',s=>{s.candidateScanReceipt.scanEvidence={schemaVersion:1,funnelReconciled:false};}],
  ['legacy funnel for another day',s=>{s.candidateScanReceipt.scanEvidence.day='2026-11-24';}]
 ];
 for(const [label,alter] of cases){
  const input=cleanInput();delete input.stocksVersion;alter(input);
  const board=await buildDecisionCenter(input,{now});
  assert.equal(board.scan.status,'stale',label);
  assert.notEqual(board.scan.outcome,'screened-empty',label);
  assert.equal(scanReceiptEvidenceGate(input.candidateScanReceipt,{day}),false,label);
  frozenZero(board,label);
 }
});

test('a production dashboard declaring an unavailable publication cannot reach the legacy dated path',async()=>{
 const input=cleanInput();delete input.stocksVersion;input.dashboard.snapshotVersion=null;
 // The gate's legacy branch is deliberately permissive about version binding;
 // the existing publicationCurrent contract is what closes this production shape.
 assert.equal(scanReceiptEvidenceGate(input.candidateScanReceipt,{day}),true);
 const board=await buildDecisionCenter(input,{now});
 assert.equal(board.scan.status,'stale');assert.notEqual(board.scan.outcome,'screened-empty');
 frozenZero(board,'null dashboard publication');
});
