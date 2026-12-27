'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFundBatchCapture,MAX_PENDING,MAX_BYTES}=require('../src/server/fund-batch-capture');
const at=Date.parse('2026-12-10T10:00:00+08:00'),day='2026-12-10';
const flush=()=>new Promise(setImmediate);
function frame(){
 const rows=[{code:'600000',today:0}],coverage={finishedAt:at-1,status:'observed'};
 Object.defineProperty(rows,'fundsCoverage',{value:coverage});
 return {eligible:['600000'],rows,consumers:[{id:'original',codes:['600000'],required:false}]};
}
function accepted(p){return {ok:true,result:{status:'archived',archiveHash:'a'.repeat(64),recordedAt:at,
 day,asOf:p.coverage.finishedAt,adapterStatus:p.coverage.status}};}
function setup(t,runJob){
 let enabled=true,version=1;const calls=[],timers=[];
 const runtime=createFundBatchCapture({root:'/private/original-funds',clock:()=>at,canWrite:()=>enabled,
  authority:()=>version,runJob:async(p,o)=>{calls.push([p,o]);return runJob(p,o);},
  setTimer:f=>{timers.push(f);return {unref(){}};},clearTimer(){}});
 t.after(()=>runtime.close());return {runtime,calls,timers,disable:()=>enabled=false,advance:()=>version++};
}
test('real non-enumerable coverage crosses the worker boundary with a frozen zero and exact consumer scope',async t=>{
 let release;const s=setup(t,p=>new Promise(r=>release=()=>r(accepted(p)))),input=frame();
 const id=s.runtime.capture(input);assert.equal(s.runtime.status(id).status,'saving');
 input.rows[0].today=99;input.rows.fundsCoverage.status='tampered';input.eligible.length=0;input.consumers[0].codes.length=0;
 const p=s.calls[0][0];assert.equal(p.rows[0].today,0);assert.equal(p.coverage.status,'observed');
 assert.deepEqual(p.eligible,['600000']);assert.deepEqual(p.consumers[0].codes,['600000']);
 assert.equal(s.calls[0][1].authorize(),true);
 release();await flush();assert.equal(s.runtime.status(id).status,'archived');
 assert.ok(!JSON.stringify(s.runtime.status(id)).includes('/private/'));
});
test('busy uses bounded queued copies and retains the original receipt until a real archive acknowledgement',async t=>{
 let busy=true;const s=setup(t,p=>busy?{ok:false,code:'WORKSPACE_BUSY'}:accepted(p));
 const ids=Array.from({length:MAX_PENDING},()=>s.runtime.capture(frame()));
 await flush();assert.equal(s.runtime.status(ids[0]).status,'waiting');
 assert.equal(s.runtime.status(s.runtime.capture(frame())).status,'capacity-rejected');
 busy=false;s.timers.shift()();await flush();
 for(const id of ids)assert.equal(s.runtime.status(id).status,'archived');
});
test('changed authority cancels a waiting capture and its original commit callback',async t=>{
 const s=setup(t,()=>({ok:false,code:'WORKSPACE_BUSY'})),id=s.runtime.capture(frame());
 await flush();s.advance();assert.equal(s.calls[0][1].authorize(),false);
 s.timers.shift()();await flush();assert.equal(s.runtime.status(id).status,'cancelled');assert.equal(s.calls.length,1);
});
test('version conflicts can retry the same immutable input, while false receipts and private errors never certify storage',async t=>{
 let count=0;const s=setup(t,p=>++count===1?{ok:false,httpStatus:409}:accepted(p));
 const id=s.runtime.capture(frame());await flush();assert.equal(s.calls.length,2);
 assert.equal(s.runtime.status(id).status,'archived');assert.deepEqual(s.calls[0][0],s.calls[1][0]);
 for(const response of [{ok:false,httpStatus:422,error:'/private/secret'},
  {ok:true,result:{...accepted(s.calls[0][0]).result,archiveHash:'bad'}},
  {ok:true,result:{...accepted(s.calls[0][0]).result,asOf:at}},
  {ok:true,result:{...accepted(s.calls[0][0]).result,day:'2026-12-11'}}]){
  const other=setup(t,()=>response),ticket=other.runtime.capture(frame());await flush();
  assert.equal(other.runtime.status(ticket).status,'unavailable');assert.doesNotMatch(JSON.stringify(other.runtime.status(ticket)),/secret|archiveHash/);
 }
 const conflict=setup(t,()=>({ok:false,httpStatus:409})),ticket=conflict.runtime.capture(frame());await flush();
 assert.equal(conflict.calls.length,4);assert.equal(conflict.runtime.status(ticket).status,'unavailable');
});
test('capture limits, missing original coverage and shutdown cannot create an archive claim or extra worker',async t=>{
 const s=setup(t,p=>accepted(p));
 assert.equal(s.runtime.status(s.runtime.capture({rows:[]})).status,'invalid-capture');
 const conflict=frame();conflict.coverage={...conflict.rows.fundsCoverage,status:'forged'};
 assert.equal(s.runtime.status(s.runtime.capture(conflict)).status,'invalid-capture');
 const huge=frame();huge.rows[0].extra='x'.repeat(MAX_BYTES);assert.equal(s.runtime.status(s.runtime.capture(huge)).status,'invalid-capture');
 assert.equal(s.calls.length,0);s.runtime.close();
 assert.equal(s.runtime.status(s.runtime.capture(frame())).status,'cancelled');assert.equal(s.calls.length,0);
 const denied=setup(t,p=>accepted(p));denied.disable();
 assert.equal(denied.runtime.status(denied.runtime.capture(frame())).status,'not-authorized');assert.equal(denied.calls.length,0);
});
test('Chinese scan readout keeps queued, unavailable and archived receipts separate from funds timeliness',async()=>{
 const {poolFundsArchiveReadout:read}=await import('../public/nova/market.js');
 const r={day,finishedAt:at+1000,fundsArchive:{capturedAt:at,status:'queued'}};
 assert.match(read(r),/尚无落盘回执/);assert.doesNotMatch(read(r),/已留存/);
 Object.assign(r.fundsArchive,{...accepted({coverage:{finishedAt:at-1,status:'observed'}}).result});
 assert.match(read(r),/已留存.*原资金时点仍待核/);
 r.day='2026-12-09';assert.match(read(r),/对应交易日仍待核/);
 r.fundsArchive.archiveHash='bad';assert.match(read(r),/状态待核/);
 assert.equal(read({}),null);
 assert.match(read({fundsArchive:{status:'not-retained'}}),/超出查询范围/);
});
test('actual adapter to capture to authorized worker preserves a true zero and its original unknown funds clock',async t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fund-capture-worker-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const source=fs.readFileSync(require.resolve('../em.js'),'utf8');
 const context=vm.createContext({
  require(name){assert.equal(name,'./src/core/fund-batch-coverage');return require('../src/core/fund-batch-coverage');},
  Date,EM:'https://eastmoney.invalid',delay:async()=>{},_srcWarn(){},
  get:async()=>({data:{diff:[{f12:'600000',f62:0,f184:0}]}}),curlGet:async()=>assert.fail('unexpected transport'),dedup:async(k,run)=>run()});
 for(const name of ['pool','observedFlowNumber','uniqueFlowRows','flowProvenance','orderSizeFields','fetchBatchFlowEM']){
  let a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;
  assert.ok(a>=0&&b>a);if(source.slice(a-6,a)==='async ')a-=6;vm.runInContext(source.slice(a,b),context);
 }
 const rows=await context.fetchBatchFlowEM(['600000']);assert.equal(Object.keys(rows).includes('fundsCoverage'),false);
 const {runWorkspaceJob}=require('../src/server/research-workspace-job');
 const runtime=createFundBatchCapture({root,runJob:runWorkspaceJob,canWrite:()=>true});t.after(()=>runtime.close());
 const id=runtime.capture({eligible:['600000'],rows,consumers:[{id:'actual-original-scanner',codes:['600000'],required:false}]});
 const deadline=Date.now()+20000;
 while(['queued','saving','waiting'].includes(runtime.status(id).status)&&Date.now()<deadline)await new Promise(r=>setTimeout(r,25));
 assert.equal(runtime.status(id).status,'archived');
 const result=require('../src/core/fund-batch-archive').readFundBatches({root,day:runtime.status(id).day,asOf:Date.now(),symbol:'600000'});
 assert.equal(result.rows.length,1);assert.equal(result.rows[0].total.N,null);assert.equal(result.rows[0].total.T,0);
 assert.equal(result.rows[0].observation.estimateCNY,0);assert.equal(result.rows[0].observation.sourceTimestamp,null);
 context.get=async()=>{throw Error('private-adapter-failure');};
 let missing;
 await assert.rejects(context.fetchBatchFlowEM(['600000']),error=>{missing=error.fundsCoverage;return error.code==='FUNDS_SOURCE_UNAVAILABLE';});
 const failure=runtime.capture({eligible:['600000'],rows:[],coverage:missing,consumers:[{id:'actual-original-scanner',codes:['600000'],required:false}]});
 while(['queued','saving','waiting'].includes(runtime.status(failure).status)&&Date.now()<deadline)await new Promise(r=>setTimeout(r,25));
 assert.equal(runtime.status(failure).status,'archived');
 const history=require('../src/core/fund-batch-archive').readFundBatches({root,day:runtime.status(failure).day,asOf:Date.now(),symbol:'600000'});
 assert.equal(history.rows.length,2);assert.equal(history.rows[1].adapterStatus,'unavailable');
 assert.equal(history.rows[1].total.R,0);assert.equal(history.rows[1].observation.estimateCNY,null);
 assert.equal(history.rows[1].priorBatchHash,history.rows[0].archiveHash);
});
test('actual pool fallback captures only its requested subset on success and provider failure',async t=>{
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const a=source.indexOf('function captureFundsBatch('),b=source.indexOf('\n}\n',a)+2;
 const start=source.indexOf('  // push2 批量主力资金兜底通道'),end=source.indexOf('  const fundReview=',start);
 assert.ok(a>=0&&b>a&&start>0&&end>start);
 for(const fail of [false,true]){
  const s=setup(t,p=>accepted(p)),rows=frame().rows,coverage=rows.fundsCoverage;
  const context=vm.createContext({console:{log(){},error(){}},scanIsCurrent:()=>true,fundBatchCapture:()=>s.runtime,
   S:{fundDays:new Map([['600001',[]]])},codes:['600000','600001'],set:new Map([['600000',{}]]),
   applyObservedFunds(){},em:{fetchBatchFlowEM:async codes=>{
    assert.deepEqual(Array.from(codes),['600000']);
    if(fail)throw Object.assign(Error('untrusted-error-secret'),{fundsCoverage:{...coverage,status:'unavailable'}});
    return rows;
   }}});
  await vm.runInContext('(async()=>{'+source.slice(a,b)+'\n'+source.slice(start,end)+'\nglobalThis.ticket=poolFundsArchiveTicket;})()',context);
  await flush();
  assert.equal(s.runtime.status(context.ticket).status,'archived');assert.equal(s.calls.length,1);
  const payload=s.calls[0][0];assert.deepEqual(payload.eligible,['600000']);
  assert.deepEqual(payload.consumers,[{id:'candidate-pool-fallback',codes:['600000'],required:false}]);
  assert.equal(payload.rows.length,fail?0:1);assert.equal(payload.coverage.status,fail?'unavailable':'observed');
  assert.doesNotMatch(JSON.stringify(payload),/untrusted-error-secret/);
 }
});
