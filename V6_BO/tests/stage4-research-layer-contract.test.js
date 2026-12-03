'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Task=require('../src/core/research-task-contract');
test('S4-I05-001 unavailable reverse directions cannot certify high confidence in the offline candidate',()=>{
 const input={opportunityId:'sealed-one',upsideEvidenceIds:['source-one'],downsideChecked:{knownRisks:'not-available',riskGate:'not-available',sectorDecline:'not-available',counterExamples:'not-available'},unverifiedDirections:[],confidence:'high'};
 const r=Task.checkReverseEvidence(input);
 assert.equal(r.verdict,'confidence-downgrade-required');
 assert.deepEqual(r.unverified,['knownRisks','riskGate','sectorDecline','counterExamples']);
 assert.deepEqual(input.unverifiedDirections,[],'no mutation of supplied research evidence');
});
