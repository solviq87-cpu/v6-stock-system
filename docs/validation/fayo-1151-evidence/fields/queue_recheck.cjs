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
const Q=realRequire('./src/core/quote-observation-view');
async function trial(edit,prior,mode,canNotify,canTrade,restore=false){
 const f=fixture(),c=f.c;
 vm.runInContext(fn('ingestPx'),c);
 const source=f.row({quoteSource:'tencent',quoteMode:'public-live-unverified',canTrade:true,preClose:10});
 if(mode==='mode')delete source.quoteMode;
 if(mode==='quoteMode')delete source.mode;
 const start=row=>f.push(f.options('current',{},[row]));
 if(prior)c.ingestPx([source]);
 assert.ok(start(source));assert.equal(f.sent.length,0);
 f.now+=5;
 const patch=typeof edit==='function'?edit(source):edit;
 const corrected={...source,receivedAt:f.now,...patch};
 if(corrected.canTrade===undefined)delete corrected.canTrade;
 const q=Q.quoteUseEligibility(corrected,f.now);
 if(canNotify!=null)assert.equal(q.canNotify,canNotify);
 if(canTrade!=null)assert.equal(q.canTrade,canTrade);
 if(edit)c.ingestPx([corrected]);
 if(restore)c.ingestPx([{...source,receivedAt:f.now}]); // a retry cannot silently undo the same tick's veto
 const cached=f.S.lastPx.get(source.code)?.wireQuote;
 const originalStillTradeable=cached?.quoteAt===source.quoteAt&&Q.quoteUseEligibility(cached,f.now).canTrade;
 await f.dispatch();
 const first=f.sent.length;
 const charged=f.quota.total,releases=f.releases.length;
 assert.equal(f.publicSent.length+f.mail.length,0);
 if(restore){
  // Only a new, valid timestamp and a newly authorized request can proceed.
  f.now+=10;
  const fresh={...source,quoteAt:f.now-1,receivedAt:f.now,ts:f.now,signalId:'b'.repeat(64)};
  c.ingestPx([fresh]);assert.ok(start(fresh));await f.dispatch();
 }
 return {first,charged,releases,originalStillTradeable:!!originalStillTradeable,retried:f.sent.length-first};
}
async function main(){
 const ok=[
  ['unchanged',null,true,true],['same-price',{},true,true],
  ['newer-same-price',r=>({quoteAt:r.quoteAt+1}),true,true],
  ['other-symbol',{code:'600000',canNotify:false},false,true],
  ['other-feed',{quoteSource:'eastmoney',revoked:true},false,false],
  ['older-veto',r=>({quoteAt:r.quoteAt-1,revoked:true}),false,false],
  ['older-notice-only',r=>({quoteAt:r.quoteAt-1,canNotify:false}),false,true],
  ['nonmarket',{simulated:true,revoked:true},false,false],
  ['notification-authorized-only',{canTrade:undefined,canNotify:true},true,false],
  ['deadline-equal',{validUntil:NOW+5},true,true],
 ];
 const no=[
  ['same-price-revoked',{revoked:true},false,false,true],
  ['withdrawal',{withdrawn:true},false,false,true],
  ['halt',{suspended:true},false,false],
  ['shared-denial',{canTrade:false},false,false,true],
  ['partial',{partial:true},false,false],
  ['expired',{validUntil:NOW+4},false,false],
  ['nested-withdrawal',{sourceReceipt:{quality:{withdrawn:true}}},false,false],
  ['future',{publishedAt:NOW+10},false,false],
  ['new-stream-veto',r=>({quoteAt:r.quoteAt+1,revoked:true}),false,false],
  ['changed-price',{price:10.1},true,true],
  ['newer-price',r=>({quoteAt:r.quoteAt+1,price:10.1}),true,true],
  ['notice-only',{canNotify:false},false,true,true],
  ['nested-notice-only',{feed:{quality:{canNotify:false}}},false,true,true],
  ['receipt-notice-only',{sourceReceipt:{quality:{canNotify:false}}},false,true,true],
 ];
 const hits=[],blocked=[],restoration=[],disabledTrades=[],cost=[];
 let controls=0,negative=0,retries=0;
 for(const mode of ['mode','quoteMode','both'])for(const prior of [false,true])for(const group of [ok,no]){
  for(const [name,patch,notify,trade,restore] of group){
   const r=await trial(patch,prior,mode,notify,trade,restore);
   const key=[name,mode,prior?'warm':'cold'].join('/');
   if(group===ok){controls++;if(r.first!==1)blocked.push(key);}
   else{
    negative++;if(r.first)hits.push(key);
    if(name.includes('notice-only')&&!r.originalStillTradeable)disabledTrades.push(key);
    if(!r.first&&(r.charged||r.releases!==2))cost.push(key);
   }
   if(restore){retries++;if(r.retried!==1)restoration.push(key);}
  }
 }
 console.log(JSON.stringify({controlled:true,transport:'memory-only',controls,negative,retries,hits,blocked,restoration,disabledTrades,cost}));
 assert.equal(hits.length+blocked.length+restoration.length+disabledTrades.length+cost.length,0);

}
main().catch(e=>{console.error(e.name,e.message?.slice(0,108),e.stack?.split('\n').slice(1,4));process.exitCode=1;});
