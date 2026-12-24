'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {frozenPickStrategyEvaluation}=require('../src/core/strategy-health-monitor');
const {projectObservationExecution}=require('../src/core/observation-execution-projection');
const day='2026-11-25',asOf=Date.parse(day+'T18:00:00+08:00');
const hash=tag=>require('node:crypto').createHash('sha256').update(tag).digest('hex');
function manualOutcome(){
 const net={netReturnPct:10,netPnlCny:100,costBasisCny:1000,feesCny:2},identity={planRecordId:hash('plan'),reconciliationId:hash('reconciliation'),sourceFingerprint:hash('manual-source')};
 return {settledReturn:{basis:'manual-reconciled-round-trip',status:'reconciled-manual-outcome',executionCertified:false,brokerVerified:false,...identity,...net},
  manualSettlement:{basis:'reconciled-user-manual-round-trip',paperLedgerReturn:false,brokerVerified:false,...identity,...net}};
}
function executionFor(target,{manual=false,paper=false}={}){
 const result=paper?paperOutcome(target.code,target.decisionId):{observationExecution:{symbol:target.code,decisionId:target.decisionId,
  researchOnly:true,canTrade:false,canNotify:false,accountMutated:false,brokerVerified:false}};
 if(manual){
  const value=manualOutcome();result.settledReturn=value.settledReturn;
  result.observationExecution.manualSettlement=value.manualSettlement;
  result.observationExecution.manualFills=[
   {id:hash('manual-buy'),planRecordId:value.manualSettlement.planRecordId,side:'buy',quantity:100,price:9.99,feeCny:1,executedAt:1000,recordedAt:1100,source:'user-entered-manual-journal',brokerVerified:false},
   {id:hash('manual-sell'),planRecordId:value.manualSettlement.planRecordId,side:'sell',quantity:100,price:11.01,feeCny:1,executedAt:2000,recordedAt:2100,source:'user-entered-manual-journal',brokerVerified:false}
  ];
 }
 return result;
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
 const both=row('600000');both.execution=executionFor(both,{manual:true,paper:true});
 const paperOnly=row('600001');paperOnly.execution=executionFor(paperOnly,{paper:true});
 const mixed=summary([both,paperOnly,row('600002')]);
 assert.equal(mixed.manualSettled,1);assert.equal(mixed.manualReconciled,1);assert.equal(mixed.paperSettled,2);
 assert.equal(mixed.executionUnknown,2);assert.equal(mixed.brokerArrived,null);
 assert.equal(mixed.manualReconciled+mixed.manualNonexecution+mixed.executionUnknown,mixed.selected);
});
test('C37 forged broker flags or unbound paper returns cannot become settlement or arrival evidence',()=>{
 const original=row('600000');original.execution={...executionFor(original,{manual:true,paper:true}),brokerArrived:0};
 const valid=summary([original]);assert.equal(valid.paperSettled,1);assert.equal(valid.brokerArrived,null);
 for(const mutate of [
  x=>{x.execution.paperReturn.brokerVerified=true;},
  x=>{x.execution.observationExecution.paperSettlement.decisionId=hash('wrong-decision');},
  x=>{x.execution.observationExecution.paperSettlement.netPnlCny=101;},
  x=>{x.execution.observationExecution.paperFill.source='estimated-price';},
  x=>{x.execution.paperReturn.reportHash=hash('wrong-report');}
 ]){
  const changed=structuredClone(original);mutate(changed);const result=summary([changed]);
  assert.equal(result.paperSettled,0);assert.equal(result.brokerArrived,null);assert.equal(result.manualReconciled,1);
 }
 const forgedParent=structuredClone(original);forgedParent.execution.observationExecution.brokerVerified=true;
 const parentRejected=summary([forgedParent]);assert.equal(parentRejected.paperSettled,0);assert.equal(parentRejected.manualReconciled,0);assert.equal(parentRejected.executionUnknown,1);
 const forgedManual=structuredClone(original);forgedManual.execution.settledReturn.brokerVerified=true;
 const rejected=summary([forgedManual]);assert.equal(rejected.manualReconciled,0);assert.equal(rejected.executionUnknown,1);assert.equal(rejected.paperSettled,1);
});
test('C37 manual reconciliation consumes only the original same-decision validated projection',()=>{
 const original=row('600000');original.execution=executionFor(original,{manual:true});
 const valid=summary([original]);assert.equal(valid.manualReconciled,1);assert.equal(valid.manualSettled,1);assert.equal(valid.executionUnknown,0);
 const produced=row('600003'),source=manualOutcome(),at=Date.parse(day+'T09:30:00+08:00');
 const buyId=hash('original-manual-buy'),sellId=hash('original-manual-sell');
 const plan={id:source.settledReturn.planRecordId,symbol:produced.code,frozenAt:at+1,participationPlan:{signalId:produced.decisionId},
  fills:[{id:buyId,side:'buy',quantity:100,priceUnits:99900,feeCents:100,executedAt:at+1000},
   {id:sellId,side:'sell',quantity:100,priceUnits:110100,feeCents:100,executedAt:at+2000}],
  fillMeta:{[buyId]:{recordedAt:at+1100},[sellId]:{recordedAt:at+2100}},
  totals:{quantity:0,buyCents:100000,netPnlCents:10000},reconciliationCurrent:true,
  reconciliation:{id:source.settledReturn.reconciliationId,matched:true}};
 const projected=projectObservationExecution({pick:{code:produced.code,decisionId:produced.decisionId,at,price:10,quoteAt:at-1000,
  receivedAt:at-500,source:'tencent',freezeHash:produced.freezeHash,priceBasis:'unadjusted'},day,asOf,manualPlans:[plan],settledReturn:source.settledReturn});
 assert.ok(projected.manualSettlement);produced.execution={settledReturn:source.settledReturn,observationExecution:projected};
 const consumed=summary([produced]);assert.equal(consumed.manualReconciled,1);assert.equal(consumed.executionUnknown,0);
 for(const mutate of [
  x=>{delete x.execution.observationExecution.manualSettlement;},
  x=>{x.execution.observationExecution.decisionId=hash('wrong-manual-decision');},
  x=>{x.execution.observationExecution.symbol='600001';},
  x=>{x.execution.observationExecution.manualSettlement.planRecordId=hash('wrong-plan');},
  x=>{x.execution.observationExecution.manualSettlement.netPnlCny=101;},
  x=>{x.execution.observationExecution.manualSettlement.netReturnPct=11;},
  x=>{x.execution.settledReturn.netPnlCny=101;},
  x=>{x.execution.observationExecution.manualSettlement.paperLedgerReturn=true;},
  x=>{x.execution.observationExecution.manualFills[0].planRecordId=hash('other-plan');}
 ]){
  const changed=structuredClone(original);mutate(changed);const result=summary([changed]);
  assert.equal(result.selected,1);assert.equal(result.manualReconciled,0);assert.equal(result.manualSettled,0);assert.equal(result.executionUnknown,1);
 }
});

test('C37 manual nonexecution summary reuses the original identity-checked receipt rule',()=>{
 const {executionEvidence}=require('../src/core/pick-execution-evidence');
 const produced=row('600003'),at=Date.parse(day+'T09:30:00+08:00');produced.at=at;
 const plan={id:hash('original-nonexecution-plan'),symbol:produced.code,frozenAt:at+1,
  participationPlan:{signalId:produced.decisionId},fills:[],notExecuted:{recordedAt:at+1000,reason:'未达到原冻结条件'}};
 produced.execution=executionEvidence({code:produced.code,decisionId:produced.decisionId,at,price:10,quoteAt:at-1000,
  receivedAt:at-500,source:'tencent',freezeHash:produced.freezeHash,priceBasis:'unadjusted'},day,{confirmed:{plans:[plan]}},asOf);
 assert.equal(produced.execution.settledReturn.status,'not-executed');assert.deepEqual(produced.execution.observationExecution.manualFills,[]);
 const valid=summary([produced]);assert.equal(valid.manualNonexecution,1);assert.equal(valid.executionUnknown,0);
 const {buildReviewCaseIndex}=require('../src/core/pick-review-diagnostics');
 const indexed=buildReviewCaseIndex({day,rows:[produced],asOf});
 assert.ok(indexed.cases.some(c=>c.kind==='manual-nonexecution'&&c.status==='recorded-not-executed'&&c.usableForResearch===true));
 for(const mutate of [
  x=>{delete x.execution.observationExecution;},
  x=>{x.execution.observationExecution.version=2;},
  x=>{x.execution.observationExecution.decisionId=hash('wrong-parent-decision');},
  x=>{x.execution.observationExecution.canTrade=true;},
  x=>{x.execution.observationExecution.manualFills=null;},
  x=>{x.execution.observationExecution.manualFills.push({id:hash('fabricated-fill')});},
  x=>{x.execution.confirmed.push({side:'buy',quantity:100});},
  x=>{x.execution.settledReturn.basis='fabricated-nonexecution';},
  x=>{x.execution.settledReturn.reason='fabricated-nonexecution';},
  x=>{x.execution.settledReturn.recordedAt=asOf+1;},
  x=>{x.execution.settledReturn.brokerVerified=true;},
  x=>{x.at=null;}
 ]){
  const changed=structuredClone(produced);mutate(changed);const result=summary([changed]);
  assert.equal(result.selected,1);assert.equal(result.manualNonexecution,0);assert.equal(result.executionUnknown,1);
 }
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
