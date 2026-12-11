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
const membership=(from,through,eligible=true,knownAt=from+'T09:00:00+08:00')=>({symbol:'000001',from,through,eligible,knownAt,source:'synthetic-membership-control'});
const filled=r=>r.orders.filter(o=>o.status==='filled');
test('explicit historical exclusion cannot enter scans or simulated buys',()=>{
 const h=history();h.universeHistory=[membership(dates[0],dates.at(-1),false)];const r=replay(h);
 assert.equal(r.signals.every(s=>s.picks.length===0&&s.eligible===0),true);
 assert.equal(filled(r).length,0);assert.equal(r.metrics.finalEquity,100000);assert.equal(r.provenanceAudit.ok,true);
});
test('late-known membership cannot travel back to the prior close',()=>{
 const h=history();h.universeHistory=[membership(dates[0],dates.at(-1),true,dates[31]+'T10:00:00+08:00')];const r=replay(h);
 assert.equal(r.signals[0].picks.length,0);assert.equal(r.signals[1].picks.length,1);
 assert.equal(filled(r)[0].day,dates[32]);
});
test('next-open membership is checked independently of prior-close signal',()=>{
 const h=history();h.universeHistory=[membership(dates[0],dates[30]),membership(dates[31],dates.at(-1),false)];const r=replay(h);
 assert.equal(r.signals[0].picks.length,1);assert.equal(filled(r).length,0);
 assert.equal(r.orders.some(o=>o.side==='buy'&&o.status==='blocked'&&o.reason==='NO_POINT_IN_TIME_MEMBERSHIP'),true);
 assert.equal(r.provenanceAudit.ok,true);
});
test('membership first known after execution open blocks entry until an eligible signal',()=>{
 const h=history();h.universeHistory=[membership(dates[0],dates[30]),membership(dates[31],dates.at(-1),true,dates[31]+'T10:00:00+08:00')];const r=replay(h);
 assert.equal(r.orders.some(o=>o.day===dates[31]&&o.status==='blocked'),true);
 assert.equal(filled(r)[0].day,dates[32]);
});
test('exit from selection universe does not itself prevent a lawful risk exit',()=>{
 const h=history();h.universeHistory=[membership(dates[0],dates[31]),membership(dates[32],dates.at(-1),false)];const r=replay(h);
 assert.equal(filled(r)[0].side,'buy');assert.equal(filled(r).find(o=>o.side==='sell')?.day,dates[33]);
 assert.equal(r.positions.length,0);assert.equal(r.accountReconciliation.ok,true);
 assert.equal(r.provenanceAudit.ok,true);assert.equal(r.canTrade,false);
});
test('legacy absence remains explicitly unknown and replay remains deterministic',()=>{
 const h=history(),r=replay(h);assert.equal(r.dataset.historicalCoverage.status,'unknown');
 assert.ok(filled(r).length>0);assert.deepEqual(r,replay(h));assert.equal(r.canTrade,false);
});
for(const late of [false,true])test((late?'late':'missing')+' held-membership cannot masquerade as a rebalance exit',()=>{
 const h=history();h.universeHistory=[membership(dates[0],dates[31]),...(late?[membership(dates[32],dates.at(-1),true,dates[34]+'T09:00:00+08:00')]:[])];
 assert.throws(()=>replay(h),/持仓.*名册.*不可知/);
});
