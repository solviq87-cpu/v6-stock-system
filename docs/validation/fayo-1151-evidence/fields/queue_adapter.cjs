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

async function make(patch,budget,offset,delay=1){
 const f=fixture(),c=f.c,archive=[],calls=[];
 let reserved=false,channelReads=0;
 c.PUSH_LOG=Object.assign([], {archiveOriginal(records){
   if(records[0].extra.deliveryReservation.phase==='reserved'){
    reserved=true;f.now=NOW+budget-offset;
   }
   archive.push(...structuredClone(records));return true;
 }});
 const channel=c.feishuChannel;
 c.feishuChannel=kind=>{
  if(reserved){channelReads++;f.now+=delay;}
  return channel(kind);
 };
 // Use the production adapter with the only HTTP boundary replaced by
 // a throw-only recorder. No sockets, no request objects, no retries.
 const adapter=Object.freeze({request(){calls.push(f.now);throw new Error('local sink');}});
 const prior=c.require;
 c.require=module=>module==='https'||module==='node:https'?adapter:prior(module);
 Object.assign(c,{Buffer,setTimeout:()=>0,clearTimeout(){}});
 vm.runInContext(fn('feishuProbeSend'),c);
 const row=f.row({quoteSource:'tencent',canTrade:true,preClose:10,...patch});
 assert.equal(f.push(f.options('current',{},[row])),true);
 await f.dispatch();
 assert.equal(f.sent.length+f.mail.length+f.publicSent.length,0);
 assert.ok(calls.length<2);assert.ok(reserved);
 const readback=realRequire('./src/server/feishu-archive-admission')
   .readArchivedFeishuAdmission(archive,archive[0].extra.deliveryReservation.eventId);
 assert.equal(readback.canSend,false);assert.equal(readback.canRetry,false);
 assert.equal(readback.receiverConfirmed,false);
 assert.equal(readback.ok,true);assert.equal(readback.status,'rejected');
 if(!calls.length){
  assert.equal(f.quota.total,0);assert.equal(f.releases.length,2);
 }
 return {offset,channelReads,attempt:calls.length,at:calls.length?calls[0]-NOW-budget:null,gateway:readback.gatewayStatus};
}
async function main(){
 const errors=[],late=[],localReceipt=[],controls=[];
 const settings=[
  ['quote',{},14000],
  ['until',{validUntil:NOW+3000},3000],
  ['expires',{expiresAt:NOW+4000},4000],
  ['feed',{feed:{quality:{validUntil:NOW+2000}}},2000],
  ['receipt',{sourceReceipt:{quality:{expiresAt:NOW+2500}}},2500]
 ];
 let denied=0,within=0;
 for(const [name,patch,budget] of settings){
  const valid=over=>name==='quote'?over<=0:over<0;
  for(const offset of [-1,0,1]){
   const result=await make(patch,budget,offset,0);
   if(result.attempt!==Number(valid(-offset)))errors.push(name+'-control-'+offset);
   if(!result.attempt&&result.gateway!=null)localReceipt.push([name,offset]);
  }
  controls.push(name);
  for(const offset of [0,1,2,3,4,5]){
   const r=await make(patch,budget,offset);
   if(r.attempt){
    if(!valid(r.at))late.push({name,offset,reads:r.channelReads,over:r.at});else within++;
   }else{
    denied++;
    if(r.gateway!=null)localReceipt.push([name,offset]);
    if(offset===5)errors.push(name+'-time-left');
   }
  }
 }
 console.log(JSON.stringify({synthetic:true,transport:'throw-only memory',controls,within,denied,late,localReceipt,errors}));
 assert.deepEqual(errors,[]);assert.deepEqual(late,[]);assert.deepEqual(localReceipt,[]);
}
main().catch(e=>{console.error(e.name,e.message?.slice(0,96),e.stack?.split('\n').slice(1,4));process.exitCode=1;});
