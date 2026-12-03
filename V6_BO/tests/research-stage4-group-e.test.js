'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {hierarchicalShrinkage,weightedEstimate,fitOutOfDistributionBoundary}=require('../src/core/research-group-learning');
const dates=[];for(let t=Date.parse('2026-06-01T00:00:00Z');dates.length<120;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
test('E03 低样本组大幅收缩到总体且标记，高样本组保留自身估计',()=>{
 const groups=[
  {id:'二连板',successes:3,trials:4},      // 低样本 75%
  {id:'首板',successes:210,trials:600},    // 高样本 35%
  {id:'高位板',successes:96,trials:300},   // 32%
  {id:'反包',successes:70,trials:200}      // 35%
 ];
 const r=hierarchicalShrinkage(groups);
 assert.equal(r.status,'ok');
 const low=r.groups.find(g=>g.id==='二连板'),high=r.groups.find(g=>g.id==='首板');
 assert.ok(low.lambda<high.lambda,'low-sample group shrinks more');
 assert.ok(Math.abs(low.shrunkRate-r.grandRate)<Math.abs(low.rawRate-r.grandRate),'pulled toward the grand rate');
 assert.ok(low.note&&low.note.includes('低样本'),'honest low-sample note');
 assert.equal(high.note,null);
 assert.equal(hierarchicalShrinkage([{id:'x',successes:1,trials:1}]).reason,'invalid-groups');
 assert.equal(hierarchicalShrinkage([{id:'a',successes:2,trials:1},{id:'b',successes:0,trials:1}]).reason,'invalid-groups','successes>trials rejected');
});
test('E07 等权/衰减/显式三口径并列；衰减权重提高近期权重且有效样本量下降',()=>{
 const points=dates.slice(0,60).map((d,i)=>({day:d,value:i<50?0.01:0.05,weight:1+i})); // 后10日跳升
 const eq=weightedEstimate(points,{mode:'equal'});
 const dec=weightedEstimate(points,{mode:'decay',halfLifeDays:10});
 const exp=weightedEstimate(points,{mode:'explicit'});
 assert.equal(eq.status,'ok');assert.equal(dec.status,'ok');assert.equal(exp.status,'ok');
 assert.ok(Math.abs(eq.estimate-0.01*50/60-0.05*10/60)<1e-12);
 assert.ok(dec.estimate>eq.estimate,'decay follows the recent regime');
 assert.ok(dec.effectiveN<eq.effectiveN,'decay lowers effective sample size');
 assert.ok(exp.estimate>eq.estimate,'explicit weights honoured');
 assert.equal(weightedEstimate(points,{mode:'decay'}).reason,'invalid-half-life');
 assert.equal(weightedEstimate(points.map(p=>({...p,day:undefined})),{mode:'decay',halfLifeDays:5}).reason,'invalid-points');
});
test('E08 训练围栏识别超范围样本并给出逐特征原因；未见过类别与缺失均拒绝',()=>{
 let s=11;const rand=()=>{s=s*16807%2147483647;return s/2147483647;};
 const train=Array.from({length:200},()=>({turnover:rand()*10,board:['一板','二板','三板'][Math.floor(rand()*3)]}));
 const fit=fitOutOfDistributionBoundary(train,['turnover','board']);
 assert.equal(fit.status,'ok');
 assert.deepEqual(fit.check({turnover:5,board:'二板'}),{inDistribution:true,violations:[],fallback:'none'});
 const out=fit.check({turnover:99,board:'二板'});
 assert.equal(out.inDistribution,false);
 assert.equal(out.violations[0].reason,'outside-training-fence');
 assert.equal(out.fallback,'original-rules','OOD falls back to original rules');
 assert.equal(fit.check({turnover:5,board:'九板'}).violations[0].reason,'unseen-category');
 assert.equal(fit.check({board:'一板'}).violations[0].reason,'missing-or-non-numeric');
 assert.equal(fitOutOfDistributionBoundary(train.slice(0,10),['turnover']).reason,'invalid-training');
});
