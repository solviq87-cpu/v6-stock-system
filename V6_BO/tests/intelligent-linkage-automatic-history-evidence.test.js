'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createAutomaticResearch}=require('../src/research/automatic-research');

const code='600001',day='2026-11-20',at=Date.parse(day+'T16:00:00+08:00');
const bar={date:day,knownAt:at,open:10,high:11,low:9,close:10,volume:100};
const stock={symbol:code,name:'sample',source:'sina',provider:'sina',priceBasis:'unadjusted',observedAt:at,bars:[bar]};
const fresh=patch=>({status:'observed-unverified',priceBasis:'unadjusted',units:{volume:'shares'},retrievedAt:at,stock,...patch});
const make=(opts={})=>{
 let reads=0,writes=0;
 const run=createAutomaticResearch({paths:()=>({}),getDay:()=>day,clock:()=>at,defaultSymbol:()=>code,
  readStored:(_root,_symbol,{provider})=>{reads++;return provider==='sina'?opts.saved??{stock:null}:{stock:null};},
  fetchHistory:async()=>opts.fresh??{status:'unavailable'},
  retain:(_root,{stock:input})=>{writes++;throw Error('retain sentinel');},
  calendar:()=>({tradeDates:[day]}),readBundle:()=>null,readWorkspace:()=>null});
 return {run,counts:()=>({reads,writes})};
};
test('automatic research rejects known nonstandard raw archive classifications before reusing projected prices',async()=>{
 const x=make({saved:{stock,sampleClassification:{rows:[{date:day,status:'nonstandard'}]}}});
 await assert.rejects(x.run(code),/非标准样本/);assert.equal(x.counts().writes,0);
});
test('automatic research does not retain contradictory fresh source or security declarations',async()=>{
 for(const patch of [
  {stock:{...stock,bars:[{...bar,provider:'eastmoney'}]}},
  {stock:{...stock,bars:[{...bar,code:'600002'}]}},
  {stock:{...stock,bars:[{...bar,quality:{sourceConflict:true}}]}},
  {stock:{...stock,retracted:true}},
  {provenance:{source:'eastmoney'}},{feed:{withdrawn:true}}
 ]){
  const x=make({fresh:fresh(patch)});await assert.rejects(x.run(code));assert.equal(x.counts().writes,0);
 }
});
test('automatic research retains ordinary source receipts but cannot revive a nonstandard same-provider history',async()=>{
 const normal=make({fresh:fresh({provenance:{source:'sina'},stock:{...stock,bars:[{...bar,suspended:true,tradable:false}]}})});
 await assert.rejects(normal.run(code),/retain sentinel/);assert.equal(normal.counts().writes,1);
 const earlier={...stock,bars:[{...bar,date:'2026-11-19',knownAt:at-86400000}]};
 const bad=make({saved:{stock:earlier,sampleClassification:{rows:[{date:'2026-11-19',status:'nonstandard'}]}},fresh:fresh({})});
 await assert.rejects(bad.run(code),/无效研究证据/);assert.equal(bad.counts().writes,0);
});

test('same-day rejected archive is not silently replaced by a fresh favorable receipt',async()=>{
 const x=make({saved:{stock:{...stock,bars:[{...bar,sourceConflict:true}]}},fresh:fresh({})});
 await assert.rejects(x.run(code),/收盘记录.*冲突/);assert.equal(x.counts().writes,0);
});
test('a conflicting fresh receipt cannot silently fall back to an earlier saved window',async()=>{
 const earlier={...stock,bars:[{...bar,date:'2026-11-19',knownAt:at-86400000}]};
 const x=make({saved:{stock:earlier},fresh:fresh({stock:{...stock,bars:[{...bar,quality:{sourceConflict:true}}]}})});
 await assert.rejects(x.run(code),/无效研究证据/);assert.equal(x.counts().writes,0);
});
