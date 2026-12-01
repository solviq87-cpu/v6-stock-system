'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluateEarlyOpportunity,opportunityLifecycleItems,replayEarlyOpportunity}=require('../src/strategy/early-opportunity-research');
const {prepareSectorRotationResearch,bindSectorRotationResearch}=require('../src/strategy/sector-rotation-history');
const day='2026-11-27',asOf=Date.parse(day+'T15:30:00+08:00');
const dates=Array.from({length:60},(_,i)=>new Date(Date.parse(day+'T00:00:00Z')-(59-i)*86400000).toISOString().slice(0,10));
function stock(){return {symbol:'600001',priceBasis:'unadjusted',bars:dates.map((d,i)=>{
 const quiet=i>=55,c=quiet?10.22+(i-55)*.002:10+(i%3)*.03;
 return {date:d,open:c-.01,close:c,high:quiet?c+.015:10.30,low:quiet?c-.02:9.9,volume:quiet?600:1000,closed:true,knownAt:Date.parse(d+'T15:10:00+08:00')};
 })}}
const quality={usable:true,fresh:true,simulated:false,source:'imported',timestamp:asOf};
const run=(s,extra={})=>evaluateEarlyOpportunity({stock:s,quality,asOf,...extra});
test('pre-breakout watch before a large rise',()=>{const r=run(stock());assert.equal(r.stage,'observe');assert.ok(r.signals.some(x=>x.id==='early_pre_breakout'));assert.equal(r.canTrade,false);assert.equal(r.probability,null);});
test('intraday penetration and close failure dominates watch',()=>{const s=stock(),b=s.bars.at(-1);Object.assign(b,{high:10.7,open:10.4,close:10.05,low:9.98,volume:2200});const r=run(s);assert.equal(r.stage,'risk-review');assert.ok(r.riskSignals.some(x=>x.id==='early_failed_breakout'));});
test('unclosed, late and adjusted bars abstain',()=>{const a=stock();a.bars.at(-1).closed=false;assert.equal(run(a).status,'unknown');const b=stock();b.bars.at(-1).knownAt=asOf+1;assert.equal(run(b).status,'unknown');const c=stock();c.bars[0].priceBasis='qfq';assert.equal(run(c).status,'unknown');});
test('zero volume is not quiet accumulation',()=>{const s=stock();s.bars.at(-1).volume=0;assert.equal(run(s).status,'unknown');});
test('original safety veto dominates positive pattern',()=>{assert.equal(run(stock(),{blockedBySafety:true}).stage,'risk-review');});
test('lifecycle projection retains original patterns without mutating input',()=>{const p={usable:true,matched:[]},e=run(stock()),item={symbol:'600001',patterns:p,earlyResearch:e};const out=opportunityLifecycleItems([item]);assert.equal(p.matched.length,0);assert.ok(out[0].patterns.matched.length>0);assert.equal(item.earlyResearch.stage,'observe');});
test('risk phase adds independent risk and no positive promotion',()=>{const e=run(stock(),{sectorResearch:{status:'descriptive-unverified',riskReview:true,phase:'fading'}});assert.equal(e.stage,'risk-review');const out=opportunityLifecycleItems([{patterns:{usable:true,matched:[]},earlyResearch:e,sectorRotationResearch:{status:'descriptive-unverified',riskReview:true}}]);assert.ok(out[0].patterns.matched.every(x=>x.side==='bearish'));});
test('replay preserves an immature sample and does not claim profitability',()=>{const r=replayEarlyOpportunity({stock:stock(),tradeDates:dates});assert.equal(r.samples.length,1);assert.equal(r.samples[0].outcome,'unknown');assert.equal(r.metrics.unknown,1);assert.equal(r.effectVerified,false);});
const sessions=['2026-11-25','2026-11-26','2026-11-27'],hash='a'.repeat(64);
function rotation(values=[50,60,72]){
 const records=sessions.map((d,i)=>{const observedAt=Date.parse(d+'T15:10:00+08:00'),sector={category:'industry',code:'BK001',name:'板块甲',status:'imported-unverified',
  score:values[i],upPct:values[i],changePct:1,state:'broad-strength',memberCount:10,observedStocks:10,coveragePct:100,memberSetHash:hash,rank:1,rankDenominator:1,limitUpCount:1};
  const common={tradeDate:d,observedAt,status:'imported-unverified',returnMethod:'equal-weight-constituents-proxy',benchmarkMethod:'equal-weight-valid-constituents-universe'};
  return {schemaVersion:1,mode:'dated-sector-research-only',tradeDate:d,observedAt,knownAt:observedAt+1000,status:'imported-unverified',canTrade:false,verifiedLive:false,
   data:{...common,canTrade:false,verifiedLive:false,weightsChanged:false,rankingModified:false,quoteProvider:'declared-quotes',membershipProvider:'declared-members',classificationVersion:'v1',membershipFrozenAt:observedAt-1000,marketQuoteCoveragePct:100,study:{...common,sectors:[sector]}}};
 });
 return {tradeDates:sessions,records};
}
const membership={symbol:'600001',tradeDate:day,source:'declared-members',observedAt:asOf-1000,category:'industry',code:'BK001',name:'板块甲',membershipProvider:'declared-members',classificationVersion:'v1',memberSetHash:hash};
const bind=(p,sector=membership)=>bindSectorRotationResearch(p,{symbol:'600001',sector,asOf});
test('three-session warming and fading are descriptive, not a daily rank',()=>{const a=bind(prepareSectorRotationResearch(rotation(),asOf)),b=bind(prepareSectorRotationResearch(rotation([80,68,55]),asOf));assert.equal(a.phase,'emerging');assert.equal(b.phase,'fading');assert.equal(b.holdingRiskReview,true);assert.equal(a.mainlineVerified,false);});
test('sector membership hash and symbol must match',()=>{const p=prepareSectorRotationResearch(rotation(),asOf);assert.equal(bind(p,{...membership,memberSetHash:'b'.repeat(64)}).status,'unknown');assert.equal(bind(p,{...membership,symbol:'600002'}).status,'unknown');});
test('late or absent archive knowledge abstains',()=>{const a=rotation();a.records[0].knownAt=asOf+1;assert.equal(prepareSectorRotationResearch(a,asOf).status,'unknown');const b=rotation();delete b.records[0].knownAt;assert.equal(prepareSectorRotationResearch(b,asOf).status,'unknown');});
test('changed historical membership cannot establish a phase',()=>{const a=rotation();a.records[0].data.study.sectors[0].memberSetHash='b'.repeat(64);assert.equal(bind(prepareSectorRotationResearch(a,asOf)).status,'unknown');});
