'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {discoverCaptureGaps,discoverCaptures}=require('../src/core/factor-maturity-manifest');
const {commonCohorts}=require('../src/core/evolution-research-statistics');

test('capture gaps: partial and attempt days visible, training discovery unchanged',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-gaps-'));
 fs.writeFileSync(path.join(dir,'cohort-2026-01-05.json'),'{}');
 fs.writeFileSync(path.join(dir,'capture-attempt-2026-01-06-skip-source-observation-too-old.json'),'{}');
 const g=discoverCaptureGaps(dir);
 assert.deepEqual(g.partialDays,['2026-01-05']);
 assert.deepEqual(g.attemptDays,[{day:'2026-01-06',status:'skip-source-observation-too-old'}]);
 assert.deepEqual(discoverCaptures(dir),[]);
});

test('denominator reconciles; row vs candidate exclusions separated',()=>{
 const rows=[
  {system:'gpt',horizon:5,symbol:'bad'},
  ...Array.from({length:4},()=>({system:'gpt',horizon:5,symbol:'000001',signalDate:'2026-01-05',quality:'演示样本'})),
 ];
 const r=commonCohorts(rows,{asOf:Date.parse('2026-02-01T00:00:00Z'),horizon:5});
 assert.equal(r.denominator.reconciled,true);
 assert.equal(r.denominator.identifiableCandidates,r.denominator.commonCandidates+r.denominator.excludedCandidates);
 assert.equal(r.rowExclusions['test-or-demo-observation'],4);
 assert.equal(r.candidateExclusions['test-or-demo-observation'],undefined);
 const empty=commonCohorts([],{asOf:Date.parse('2026-02-01T00:00:00Z'),horizon:5});
 assert.equal(empty.denominator.reconciled,true);assert.equal(empty.denominator.inputRows,0);
});
