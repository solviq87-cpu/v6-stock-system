'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {herfindahl,decomposeSectorChange,indexContribution}=require('../src/core/research-sector-structure');
test('D02 HHI 与有效参与数：单一大权重 vs 广泛参与；缺失覆盖单列',()=>{
 const concentrated=herfindahl([{code:'A',weight:90},{code:'B',weight:5},{code:'C',weight:5}]);
 assert.equal(concentrated.status,'ok');
 assert.ok(concentrated.hhi>0.8&&concentrated.effectiveN<1.3,'one dominant weight');
 const diffuse=herfindahl(Array.from({length:100},(_,i)=>({code:'S'+i,weight:1})));
 assert.ok(Math.abs(diffuse.hhi-0.01)<1e-12&&Math.abs(diffuse.effectiveN-100)<1e-9);
 const partial=herfindahl([{code:'A',weight:1},{code:'B',weight:1},{code:'X',covered:false}]);
 assert.equal(partial.coveredCount,2);assert.deepEqual(partial.missing,['X']);
 assert.ok(partial.note.includes('缺失'));
 assert.equal(herfindahl([{code:'A',weight:-1}]).reason,'invalid-weight');
 assert.equal(herfindahl([{code:'A',weight:0}]).reason,'zero-total-weight');
});
test('D01 成分增删造成口径变化与价格变化分列；新增成分不回填历史',()=>{
 const r=decomposeSectorChange(['A','B','C'],['A','B','D'],{A:10,B:-2,C:-20,D:40});
 assert.equal(r.status,'ok');
 assert.deepEqual(r.added,['D']);assert.deepEqual(r.removed,['C']);
 assert.equal(r.fixedMembershipReturnPct,-4,'full original basket A,B,C: (10-2-20)/3');
 assert.equal(r.stayedMembershipReturnPct,4,'intersection remains separately named, never substituted for original members');
 assert.equal(r.currentBasketReturnPct,16,'current basket A,B,D: (10-2+40)/3');
 assert.equal(r.membershipEffectPct,20,'composition versus fixed original basket contributes +20pp');
 assert.ok(r.note.includes('不回填'));
 const miss=decomposeSectorChange(['A','B'],['A','B'],{A:1});
 assert.equal(miss.reason,'missing-return-for-stayed-member','missing member return is not zero-filled');
});
test('D01 removed member missing stays unknown; complete nonoverlapping baskets remain comparable',()=>{
 const missing=decomposeSectorChange(['A','B','C'],['A','B','D'],{A:10,B:-2,D:40});
 assert.equal(missing.status,'unknown');assert.equal(missing.fixedMembershipReturnPct,null);assert.equal(missing.membershipEffectPct,null);assert.equal(missing.currentBasketReturnPct,16);assert.equal(missing.stayedMembershipReturnPct,4);
 assert.deepEqual(missing.missingOriginalMembers,['C']);
 const replaced=decomposeSectorChange(['A','B'],['C','D'],{A:-10,B:-20,C:10,D:20});
 assert.equal(replaced.status,'ok');assert.equal(replaced.fixedMembershipReturnPct,-15);assert.equal(replaced.currentBasketReturnPct,15);assert.equal(replaced.membershipEffectPct,30);assert.equal(replaced.stayedMembershipReturnPct,null);
 assert.equal(decomposeSectorChange(['A','A'],['A'],{A:1}).reason,'duplicate-member-identity');
});
test('D02 duplicate identity cannot create participation; finite extreme weights remain scale invariant',()=>{
 assert.equal(herfindahl([{code:'A',weight:1},{code:'A',weight:1}]).reason,'duplicate-identity');
 const r=herfindahl([{code:'A',weight:Number.MAX_VALUE},{code:'B',weight:Number.MAX_VALUE}]);
 assert.equal(r.status,'ok');assert.equal(r.hhi,.5);assert.equal(r.effectiveN,2);
 const small=herfindahl([{code:'A',weight:1e-300},{code:'B',weight:1e-300}]);assert.equal(small.hhi,r.hhi);
});
test('D03 成分贡献与未解释残差；等权口径并列；权重不超指数',()=>{
 const r=indexContribution([{code:'A',weight:0.4,returnPct:10},{code:'B',weight:0.3,returnPct:-5},{code:'C',weight:0.2,returnPct:2}],3.4);
 assert.equal(r.status,'ok');
 assert.ok(Math.abs(r.explainedPct-(4-1.5+0.4))<1e-12);
 assert.ok(Math.abs(r.residualPct-(3.4-2.9))<1e-12,'unexplained residual preserved');
 assert.equal(r.top[0].code,'A');
 assert.ok(Math.abs(r.equalWeightedReturnPct-(10-5+2)/3)<1e-12,'equal-weight shown separately');
 assert.equal(indexContribution([{code:'A',weight:0.7,returnPct:1},{code:'B',weight:0.5,returnPct:1}],1).reason,'weights-exceed-index');
 assert.ok(r.note.includes('不等于实际资金流入'));
 assert.equal(indexContribution([{code:'A',weight:.4,returnPct:10},{code:'A',weight:.4,returnPct:10}],8).reason,'duplicate-identity');
 assert.equal(indexContribution([{code:'A',weight:0,returnPct:10}],8).reason,'zero-total-weight');
});
