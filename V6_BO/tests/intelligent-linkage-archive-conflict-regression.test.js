'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validateHistoricalBars,validateHistoricalBarStructure}=require('../src/strategy/feed-quality');
const {studyPatternOutcomes}=require('../src/strategy/pattern-outcome-study');
const {freezeSignals,evaluateForwardOutcomes}=require('../src/strategy/signal-outcome-journal');
const variants=[...['sourceConflict','quoteSourceConflict','conflict'].flatMap(k=>[true,null,'false',0,1].map(v=>[k,v])),['quoteStatus','conflict'],['evidenceStatus','conflict']];
const day='2026-02-04',target='2026-02-05',at=d=>Date.parse(d+'T15:15:00+08:00');
const mkbar=(date,close=10.5)=>({date,open:10.2,high:10.9,low:10.1,close,volume:1000000});
function fixture(){return {stock:{symbol:'600001',bars:[mkbar('2026-02-03'),mkbar(day)]},item:{symbol:'600001',quality:{usable:true,timestamp:at(day),source:'imported'},patterns:{usable:true,matched:[{id:'red_three_soldiers',side:'bullish',status:'matched'}]}}};}
const freeze=(x,items=[x.item])=>freezeSignals({items,stocks:[x.stock],now:at(day),tradeDates:[day,target,'2026-02-06','2026-02-09']});
const original=freeze(fixture());
const forward=x=>evaluateForwardOutcomes({journal:original.journal,stocks:[x],now:at(target)});
function outcome(){const x=fixture().stock;x.bars.push(mkbar(target,10.6));return x;}
test('structural validation can preserve disputed records but strict research eligibility rejects them',()=>{
 for(const [k,v] of variants){const x=fixture();x.stock.bars[0][k]=v;assert.equal(validateHistoricalBarStructure(x.stock.bars,{requireDates:true}).usable,true);assert.equal(validateHistoricalBars(x.stock.bars,{requireDates:true}).usable,false);}
 const malformed=fixture().stock.bars;malformed[0].close=NaN;assert.equal(validateHistoricalBarStructure(malformed,{requireDates:true}).usable,false);assert.equal(validateHistoricalBars(malformed,{requireDates:true}).usable,false);
});
function studyFixture(n=90){const tradeDates=Array.from({length:n+2},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));let close=10;const bars=tradeDates.slice(0,n).map((date,i)=>{const previous=close,limit=+(previous*1.1).toFixed(2);close=i%7===0?limit:+(previous*1.01).toFixed(2);return {date,open:previous,close,high:Math.min(limit,close+.001),low:previous-.001,volume:10000,amount:200000000,knownAt:Date.parse(date+'T15:01:00+08:00'),statusKnownAt:date+'T09:00:00+08:00',suspended:false,tradable:true,isST:false,corporateAction:false,corporateActionKnownAt:date+'T16:00:00+08:00',limitUpPrice:limit,limitReferencePrice:previous,limitKnownAt:date+'T09:00:00+08:00',noPriceLimit:false};});const asOf=Date.parse(tradeDates[n-1]+'T16:00:00+08:00');return {stock:{symbol:'600001',source:'imported-test',priceBasis:'unadjusted',observedAt:asOf,bars},asOf,tradeDates};}
const study=x=>studyPatternOutcomes(x.stock,{asOf:x.asOf,tradeDates:x.tradeDates});
for(const offset of [-1,-3])test('pattern research preserves explicit unavailable bars without joining formations at '+offset,()=>{
 for(const [k,v] of variants){const x=studyFixture();x.stock.bars.at(offset)[k]=v;const before=structuredClone(x),r=study(x);assert.equal(r.coverage.originalEvidenceVeto.bars,1);assert.equal(r.currentFormation.status,'insufficient-price-evidence');assert.equal(r.currentFormation.date,null);assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);assert.deepEqual(x,before);}
});
test('pattern research retains positive control and still rejects malformed structure',()=>{
 const valid=study(studyFixture());assert.equal(valid.coverage.usableFormations,88);assert.equal(valid.canTrade,false);
 for(const change of [x=>x.stock.bars[2].date=x.stock.bars[1].date,x=>x.stock.bars[2].close=NaN,x=>x.stock.bars[2].date='2025-02-31']){const x=studyFixture();change(x);assert.throws(()=>study(x),/历史OHLCV或日期无效/);}
});
for(const scope of ['target','baseline','stock','feed'])test('frozen horizon records blocked rather than missing for '+scope+' conflicts',()=>{
 assert.equal(original.added.length,1);assert.equal(forward(outcome()).coverage[1].observed,1);
 for(const [k,v] of variants){const x=outcome(),row=scope==='target'?x.bars.at(-1):scope==='baseline'?x.bars.at(-2):scope==='stock'?x:(x.feed={});row[k]=v;const before=structuredClone(x),r=forward(x);assert.equal(r.coverage[1].blocked,1);assert.equal(r.metrics[1].evaluated,0);assert.equal(r.attempts.find(a=>a.horizon===1).reason,'contradictory-or-ineligible-bar');assert.equal(r.canTrade,false);assert.equal(r.canTrain,false);assert.deepEqual(x,before);}
});
for(const scope of ['item','quality','patterns','stock','feed','historical'])test('signal freeze fails closed for '+scope+' conflict',()=>{
 for(const [k,v] of variants){const x=fixture(),row=scope==='item'?x.item:scope==='quality'?x.item.quality:scope==='patterns'?x.item.patterns:scope==='stock'?x.stock:scope==='feed'?(x.stock.feed={}):x.stock.bars[0];row[k]=v;const before=structuredClone(x);assert.equal(freeze(x).added.length,0);assert.deepEqual(x,before);}
});
test('duplicate direct freeze candidates and conflicting pattern or bar identities do not enter the journal',()=>{
 const x=fixture();assert.equal(freeze(x,[x.item,x.item]).added.length,0);
 const a=fixture();a.stock.bars[0].symbol='600002';assert.equal(freeze(a).added.length,0);
 const b=fixture();b.item.patterns.symbol='600002';assert.equal(freeze(b).added.length,0);
 const c=fixture();assert.equal(freeze(c).added.length,1);
});
