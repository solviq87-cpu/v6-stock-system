'use strict';
// MD13 / MD14 / FD139. Isolated Eastmoney adapter controls. No network, grant or market evidence.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {baseQuoteEligibility,quoteUseEligibility}=require('../src/core/quote-observation-view');
const {currentMarketRows}=require('../src/core/market-breadth');
const file=require.resolve('../em'),source=fs.readFileSync(file,'utf8');
const at=Date.parse('2026-12-29T13:30:00+08:00');
const tick={f12:'600000',f13:1,f14:'CONTROL',f2:10.1,f3:1,f5:300000,f6:3e8,f8:3,
 f15:10.4,f16:9.6,f17:10,f18:10,f20:2e10,f21:1e10,f22:1,f124:at/1000-2};
const peer={...tick,f12:'600001'};
async function read(mode,rows,outer={},data={}){
 class Clock extends Date{static now(){return at;}}
 const reply=typeof rows==='function'?rows:async()=>({...outer,data:{...data,total:new Set(rows.map(r=>r.f12)).size,diff:rows}});
 const ctx=vm.createContext({Set,Map,URL,Date:Clock,Buffer,TextDecoder,console:{log(){},warn(){},error(){}},process,
  setTimeout,clearTimeout,module:{exports:{}},__dirname:path.dirname(file),require:require('node:module').createRequire(file),reply});
 vm.runInContext(source+'\ngetPaged=reply;get=reply;module.exports.batch=fetchBatchSnapshotEM;',ctx);
 const api=ctx.module.exports;
 return mode==='page'?api.fetchAllStocksEM({probeFirst:true}):api.batch([tick.f12,peer.f12],{monitor:mode==='focus'});
}
const usable=(rows,t)=>rows.filter(q=>baseQuoteEligibility(q,t).eligible||quoteUseEligibility(q,t).canTrade||
 quoteUseEligibility(q,t).canNotify).map(q=>q.code).sort().join(',');
test('MD14 a later page can shorten or withdraw only the matching tick, including during repair',async()=>{
 const page=Array.from({length:100},(_,i)=>({...tick,f12:String(600000+i)}));
 const last={...tick,f12:'600100'};
 for(const wrapper of [false,true]){
  const rows=await read('page',async url=>{
   const second=Number(new URL(url).searchParams.get('pn'))===2;
   if(!second)return {data:{total:101,diff:page}};
   if(wrapper)return {revoked:true,data:{total:101,diff:[last,tick]}};
   return {data:{total:101,diff:[last,{...tick,quality:{revoked:true}},
    {...peer,sourceReceipt:{validUntil:at+15}},{...page[2],revoked:true,f124:tick.f124-1}]}};
  });
  assert.equal(rows.some(q=>q.code===tick.f12),false);
  assert.equal(rows.some(q=>q.code===page[2].f12),true);
  const second=rows.find(q=>q.code===peer.f12);
  assert.ok(second);
  if(!wrapper){
   assert.equal(second.validUntil,at+15);
   assert.equal(usable([second],at+16),'');
  }
 }
});
for(const mode of ['page','batch','focus']){
 test('MD13 '+mode+' bounded row and envelope use the earliest inclusive supplier deadline',async()=>{
  const rows=await read(mode,[{...tick,expiresAt:at+900,sourceReceipt:{quality:{validUntil:at+100}}},peer],
   {expiresAt:at+400},{feed:{validUntil:at+200}});
  assert.equal(rows.length,2);
  for(const [code,limit] of [[tick.f12,at+100],[peer.f12,at+200]]){
   const q=rows.find(r=>r.code===code);
   assert.equal(q.quoteAt,at-2000);
   assert.equal(q.receivedAt,at);
   assert.equal(q.validUntil,limit);
   assert.ok(baseQuoteEligibility(q,limit).screeningEligible);
   assert.ok(quoteUseEligibility(q,limit).canNotify);
   assert.equal(usable([q],limit+1),'');
  }
  assert.equal(currentMarketRows(rows,at+101).rows.map(q=>q.code).join(','),peer.f12);
 });
 test('MD14 '+mode+' source withdrawals, late receipts and expiry cannot be normalized away',async()=>{
  for(const patch of [{revoked:true},{validUntil:at-1},{quality:{revoked:true}},{feed:{canTrade:false}},
    {sourceReceipt:{quality:{knownAt:at+1}}},{provenance:{expiresAt:at-1}}]){
   const rows=await read(mode,[{...tick,...patch},peer]);
   assert.equal(usable(rows,at),peer.f12,JSON.stringify(patch));
   assert.equal(currentMarketRows(rows,at).rows.map(q=>q.code).join(','),peer.f12);
  }
  for(const [outer,data] of [[{quality:{revoked:true}},{}],[{},{sourceReceipt:{knownAt:at+1}}]]){
   const rows=await read(mode,[tick,peer],outer,data).catch(error=>{
    assert.match(error.message,/Eastmoney quote rejected/);
    return [];
   });
   assert.equal(usable(rows,at),'');
  }
 });
 test('MD14 '+mode+' repeated copies cannot extend a deadline or outvote a same-tick withdrawal',async()=>{
  for(const flip of [false,true]){
   const copies=patch=>flip?[tick,{...tick,...patch}]:[{...tick,...patch},tick];
   const rows=await read(mode,[...copies({validUntil:at+150}),peer]);
   assert.ok(rows.some(q=>q.code===tick.f12&&baseQuoteEligibility(q,at+150).screeningEligible));
   assert.equal(usable(rows,at+151),peer.f12);
   for(const patch of [{revoked:true},{quality:{withdrawn:true}}]){
    const bad=await read(mode,[...copies(patch),peer]);
    assert.equal(usable(bad,at),peer.f12);
   }
  }
 });
}
