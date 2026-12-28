import test from 'node:test';
import assert from 'node:assert/strict';
import {INDICATOR_GROUPS,auditIndicatorGovernance,admitNewIndicator}
  from '../public/nova/muse-indicator-governance.mjs';
test('indicator-governance: 三档台账自洽,research 冻结不挂编号',()=>{
  const a=auditIndicatorGovernance();
  assert.equal(a.ok,true,JSON.stringify(a.problems));
  assert.equal(a.total,20);
  assert.deepEqual(a.counts,{strategy:2,business:6,research:12});
  for(const g of INDICATOR_GROUPS){
    assert.equal(g.mayUpgradeVerdict,false,g.id);
    if(g.tier==='research'){assert.equal(g.noExpansion,true,g.id);
      assert.deepEqual(g.taskRefs,[],g.id);}
    if(g.tier==='strategy')assert.ok(g.taskRefs.length>0,g.id);
  }
});
test('indicator-governance: 无依据/重复/重叠的新指标拒绝准入',()=>{
  assert.equal(admitNewIndicator({id:'stochastic',taskRefs:[]}).admitted,false);
  assert.equal(admitNewIndicator({id:'keltner',taskRefs:['EV02']}).admitted,false);
  assert.equal(admitNewIndicator({id:'newX',taskRefs:['EV02'],
    overlapsExisting:true}).admitted,false);
  assert.equal(admitNewIndicator({id:'newX',taskRefs:['EV02']}).admitted,true);
  assert.equal(admitNewIndicator(null).admitted,false);
});
test('indicator-governance: 篡改台账被审计发现',()=>{
  const bad=INDICATOR_GROUPS.map(g=>g.id==='keltner'
    ?{...g,taskRefs:['EV02'],noExpansion:false,mayUpgradeVerdict:true}:g);
  const a=auditIndicatorGovernance(bad);
  assert.equal(a.ok,false);assert.ok(a.problems.length>=3);
});
