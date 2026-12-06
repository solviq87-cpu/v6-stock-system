'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateMultiStrategy } = require('../src/core/multi-strategy-engine');

const strongRule={field:'trendScore',op:'>=',value:60,weight:100};

test('invalid minimum-score configuration cannot create a winning strategy', () => {
  for (const minScore of [undefined,null,'',-1]) {
    const result=evaluateMultiStrategy({
      snapshot:{trendScore:90,riskScore:0},
      strategies:[{name:'broken',family:'trend',rules:[strongRule],minScore}]
    });
    assert.equal(result.pass,false);
    assert.equal(result.finalScore,0);
    assert.equal(result.strategies[0].adjusted,0);
    assert.equal(result.topDrivers.length,0);
  }
});

test('invalid strategy does not artificially increase a valid strategy score', () => {
  const result=evaluateMultiStrategy({
    snapshot:{trendScore:90,riskScore:0},
    strategies:[
      {name:'valid',family:'trend',rules:[strongRule],minScore:100},
      {name:'broken',family:'trend',rules:[strongRule]}
    ]
  });
  assert.equal(result.strategies.find(s=>s.name==='broken').adjusted,0);
  assert.equal(result.strategies.find(s=>s.name==='valid').pass,true);
  assert.deepEqual(result.topDrivers.map(s=>s.strategy),['valid']);
  assert.equal(result.finalScore,50);
});

test('empty and zero-hit strategies never appear as winners', () => {
  const result=evaluateMultiStrategy({
    snapshot:{trendScore:40,riskScore:0},
    strategies:[
      {name:'empty',family:'trend',rules:[],minScore:0},
      {name:'miss',family:'trend',rules:[strongRule],minScore:0}
    ]
  });
  assert.equal(result.pass,false);
  assert.deepEqual(result.topDrivers,[]);
});

test('L29 same display name keeps distinct strategy identities and original contrary conditions without changing score',()=>{
 const {buildStrategyReport}=require('../src/core/strategy-report');
 const {evaluateStrategy}=require('../src/core/strategy-engine');
 const snapshot={trendScore:90,riskScore:0,loss:5};
 const strategies=[
  {id:'alpha',name:'同名',family:'trend',minScore:50,rules:[{id:'hit',...strongRule},{id:'miss',field:'trendScore',op:'<',value:30,weight:20},{id:'unknown',field:'missing',op:'>',value:0,weight:10}]},
  {id:'beta',name:'同名',family:'trend',minScore:50,rules:[{id:'hit',...strongRule},{id:'risk',field:'loss',op:'>',value:0,weight:-10}]}
 ];
 const r=evaluateMultiStrategy({snapshot,strategies});
 assert.equal(r.pass,true);assert.equal(r.finalScore,100);
 assert.deepEqual(r.strategies.map(x=>x.strategyId),['alpha','beta']);
 assert.equal(new Set(r.topDrivers.map(x=>x.strategyIdentity)).size,2);
 const [alpha,beta]=r.strategies;
 assert.deepEqual(alpha.counterEvidence.map(x=>[x.id,x.status,x.observedValue]),[['miss','condition-not-met',90],['unknown','input-unavailable',null]]);
 assert.deepEqual(beta.counterEvidence.map(x=>[x.id,x.status,x.observedValue]),[['risk','negative-weight-match',5]]);
 assert.equal(Object.hasOwn(evaluateStrategy(snapshot,strategies[0]),'counterEvidence'),false,'original direct evaluator contract remains unchanged');
 const lines=buildStrategyReport(r);
 assert.ok(lines.some(x=>x.includes('[alpha]')&&x.includes('输入缺失')));
 assert.ok(lines.some(x=>x.includes('[beta]')&&x.includes('负权重条件命中')));
 const conflict=evaluateMultiStrategy({snapshot,strategies:[strategies[0],{...strategies[1],id:'alpha'}]});
 assert.equal(conflict.pass,false);assert.equal(conflict.finalScore,0);assert.equal(conflict.topDrivers.length,0);
 assert.ok(conflict.strategies.every(x=>x.duplicateIdentity&&x.counterEvidence.length===0));
});
