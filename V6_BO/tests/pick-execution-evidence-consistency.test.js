'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {executionEvidence}=require('../src/core/pick-execution-evidence');
const day='2026-11-25',at=Date.parse(day+'T10:00:00+08:00'),now=at+2000,h='a'.repeat(64);
const pick={code:'600000',decisionId:h,at,price:10,quoteAt:at-100,receivedAt:at,source:'tencent',freezeHash:h};
const row=()=>({code:pick.code,decisionId:pick.decisionId,intendedDate:day,planId:'p',state:'executed',
 entry:{source:'original-paper-ledger',eventId:'e',tradeDate:day,executionAt:at+1000,price:10.25,quantity:100}});
const read=(items,reportHash=h)=>executionEvidence(pick,day,{paper:{reportHash,checklist:{items}}},now);
function rejected(items,reportHash=h){
 const result=read(items,reportHash);
 assert.equal(result.observationExecution.paperFill,null);
 assert.equal(result.paper,null);
 assert.equal(result.paperReturn.status,'unknown');
 assert.equal(result.paperReturn.netReturnPct,null);
 assert.equal(result.observationExecution.canTrade,false);
 assert.equal(result.observationExecution.accountMutated,false);
}
test('original paper entry compatibility and detailed projections agree on the same verified fill',()=>{
 const input=row(),before=JSON.stringify(input),result=read([input]),fill=result.observationExecution.paperFill;
 assert.ok(fill);assert.deepEqual(result.paper,{price:fill.price,quantity:fill.quantity,at:fill.executionAt,reportHash:fill.reportHash,source:fill.source});
 assert.equal(result.paperReturn.status,'entry-only');assert.equal(result.paperReturn.netReturnPct,null);
 assert.equal(result.observationExecution.paperLedgerNetReturnPct,null);assert.equal(result.observationExecution.canTrade,false);
 assert.equal(result.observationExecution.accountMutated,false);assert.equal(result.brokerVerified,false);
 assert.equal(JSON.stringify(input),before);assert.deepEqual(read([input]),result);
});
test('missing blank or non-string original event identity cannot certify an entry in either view',()=>{
 for(const eventId of [undefined,null,'','  ',123]){const r=row();r.entry.eventId=eventId;rejected([r]);}
});
test('malformed or oversized original event identities remain unknown in both views',()=>{
 for(const eventId of ['bad\u0000event','x'.repeat(121)]){const r=row();r.entry.eventId=eventId;rejected([r]);}
});
test('missing or invalid original plan identity cannot certify a paper entry in either view',()=>{
 for(const planId of [undefined,null,'','  ',123,'p\nq','x'.repeat(161)]){const r=row();r.planId=planId;rejected([r]);}
});
test('duplicate matching checklist rows cannot create a fill from their first entry',()=>{
 rejected([row(),row()]);rejected([row(),{...row(),state:'unknown'}]);
});
test('wrong receipt hash or an unknown original checklist state does not qualify',()=>{
 rejected([row()],'bad');rejected([{...row(),state:'unknown'}]);
});
test('invalid time price quantity and source remain blocked by the original projection',()=>{
 for(const patch of [{price:0},{quantity:0},{quantity:100.5},{executionAt:now+1},{executionAt:String(at+1000)},{tradeDate:'2026-11-26'},{source:'estimated-price'}]){
  const r=row();Object.assign(r.entry,patch);rejected([r]);
 }
});
