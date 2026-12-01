'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createDecisionFinancialCache}=require('../src/server/decision-financial-cache');
const {createDecisionCenterBackground}=require('../src/server/decision-center-background');
const base=Date.parse('2026-11-25T10:00:00+08:00');
test('background joins the original cache worker at a 60-second tick rather than perpetually missing a 30-second cache',async t=>{
 let now=base,reads=0,collections=0;
 const cache=createDecisionFinancialCache({clock:()=>now,readAsync:async(codes,{now:at})=>{
  reads++;const missingByCode=Object.fromEntries(codes.map(code=>[code,'尚无已封存的原始财报回执']));
  now=at+10;return {byCode:{},missingByCode};
 }});t.after(()=>cache.close());
 const bg=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>['600000','600001'],
  readExistingFinancials:(codes,opts)=>cache.readReady(codes,opts),
  collectHistory:async()=>assert.fail('no history'),collectFinancials:async()=>{collections++;return {ok:false};}});
 await bg.tick();assert.equal(collections,1);assert.equal(reads,1);
 assert.equal(bg.status().supplyReview.needsCollection,2);
 now+=60000;await bg.tick();assert.equal(collections,2);assert.equal(reads,2);
});
test('the original financial lookup rotates bounded batches instead of starving later candidates',async()=>{
 let now=base;const reads=[],codes=Array.from({length:24},(_,i)=>String(600000+i));
 const bg=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,
  session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>codes,
  readExistingFinancials:async input=>{reads.push(input);return {validationByCode:Object.fromEntries(input.map(code=>[code,{status:'pending'}]))};},
  collectHistory:async()=>assert.fail('no history'),collectFinancials:async()=>assert.fail('pending is not a collection gap')});
 for(let i=0;i<3;i++){await bg.tick();now+=60000;}
 assert.ok(reads.every(x=>x.length===10));assert.equal(new Set(reads.flat()).size,24);
});
test('a revoke and restore during async archive lookup cannot dispatch the previous authority epoch',async()=>{
 let now=base,authority=0,resolve,entered=false,calls=0;
 const bg=createDecisionCenterBackground({clock:()=>now,enabled:()=>true,isPrimary:()=>true,getAuthorityVersion:()=>authority,
  session:()=>({openDay:true,trading:true,minute:600,day:'20261125'}),candidates:()=>['600000'],
  readExistingFinancials:async()=>{entered=true;return new Promise(r=>resolve=r);},
  collectHistory:async()=>assert.fail('no history'),collectFinancials:async()=>{calls++;return {ok:false};}});
 const first=bg.tick();while(!entered)await Promise.resolve();
 authority+=2;resolve({validationByCode:{'600000':{status:'ready',asOf:now,completedAt:now,expiresAt:now+1000}},
  byCode:{},missingByCode:{'600000':'尚无已封存的原始财报回执'}});
 await first;assert.equal(calls,0);assert.equal(bg.status().lastAttempt,null);assert.equal(bg.status().supplyReview,null);
});
