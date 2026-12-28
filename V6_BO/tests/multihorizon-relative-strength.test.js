'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {relativeStrengthResearch}=require('../src/strategy/multihorizon-relative-strength');
const now=Date.parse('2026-12-02T16:00:00+08:00');
function stock(symbol,slope){return {symbol,priceBasis:'unadjusted',bars:Array.from({length:22},(_,i)=>{const date=new Date(Date.UTC(2026,10,1+i)).toISOString().slice(0,10),close=10+i*slope;return {date,open:close,high:close+.1,low:close-.1,close,volume:100,complete:true,availableAt:Date.parse(date+'T15:01:00+08:00')};})};}
const items=codes=>codes.map(symbol=>({symbol,quality:{usable:true,fresh:true,simulated:false}}));
test('same-sample multihorizon ranks preserve ties, refuse duplicated members and leave missing benchmarks unknown',()=>{
 const stocks=[stock('600001',.1),stock('600002',.1),stock('600003',.2)];const out=relativeStrengthResearch(stocks,items(stocks.map(s=>s.symbol)),now);
 const a=out.get('600001').find(r=>r.horizon===5),b=out.get('600002').find(r=>r.horizon===5);assert.equal(a.rank,b.rank);assert.equal(a.percentile,25);assert.equal(a.cohortCount,3);assert.equal(a.benchmarkExcessPct,null);
 assert.equal(a.observedThrough,stocks[0].bars.at(-1).date);assert.equal(a.previousObservedThrough,stocks[0].bars.at(-2).date);
 assert.equal(a.returnStartDate,stocks[0].bars.at(-6).date);assert.equal(a.previousReturnStartDate,stocks[0].bars.at(-7).date);
 const duplicated=relativeStrengthResearch([...stocks,stocks[0]],items(stocks.map(s=>s.symbol)),now);assert.equal(duplicated.has('600001'),false);
});
test('future bars and unknown original publication clocks cannot alter prior research',()=>{
 const s=stock('600001',.1),input=items([s.symbol]);const before=relativeStrengthResearch([s],input,now);
 const future={...s.bars.at(-1),date:'2026-12-04',availableAt:now+86400000,close:500};assert.deepEqual(relativeStrengthResearch([{...s,bars:[...s.bars,future]}],input,now),before);
 assert.equal(before.get(s.symbol)[0].percentile,null);
 const unknown=structuredClone(s);for(const row of unknown.bars)delete row.availableAt;assert.equal(relativeStrengthResearch([unknown],input,now).size,0);
});

test('one visible history per call retains horizon-specific validity and expires on correction',()=>{
 const s=stock('600001',.1),input=items([s.symbol]);
 s.bars[0].corporateAction=true;
 const rank=()=>relativeStrengthResearch([s],input,now).get(s.symbol).map(x=>x.horizon);
 assert.deepEqual(rank(),[5,10]);
 s.bars[0].corporateAction=false;
 assert.deepEqual(rank(),[5,10,20]);
 s.bars.at(-1).availableAt=now+1;
 assert.deepEqual(rank(),[5,10]);
 assert.ok(relativeStrengthResearch([s],input,now).get(s.symbol).every(x=>
  x.observedThrough===s.bars.at(-2).date&&x.previousObservedThrough===s.bars.at(-3).date));
});

test('late source clocks, revisions and non-final bars require a visible model receipt before RPS uses them',()=>{
 for(const patch of [{revisedAt:now+1},{revisedAt:now-1000},{quoteAt:now+1},{final:false}]){
  const s=stock('600001',.1);
  Object.assign(s.bars.at(-1),{open:999,high:999.1,low:998.9,close:999,...patch});
  const out=relativeStrengthResearch([s],items([s.symbol]),now).get(s.symbol);
  assert.ok(out.length>0);
  assert.ok(out.every(x=>x.observedThrough===s.bars.at(-2).date));
 }
 const covered=stock('600001',.1);
 Object.assign(covered.bars.at(-1),{revisedAt:now-1000,receivedAt:now});
 const out=relativeStrengthResearch([covered],items([covered.symbol]),now).get(covered.symbol);
 assert.ok(out.every(x=>x.observedThrough===covered.bars.at(-1).date));
});

test('mixed per-bar adjustment declarations and corporate actions reject every affected window',()=>{
 for(const mutate of [
  s=>{s.bars.at(-1).priceBasis='qfq';},
  s=>{s.bars.at(-1).adjustmentEvent=true;}
 ]){
  const s=stock('600001',.1);mutate(s);
  assert.equal(relativeStrengthResearch([s],items([s.symbol]),now).has(s.symbol),false);
 }
 const s=stock('600001',.1);s.bars[10].priceBasis='qfq';
 assert.deepEqual(relativeStrengthResearch([s],items([s.symbol]),now).get(s.symbol).map(x=>x.horizon),[5]);
});
