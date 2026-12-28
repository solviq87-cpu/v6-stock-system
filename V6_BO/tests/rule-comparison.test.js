'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {coverage,packComparison,compareRuleSystems}=require('../src/strategy/rule-comparison');
const {evaluateCandidate,rankCandidates}=require('../src/strategy/strategy-service');
test('rule coverage separates unknown from failure and computes known pass rate',()=>{
 assert.deepEqual(coverage([{status:'pass'},{status:'unknown'},{status:'fail'}]),
 {total:3,known:2,passed:1,failed:1,unknown:1,coverageRate:0.6667,knownPassRate:0.5});
});
test('GPT pack preserves five independent strategies, weights and original thresholds',()=>{
 const rows=packComparison({trendScore:60,relativeStrengthScore:59});
 assert.equal(rows.length,5);assert.equal(rows[0].weight,1.25);
 assert.equal(rows[0].minScore,55);assert.deepEqual(rows[0].rules.map(r=>r.status),['pass','fail','unknown']);
 assert.equal(rows[0].coverage.coverageRate,0.6667);
});
test('missing Python provenance and absent native contexts are explicitly unavailable',()=>{
 const r=compareRuleSystems({pythonResult:{score:90}});
 assert.equal(r.systems.python.available,false);
 assert.equal(r.systems.fourteen.available,false);
 assert.equal(r.systems.bazi.available,false);
 assert.equal(r.rankingModified,false);
});
test('bazi keeps four insufficient dimensions and neutral baseline distinct from evidence',()=>{
 const r=compareRuleSystems({baziInput:{rows:[]}}).systems.bazi;
 assert.equal(r.coverage.known,0);assert.equal(r.coverage.unknown,4);
 assert.ok(r.dimensions.every(x=>x.status==='unknown'&&x.score===null));
});
test('optional comparison does not change existing candidate ranking or pass result',()=>{
 const stock={code:'000001',price:10};
 const a=evaluateCandidate({stock}),b=evaluateCandidate({stock,factorOptions:{includeRuleComparison:true}});
 assert.equal(a.finalScore,b.finalScore);assert.equal(a.pass,b.pass);
 assert.equal(b.ruleComparison.mode,'independent-research');
 const ranked=rankCandidates({stocks:[stock],factorOptions:{includeRuleComparison:true,ruleScores:{trendScore:99}}});
 assert.equal(ranked[0].ruleComparison.systems.gpt[0].coverage.known,0);
});

test('FN115 comparison binds every system independently and does not infer missing identities from the request',()=>{
 const symbol='600884',date='2026-12-18';
 const input={symbol,date,myrulesInput:{stock:{code:symbol,price:10},rows:[{date}]},
  baziInput:{code:symbol,date,rows:[]},scores:{symbol,date,trendScore:80},
  pythonResult:{symbol,date,provenance:'test-only',rules:[1,2,3].map(i=>({id:'round-'+i,status:'unknown'}))}};
 const out=compareRuleSystems(input);
 assert.deepEqual(out.identity,{symbol,date,status:'declared-aligned',unbound:[],verifiedLive:false});
 assert.equal(out.interpretation.combinedScore,null);
 assert.equal(out.rankingModified,false);
 const missing=compareRuleSystems({...input,scores:{trendScore:80}});
 assert.equal(missing.identity.status,'incomplete-identity');
 assert.deepEqual(missing.identity.unbound,['gpt']);
 assert.equal(missing.systems.gpt[0].rules[0].observed,80);
 for(const edit of [
  x=>x.code='000001',x=>x.tradeDate='2026-12-17',x=>x.scores.date='2026-12-16',
  x=>x.pythonResult.rules[1].symbol='600000',x=>x.baziInput.code='600000',
  x=>x.myrulesInput.rows.unshift({date:'2026-12-17',symbol:'600000'}),
  x=>x.myrulesInput.rows.unshift({date:'2026-12-19'}),
  x=>x.pythonResult.date='2026-12-17'
 ]){
  const copy=structuredClone(input);edit(copy);
  assert.throws(()=>compareRuleSystems(copy),/四体系/);
 }
});
