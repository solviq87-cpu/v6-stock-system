'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createResearchTaskSchema,checkReverseEvidence}=require('../src/core/research-task-contract');
const NOW=Date.parse('2026-12-03T10:00:00+08:00');
const schema=createResearchTaskSchema({allowedFields:['strategyId','mode','budgetMs','asOf'],enums:{mode:['replay','shadow']},maxBudgetMs:30000,registeredStrategies:['fourteen-rules','eight-char']});
test('I03 未知字段/枚举越界/未登记策略/超预算一律拒绝，合法任务通过且不授权执行',()=>{
 assert.ok(schema);
 const ok=schema.validate({strategyId:'fourteen-rules',mode:'replay',budgetMs:5000,asOf:NOW});
 assert.equal(ok.status,'accepted');assert.equal(ok.normalized.budgetMs,5000);
 assert.ok(ok.note.includes('不')===false||ok.note.includes('仍须'),'acceptance is structural only');
 assert.equal(schema.validate({strategyId:'fourteen-rules',hack:'rm -rf'}).reason,'unknown-fields','任意文本字段不得进入');
 assert.equal(schema.validate({strategyId:'fourteen-rules',mode:'live-trade'}).reason,'enum-violation');
 assert.equal(schema.validate({strategyId:'my-own-strategy'}).reason,'unregistered-strategy','未登记策略不能触发');
 assert.equal(schema.validate({strategyId:'fourteen-rules',budgetMs:999999}).reason,'budget-exceeded');
 assert.equal(schema.validate({strategyId:'fourteen-rules',asOf:-5}).reason,'invalid-time');
 assert.equal(schema.validate('run everything').reason,'task-not-object');
 assert.equal(createResearchTaskSchema({allowedFields:[],registeredStrategies:['x']}),null);
});
test('I05 反向证据四方向未核验或有发现时高置信必须降级；禁止捏造平衡',()=>{
 const full=checkReverseEvidence({opportunityId:'opp-1',upsideEvidenceIds:['ev:1'],
  downsideChecked:{knownRisks:'checked-negative',riskGate:'checked-negative',sectorDecline:'checked-negative',counterExamples:'checked-negative'},
  unverifiedDirections:[],confidence:'high'});
 assert.equal(full.status,'ok');assert.equal(full.verdict,'consistent');
 const withRisk=checkReverseEvidence({opportunityId:'opp-2',upsideEvidenceIds:['ev:1'],
  downsideChecked:{knownRisks:'checked-found',riskGate:'checked-negative',sectorDecline:'checked-negative',counterExamples:'not-available'},
  unverifiedDirections:[],confidence:'high'});
 assert.equal(withRisk.verdict,'confidence-downgrade-required');
 assert.deepEqual(withRisk.risksFound,['knownRisks']);
 const unverified=checkReverseEvidence({opportunityId:'opp-3',upsideEvidenceIds:['ev:1'],
  downsideChecked:{knownRisks:'checked-negative',riskGate:'checked-negative',sectorDecline:'checked-negative',counterExamples:'checked-negative'},
  unverifiedDirections:['商誉减值方向未核验'],confidence:'high'});
 assert.equal(unverified.verdict,'confidence-downgrade-required','未核验方向存在时不得高置信');
 const noEvidence=checkReverseEvidence({opportunityId:'opp-4',upsideEvidenceIds:[],
  downsideChecked:{knownRisks:'checked-negative',riskGate:'checked-negative',sectorDecline:'checked-negative',counterExamples:'checked-negative'},
  unverifiedDirections:[],confidence:'high'});
 assert.equal(noEvidence.verdict,'confidence-downgrade-required','零正向证据不得高置信');
 assert.equal(checkReverseEvidence({opportunityId:'opp-5',upsideEvidenceIds:['ev:1'],downsideChecked:{knownRisks:'unknown'},unverifiedDirections:[],confidence:'low'}).reason,'downside-direction-unverified:knownRisks');
});
