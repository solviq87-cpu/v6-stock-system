'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {relativeStrengthResearch}=require('../src/strategy/multihorizon-relative-strength');
const now=Date.parse('2026-12-02T16:00:00+08:00');
function stock(symbol,slope){return {symbol,priceBasis:'unadjusted',bars:Array.from({length:22},(_,i)=>{const date=new Date(Date.UTC(2026,10,1+i)).toISOString().slice(0,10),close=10+i*slope;return {date,open:close,high:close+.1,low:close-.1,close,volume:100,complete:true,availableAt:Date.parse(date+'T15:01:00+08:00')};})};}
const items=codes=>codes.map(symbol=>({symbol,quality:{usable:true,fresh:true,simulated:false}}));
test('same-sample multihorizon ranks preserve ties, refuse duplicated members and leave missing benchmarks unknown',()=>{
 const stocks=[stock('600001',.1),stock('600002',.1),stock('600003',.2)];const out=relativeStrengthResearch(stocks,items(stocks.map(s=>s.symbol)),now);
 const a=out.get('600001').find(r=>r.horizon===5),b=out.get('600002').find(r=>r.horizon===5);assert.equal(a.rank,b.rank);assert.equal(a.percentile,25);assert.equal(a.cohortCount,3);assert.equal(a.benchmarkExcessPct,null);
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
});
