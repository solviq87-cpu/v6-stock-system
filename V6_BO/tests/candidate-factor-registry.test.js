'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {defineCandidateFactor,evaluateCandidateFactor,reboundDeclineCandidateSpec}=
 require('../src/core/candidate-factor-registry');
const {currentResearchCodeFingerprint}=require('../src/core/factor-candidate-prereg');
const {MAX_TRIALS,WINDOW_DAYS}=require('../src/core/factor-global-trial-budget');

const spec=reboundDeclineCandidateSpec();
const at=Date.parse('2026-12-04T16:00:00+08:00');
const session=(tradeDate,indexChangePct,amount)=>({tradeDate,indexChangePct,amount,
 firstKnownAt:Date.parse(tradeDate+'T16:00:00+08:00')});
const sessions=[session('2026-12-01',-4,200),session('2026-12-02',-2,200),
 session('2026-12-03',1,80)];
const sample={symbol:'sh000001',exchange:'SSE',instrumentType:'index',firstKnownAt:at,sessions,
 qs:null,baselineDate:null};
const factor=()=>defineCandidateFactor(spec).factor;

test('registration requires a real original task, business need, typed inputs, formula and consumer',()=>{
 for(const k of ['taskRef','businessNeed','rationale','inputs','formula','formulaRef',
  'boundaries','consumer','explainableBy','version']){
  const bad={...spec};delete bad[k];
  assert.equal(defineCandidateFactor(bad).ok,false,k);
 }
 assert.equal(defineCandidateFactor(null).ok,false);
 assert.equal(defineCandidateFactor({...spec,taskRef:'DTL-22.b'}).reason,'UNKNOWN_TASK_REF');
 assert.equal(defineCandidateFactor({...spec,businessNeed:'虚构业务'}).reason,'BUSINESS_NEED_MISMATCH');
 assert.equal(defineCandidateFactor({...spec,reusedModules:['src/core/not-present.js']}).reason,'REUSED_MODULE_MISMATCH');
 assert.equal(defineCandidateFactor({...spec,consumer:'V6_BO/tests/candidate-factor-registry.test.js'}).reason,'CONSUMER_MISMATCH');
 assert.equal(defineCandidateFactor({...spec,formulaRef:'caller.compute'}).reason,'FORMULA_BINDING_MISMATCH');
 assert.equal(defineCandidateFactor({...spec,inputs:['volume','avgVolume20']}).reason,'INPUT_SCHEMA_MISMATCH');
});

test('arbitrary compute functions cannot masquerade as original shadow-worker candidates',()=>{
 assert.equal(defineCandidateFactor({...spec,compute:s=>s.volume/s.avgVolume20}).reason,'ARBITRARY_COMPUTE_REJECTED');
 assert.equal(defineCandidateFactor({...spec,compute:undefined}).reason,'ARBITRARY_COMPUTE_REJECTED');
 assert.equal(defineCandidateFactor({...spec,version:'v1'}).reason,'INVALID_VERSION');
});

test('the real 22.b candidate is bound to its original module and closeIndexPath consumer',()=>{
 const r=defineCandidateFactor(spec);
 assert.equal(r.ok,true);
 assert.equal(r.factor.id,'22.b:0.1.0');
 assert.equal(r.factor.taskRef,'22.b');
 assert.deepEqual(r.factor.reusedModules,['src/core/observed-market-regime.js']);
 assert.equal(r.factor.consumer,'src/core/close-shanghai-index.js#closeIndexPath');
 assert.equal(r.factor.formulaRef,'observed-market-regime.projectReboundDeclineClassification');
 assert.equal(Object.hasOwn(r.factor,'compute'),false);
 assert.equal(r.factor.status,'shadow-candidate');
 assert.equal(r.factor.evaluationMode,'original-projection-descriptive-only');
 assert.equal(r.factor.promoted,false);
 assert.equal(r.factor.validated,false);
 assert.equal(r.factor.canTrade,false);
 assert.equal(r.factor.canNotify,false);
});

test('the existing shadow research fingerprint and global budget remain the only promotion path',()=>{
 const f=factor();
 assert.equal(f.researchGate.researchCodeFingerprint,currentResearchCodeFingerprint());
 assert.equal(f.researchGate.windowTradingDays,WINDOW_DAYS);
 assert.equal(f.researchGate.maxTrials,MAX_TRIALS);
 assert.equal(f.researchGate.preregistered,false);
 assert.equal(f.researchGate.holdoutInspected,false);
 assert.equal(f.researchGate.trialBudgetConsumed,false);
 assert.equal(f.researchGate.workerCompatible,false);
 assert.equal(f.shadowWorkerEligible,false);
 assert.equal(f.promotionEligible,false);
});

test('a legally knowable index sample is evaluated by the original 22.b formula',()=>{
 const r=evaluateCandidateFactor(factor(),{decisionAt:at,samples:[sample]});
 assert.equal(r.status,'evaluated');
 assert.equal(r.evaluated,1);
 assert.equal(r.results[0].identity,'SSE:sh000001:index');
 assert.equal(r.results[0].value,0.4);
 assert.equal(r.results[0].state,'observed');
 assert.equal(r.results[0].projection.classification,'unknown');
 assert.equal(r.results[0].projection.reason,'qs-falsifiable-definition-not-declared');
 assert.deepEqual(r.results[0].projection.originalConditions,['22.b']);
 assert.equal(r.holdoutInspected,false);
 assert.equal(r.trialBudgetConsumed,false);
 assert.equal(r.promoted,false);
 assert.equal(r.canTrade,false);
});

test('QS thresholds are passed to the original classifier rather than reimplemented locally',()=>{
 const qs={weakReboundMaxPct:3,trendRepairMinPct:5,trueReversalMinPct:10,
  shrinkVolumeRatioMax:0.7,expandVolumeRatioMin:1.5,riskReleaseDeclinePct:-5,
  confirmationSessions:3,breadthConfirmRatioMin:0.6};
 const r=evaluateCandidateFactor(factor(),{decisionAt:at,samples:[{...sample,qs}]});
 assert.equal(r.results[0].projection.classification,'weak-rebound');
});

test('security identity requires an explicit instrument type and matching exchange',()=>{
 const f=factor();
 for(const row of [
  {...sample,symbol:'not-a-security'},
  {...sample,symbol:'000001',instrumentType:'stock'},
  {...sample,instrumentType:'unknown'},
  {...sample,exchange:'SZSE'}
 ])assert.equal(evaluateCandidateFactor(f,{decisionAt:at,samples:[row]}).rejected[0].reason,'INVALID_IDENTITY');
 const validButWrongStock={...sample,symbol:'600000',instrumentType:'stock'};
 assert.equal(evaluateCandidateFactor(f,{decisionAt:at,samples:[validButWrongStock]}).rejected[0].reason,
  'IDENTITY_BINDING_MISMATCH');
});

test('invalid and future first-known clocks are distinguished and never evaluated',()=>{
 const f=factor();
 const future=evaluateCandidateFactor(f,{decisionAt:at,samples:[{...sample,firstKnownAt:at+1}]});
 assert.equal(future.rejected[0].reason,'FUTURE_LEAK');
 assert.equal(future.evaluated,0);
 const invalid=evaluateCandidateFactor(f,{decisionAt:at,samples:[{...sample,firstKnownAt:'not-a-clock'}]});
 assert.equal(invalid.rejected[0].reason,'INVALID_FIRST_KNOWN_AT');
 assert.equal(invalid.status,'insufficient-evidence');
});

test('missing input stays unknown while wrong input types are rejected without coercion',()=>{
 const f=factor(),without={...sample};delete without.sessions;
 const missing=evaluateCandidateFactor(f,{decisionAt:at,samples:[without]});
 assert.equal(missing.unknown,1);
 assert.equal(missing.results[0].state,'unknown');
 assert.equal(missing.results[0].value,null);
 assert.deepEqual(missing.results[0].missing,['sessions']);
 assert.equal(missing.imputed,false);
 for(const patch of [{sessions:'200'},{qs:[]},{baselineDate:'2026-02-30'}]){
  const r=evaluateCandidateFactor(f,{decisionAt:at,samples:[{...sample,...patch}]});
  assert.equal(r.rejected[0].reason,'INVALID_INPUT_TYPE');
 }
});

test('formula boundaries retain legal zero amounts but reject negative and non-finite originals',()=>{
 const f=factor();
 const zero=evaluateCandidateFactor(f,{decisionAt:at,samples:[{...sample,
  sessions:[session('2026-12-01',-4,0),session('2026-12-02',-2,0),session('2026-12-03',1,0)]}]});
 assert.equal(zero.results[0].state,'observed');
 assert.equal(zero.results[0].value,null);
 assert.deepEqual(zero.results[0].missing,['volumeRatio']);
 for(const amount of [-1,NaN,Infinity,'200']){
  const rows=[...sessions];rows[2]={...rows[2],amount};
  const r=evaluateCandidateFactor(f,{decisionAt:at,samples:[{...sample,sessions:rows}]});
  assert.equal(r.results[0].state,'unknown');
  assert.equal(r.results[0].value,null);
 }
});

test('an original projection exception is contained and cannot poison a later clean evaluation',()=>{
 const f=factor(),boom=new Proxy({}, {get(){throw Error('boom');}});
 const failed=evaluateCandidateFactor(f,{decisionAt:at,samples:[{...sample,sessions:[boom]}]});
 assert.equal(failed.errors,1);
 assert.equal(failed.results[0].state,'evaluation-error');
 assert.equal(failed.results[0].reason,'ORIGINAL_PROJECTION_EXCEPTION');
 assert.doesNotThrow(()=>evaluateCandidateFactor(f,{decisionAt:at,samples:[sample]}));
 assert.equal(evaluateCandidateFactor(f,{decisionAt:at,samples:[sample]}).evaluated,1);
});

test('duplicate identities, invalid decision clocks and forged factor copies fail closed',()=>{
 const f=factor();
 const duplicate=evaluateCandidateFactor(f,{decisionAt:at,samples:[sample,sample]});
 assert.equal(duplicate.evaluated,1);
 assert.equal(duplicate.rejected[0].reason,'DUPLICATE_SAMPLE');
 assert.equal(evaluateCandidateFactor(f,{decisionAt:'bad',samples:[sample]}).status,'invalid-decision-clock');
 assert.equal(evaluateCandidateFactor({...f},{decisionAt:at,samples:[sample]}).status,'invalid-factor');
 assert.equal(evaluateCandidateFactor(null,{decisionAt:at,samples:[sample]}).status,'invalid-factor');
});

test('the real closeIndexPath consumer returns the registered candidate without granting research promotion',()=>{
 const {closeIndexPath}=require('../src/core/close-shanghai-index');
 const dates=require('../config/research-calendar-2026.json').sessions
  .filter(x=>x.open&&x.date<='2026-12-18').slice(-4).map(x=>x.date);
 const knownAt=Date.parse('2026-12-20T15:00:00+08:00');
 const index={symbol:'sh000001',source:'tencent-index',rawHash:'a'.repeat(64),retrievedAt:knownAt,
  records:dates.map((tradeDate,i)=>({tradeDate,shanghaiClose:[100,98,95,97][i]}))};
 const result=closeIndexPath(index,[4,7,5,10],{day:dates[3]},dates[2],knownAt);
 assert.equal(result.quantityRatio,2);
 assert.equal(result.volumeRatio,null); // quantity is not substituted for amount
 assert.equal(result.candidateFactor.id,'22.b:0.1.0');
 assert.equal(result.candidateFactor.consumer,'src/core/close-shanghai-index.js#closeIndexPath');
 assert.equal(result.candidateFactor.status,'descriptive-unvalidated');
 assert.equal(result.candidateFactor.preregistered,false);
 assert.equal(result.candidateFactor.holdoutInspected,false);
 assert.equal(result.candidateFactor.trialBudgetConsumed,false);
 assert.equal(result.candidateFactor.shadowWorkerEligible,false);
 assert.equal(result.candidateFactor.promotionEligible,false);
 assert.equal(result.canTrade,false);
 assert.equal(result.canNotify,false);
 assert.equal(closeIndexPath({...index,retrievedAt:knownAt+1},[4,7,5,10],
  {day:dates[3]},dates[2],knownAt),null);
});
