'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepareStrategyResearch,compareStrategyEnsemble}=require('../src/core/strategy-ensemble-research');
const {evaluateMultiStrategy}=require('../src/core/multi-strategy-engine');
const at=Date.parse('2026-11-27T15:00:00+08:00'),date='2026-11-27',timing={asOf:at-1000,observedAt:at-500,knownAt:at-100};
function market(defensive=false){
 return {snapshot:{date,source:'declared-market',universeSize:5,retrievedAt:at-250,...timing,stocks:Array.from({length:5},(_,i)=>({code:String(600001+i),pctChange:defensive?-2:2,vendorQuoteAt:at-1000}))},
 scores:{...timing,indexTrendScore:defensive?30:90,marketVolumeScore:90,riskScore:defensive?90:10,volatilityScore:defensive?80:30,sentimentScore:90},scoreDate:date,scoreSource:'declared-index'};
}
const raw={riskScore:10,trendScore:80,momentumScore:80};
const rule=field=>({field,op:'>=',value:60,weight:20});
const strategies=[{name:'trend',family:'trend',minScore:25,rules:[rule('trendScore')]},{name:'momentum',family:'momentum',minScore:25,rules:[rule('momentumScore')]}];
const run=(prepared,stock=raw,pack=strategies)=>compareStrategyEnsemble({prepared,raw:stock,strategies:pack});
test('offensive and defensive regimes',()=>{const a=run(prepareStrategyResearch(market(),at)),b=run(prepareStrategyResearch(market(true),at));assert.equal(a.regime,'risk_on');assert.equal(b.regime,'risk_off');assert.ok(a.dynamic.score>a.fixed.score);assert.ok(b.dynamic.score<b.fixed.score);assert.equal(a.fixed.score,b.fixed.score);assert.equal(a.canTrade,false);});
test('duplicate factor discount',()=>{const a=run(prepareStrategyResearch(market(),at));const b=run(prepareStrategyResearch(market(),at),raw,[strategies[0],{...strategies[1],rules:[rule('trendScore')]}]);assert.deepEqual(b.overlapFields,['trendScore']);assert.ok(b.fixed.score<a.fixed.score);assert.equal(b.strategies[0].novelty,.5);});
test('zero caps pause without redistribution',()=>{const x=market();x.familyCaps={trend:0,momentum:0};const a=run(prepareStrategyResearch(x,at));assert.equal(a.fixed.score,0);assert.equal(a.dynamic.pass,false);assert.ok(a.strategies.every(r=>r.status==='paused'));});
test('cap recovery is isolated',()=>{const x=market();x.familyCaps={trend:.25};const a=run(prepareStrategyResearch(x,at));x.familyCaps.trend=1;const b=run(prepareStrategyResearch(x,at));assert.ok(a.fixed.score<b.fixed.score);assert.equal(a.strategies[0].status,'downweighted');});
test('missing or conflicting direct risk abstains',()=>{const p=prepareStrategyResearch(market(),at);assert.equal(run(p,{trendScore:80}).status,'unknown');assert.equal(run(p,{...raw,'风险评分':90}).status,'unknown');});
test('missing fields are not imputed',()=>{const a=run(prepareStrategyResearch(market(),at),{riskScore:10,trendScore:80});assert.equal(a.strategies[1].status,'missing-direct-fields');assert.equal(a.strategies[1].fixed,0);});
test('stale original source clock',()=>{const x=market();x.snapshot.sourceTimestamp=at-1200001;assert.equal(prepareStrategyResearch(x,at).status,'unknown');});
test('stale and duplicate quote coverage',()=>{const x=market();x.snapshot.stocks[0].vendorQuoteAt=at-1200001;x.snapshot.stocks[1].code=x.snapshot.stocks[2].code;assert.equal(prepareStrategyResearch(x,at).status,'unknown');});
test('future or missing knowledge',()=>{const x=market();x.scores.knownAt=at+1;assert.equal(prepareStrategyResearch(x,at).status,'unknown');const y=market();delete y.scores.knownAt;assert.equal(prepareStrategyResearch(y,at).status,'unknown');});
test('fabricated context and invalid cap',()=>{const x=market();x.familyCaps={trend:1.1};assert.equal(prepareStrategyResearch(x,at).status,'unknown');assert.equal(run({status:'declared-aligned-unverified',weights:{trend:100}}).status,'unknown');});
test('unchanged original ensemble',()=>{const before=JSON.stringify({raw,strategies});const original=evaluateMultiStrategy({snapshot:raw,strategies});const {strategyResearch,...legacy}=evaluateMultiStrategy({snapshot:raw,strategies,rawSnapshot:raw,researchContext:prepareStrategyResearch(market(),at)});assert.deepEqual(legacy,original);assert.equal(strategyResearch.status,'research-comparison');assert.equal(JSON.stringify({raw,strategies}),before);});
test('negative rules preserved; duplicate rules fail closed',()=>{const p=prepareStrategyResearch(market(),at);const pack=[{...strategies[0],rules:[rule('trendScore'),{field:'riskScore',op:'>=',value:0,weight:-20}]}];assert.equal(run(p,raw,pack).fixed.score,0);assert.equal(run(p,raw,[{...strategies[0],rules:[rule('trendScore'),rule('trendScore')]}]).status,'unknown');});

test('pausing a duplicated family never boosts remaining shadow contribution',()=>{const pack=[strategies[0],{...strategies[1],rules:[rule('trendScore')]}];const a=run(prepareStrategyResearch(market(),at),raw,pack);const x=market();x.familyCaps={momentum:0};const b=run(prepareStrategyResearch(x,at),raw,pack);assert.equal(b.strategies[0].fixed,a.strategies[0].fixed);assert.ok(b.fixed.score<=a.fixed.score);});

test('optional adaptive policy pauses offensive families during defensive regime without changing fixed lane',()=>{const old=run(prepareStrategyResearch(market(true),at)),x=market(true);x.adaptivePolicy=true;const p=prepareStrategyResearch(x,at),r=run(p);assert.equal(p.policyState,'defensive-pause');assert.equal(p.adaptiveCaps.momentum,0);assert.equal(r.fixed.score,old.fixed.score);assert.ok(r.dynamic.score<=old.dynamic.score);});
test('missing previous session cannot be called recovery',()=>{const x=market();x.adaptivePolicy=true;const p=prepareStrategyResearch(x,at);assert.equal(p.policyState,'limited-observation');assert.equal(p.transition.status,'unknown');assert.equal(p.adaptiveCaps.breakout,.5);});

test('shadow comparison abstains on duplicate explicit identities even across names, versions or paused rows',()=>{
 const p=prepareStrategyResearch(market(),at);
 for(const patch of [{},{name:'different-name',family:'momentum'},{version:'later'},{strategyWeight:0}]){
  const first={...strategies[0],id:'fayo/trend',version:'1'};
  const pack=[first,{...first,...patch}];
  const original=evaluateMultiStrategy({snapshot:raw,strategies:pack});
  assert.ok(original.strategies.every(s=>s.duplicateIdentity));
  const r=run(p,raw,pack);
  assert.equal(r.status,'unknown');assert.equal(r.reason,'duplicate-strategy-identity');
  assert.equal(r.fixed,null);assert.equal(r.dynamic,null);assert.equal(r.canTrade,false);
 }
});
test('shadow comparison shares original legacy identity fallbacks without conflating independent ids',()=>{
 const p=prepareStrategyResearch(market(),at);
 for(const pack of [[strategies[0],structuredClone(strategies[0])],
  [{family:'trend',minScore:25,rules:[rule('trendScore')]},{name:'trend',family:'trend',minScore:25,rules:[rule('trendScore')]}]]){
  assert.equal(run(p,raw,pack).reason,'duplicate-strategy-identity');
 }
 const pack=[{...strategies[0],id:'one'},{...strategies[0],id:'two'}],before=structuredClone(pack);
 const r=run(p,raw,pack);assert.equal(r.status,'research-comparison');
 assert.deepEqual(r.overlapFields,['trendScore']);assert.ok(r.strategies.every(x=>x.novelty===.5));
 assert.deepEqual(pack,before);
});
test('optional duplicate shadow diagnosis does not alter the original official exclusion result',()=>{
 const pack=[{...strategies[0],id:'same'},{...strategies[1],id:'same'}],p=prepareStrategyResearch(market(),at);
 const original=evaluateMultiStrategy({snapshot:raw,strategies:pack});
 const {strategyResearch,...withResearch}=evaluateMultiStrategy({snapshot:raw,strategies:pack,rawSnapshot:raw,researchContext:p});
 assert.deepEqual(withResearch,original);assert.equal(strategyResearch.reason,'duplicate-strategy-identity');
});
test('declared observation time alone is not proof of receipt',()=>{
 const x=market();delete x.snapshot.retrievedAt;
 assert.equal(prepareStrategyResearch(x,at).status,'unknown');
});
test('research coverage only counts qualified quotes even when the 80% gate passes',()=>{
 const x=market();x.snapshot.stocks[0].vendorQuoteAt=at-15001;
 const p=prepareStrategyResearch(x,at);
 assert.equal(p.status,'declared-aligned-unverified');assert.equal(p.coverage,4/5);
 x.snapshot.stocks[1].vendorQuoteAt=at-15000;
 assert.equal(prepareStrategyResearch(x,at).coverage,4/5);
 x.snapshot.stocks[1].vendorQuoteAt--;
 assert.equal(prepareStrategyResearch(x,at).status,'unknown');
});
