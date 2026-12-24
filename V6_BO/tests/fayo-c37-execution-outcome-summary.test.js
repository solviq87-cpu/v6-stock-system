'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {frozenPickStrategyEvaluation}=require('../src/core/strategy-health-monitor');
const day='2026-11-25',asOf=Date.parse(day+'T18:00:00+08:00');
const hash=tag=>require('node:crypto').createHash('sha256').update(tag).digest('hex');
function manualOutcome(){
 return {status:'reconciled-manual-outcome',brokerVerified:false,planRecordId:hash('plan'),reconciliationId:hash('reconciliation'),sourceFingerprint:hash('manual-source')};
}
function paperOutcome(code,decisionId){
 const reportHash=hash('paper-report'),net={netReturnPct:10,netPnlCny:100,costBasisCny:1000,feesCny:2};
 return {paperReturn:{basis:'original-paper-ledger',status:'reconciled-paper-outcome',...net,reportHash,brokerVerified:false},
  observationExecution:{symbol:code,decisionId,researchOnly:true,canTrade:false,canNotify:false,accountMutated:false,brokerVerified:false,
   paperLedgerNetReturnPct:10,paperFill:{source:'original-paper-ledger',eventId:'paper-entry',planId:'paper-plan',executionAt:1000,price:10,quantity:100,reportHash},
   paperSettlement:{basis:'original-paper-ledger-round-trip',symbol:code,decisionId,account:'pool',researchOnly:true,brokerVerified:false,
    entryEventId:'paper-entry',planId:'paper-plan',entryAt:1000,entryPrice:10,quantity:100,exitAt:2000,ledgerReadAt:2500,recordedAt:3000,
    reportHash,sourceFingerprint:hash('paper-source'),ledgerFingerprint:hash('paper-ledger'),...net}}};
}
function row(code,execution=null){
 return {role:'selected',code,freezeHash:hash('freeze-'+code),decisionId:hash('decision-'+code),ruleFingerprint:'b'.repeat(64),rule:'original',
  source:'tencent',priceBasis:'unadjusted',strategies:[{id:'volume'}],windows:[{days:1,status:'unknown'}],execution};
}
function summary(rows){
 return frozenPickStrategyEvaluation([{day,status:'selected',rows}],{asOf,expectedDays:[day]}).summary;
}
test('C37 execution summary keeps manual, paper, unknown and unavailable broker arrivals distinct',()=>{
 const none=summary([row('600000'),row('600001'),row('600002')]);
 assert.equal(none.selected,3);assert.equal(none.manualSettled,0);assert.equal(none.manualReconciled,0);
 assert.equal(none.manualNonexecution,0);assert.equal(none.paperSettled,0);assert.equal(none.executionUnknown,3);assert.equal(none.brokerArrived,null);
 const both=row('600000');both.execution={settledReturn:manualOutcome(),...paperOutcome(both.code,both.decisionId)};
 const paperOnly=row('600001');paperOnly.execution=paperOutcome(paperOnly.code,paperOnly.decisionId);
 const mixed=summary([both,paperOnly,row('600002')]);
 assert.equal(mixed.manualSettled,1);assert.equal(mixed.manualReconciled,1);assert.equal(mixed.paperSettled,2);
 assert.equal(mixed.executionUnknown,2);assert.equal(mixed.brokerArrived,null);
 assert.equal(mixed.manualReconciled+mixed.manualNonexecution+mixed.executionUnknown,mixed.selected);
});
test('C37 forged broker flags or unbound paper returns cannot become settlement or arrival evidence',()=>{
 const original=row('600000');original.execution={settledReturn:manualOutcome(),...paperOutcome(original.code,original.decisionId),brokerArrived:0};
 const valid=summary([original]);assert.equal(valid.paperSettled,1);assert.equal(valid.brokerArrived,null);
 for(const mutate of [
  x=>{x.execution.paperReturn.brokerVerified=true;},
  x=>{x.execution.observationExecution.brokerVerified=true;},
  x=>{x.execution.observationExecution.paperSettlement.decisionId=hash('wrong-decision');},
  x=>{x.execution.observationExecution.paperSettlement.netPnlCny=101;},
  x=>{x.execution.observationExecution.paperFill.source='estimated-price';},
  x=>{x.execution.paperReturn.reportHash=hash('wrong-report');}
 ]){
  const changed=structuredClone(original);mutate(changed);const result=summary([changed]);
  assert.equal(result.paperSettled,0);assert.equal(result.brokerArrived,null);assert.equal(result.manualReconciled,1);
 }
 const forgedManual=structuredClone(original);forgedManual.execution.settledReturn.brokerVerified=true;
 const rejected=summary([forgedManual]);assert.equal(rejected.manualReconciled,0);assert.equal(rejected.executionUnknown,1);assert.equal(rejected.paperSettled,1);
});
test('C37 revision readout uses only that revision saved windows and never borrows the first version',async()=>{
 const {revisionOutcomeReadout}=await import('../public/nova/daily-pick-review.mjs');
 const first=hash('first-revision'),revision=hash('later-revision');
 const original={code:'600000',role:'selected',freezeHash:first,versions:[first,revision],price:10,priceBasis:'unadjusted',
  windows:[{days:1,status:'observed',changePct:10}],reviewPaths:[]};
 const targets={1:'2026-11-26',3:'2026-11-30',5:'2026-12-02',10:'2026-12-09',20:'2026-12-23'};
 const result={status:'observed',day,code:'600000',role:'selected',revision,price:11,priceBasis:'unadjusted',outcomeStatus:'available',
  windows:Object.entries(targets).map(([days,target])=>({days:Number(days),target,status:'observed',changePct:-5,rawChangePct:-5,rawChangePctBasis:'unadjusted',archiveHash:hash('archive-'+days),
   ohlc:{open:11,high:11.2,low:10.3,close:10.45}}))};
 const readout=revisionOutcomeReadout(result,day,original,revision);
 assert.equal(readout.status,'available');assert.equal(readout.lines.length,5);assert.match(readout.lines[0],/收 10\.45/);assert.match(readout.lines[0],/-5\.00%/);
 for(const outcomeStatus of ['missing','unknown','conflict']){
  const absent=revisionOutcomeReadout({...result,outcomeStatus,windows:null},day,original,revision);
  assert.equal(absent.status,outcomeStatus);assert.equal(absent.lines.length,1);assert.match(absent.lines[0],/不借用首次版本结果/);
 }
 assert.equal(revisionOutcomeReadout({...result,revision:first},day,original,revision),null);
 assert.equal(revisionOutcomeReadout({...result,windows:[...result.windows,result.windows[0]]},day,original,revision),null);
 const altered=structuredClone(result);altered.windows[0].changePct=5;
 assert.match(revisionOutcomeReadout(altered,day,original,revision).lines[0],/原价变动待核对/);
 const alteredRaw=structuredClone(result);alteredRaw.windows[0].rawChangePct=5;
 assert.match(revisionOutcomeReadout(alteredRaw,day,original,revision).lines[0],/原价变动待核对/);
});

test('C37 browser execution summary fails closed and never renders absent broker arrival as zero',async()=>{
 const {executionOutcomeSummaryText}=await import('../public/nova/daily-pick-review.mjs');
 const value={selected:3,manualSettled:1,manualReconciled:1,manualNonexecution:0,paperSettled:2,executionUnknown:2,brokerArrived:null};
 const text=executionOutcomeSummaryText(value);
 assert.match(text,/人工对账 1 条/);assert.match(text,/模拟账本已结算 2 条/);assert.match(text,/人工执行未知 2 条/);
 assert.match(text,/券商实际到账未知/);assert.match(text,/可重叠，不相加/);
 for(const patch of [{brokerArrived:0},{paperSettled:4},{manualReconciled:0},{executionUnknown:-1}])
  assert.equal(executionOutcomeSummaryText({...value,...patch}),null);
});

test('C37 decision ledger readout preserves the latest freeze denominator and rejects false closure',async()=>{
 const {decisionLedgerReadout}=await import('../public/nova/daily-pick-review.mjs');
 const entries=[
  {code:'600000',status:'selected',qualified:true,decisionId:hash('selected'),identityStatus:'stable',reason:'原入选'},
  {code:'600001',status:'rejected',qualified:true,decisionId:hash('rejected'),identityStatus:'stable',exclusionKind:'held-position',reason:'已持有'},
  {code:'600002',status:'pending',qualified:false,decisionId:null,identityStatus:'insufficient-evidence',exclusionKind:'quote-gate',reason:'报价待核'}
 ];
 const ledger={kind:'fayo-complete-decision-ledger-v1',status:'ready',denominator:3,selected:1,rejected:1,pending:1,qualified:2,blockedBeforeRanking:1,
  entryStatusCounts:{selected:1,rejected:1,pending:1},controlSampleCount:1,identityCoverage:{identified:2,pendingWithoutIdentity:1}};
 const data={lastFreezeHash:hash('last-freeze'),decisionLedger:ledger,decisionEntries:entries};
 const readout=decisionLedgerReadout(data);
 assert.equal(readout.status,'ready');assert.equal(readout.entries.length,3);assert.match(readout.summary,/已审 3/);assert.match(readout.summary,/入选 1/);
 assert.match(readout.summary,/决策时待评估 1/);assert.match(readout.summary,/入选后的待回验另列/);
 assert.equal(decisionLedgerReadout({...data,decisionLedger:{status:'missing'},decisionEntries:null}).status,'missing');
 for(const change of [
  x=>{x.decisionLedger.denominator=4;},
  x=>{x.decisionEntries[2].decisionId=hash('fabricated-pending');},
  x=>{x.decisionEntries[1].code=x.decisionEntries[0].code;},
  x=>{x.decisionLedger.entryStatusCounts.pending=0;},
  x=>{x.decisionLedger.identityCoverage.identified=1;}
 ]){
  const altered=structuredClone(data);change(altered);const result=decisionLedgerReadout(altered);
  assert.equal(result.status,'conflict');assert.equal(result.entries.length,0);assert.match(result.summary,/未知/);
 }
});
