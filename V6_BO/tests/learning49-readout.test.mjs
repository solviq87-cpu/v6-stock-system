import test from 'node:test';
import assert from 'node:assert/strict';
import {learningCardFacts,projectLearningFusion,projectLearningProgress,projectLearningRuntime,learningRuntimeRefusal} from '../public/nova/learning-readout.mjs';
import integrity from '../src/core/learning-outcome-integrity.js';

test('empty learning and fusion reads preserve unknown metrics and do not describe an empty update as a result',()=>{
 const ran={pending:0,attempted:0,fetched:0,resolved:0};
 const operation={kind:'force',state:'success',newOutcomes:0};
 const data={ok:true,status:integrity.status([],operation),ran};
 assert.match(projectLearningProgress(data,true).issue,/没有到期证据/);
 assert.match(projectLearningProgress(data).issue,/暂无已登记/);
 assert.throws(()=>projectLearningProgress({...data,ran:{...ran,resolved:0,fetched:1}},true),/回执/);
 const report={kind:'historical-event-frequency',calibrationCertified:false,independentHoldout:false,ready:false,fusedN:0,
  rows:[{bucket:'40-49',rawN:0,rawRate:null,fusedN:0,fusedRate:null}]};
 assert.match(projectLearningFusion({ok:true,report}).issue,/样本不足/);
 assert.throws(()=>projectLearningFusion({ok:true,report:{...report,rows:[{...report.rows[0],rawRate:0}]}}),/回执/);
});

test('private capacity and last successful preflight are available without promoting the disabled or refused model',()=>{
 const checkedAt=Date.parse('2026-12-18T15:00:00+08:00');
 const clock=value=>new Date(value).toISOString();
 const capacity={scope:'declared-worker-v8-old-generation-only',active:1,maxWorkers:1,
  declaredOldGenerationSizeMb:192,hostCapacityCertified:false,paused:true};
 const result={schemaVersion:1,mode:'v6-learning-runtime-preflight',checkedAt,readOnly:true,researchOnly:true,
  canTrade:false,productionWeightsChanged:false,productionReady:null,overall:'unconfigured',
  model:{status:'disabled',inferenceVerified:false},capacity,lastSuccessfulCheck:null};
 const lastRun={researchOnly:true,canTrade:false,productionWeightsChanged:false,checkTime:checkedAt};
 const cards=value=>['C21','C32'].map(id=>learningCardFacts(id,{'/api/research/learning-runtime':{ok:true,result:value}},clock));
 assert.ok(cards({...result,lastRun}).every(lines=>lines.length));
 for(const flag of ['canTrade','canNotify','autoPromotion','eligibleForPromotion','productionWeightsChanged','productionStrategyChanged','verifiedLive','shadowOnly']){
  const conflict={[flag]:flag!=='shadowOnly'};
  for(const value of [{...result,...conflict},{...result,lastRun:{...lastRun,...conflict}}]){
   assert.throws(()=>projectLearningRuntime({ok:true,result:value},clock),/回执/);
   assert.deepEqual(cards(value),[[],[]]);
  }
 }
 const read=projectLearningRuntime({ok:true,result},clock,true);
 assert.match(read.issue,/未启用/);
 assert.ok(read.evidence.includes('生产就绪 · 未验证'));
 assert.match(learningRuntimeRefusal({ok:false,reason:'paused',capacity,lastSuccessfulCheck:{checkedAt,kind:'research-preflight'}},clock).join('\n'),
  /已暂停.*\n.*2026-12-18T07:00:00.*\n.*准入上限 1/);
 assert.throws(()=>projectLearningRuntime({ok:true,result:{...result,productionReady:true}},clock),/回执/);
});

test('manual history completion waits for final target day including a weekend, and rejects invalid input',()=>{
 const signal={code:'600000',date:'2026-12-18',type:'pool',ts:Date.parse('2026-12-18T14:00:00+08:00')};
 assert.equal(integrity.dueForDeepReview(signal,Date.parse('2026-12-21T15:09:59+08:00')),false);
 assert.equal(integrity.dueForDeepReview(signal,Date.parse('2026-12-21T15:10:00+08:00')),true);
 assert.equal(integrity.dueForDeepReview({...signal,type:'auczt'},Date.parse('2026-12-18T15:10:00+08:00')),true);
 assert.equal(integrity.dueForDeepReview({...signal,void:true},Date.parse('2026-12-21T15:10:00+08:00')),false);
});

test('fusion projection verifies the target, cohort denominator and the maturity threshold',()=>{
 const audit={total:3,invalid:0,voided:0,historical:1,posthoc:0,otherTarget:0,pending:1,retired:0,noFusion:0,included:1};
 const report={target:'up3Next',asOf:Date.now(),audit,kind:'historical-event-frequency',calibrationCertified:false,
  independentHoldout:false,ready:false,fusedN:1,rows:[{bucket:'55-64',rawN:1,rawRate:0,fusedN:1,fusedRate:0}]};
 const check=patch=>projectLearningFusion({ok:true,report:{...report,...patch}});
 assert.equal(check({}).report.audit.included,1);
 for(const patch of [{target:'ztToday'},{asOf:Date.now()+60000},{ready:true},{audit:{...audit,pending:2}},
    {audit:{...audit,included:0,noFusion:1}},{audit:{...audit,otherTarget:null}}])assert.throws(()=>check(patch));
});

test('private preflight exposes only known missing input categories with consistent check times',()=>{
 const checkedAt=Date.now()-100;
 const result={schemaVersion:1,mode:'v6-learning-runtime-preflight',checkedAt,readOnly:true,researchOnly:true,
  canTrade:false,productionWeightsChanged:false,productionReady:null,overall:'needs-data',
  model:{status:'disabled',inferenceVerified:false},configuration:{status:'configured'}};
 const check=(missingInputs,patch={})=>projectLearningRuntime({ok:true,result:{...result,
  current:{status:'needs-data',missingInputs},...patch}},String);
 assert.match(check(['picks','factors']).evidence.join(' '),/原始选股记录、信号时点因子/);
 for(const missing of [['picks','picks'],['/private/file'],'history'])assert.throws(()=>check(missing),/回执/);
 for(const patch of [{checkedAt:Date.now()+60000},{model:{...result.model,checkedAt:checkedAt-1}},
  {lastRun:{checkTime:checkedAt+1}}])assert.throws(()=>check([],patch),/回执/);
});

test('C23 uses the learning audit denominator and never reports rejected counts',async()=>{
 const {reviewCardFacts}=await import('../public/nova/review-card-facts.mjs');
 const audit={total:3,invalid:0,voided:0,historical:1,posthoc:0,otherTarget:0,pending:1,retired:0,noFusion:0,included:1};
 const report={target:'up3Next',asOf:Date.now(),audit,kind:'historical-event-frequency',calibrationCertified:false,
  independentHoldout:false,ready:false,fusedN:1,rows:[{bucket:'55-64',rawN:1,rawRate:0,fusedN:1,fusedRate:0}]};
 const facts=()=>reviewCardFacts('C23',{'/api/learn-fused':{ok:true,report}},{},{}).join(' ');
 assert.match(facts(),/全部记录 3 条 · 融合入样 1 条/);
 audit.included=99;
 assert.match(facts(),/分母无法核对/);
 assert.doesNotMatch(facts(),/99/);
});

test('C21 and C32 retain the rejection reason and never turn future receipts or contradictory states into successful preflight',async()=>{
 const {isRuntime,previousSuccess}=await import('../public/nova/learning-readout.mjs');
 const checkedAt=Date.now()-100,clock=String,check={checkedAt,kind:'research-preflight'};
 const result={schemaVersion:1,mode:'v6-learning-runtime-preflight',checkedAt,readOnly:true,researchOnly:true,
   canTrade:false,productionWeightsChanged:false,productionReady:null,overall:'ready-for-research',
   configuration:{status:'configured'},model:{status:'disabled',inferenceVerified:false},current:{status:'preview-ready'}};
 assert.ok(isRuntime(result));
 assert.ok(isRuntime({...result,current:{status:'unchanged'},model:{...result.model,status:'verified',checkedAt}}));
 for(const v of [{configuration:{status:'invalid'}},{model:{status:'digest-mismatch',inferenceVerified:false}},
  {current:{status:'blocked'}},{current:{status:'unchanged',nextAction:'provide-current-day-authorized-source'}}]){
  assert.equal(isRuntime({...result,...v}),false);
 }
 assert.deepEqual(previousSuccess({...check,secret:'private'},checkedAt),check);
 assert.equal(previousSuccess({...check,checkedAt:checkedAt+1},checkedAt),null);
 for(const id of ['C21','C32']){
  const lines=x=>learningCardFacts(id,{'/api/research/learning-runtime':x},clock);
  const invalid={...check,checkedAt:checkedAt+1};
  assert.ok(lines({ok:true,result:{...result,lastSuccessfulCheck:invalid}}).some(v=>v.includes('上次')&&v.includes('无记录')));
  const refusal=lines({ok:false,reason:'capacity-unavailable',checkedAt,lastSuccessfulCheck:invalid});
  assert.match(refusal.join(' '),/容量.*上次.*无记录/);
  assert.equal(refusal.join(' ').includes(String(invalid.checkedAt)),false);
 }
});
