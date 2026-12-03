'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {executionEvidence}=require('../src/core/pick-execution-evidence');
const {projectObservationExecution}=require('../src/core/observation-execution-projection');
const day='2026-11-16',at=Date.parse(day+'T10:00:00+08:00'),now=at+10000;
const pick=()=>({code:'600000',decisionId:'a'.repeat(64),freezeHash:'b'.repeat(64),at,price:10,quoteAt:at-100,receivedAt:at,source:'tencent',plan:{buyLow:9.9,buyHigh:10,target:11,stop:9,validThrough:at+14900}});
const item=()=>({code:'600000',decisionId:'a'.repeat(64),planId:'original-frozen-plan',intendedDate:day,state:'waiting-condition',reason:'原条件尚在等待',intent:{id:'original-condition',status:'pending',createdAt:at+100,updatedAt:at+200,expiresAt:at+100000},entry:null});
test('G07 existing private execution producer distinguishes first frozen price, target and queued intent from an actual submission or fill',()=>{
 const p=pick(),linked=item(),before=structuredClone({p,linked});
 const r=executionEvidence(p,day,{paper:{reportHash:'c'.repeat(64),checklist:{items:[linked]}}},now).observationExecution;
 assert.equal(r.discovery.price,10);assert.equal(r.discovery.quoteAt,at-100);assert.equal(r.researchTarget.target,11);
 assert.equal(r.intent.status,'pending');assert.equal(r.submission,null);assert.equal(r.paperFill,null);assert.equal(r.manualFills,null);assert.equal(r.paperLedgerNetReturnPct,null);
 assert.equal(r.nonexecution.unfillableCertified,false);assert.equal(r.nextDayReturnPct,null);assert.equal(r.observedMaxFavorableExcursionPct,null);
 assert.deepEqual({p,linked},before);assert.equal(r.canTrade,false);
 assert.deepEqual(executionEvidence(p,day,{paper:{reportHash:'c'.repeat(64),checklist:{items:[linked]}}},now+1).observationExecution,r,'an unchanged query cannot manufacture new receipt evidence');
});
test('G07 a uniquely linked original paper entry retains its own event identity and leaves unknown quote/fee/settled return null',()=>{
 const p=pick(),linked={...item(),state:'executed',entry:{eventId:'original-ledger-fill',source:'original-paper-ledger',price:10.1,quantity:100,executionAt:at+500,tradeDate:day}};
 const read=items=>executionEvidence(p,day,{paper:{reportHash:'c'.repeat(64),checklist:{items}}},now).observationExecution;
 const r=read([linked]);assert.equal(r.paperFill.eventId,'original-ledger-fill');assert.equal(r.paperFill.price,10.1);assert.equal(r.paperFill.feeCny,null);assert.equal(r.paperFill.quoteAt,null);assert.equal(r.paperLedgerNetReturnPct,null);
 assert.equal(read([linked,linked]).paperFill,null,'ambiguous plan/event matches cannot become an actual fill');
 assert.equal(read([{...linked,decisionId:'d'.repeat(64)}]).paperFill,null);
 assert.equal(read([{...linked,entry:{...linked.entry,executionAt:now+1}}]).paperFill,null);
});
test('G07 declared manual returns require the original current exact reconciliation and independent cent totals',()=>{
 const p=pick(),id='d'.repeat(64),reconciliationId='e'.repeat(64),plan={id,symbol:p.code,frozenAt:at+1,participationPlan:{signalId:p.decisionId},
  fills:[{id:'1'.repeat(64),side:'buy',quantity:100,priceUnits:100000,feeCents:500,executedAt:at+1000},{id:'2'.repeat(64),side:'sell',quantity:100,priceUnits:110000,feeCents:600,executedAt:at+2000}],
  fillMeta:{['1'.repeat(64)]:{recordedAt:at+1100},['2'.repeat(64)]:{recordedAt:at+2100}},totals:{quantity:0,buyCents:100500,netPnlCents:8900},reconciliationCurrent:true,reconciliation:{id:reconciliationId,matched:true}};
 const settled={status:'reconciled-manual-outcome',planRecordId:id,reconciliationId,sourceFingerprint:'f'.repeat(64),costBasisCny:1005,netPnlCny:89,netReturnPct:89/1005*100,feesCny:11};
 const read=(manual=plan,value=settled)=>projectObservationExecution({pick:p,day,asOf:now,manualPlans:[manual],settledReturn:value});
 const r=read();assert.equal(r.manualFills[0].feeCny,5);assert.equal(r.manualFills[1].recordedAt,at+2100);assert.equal(r.manualSettlement.netPnlCny,89);assert.equal(r.manualSettlement.paperLedgerReturn,false);assert.equal(r.paperLedgerNetReturnPct,null);
 for(const value of [{...settled,feesCny:10},{...settled,netPnlCny:90},{...settled,reconciliationId:'9'.repeat(64)}])assert.equal(read(plan,value).manualSettlement,null);
 assert.equal(read({...plan,reconciliationCurrent:false}).manualSettlement,null);
 assert.equal(read({...plan,fillMeta:{}}).manualFills,null);
});
