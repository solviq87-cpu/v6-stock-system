'use strict';
// Synthetic dated states, never production quotes or a return certificate.
const test=require('node:test'),assert=require('node:assert/strict');
const {replayStrategyPortfolios}=require('../src/core/strategy-portfolio-lab');
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
const history=()=>({source:'fixture',asOf:dates.at(-1),stocks:[{code:'600001',bars:dates.map(date=>({date,open:10,close:10,high:10.1,low:9.9,volume:100000,isST:false,suspended:false,tradable:true}))}]});
const signal={system:'fourteen',symbol:'600001',date:dates[31],observedThrough:dates[31],verdict:'pass',provenance:'fixture',evaluatorVersion:'v1'};
const run=h=>replayStrategyPortfolios(h,[signal]).systems.fourteen;
test('later current ST and suspension flags cannot replace explicit historical states',()=>{
 const a=history(),b=history();Object.assign(b.stocks[0],{isST:true,suspended:true,tradable:false});
 assert.deepEqual(run(a),run(b));
});
test('a historical ST flag blocks a new position even when the current flag is false',()=>{
 for(const day of [31,32]){
  const h=history();h.stocks[0].isST=false;h.stocks[0].bars[day].isST=true;
  const p=run(h);assert.equal(p.fills.length,0);assert.match(p.orders[0].reason,/ST/);
 }
});
test('explicit unknown daily trading states cannot fall back to a current permissive flag',()=>{
 for(const field of ['isST','suspended','tradable']){
  const h=history();h.stocks[0].bars[32][field]=null;
  const p=run(h);assert.equal(p.fills.length,0);assert.match(p.orders[0].reason,/状态.*未知/);
 }
});
test('a historical suspension blocks the exit and preserves the original position until a later session',()=>{
 const h=history();h.stocks[0].bars[33].suspended=true;
 const p=run(h);assert.equal(p.fills[0].side,'buy');assert.equal(p.fills.find(f=>f.side==='sell').date,dates[34]);
 assert.ok(p.orders.some(o=>o.date===dates[33]&&o.side==='sell'&&o.status==='blocked'));
});
