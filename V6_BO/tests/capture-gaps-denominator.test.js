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

const {SYSTEMS}=require('../src/core/independent-strategy-attribution');
const day=i=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10);
const at=i=>Date.parse(day(i)+'T16:30:00+08:00');
const cohortRows=()=>SYSTEMS.map((system,j)=>({system,symbol:'600000',signalDate:day(0),
 entryDate:day(1),exitDate:day(6),signalAt:at(0),recordedAt:at(0)+1,outcomeKnownAt:at(6),
 provider:'tencent',priceBasis:'unadjusted',version:'native-v1',regime:'range',horizon:5,
 costFingerprint:'a'.repeat(64),scopeFingerprint:'b'.repeat(64),
 verdict:j===0?'pass':'fail',status:'paper-estimate',netReturnPct:2,priceReturnPct:2.5,
 benchmarkReturnPct:1,runId:'frozen/'+j}));
test('identifiable candidate excluded before grouping stays in denominator disclosure',()=>{
 // All four rows demo-marked: candidate never reaches grouping. It must be
 // disclosed as seen-but-excluded, not vanish while reconciled reads true.
 const demo=cohortRows().map(r=>({...r,quality:'演示样本'}));
 const r=commonCohorts(demo,{asOf:at(100),horizon:5});
 assert.equal(r.denominator.identifiableCandidates,0);
 assert.equal(r.denominator.identifiableCandidatesSeen,1);
 assert.equal(r.denominator.candidatesExcludedBeforeGrouping,1);
 assert.equal(r.denominator.reconciled,true);
 assert.equal(r.denominator.inputRows,
   r.denominator.rowExclusionTotal+r.denominator.candidateMemberRows);
});
test('row-level identity counts collapsed identical duplicates',()=>{
 const rows=cohortRows();rows.push({...rows[0]});
 const r=commonCohorts(rows,{asOf:at(100),horizon:5});
 assert.equal(r.denominator.commonCandidates,1);
 assert.equal(r.denominator.duplicateIdenticalRows,1);
 assert.equal(r.denominator.candidateMemberRows,5);
 assert.equal(r.denominator.inputRows,
   r.denominator.rowExclusionTotal+r.denominator.candidateMemberRows);
 assert.equal(r.denominator.reconciled,true);
});

const {captureRecoveryPlan,recordCaptureGaps}=
 require('../src/core/factor-daily-research-cycle');
test('recovery plan: captured attempt day is history, recorded gaps stay disclosed',()=>{
 const cov={status:'enumerated',missingCaptureDays:['2026-01-06'],
  partialCaptureDays:[],recordedGapDays:['2026-01-06'],
  attemptDays:[{day:'2026-01-05',status:'blocked-source-or-signal-evidence'}]};
 const plan=captureRecoveryPlan(cov,{asOf:'2026-01-07',status:'ready'},'observe');
 assert.equal(plan.action,'historical-capture-gaps-recorded');
 assert.deepEqual(plan.blockedAttemptDays,[]);
 assert.deepEqual(plan.remainingMissingDays,['2026-01-06']);
 const unknown=captureRecoveryPlan({status:'unknown-inspect-failed',
  missingCaptureDays:null,partialCaptureDays:[],attemptDays:[]},
  {asOf:'2026-01-07',status:'ready'},'capture');
 assert.equal(unknown.action,'establish-capture-accumulation-start');
 assert.equal(unknown.remainingMissingDays,null);
});
test('gap records idempotent and conflict fail-closed',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-gaprec-'));
 const config={captureDir:dir};
 const first=recordCaptureGaps(config,['2026-01-06'],1000);
 assert.deepEqual(first.recorded,['2026-01-06']);
 const before=fs.readFileSync(path.join(dir,'capture-gap-2026-01-06.json'),'utf8');
 const again=recordCaptureGaps(config,['2026-01-06'],2000);
 assert.deepEqual(again.existing,['2026-01-06']);
 assert.equal(fs.readFileSync(path.join(dir,'capture-gap-2026-01-06.json'),'utf8'),before);
 assert.deepEqual(discoverCaptureGaps(dir).recordedGapDays,['2026-01-06']);
 fs.writeFileSync(path.join(dir,'capture-gap-2026-01-07.json'),'{}');
 assert.throws(()=>recordCaptureGaps(config,['2026-01-07'],3000),/完整性不一致/);
});
