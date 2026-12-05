'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {publicContextView}=require('../src/core/linked-market-intelligence');
const {appendSnapshot}=require('../src/core/stock-intelligence-memory');
const now=Date.parse('2026-11-25T16:00:00+08:00'),day='2026-11-25',code='600000';
const pools=()=>({source:'eastmoney',tradeDate:day,retrievedAt:now,limitPools:{sealed:{tradeDate:day,totalCount:1,complete:true,partial:false,records:[{symbol:code}]},broken:{tradeDate:day,totalCount:1,complete:true,partial:false,records:[{symbol:'000001'}]}}});
test('linked research withholds incompatible pool scope, identity, date and original receipt clocks',()=>{
 for(const update of [c=>{c.limitPools.sealed.board='main';c.limitPools.broken.board='gem';},
  c=>c.limitPools.broken.records[0].tradeDate='2026-11-24',c=>c.limitPools.broken.records[0].code='000002',c=>c.limitPools.broken.records[0].sourceConflict=true,
  c=>{c.limitPools.broken.retrievedAt=now-1000;c.limitPools.broken.records[0].knownAt=now;}]){
  const c=pools();update(c);assert.equal(publicContextView(c,now).sentiment.breakRate,null);
 }
 const good=publicContextView(pools(),now).sentiment;
 assert.equal(good.sealRate,.5);assert.equal(good.scopeStatus,'scope-not-declared');assert.equal(good.exactSimultaneousSnapshotVerified,false);
});
test('wrong-security bar is rejected before memory archive creation',t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-memory-identity-'));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const root=path.join(tmp,'archive'),bar={date:day,code:'000001',open:10,high:11,low:9,close:10,volume:100};
 assert.throws(()=>appendSnapshot(root,{stock:{symbol:code,source:'tencent',priceBasis:'unadjusted',observedAt:now,bars:[bar]},decisionAt:now}),/证券身份/);
 assert.equal(fs.existsSync(root),false);
});
