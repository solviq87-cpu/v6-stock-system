import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dispatchIntegrated} from '../public/nova/muse-integration-hub.mjs';
import research from '../src/core/wb129-research-evidence.cjs';
import rank from '../src/core/factor-redundancy.js';

test('SYS41 treats unknown hedge weights separately and requires the risk event to match a current holding',()=>{
  const position={code:'603228',qty:100,price:18.6};
  const issue={code:position.code,level:'unknown'};
  const read=extra=>dispatchIntegrated('SYS41',{positions:[position],netAssets:100000,announcementRisks:[issue],...extra});
  for(const hedgeWeightPct of [null,0,100]){
    const r=read({hedgeWeightPct});
    assert.equal(r.state,'code-complete');
    assert.equal(r.acceptance,'not-formally-accepted');
  }
  for(const hedgeWeightPct of [false,NaN,Infinity,-1,101,'20','unknown']){
    assert.equal(read({hedgeWeightPct}).state,'rejected');
  }
  const other={...issue,code:'600884'};
  for(const announcementRisks of ['unknown',[other],[issue,other]]){
    assert.equal(read({announcementRisks}).state,'rejected');
  }
  const two=qty=>read({positions:[position,{code:other.code,qty,price:10}],announcementRisks:[other]});
  assert.equal(two(0).state,'rejected');
  assert.equal(two(100).state,'code-complete');
});

test('unit weights preserve exact mean-rank ties and a zero weight is not silently promoted to one',()=>{
  const rows=Array.from({length:5},(_,i)=>({symbol:String(i),values:{a:i+1,b:5-i}}));
  for(const sample of [rows,rows.slice().reverse()]){
    const equal=research.syntheticScores(sample,['a','b'],{},{});
    assert.deepEqual(equal.scores,[.6,.6,.6,.6,.6]);
    assert.deepEqual(rank.frozenTopKSelection(equal.scores,3).weights,[.6,.6,.6,.6,.6]);
    const one=research.syntheticScores(sample,['a','b'],{},{a:1,b:0});
    assert.deepEqual(rank.frozenTopKSelection(one.scores,3).weights,sample.map(r=>Number(r.values.a>=3)));
  }
});

test('original exchange roster binds as a denominator without claiming any observed prices',async()=>{
  const fs=await import('node:fs');
  const {auditQuoteCoverage}=await import('../src/core/source-coverage-audit.js').then(m=>m.default);
  const input=fs.readFileSync(new URL('../../docs/validation/fayo-product-closure-20261202/exchange-members-20261202.tsv',import.meta.url),'utf8');
  const members=input.trim().split(/\r?\n/).slice(1).map(row=>row.split('\t'));
  const roster=members.map(r=>r[0]);
  assert.equal(members.find(r=>r[0]==='302132')[1],'创业板');
  assert.equal(roster.length,5581);
  const result=auditQuoteCoverage({roster,denominator:roster.length,rows:[]});
  assert.equal(result.rosterBound,true);
  assert.equal(result.covered,0);
  assert.equal(result.missing,5581);
  assert.equal(result.complete,false);
  assert.equal(result.canTrade,false);
});
