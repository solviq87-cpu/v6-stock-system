'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {assessDtlDataReceiptReadiness,executeDtlIncrementalRerun}
 =require('../src/core/dtl-data-receipt-readiness');
const asOf=Date.parse('2026-12-13T12:00:00+08:00');
const admission={authorized:true,researchOnly:true,canTrade:false};
const currentFor=id=>assessDtlDataReceiptReadiness({asOf,evidence:{
 'fund-flow-receipt':{source:'dat-owner',datasetId:id,
  receiptHash:createHash('sha256').update(id).digest('hex'),
  knownAt:asOf-2000,recordedAt:asOf-1000,coverageStart:'2026-12-01',
  coverageEnd:'2026-12-11',denominator:100,observedCount:95,
  unit:'cny',scope:'all-a'}}});

for(const durable of [false,true])test(
 'timed-out consumer cannot duplicate a late write '+(durable?'after restart':'without a journal'),
 async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-timeout-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  // Keep the red case alive even when its deadline timer is incorrectly
  // unreferenced; this models a scheduled process with other active work.
  const alive=setInterval(()=>{},1000);t.after(()=>clearInterval(alive));
  let release,signal,calls=0,writes=0;
  const gate=new Promise(resolve=>{release=resolve;});t.after(()=>release());
  const consumers={'fund-flow-receipt':async input=>{
   calls++;signal=input.signal;
   if(calls===1)await gate; // Legacy consumer deliberately ignores abort.
   writes++;return{status:'consumed'};
  }};
  const args={previous:null,current:currentFor('timeout-'+durable),
   admission,consumers,consumerTimeoutMs:10,now:asOf,
   ...(durable?{journalDir:path.join(dir,'journal')}:{})};
  const first=await executeDtlIncrementalRerun(args);
  const repeated=await executeDtlIncrementalRerun(args);
  assert.equal(calls,1,'a timeout does not prove the first writer stopped');
  assert.equal(writes,0);
  assert.equal(first.status,'interrupted-plan-requires-audit');
  assert.equal(first.results[0].sideEffectsUnknown,true);
  assert.equal(signal.aborted,true);
  assert.equal(repeated.status,'interrupted-plan-requires-audit');
  assert.equal(repeated.actualDispatch,false);
  if(durable){
   // A new process has no in-memory guard. The sealed timeout result must
   // retain the unknown outcome instead of treating it as retryable failure.
   const script=`const {executeDtlIncrementalRerun}=require(process.argv[1]);
    const args=JSON.parse(process.argv[2]);let calls=0;
    args.consumers={'fund-flow-receipt':()=>{calls++;return{status:'consumed'};}};
    executeDtlIncrementalRerun(args).then(result=>console.log(JSON.stringify({result,calls})));`;
   const reopened=JSON.parse(execFileSync(process.execPath,['-e',script,
    require.resolve('../src/core/dtl-data-receipt-readiness'),
    JSON.stringify({...args,consumers:undefined})],{encoding:'utf8'}));
   assert.equal(reopened.calls,0);
   assert.equal(reopened.result.status,'interrupted-plan-requires-audit');
   assert.equal(reopened.result.actualDispatch,false);
   assert.equal(reopened.result.journal.replayedFromJournal,true);
  }
  release();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(writes,1,'late completion is not permission to repeat the work');
  const afterLate=await executeDtlIncrementalRerun(args);
  assert.equal(afterLate.actualDispatch,false);
  assert.equal(calls,1);
 });

test('successful final retry replays success instead of an exhausted failure',async t=>{
 const journalDir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-final-retry-'));
 t.after(()=>fs.rmSync(journalDir,{recursive:true,force:true}));
 let calls=0;
 const args={previous:null,current:currentFor('final-retry'),admission,
  journalDir,now:asOf,consumers:{'fund-flow-receipt':()=>{
   calls++;return calls<10?{ok:false}:{status:'consumed'};
  }}};
 for(let i=1;i<=10;i++){
  const out=await executeDtlIncrementalRerun(args);
  assert.equal(out.attempt,i);
  assert.equal(out.status,i===10?'completed':'completed-with-failures');
 }
 const replay=await executeDtlIncrementalRerun(args);
 assert.equal(replay.status,'already-executed');
 assert.equal(replay.priorStatus,'completed');
 assert.equal(replay.actualDispatch,false);
 assert.equal(calls,10);
});
