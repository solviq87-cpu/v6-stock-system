'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareDatedResearchStock}=require('../src/strategy/dated-research-stock');
const day='2026-11-27',asOf=Date.parse(day+'T15:20:00+08:00');
function stock(){return {symbol:'600001',market:'main',priceBasis:'unadjusted',trendScore:100,bars:['2026-11-26',day].map(d=>({date:d,open:10,high:10.1,low:9.9,close:10,volume:1000000,priceBasis:'unadjusted',closed:true,isST:false,suspended:false,tradable:true,knownAt:Date.parse(d+'T15:05:00+08:00'),factorsPublishedAt:d+'T15:10:00+08:00',factors:{trendScore:72,riskScore:20}}))}}
test('uses dated scores and real original knowledge time, not stock-level scores',()=>{const s=stock(),r=prepareDatedResearchStock(s,1,'imported',asOf);assert.equal(r.trendScore,72);assert.equal(r.feed.timestamp,s.bars.at(-1).knownAt);assert.equal(r.researchInputStatus,'declared-unverified');});
test('late factor stays missing and missing original clock abstains',()=>{const s=stock();s.bars.at(-1).factorsPublishedAt=day+'T16:00:00+08:00';assert.equal(prepareDatedResearchStock(s,1,'imported',asOf).trendScore,undefined);delete s.bars.at(-1).knownAt;const r=prepareDatedResearchStock(s,1,'imported',asOf);assert.equal(r.tradable,false);assert.equal(r.feed.timestamp,null);});
test('fixture and unknown status cannot enter dated research',()=>{const s=stock();assert.equal(prepareDatedResearchStock(s,1,'fixture',asOf).tradable,false);delete s.bars.at(-1).isST;assert.equal(prepareDatedResearchStock(s,1,'imported',asOf).tradable,false);});
test('strict dated research hides nested later and unverified factors, and withholds unavailable bar history',()=>{
 const s=stock();
 s.bars[0].factorsPublishedAt=day+'T16:00:00+08:00';
 const visible=prepareDatedResearchStock(s,1,'imported',asOf);
 assert.equal(visible.bars[0].factors,undefined);
 assert.equal(visible.bars[1].factors.trendScore,72);
 assert.equal(s.bars[0].factors.trendScore,72);
 delete s.bars[1].factorsPublishedAt;
 assert.equal(prepareDatedResearchStock(s,1,'imported',asOf).bars[1].factors,undefined);
 s.bars[1].knownAt=asOf+1;
 assert.equal(prepareDatedResearchStock(s,1,'imported',asOf).bars.length,0);
});
