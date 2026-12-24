'use strict';
// Read-only receipt wiring: the already computed research attempt coverage must
// reach the real research governance consumer without changing any existing
// gate, threshold, weight, approval or trade authority.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const {buildIntelligenceResearch}=require('../src/core/intelligence-research');
const {buildGovernance}=require('../src/core/fayo-research-governance');
const {researchCohortCoverage}=require('../src/core/research-cohort-coverage');
const {createResearchGovernanceCache}=require('../src/core/research-governance-cache');
const day='2026-11-10',now=Date.parse(day+'T16:00:00+08:00');
const signalAt=Date.parse(day+'T15:05:00+08:00');
const frozenObservations=[{captureProtocol:'center-hfq-history-v1',market:'CN',code:'600001',day,
 id:'check-1',originCheckId:'origin-1',signalAt,recordedAt:new Date(signalAt).toISOString(),
 values:{'TL-01':1},evidence:{'TL-01':{knownAt:signalAt-1000}}}];
const rows=[{id:'a',market:'CN',code:'600000',day,values:{A:0,B:1}},
 {id:'b',market:'CN',code:'600001',day,values:{A:null,B:2}},
 {id:'c',market:'CN',code:'600000',day,values:{A:1}}];
const alignment={samples:[{...rows[0],returnPct:0,canTrade:false}],
 rejected:[{...rows[1],reason:'unmatured-label'},{...rows[2],reason:'duplicate-symbol-day-check'}]};
const direct=researchCohortCoverage(rows,alignment,['A','B','C']);
const readoutOf=(input,clock=now)=>buildGovernance({factorAttemptCoverage:input,now:clock}).factorAttemptCoverageReadout;
const FLAGS=['canTrade','canNotify','canApprove','productionWeightsChanged','writesAccount'];
const FIELDS=['status','asOf','reason','mode','attempts','aligned','excluded','duplicateChecks',
 'coverage','reasons','factors','note','limitations','researchOnly',...FLAGS];
// Values measured on the clean HEAD 44658d5 tree, before the readout existed.
const HEAD_GOVERNANCE_FINGERPRINT='5eded804dce649738fae6d75f6c4a1dae2a90d42c6165005c052c81b8ca83095';
const HEAD_REPORT_FINGERPRINT='ec9b8b5baefd7be29b52b851cd5c8df2de8efb88f5de1037fec0e0eb97696e22';
const strip=report=>{const {fingerprint,...body}=report;return body;};
const headLike=report=>{const {factorAttemptCoverageReadout,...rest}=report.governance;
 return {...strip(report),governance:rest};};
function unknownShape(readout,reason){
 assert.equal(readout.status,'unknown');
 assert.equal(readout.asOf,now);
 assert.equal(typeof readout.reason,'string');
 assert.match(readout.reason,reason,readout.reason);
 assert.equal(readout.mode,null);
 assert.equal(readout.attempts,null);
 assert.equal(readout.aligned,null);
 assert.equal(readout.excluded,null);
 assert.equal(readout.duplicateChecks,null);
 assert.equal(readout.coverage,null);
 assert.deepEqual(readout.factors,[]);
 assert.deepEqual(Object.keys(readout).sort(),[...FIELDS].sort());
 assert.equal(readout.researchOnly,true);
 for(const flag of FLAGS)assert.equal(readout[flag],false,flag);
 assert.match(readout.note,/描述性尝试覆盖，不是因子晋级、训练批准或交易权限；未知不填 0/);
 assert.ok(readout.limitations.some(x=>/未知不填 0/.test(x)));
}

test('the original producer still emits a bounded observed-coverage source',()=>{
 assert.equal(direct.mode,'research-attempt-coverage-v1');
 assert.equal(direct.status,'observed-coverage');
 assert.equal(direct.attempts,3);
 assert.equal(direct.aligned,1);
 assert.equal(direct.excluded,2);
 assert.equal(direct.duplicateChecks,1);
 assert.equal(direct.coverage,1/3);
 assert.equal(direct.reasons['duplicate-symbol-day-check'],1);
 assert.deepEqual(direct.factors.find(x=>x.factorId==='A'),{factorId:'A',attempts:3,observed:2,unknown:1,
  observedZero:1,aligned:1,notAlignedOrUnknown:2,coverage:1/3});
 assert.equal(direct.canTrade,false);
 assert.equal(direct.canApprove,false);
 assert.equal(direct.productionWeightsChanged,false);
});

test('the real governance consumer projects the same-source descriptive readout',()=>{
 const readout=readoutOf(direct);
 assert.equal(readout.status,'descriptive-unverified');
 assert.equal(readout.asOf,now);
 assert.equal(readout.mode,direct.mode);
 assert.equal(readout.attempts,direct.attempts);
 assert.equal(readout.aligned,direct.aligned);
 assert.equal(readout.excluded,direct.excluded);
 assert.equal(readout.duplicateChecks,direct.duplicateChecks);
 assert.equal(readout.coverage,direct.coverage);
 assert.deepEqual(readout.reasons,{...direct.reasons});
 assert.deepEqual(readout.factors,direct.factors);
 assert.deepEqual(Object.keys(readout).sort(),[...FIELDS.filter(x=>x!=='reason')].sort());
 assert.equal(readout.researchOnly,true);
 for(const flag of FLAGS)assert.equal(readout[flag],false,flag);
 assert.match(readout.note,/不是因子晋级、训练批准或交易权限/);
 // The wiring is on the real research report, not a side channel.
 const report=buildIntelligenceResearch({day,now,frozenObservations});
 const produced=report.governance.factorAttemptCoverageReadout;
 assert.ok(produced,'the governance report must carry the readout');
 const source=report.factors.attemptCoverage;
 assert.equal(source.mode,'research-attempt-coverage-v1');
 assert.equal(source.status,'observed-coverage');
 assert.equal(produced.status,'descriptive-unverified');
 assert.equal(produced.asOf,now);
 assert.equal(produced.mode,source.mode);
 assert.equal(produced.attempts,source.attempts);
 assert.equal(produced.aligned,source.aligned);
 assert.equal(produced.excluded,source.excluded);
 assert.equal(produced.duplicateChecks,source.duplicateChecks);
 assert.equal(produced.coverage,source.coverage);
 assert.deepEqual(produced.reasons,{...source.reasons});
 assert.deepEqual(produced.factors,source.factors);
 assert.deepEqual(produced,readoutOf(source));
 for(const flag of FLAGS)assert.equal(produced[flag],false,flag);
});

test('no-observations and unknown stay unknown, keep their reasons and never zero-fill factors',()=>{
 const empty=researchCohortCoverage([],{samples:[],rejected:[]},['A','B']);
 assert.equal(empty.status,'no-observations');
 assert.equal(empty.factors.length,2);
 assert.equal(empty.coverage,null);
 const none=readoutOf(empty);
 unknownShape(none,/no-observations/);
 assert.deepEqual(none.reasons,{...empty.reasons});
 const broken=researchCohortCoverage(rows,{...alignment,rejected:alignment.rejected.slice(0,1)},['A']);
 assert.equal(broken.status,'unknown');
 assert.equal(broken.attempts,null);
 const unknownBase=readoutOf(broken);
 unknownShape(unknownBase,/unknown-attempt-coverage/);
 assert.deepEqual(unknownBase.reasons,{...broken.reasons});
 const withReasons={...broken,reasons:{'intake-rejected':2}};
 assert.deepEqual(readoutOf(withReasons).reasons,{'intake-rejected':2});
 // Default real report: no observations, 95 catalogue rows stay unobserved.
 const report=buildIntelligenceResearch({day,now});
 assert.equal(report.factors.attemptCoverage.status,'no-observations');
 unknownShape(report.governance.factorAttemptCoverageReadout,/no-observations/);
});

test('tampered status, arithmetic, ratio, duplicate identity, flags, missing input or future now fall back to unknown',()=>{
 const mutate=(fn,input=direct)=>{const copy=structuredClone(input);fn(copy);return copy;};
 const cases=[
  [undefined,/missing-attempt-coverage/],
  [null,/missing-attempt-coverage/],
  [{...direct,mode:'research-attempt-coverage-v2'},/mode/],
  [{...direct,status:'descriptive-unverified'},/status/],
  [mutate(x=>{x.status='observed-coverage';x.attempts=0;}),/status|counts|arithmetic/],
  [mutate(x=>{x.aligned=3;}),/counts/],
  [mutate(x=>{x.reasons['unmatured-label']=-1;}),/reasons/],
  [mutate(x=>{x.factors[0].observed=99;}),/arithmetic/],
  [mutate(x=>{x.factors[0].notAlignedOrUnknown=0;}),/arithmetic/],
  [mutate(x=>{x.factors[0].observedZero=3;}),/arithmetic/],
  [mutate(x=>{x.factors[0].coverage=.9;}),/ratio/],
  [mutate(x=>{x.coverage=Infinity;}),/ratio/],
  [mutate(x=>{x.coverage=Number.NaN;}),/ratio/],
  [mutate(x=>{x.factors[1].factorId=x.factors[0].factorId;}),/identity|ratio|arithmetic/],
  [mutate(x=>{x.canTrade=true;}),/authority-flag/],
  [mutate(x=>{x.canApprove=true;}),/authority-flag/],
  [mutate(x=>{x.productionWeightsChanged=true;}),/authority-flag/],
  [mutate(x=>{x.factors='not-an-array';}),/factors/]
 ];
 for(const [input,expected] of cases){
  const readout=readoutOf(input);
  unknownShape(readout,expected);
  const kept=input?.reasons&&typeof input.reasons==='object'&&Object.values(input.reasons).every(v=>Number.isSafeInteger(v)&&v>=0)?{...input.reasons}:{};
  assert.deepEqual(readout.reasons,kept,'original reasons are kept as a readable cause');
 }
 const future=readoutOf(direct,Date.parse('2099-01-01T00:00:00Z'));
 assert.equal(future.status,'unknown');
 assert.match(future.reason,/future-as-of/);
 assert.equal(future.asOf,Date.parse('2099-01-01T00:00:00Z'));
});

test('existing governance fields and the sealed report fingerprint contract are unchanged',()=>{
 const baseline=buildIntelligenceResearch({day,now});
 const report=buildIntelligenceResearch({day,now,frozenObservations});
 const {factorAttemptCoverageReadout,...rest}=report.governance;
 assert.equal(hash(rest),HEAD_GOVERNANCE_FINGERPRINT);
 assert.equal(hash(headLike(report)),HEAD_REPORT_FINGERPRINT);
 assert.deepEqual(rest.decay,baseline.governance.decay);
 assert.deepEqual(rest.factors,baseline.governance.factors);
 assert.deepEqual(rest.modelComparison,baseline.governance.modelComparison);
 assert.deepEqual(rest.modelHistory,baseline.governance.modelHistory);
 assert.deepEqual(rest.environments,baseline.governance.environments);
 assert.deepEqual(rest.probability,baseline.governance.probability);
 assert.deepEqual(rest.executionAttribution,baseline.governance.executionAttribution);
 assert.deepEqual(rest.industryHorizonReadout,baseline.governance.industryHorizonReadout);
 for(const flag of FLAGS)assert.equal(rest[flag],baseline.governance[flag],flag);
 assert.equal(report.fingerprint,hash(strip(report)));
 assert.notEqual(report.fingerprint,HEAD_REPORT_FINGERPRINT,'only the new descriptive field changes the fingerprint');
 assert.match(report.fingerprint,/^[a-f0-9]{64}$/);
 // The existing projection consumer still accepts the resulting report and
 // still binds only the source fingerprint, day, status and reasons.
 const cache=createResearchGovernanceCache();
 assert.equal(cache.remember(report,{now}),true);
 const projection=cache.read({now});
 assert.equal(projection.sourceFingerprint,report.fingerprint);
 assert.deepEqual(Object.keys(projection).sort(),['asOf','canApprove','canNotify','canTrade','day','mode',
  'productionWeightsChanged','reasons','researchOnly','schemaVersion','sourceFingerprint','status',
  'verifiedDecay','writesAccount'].sort());
});
