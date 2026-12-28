#!/usr/bin/env node
'use strict';
// #168 SYS06 STATE01. Use the repository's isolated in-memory gateway
// fixture and actual release, quote-cache and producer functions. No real
// credentials, external services or socket calls.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const suite=path.resolve('tests/assistant-stock-producer.test.js'),src=fs.readFileSync(suite,'utf8');
const end=src.indexOf("\ntest('");assert.ok(end>0);
const {fixture,fn,NOW,realRequire}=Function('require','process',src.slice(0,end)+
 '\nreturn {fixture,fn,NOW,realRequire}')(createRequire(suite),{env:{}});

async function make({action,phase='reserved',adapterOutcome,patch={}}={}){
 const f=fixture(),c=f.c;const archive=[],calls=[];
 f.transport=adapterOutcome??{ok:true,msg:'ok'};
 let reached=false,discarded=false;
 c.PUSH_LOG=Object.assign([], {archiveOriginal(records){
   const tag=records[0].extra.deliveryReservation.phase;
   if(!reached&&tag===phase){
    reached=true;
    const result=action?.(f,c);
    if(result===false){discarded=true;return false;}
   }
   archive.push(...structuredClone(records));return true;
 }});
 const row=f.row({quoteSource:'tencent',canTrade:true,preClose:10,...patch});
 // The fixture exposes only an in-memory stub, never an actual transport.
 const capture=c.feishuProbeSend;
 const starts=[];
 c.feishuProbeSend=(...args)=>{starts.push(f.now);return capture(...args);};
 const opts=f.options('current',{onReceipt:r=>calls.push(r)},[row]);
 const permission=f.push(opts);
 await f.dispatch();
 const count=f.sent.length;
 assert.equal(starts.length,count);assert.equal(f.publicSent.length+f.mail.length,0);
 const raw=archive.map(r=>r.extra.deliveryReservation);
 const review=realRequire('./src/server/feishu-archive-admission').readArchivedFeishuAdmission(archive,raw[0]?.eventId??'a'.repeat(32));
 assert.equal(review.canSend,false);
 assert.equal(review.canRetry,false);assert.equal(review.receiverConfirmed,false);
 return {reached,discarded,permission,count,quota:f.quota.total,released:f.releases.length,calls:calls.length,
   accepted:c._pushLast.sent===true,stages:raw.map(r=>r.phase),start:starts[0],status:review.status||review.outcome||review.reason};
}
async function main(){
 const errors=[],timing=[],controls=[],denials=[];
 const check=(tag,v)=>{if(!v)errors.push(tag);};
 const accept=r=>r.count===1&&r.quota===1&&!r.released&&r.accepted&&r.status==='accepted';
 const deny=r=>r.count===0&&r.quota===0&&r.released===2&&!r.accepted;
 for(const [name,action] of Object.entries({
  secondary:f=>{f.primary=false;},revision:f=>{f.revision++;},
  disabled:(f,c)=>{c.feishuChannel=()=>({id:'',secret:'',revision:1});},
  recipient:(f,c)=>{c.feishuChannel=()=>({id:'different-test-recipient',secret:'',revision:1});},
  channelRevision:(f,c)=>{c.feishuChannel=()=>({id:'isolated-private',secret:'',revision:2});},
  elapsed:f=>{f.now+=14001;}
 })){
  const r=await make({action});check(name,r.reached&&deny(r)&&r.status==='rejected');denials.push(name);
 }
 for(const phase of ['queued','reserved','receipt']){
  const r=await make({phase,action:()=>false});
  check(phase,r.discarded&&(phase==='receipt'?r.count===1&&!r.released&&r.quota===1&&!r.accepted&&r.status==='unknown':deny(r)));
  denials.push(phase);
 }
 const settings=[
  ['quote',{},14000],
  ['declared',{validUntil:NOW+3000},3000],
  ['feed',{feed:{quality:{validUntil:NOW+2000}}},2000],
  ['receipt',{sourceReceipt:{quality:{expiresAt:NOW+2500}}},2500]
 ];
 for(const [name,patch,budget] of settings){
  const atDeadline=await make({patch,action:f=>{f.now+=budget;}});
  // An explicit declaration expires at equality. The default quote
  // freshness window includes exactly 15 seconds.
  check(name+'-equal',name==='quote'?accept(atDeadline)&&atDeadline.start===NOW+budget:deny(atDeadline));
  const after=await make({patch,action:f=>{f.now+=budget+1;}});
  check(name+'-expired',deny(after));controls.push(name);
  for(const timeLeft of [0,1,2,3,4,5,6]){
   const r=await make({patch,action:(f,c)=>{
    f.now+=budget-timeLeft;
    const verify=c.userConfigStore.verify;
    c.userConfigStore.verify=()=>{f.now+=1;return verify();};
   }});
   const over=r.count?r.start-NOW-budget:null;
   const late=over!==null&&(name==='quote'?over>0:over>=0);
   if(late)timing.push({name,timeLeft,over});
   check(name+'-read-'+timeLeft,r.count?accept(r)&&!late:deny(r));
   if(timeLeft===6)check(name+'-time-remaining',accept(r));
  }
 }
 console.log(JSON.stringify({controlled:true,transport:'memory-only',controls,denials,timing,errors}));
 assert.deepEqual(errors,[]);

}
main().catch(e=>{console.error(e.name,e.message?.slice(0,108),e.stack?.split('\n').slice(1,4));process.exitCode=1;});
