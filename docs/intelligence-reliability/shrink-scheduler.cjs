'use strict';
// Execute the real scheduler with an isolated clock and callbacks, then shrink
// a reproducible violation by removing operations. No production root is read.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const sourceFile=path.resolve('V6_BO/src/research/shortline-notice-scheduler.js');
const current=fs.readFileSync(sourceFile,'utf8');
const base=require('node:child_process').execFileSync('git',['show','c958da0:V6_BO/src/research/shortline-notice-scheduler.js'],{encoding:'utf8'});
function load(source) {
 const mod={exports:{}};
 new Function('require','module','exports',source)(Module.createRequire(sourceFile),mod,mod.exports);
 return mod.exports.createShortlineNoticeScheduler;
}
async function replay(factory,operations) {
 const start=Date.parse('2026-11-20T16:10:00+08:00');
 let at=start,input,retryAt=0,count=0,scanAt=start,issue=null,dispatched=0;
 const tick=factory({root:'/unused',clock:()=>at,isPrimary:()=>true,
  getMarketSession:()=>({day:'2026-11-20',minute:970,openDay:true}),
  listBooks:()=>[{book:'main',dir:'main'}],
  hasDue:()=>{at+=input.probe;return true;},
  async runJob(payload) {
   dispatched++;
   issue ||= at<retryAt?'retry-before-cooldown':at-scanAt>=15000?'launch-after-budget':
    at<scanAt?'clock-regressed':payload.now!==at?'wrong-dispatch-clock':null;
   at+=input.elapsed;
   if(input.failed){count++;retryAt=at+Math.min(300000,30000*2**Math.min(count,4));return {ok:false,httpStatus:503};}
   count=0;retryAt=0;return {ok:true};
  }});
 for(const [index,next] of operations.entries()){
  input=next;at+=input.advance;scanAt=at;
  await tick();
  if(issue)return {reason:issue,index,dispatched};
 }
 return null;
}
async function shrink(factory,ops,reason) {
 let result=ops.slice(),checks=0,changed=true;
 // Fixed-order single-operation deletion reaches a one-deletion-minimal
 // subsequence. Minimality is relative to the declared invariant and values.
 while(changed){
  changed=false;
  for(let i=0;i<result.length;i++){
   const candidate=result.filter((_,j)=>i!==j);
   checks++;
   if((await replay(factory,candidate))?.reason===reason){result=candidate;changed=true;break;}
  }
 }
 for(let i=0;i<result.length;i++)assert.notEqual((await replay(factory,result.filter((_,j)=>j!==i)))?.reason,reason);
 return {operations:result,checks,oneDeletionMinimal:true};
}
(async()=>{
 const seed=20261201;
 let value=seed;
 const pick=n=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return Math.floor(value/2**32*n);};
 const operations=Array.from({length:32},()=>({advance:[1000,30000,60000][pick(3)],
  probe:[0,77,15000][pick(3)],elapsed:[0,30000][pick(2)],failed:pick(3)!==0}));
 const old=load(base),fixed=load(current),failure=await replay(old,operations);
 assert.ok(failure);
 const minimal=await shrink(old,operations,failure.reason);
 assert.equal(await replay(fixed,operations),null);
 assert.equal(await replay(fixed,minimal.operations),null);
 console.log(JSON.stringify({seed,generatedOperations:operations.length,originalFailure:failure,
  ...minimal,baseline:'c958da0c151255dc72abd762726e884cc3a3aadd',
  testedSchedulerSha256:crypto.createHash('sha256').update(current).digest('hex'),
  fixedGeneratedPassed:true,fixedMinimalPassed:true,scope:'In-memory injected faults in the actual scheduler. No network, files, account or delivery callback.'},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
