'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createDecisionCenterBackground}=require('../src/server/decision-center-background');
const {projectSourceCadenceHealth}=require('../src/core/system-readiness');
const base=Date.parse('2026-11-25T10:00:00+08:00');
function financialEvidence(code,receivedAt){
 const {parseFinancials}=require('../src/core/public-stock-financials');
 const row=(date,roe)=>({SECURITY_CODE:code,SECUCODE:code+'.SH',CURRENCY:'CNY',REPORT_DATE:date,NOTICE_DATE:date==='2025-09-30'?'2025-10-30':'2026-10-30',UPDATE_DATE:'2026-10-30',ROEJQ:roe,ZCFZL:40,PARENTNETPROFITTZ:20,TOTALOPERATEREVETZ:10});
 const rows=[row('2025-09-30',10),row('2026-09-30',12)],raw=data=>JSON.stringify({success:true,result:{data}});
 const period=parseFinancials(raw(rows),{symbol:code,kind:'period',receivedAt:receivedAt-1000});
 const quarter=parseFinancials(raw([rows[1]]),{symbol:code,kind:'quarter',receivedAt,period});
 return {symbol:code,source:'eastmoney-financials',datasets:{period,quarter}};
}
test('original archive reuse, missing and pending receipts reach the original scheduler without duplicate network work',async()=>{
 let now=base,phase='pending',reads=0;const calls=[];
 const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>['600000','600001','600002'],
  readExistingFinancials:(codes,{now:at})=>{
   reads++;const validationByCode={},byCode={},missingByCode={};
   for(const code of codes){
    validationByCode[code]={status:phase==='pending'?'pending':'ready',asOf:at-10,completedAt:at-5,expiresAt:at+1000};
    if(code==='600000'&&phase==='ready')byCode[code]=financialEvidence(code,at-1000);
    if(code==='600001')missingByCode[code]='尚无已封存的原始财报回执';
    if(code==='600002')missingByCode[code]='原财报档案完整性或来源回执校验未通过';
   }
   return {validationByCode,byCode,missingByCode};
  },collectHistory:async()=>assert.fail('no history'),collectFinancials:async v=>{calls.push(v.code);return {ok:false};}});
 await worker.tick();assert.equal(calls.length,0);assert.equal(worker.status().lastAttempt,null);
 assert.equal(worker.status().supplyReview.pending,3);
 now+=60000;phase='ready';await worker.tick();
 assert.deepEqual(calls,['600001']);const r=worker.status().supplyReview;
 assert.equal(r.reused,1);assert.equal(r.blocked,1);assert.equal(r.needsCollection,1);
 assert.equal(r.latestOriginalReceiptAt,now-1000);assert.equal(worker.status().lastSuccessAt,null);
 now+=60000;await worker.tick();assert.deepEqual(calls,['600001']);assert.equal(reads,3);
});
test('original valid but expired financial receipt requests normal collection and does not consume network budget on corrupt cache',async()=>{
 let now=base,kind='expired',calls=0;
 const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>['600000'],
  readExistingFinancials:()=>({validationByCode:{'600000':{status:kind==='expired'?'ready':'error',asOf:now,completedAt:now,expiresAt:now+1000}},
   byCode:{'600000':financialEvidence('600000',now-7*3600000)},missingByCode:{}}),
  collectHistory:async()=>assert.fail('no history'),collectFinancials:async()=>{calls++;return {ok:false};}});
 kind='error';await worker.tick();assert.equal(calls,0);
 now+=60000;kind='expired';await worker.tick();assert.equal(calls,1);
});
test('a full original history page retains its cursor until all new pending securities can fit',async()=>{
 let now=Date.parse('2026-11-25T16:00:00+08:00');const cursors=[],codes=Array.from({length:122},(_,i)=>String(600000+i));
 const worker=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:false,minute:960,day:'20261125'}),candidates:()=>[],
  historyCandidates:async({cursor})=>{cursors.push(cursor);return {ok:true,codes,coverage:{nextCursor:122}};},
  collectHistory:async({code,day,now})=>({ok:true,result:{ok:true,status:'admitted',code,day,capturedAt:now,admittedGroups:1,fingerprint:'a'.repeat(64)}}),collectFinancials:async()=>assert.fail('no financial')});
 await worker.tick();now+=5*60000;await worker.tick();
 assert.deepEqual(cursors,[0,0]);now+=5*60000;await worker.tick();assert.deepEqual(cursors,[0,0,0]);
 now+=5*60000;await worker.tick();assert.deepEqual(cursors,[0,0,0,122]);
});
test('cadence health exposes only bounded original keys and times, never payloads or authenticity',()=>{
 const healthy={status:'callback-fulfilled',session:'20261125:session',minIntervalMs:60000,dispatchedAt:base-1000,finishedAt:base-500,privatePayload:'secret'};
 const x=projectSourceCadenceHealth({'limit-up-clock':healthy,'industry-flow':{...healthy,finishedAt:base+1},unknown:healthy},base);
 assert.equal(x.rows.length,5);assert.equal(x.rows[0].status,'callback-fulfilled');
 assert.equal(x.rows[0].nextRetryAt,base+59000);assert.equal(x.rows[0].evidenceVerified,false);
 assert.equal(x.rows.find(r=>r.key==='industry-flow').status,'unverified');
 assert.equal(x.rows.some(r=>r.key==='unknown'),false);assert.equal(JSON.stringify(x).includes('secret'),false);
});
