'use strict';
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const zlib=require('node:zlib');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../..');
const {runNativeDaily}=require(path.join(root,'V6_BO/src/core/native-strategy-daily-runner'));
const {workspaceView}=require(path.join(root,'V6_BO/src/core/research-workspace'));
const {FORWARD_PROTOCOL,FORWARD_PROTOCOL_HASH}=require(path.join(root,'V6_BO/src/core/forward-signal-observer'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const dataRoot=path.join(root,'docs/validation');
const prices=path.join(dataRoot,'fayo-strategy-comparison-20261128/history.json');
const history=JSON.parse(fs.readFileSync(prices));
const source=JSON.parse(fs.readFileSync(path.join(path.dirname(prices),'source-receipt.json')));
assert.equal(sha(Buffer.from(source.rawEvidence.data,'base64')),history.rawHash);
assert.deepEqual(source.stock.bars,history.stocks[0].bars);
const daily=runNativeDaily(history);
const matched=daily.replay.windows.unassigned.matchedAttribution;
assert.equal(Object.keys(matched.systems).length,4);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-rw-real-strategy-'));
try{
 const archiveDir=path.join(dataRoot,'fayo-intelligence-quality-20261130/live-intake');
 const receipt=JSON.parse(fs.readFileSync(path.join(archiveDir,'consumer-receipt.json')));
 const index=JSON.parse(fs.readFileSync(path.join(archiveDir,'ARCHIVE_INDEX.json')));
 for(const item of index.items.filter(i=>i.path.startsWith('archive/'))){
  const archiveBytes=fs.readFileSync(path.join(archiveDir,item.path));
  assert.equal(sha(archiveBytes),item.compressedSha256);
  const bytes=zlib.gunzipSync(archiveBytes);
  assert.equal(sha(bytes),item.sha256);assert.equal(bytes.length,item.originalBytes);
  fs.writeFileSync(path.join(temp,path.basename(item.path,'.gz')),bytes,{mode:0o600});
 }
 const view=workspaceView(temp,{asOf:receipt.asOf,runId:receipt.runId,symbol:receipt.symbol},{now:receipt.asOf});
 const score=view.scorecard;
 assert.equal(view.selectedRun.id,receipt.runId);assert.equal(view.selectedRun.bars.length,120);
 assert.equal(view.canTrade,false);assert.equal(view.canNotify,false);
 assert.equal(score.attemptTotal,16);assert.equal(score.evaluation.invalidProtocolAttempts,0);
 const byHorizon=[5,20,60].map(horizon=>{
  const groups=score.groups.filter(g=>g.horizon===horizon);
  const sum=key=>groups.reduce((n,g)=>n+g[key],0);
  return {horizon,attempts:sum('total'),passed:sum('passed'),rejected:sum('rejected'),unknown:sum('unknown'),
   pending:sum('pending'),missing:sum('missing'),blocked:sum('blocked'),modeled:sum('modeledCount'),
   groupedNetReturnPct:groups.map(g=>({system:g.system,mean:g.averageNetReturnPct}))};
 });
 assert.ok(byHorizon.every(h=>h.attempts===4&&h.modeled===0));
 console.log(JSON.stringify({
  executedAt:new Date().toISOString(),node:process.version,networkCalls:0,actualPerformanceVerified:false,
  nativeSourceReplay:{scope:'original-four-native-systems-on-the-same-archived-security-and-session',
   historySha256:sha(fs.readFileSync(prices)),rawResponseSha256:history.rawHash,provider:history.provider,
   symbol:history.stocks[0].symbol,asOf:history.asOf,firstObservedAt:source.provenance.firstObservedAt,
   bars:history.stocks[0].bars.length,candidateSecurityDates:matched.attempted,nativeDecisions:daily.signals.length,
   matchedFeasibleSecurityDates:matched.comparable,unknownDecision:matched.unknownDecision,
   feedIntegrityVerified:true,sourceIndependentlyCertified:false,systems:matched.systems},
  originalProspectiveProtocol:{runId:receipt.runId,freezeRecordedAt:view.selectedRun.evaluationProtocol.registeredAt,
   protocolFingerprint:view.selectedRun.evaluationProtocol.fingerprint,symbol:receipt.symbol,asOf:receipt.asOf,
   originalDecisionDay:receipt.tradeDate,systemCount:4,preregisteredAttempts:score.evaluation.preregisteredAttempts,
   allHorizonAttempts:score.attemptTotal,tradeRequestsIssuedByThisReplay:0,byHorizon,
   canTrade:view.canTrade,canNotify:view.canNotify},
  newGrossObservationProtocol:{specification:FORWARD_PROTOCOL,specificationSha256:FORWARD_PROTOCOL_HASH,
   newRealReceiptsEvaluated:0,reason:'No new timely frozen gross-price cohort supplied. Original November paper-study enrolment is retained under its own contract.'}
 },null,2));
}finally{fs.rmSync(temp,{recursive:true,force:true});}
