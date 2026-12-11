'use strict';
// Synthetic execution controls, never market/strategy profitability evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const filename=path.resolve(__dirname,'../src/core/paper-replay.js'),nativeRequire=createRequire(filename),mod={exports:{}};
vm.runInNewContext(fs.readFileSync(filename,'utf8'),{module:mod,exports:mod.exports,require:id=>id==='../strategy/universe-scanner'?{
 scanUniverse:({stocks})=>({eligible:stocks.length,items:stocks.map(s=>({symbol:s.symbol,tradable:true}))})
}:nativeRequire(id)});
const replay=mod.exports.replayPaperAccount;
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
function history(){return {source:'simulated',asOf:dates.at(-1),stocks:[{code:'000001',market:'main',bars:dates.map(date=>({date,open:10,high:10.2,low:9.8,close:10,volume:100000}))}]};}
const close=i=>dates[i]+'T15:00:00+08:00';
test('declared future local/source clocks cannot change the old close decision',()=>{
 for(const field of ['availableAt','knownAt','firstKnownAt','receivedAt','recordedAt','retrievedAt','observedAt','sourceTimestamp','quoteAt']){
  const h=history();h.stocks[0].bars[30]={...h.stocks[0].bars[30],knownAt:close(field==='firstKnownAt'?31:30),[field]:close(31)};
  const r=replay(h),inverted=['observedAt','sourceTimestamp'].includes(field);
  assert.equal(r.signals[0].picks.length,0,field);assert.equal(r.signals[0].inputQuality.rawWindowUnavailable,1,field);assert.equal(r.signals[1].picks.length,inverted?0:1,field);
  assert.equal(r.orders.find(o=>o.status==='filled')?.day,inverted?undefined:dates[32],field);
 }
});
test('unknown receipt, incomplete raw evidence and unreceived revisions fail closed',()=>{
 for(const patch of [{knownAt:null},{knownAt:'2026-02-30T15:00:00+08:00'},{complete:false},
  {knownAt:close(29),revisedAt:close(30)}, {knownAt:close(30),revisedAt:close(31)}]){
  const h=history();Object.assign(h.stocks[0].bars[30],patch);const r=replay(h);
  assert.equal(r.signals[0].picks.length,0,JSON.stringify(patch));
 }
});
test('a delayed revision of an older observed bar is not erased by a newer usable bar',()=>{
 const h=history();Object.assign(h.stocks[0].bars[5],{knownAt:close(31),revisedAt:close(31)});
 const r=replay(h);assert.equal(r.signals[0].picks.length,0);assert.equal(r.signals[1].picks.length,1);
});
test('valid close receipts and legacy omitted clocks preserve deterministic isolated replay',()=>{
 const h=history(),legacy=replay(h);for(let i=0;i<h.stocks[0].bars.length;i++)h.stocks[0].bars[i].knownAt=close(i);
 const observed=replay(h);assert.equal(observed.signals[0].picks.length,1);
 assert.equal(observed.metrics.finalEquity,legacy.metrics.finalEquity);assert.deepEqual(observed,replay(h));
 assert.equal(observed.provenanceAudit.ok,true);assert.equal(observed.canTrade,false);
});
test('unavailable held-price evidence cannot create a synthetic rebalance exit or risk valuation',()=>{
 for(const index of [32,39]){const h=history();h.stocks[0].bars[index].knownAt=dates[index]+'T15:10:00+08:00';
  assert.throws(()=>replay(h),/持仓.*不可知/);
 }
});
