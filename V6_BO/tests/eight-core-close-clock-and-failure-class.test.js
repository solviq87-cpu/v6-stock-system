'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {closedResearchBarClock}=require('../src/strategy/research-context-evidence');
const {prepareDatedResearchStock}=require('../src/strategy/dated-research-stock');
const {evaluateEarlyOpportunity,replayEarlyOpportunity}=require('../src/strategy/early-opportunity-research');
const d='2026-11-27',t=Date.parse(d+'T15:30:00+08:00'),close=Date.parse(d+'T15:00:00+08:00');
const bar=(date=d)=>({date,open:10,high:10.3,low:9.9,close:10,volume:1000,priceBasis:'unadjusted',closed:true,
 knownAt:Date.parse(date+'T15:05:00+08:00'),isST:false,suspended:false,tradable:true});
test('closed bar uses latest declared receipt, never earlier alias',()=>{const b={...bar(),receivedAt:close+600000,recordedAt:close+900000};assert.equal(closedResearchBarClock(b,t),close+900000);assert.equal(closedResearchBarClock(b,close+899999),null);});
test('incomplete, pre-close, invalid and conflicting clock declarations abstain',()=>{for(const patch of [{complete:false},{isClosed:false},{knownAt:close-1,receivedAt:t},{sourceTimestamp:close-1},{availableAt:'bad'},{date:'2026-11-31'}])assert.equal(closedResearchBarClock({...bar(),...patch},t),null);});
test('no earlier historical bar is implicitly declared final or available',()=>{const s={symbol:'600001',priceBasis:'unadjusted',bars:[bar('2026-11-26'),bar()]};assert.equal(prepareDatedResearchStock(s,1,'imported',t).researchInputStatus,'declared-unverified');delete s.bars[0].knownAt;assert.equal(prepareDatedResearchStock(s,1,'imported',t).researchInputStatus,'unknown');});
function stock(){return {symbol:'600001',priceBasis:'unadjusted',bars:Array.from({length:65},(_,i)=>{const date=new Date(Date.parse(d+'T00:00:00Z')-(59-i)*86400000).toISOString().slice(0,10);return bar(date);})};}
test('corporate action record or incomplete prior daily bar cannot enter early pattern research',()=>{for(const patch of [{corporateAction:{actionId:'example'}},{complete:false},{knownAt:null}]){const s=stock();s.bars=s.bars.slice(0,60);Object.assign(s.bars[0],patch);const r=evaluateEarlyOpportunity({stock:s,quality:{usable:true,fresh:true,simulated:false,source:'imported',timestamp:t},asOf:t});assert.equal(r.status,'unknown');}});
test('a later price event does not turn an independent original risk veto into a missed eligible signal',()=>{const s=stock();s.bars[59].isST=true;s.bars[60].close=10.8;s.bars[60].high=10.9;const r=replayEarlyOpportunity({stock:s,tradeDates:s.bars.map(b=>b.date),horizon:5,targetPct:6,asOf:Date.parse(s.bars.at(-1).date+'T16:00:00+08:00')});assert.equal(r.samples[0].failureClass,'independent-risk-veto');assert.equal(r.samples[0].outcome,'event');assert.equal(r.metrics.riskVetoEvents,1);assert.equal(r.metrics.misses,0);});

test('replay excludes decisions after cutoff and future price edits cannot alter attempts',()=>{
 const s=stock(),dates=s.bars.map(b=>b.date);
 const before=replayEarlyOpportunity({stock:s,tradeDates:dates,asOf:t});
 assert.equal(before.samples.length,1);
 assert.equal(before.samples[0].date,d);
 assert.equal(before.samples[0].outcome,'unknown');
 assert.equal(before.review.nonOverlappingWindowCount,1);
 s.bars[60].high=-1;
 const after=replayEarlyOpportunity({stock:s,tradeDates:dates,asOf:t});
 assert.deepEqual(after,before);
});
test('a session before its 15:30 decision is not counted as a missed attempt',()=>{
 const s=stock(),r=replayEarlyOpportunity({stock:s,tradeDates:s.bars.map(b=>b.date),asOf:t-1});
 assert.equal(r.status,'descriptive-replay');
 assert.equal(r.samples.length,0);
});
test('strict portfolio comparison rejects bars unknown at its evaluation cutoff',()=>{
 const {compareStrategyResearch}=require('../src/strategy/walk-forward-policy-adapter');
 const s=stock();s.bars=s.bars.slice(0,60);s.bars.at(-1).receivedAt=t+1;
 const input={stocks:[s],source:'imported',tradingDates:s.bars.map(b=>b.date),universeHistory:[{}],asOf:t};
 assert.throws(()=>compareStrategyResearch(input),/截点后或未确认收盘/);
});
test('strict portfolio comparison rejects future market decisions and misaligned series',()=>{
 const {compareStrategyResearch}=require('../src/strategy/walk-forward-policy-adapter');
 const s=stock();s.bars=s.bars.slice(0,60);
 const input={stocks:[s],source:'imported',tradingDates:s.bars.map(b=>b.date),universeHistory:[{}],asOf:t};
 assert.throws(()=>compareStrategyResearch({...input,marketEvidenceByDate:[{date:d,snapshot:{date:d},scoreDate:d,decisionAt:t+1}]}),/决策晚于比较截点/);
 const other={...s,symbol:'600002',bars:s.bars.slice(1)};
 assert.throws(()=>compareStrategyResearch({...input,stocks:[s,other]}),/交易日历不完全对齐/);
});
