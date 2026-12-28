'use strict';
/**
 * Candidate-factor registration for original business tasks (清单 76-78).
 *
 * This registry is deliberately not an arbitrary compute-function executor.
 * A candidate must resolve to a fixed original task/module/consumer binding;
 * evaluation calls that original projection and remains descriptive only.
 * Weight candidates still belong to the existing factor-shadow-worker, whose
 * frozen prefix, pre-registration, independent H5 and global trial budget are
 * not bypassed or reimplemented here.
 */
const {isDeepStrictEqual}=require('node:util');
const {aShareIdentity}=require('../strategy/kline-bar-validation');
const {isAShareCalendarDate}=require('./a-share-calendar');
const {researchInstant}=require('./observed-market-timing');
const {currentResearchCodeFingerprint}=require('./factor-candidate-prereg');
const {MAX_TRIALS,WINDOW_DAYS}=require('./factor-global-trial-budget');

const INPUTS=Object.freeze([
 Object.freeze({field:'sessions',type:'array<daily-session>',required:true}),
 Object.freeze({field:'qs',type:'object|null',required:false}),
 Object.freeze({field:'baselineDate',type:'YYYY-MM-DD|null',required:false})
]);
const BINDINGS=Object.freeze({
 '22.b':Object.freeze({
  businessNeed:'缩量反弹与放量暴跌 · 区分弱反弹、趋势修复、风险释放和真实反转',
  runtimeModule:'./observed-market-regime',
  reusedModules:Object.freeze(['src/core/observed-market-regime.js']),
  exportName:'projectReboundDeclineClassification',
  formulaRef:'observed-market-regime.projectReboundDeclineClassification',
  consumer:'src/core/close-shanghai-index.js#closeIndexPath',
  inputs:INPUTS,
  identity:Object.freeze({symbol:'sh000001',exchange:'SSE',instrumentType:'index'})
 })
});
const REQUIRED=['taskRef','businessNeed','rationale','inputs','formula','formulaRef',
 'boundaries','consumer','explainableBy','version'];
const VERSION=/^\d+\.\d+\.\d+$/;
const nonEmpty=x=>typeof x==='string'&&x.trim().length>0&&x===x.trim();
const stringList=x=>Array.isArray(x)&&x.length>0&&x.every(nonEmpty);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const adapters=new WeakMap();
const failure=(reason,field)=>({ok:false,reason,...(field?{field}:{})});
const cloneInputs=()=>INPUTS.map(x=>({...x}));

function originalAdapter(binding,taskRef){
 const adapter=require(binding.runtimeModule)[binding.exportName];
 if(typeof adapter!=='function')return null;
 // The original implementation must itself declare the same business id.
 // A path/string match alone is not accepted as evidence of task lineage.
 const probe=adapter({sessions:[],asOf:Date.parse('2000-01-02T00:00:00+08:00')});
 return Array.isArray(probe?.originalConditions)&&probe.originalConditions.includes(taskRef)?adapter:null;
}
function defineCandidateFactor(spec){
 if(!record(spec))return failure('INCOMPLETE_SPEC');
 for(const k of REQUIRED){
  if(['inputs','boundaries','explainableBy'].includes(k))continue;
  if(!nonEmpty(spec[k]))return failure('INCOMPLETE_SPEC',k);
 }
 for(const k of ['boundaries','explainableBy'])
  if(!stringList(spec[k]))return failure('INCOMPLETE_SPEC',k);
 const binding=BINDINGS[spec.taskRef];
 if(!binding)return failure('UNKNOWN_TASK_REF','taskRef');
 if(spec.businessNeed!==binding.businessNeed)return failure('BUSINESS_NEED_MISMATCH','businessNeed');
 if(!Array.isArray(spec.reusedModules)||!isDeepStrictEqual(spec.reusedModules,binding.reusedModules))
  return failure('REUSED_MODULE_MISMATCH','reusedModules');
 if(spec.consumer!==binding.consumer)return failure('CONSUMER_MISMATCH','consumer');
 if(spec.formulaRef!==binding.formulaRef)return failure('FORMULA_BINDING_MISMATCH','formulaRef');
 if(!isDeepStrictEqual(spec.inputs,binding.inputs))return failure('INPUT_SCHEMA_MISMATCH','inputs');
 if(!VERSION.test(spec.version))return failure('INVALID_VERSION','version');
 // A caller-supplied function is neither pre-registration nor evidence that
 // the original worker can execute the candidate. Never persist or invoke it.
 if(Object.hasOwn(spec,'compute'))return failure('ARBITRARY_COMPUTE_REJECTED','compute');
 let adapter;
 try{adapter=originalAdapter(binding,spec.taskRef);}catch{adapter=null;}
 if(!adapter)return failure('ORIGINAL_TASK_BINDING_UNAVAILABLE','taskRef');
 const researchGate=Object.freeze({
  protocol:'existing-factor-shadow-worker-prereg-and-global-trial-budget',
  researchCodeFingerprint:currentResearchCodeFingerprint(),
  windowTradingDays:WINDOW_DAYS,maxTrials:MAX_TRIALS,
  preregistered:false,holdoutInspected:false,trialBudgetConsumed:false,
  workerCompatible:false,promotionEligible:false
 });
 const factor=Object.freeze({
  id:spec.taskRef+':'+spec.version,taskRef:spec.taskRef,businessNeed:spec.businessNeed,
  rationale:spec.rationale,reusedModules:Object.freeze([...spec.reusedModules]),
  inputs:Object.freeze(spec.inputs.map(x=>Object.freeze({...x}))),formula:spec.formula,
  formulaRef:spec.formulaRef,boundaries:Object.freeze([...spec.boundaries]),
  consumer:spec.consumer,explainableBy:Object.freeze([...spec.explainableBy]),version:spec.version,
  status:'shadow-candidate',evaluationMode:'original-projection-descriptive-only',
  promoted:false,validated:false,preregistered:false,holdoutInspected:false,
  trialBudgetConsumed:false,shadowWorkerEligible:false,promotionEligible:false,
  llmDependency:'none',productionWeightsChanged:false,autoPromotion:false,
  canTrade:false,canNotify:false,researchGate
 });
 adapters.set(factor,adapter);
 return {ok:true,factor};
}
function identity(sample,binding){
 if(!record(sample)||!['stock','index'].includes(sample.instrumentType)||
    typeof sample.symbol!=='string'||!['SSE','SZSE','BSE'].includes(sample.exchange))
  return {reason:'INVALID_IDENTITY'};
 let key;
 if(sample.instrumentType==='index'){
  // An index is not silently treated as the same-named A-share security.
  if(sample.symbol!=='sh000001'||sample.exchange!=='SSE')return {reason:'INVALID_IDENTITY'};
  key='SSE:sh000001:index';
 }else{
  try{
   const id=aShareIdentity(sample.symbol);
   if(!id||id.code!==sample.symbol||id.exchange!==sample.exchange)return {reason:'INVALID_IDENTITY'};
   key=id.exchange+':'+id.code+':stock';
  }catch{return {reason:'INVALID_IDENTITY'};}
 }
 const expected=binding.identity;
 if(sample.symbol!==expected.symbol||sample.exchange!==expected.exchange||
    sample.instrumentType!==expected.instrumentType)return {key,reason:'IDENTITY_BINDING_MISMATCH'};
 return {key};
}
function inputProblem(sample,field,type,required){
 const present=Object.hasOwn(sample,field)&&sample[field]!==undefined&&sample[field]!==null;
 if(!present)return required?{missing:field}:null;
 if(field==='sessions'&&!Array.isArray(sample.sessions))return {invalid:field};
 if(field==='qs'&&!record(sample.qs))return {invalid:field};
 if(field==='baselineDate'&&(typeof sample.baselineDate!=='string'||!isAShareCalendarDate(sample.baselineDate)))
  return {invalid:field};
 return null;
}
function evaluateCandidateFactor(factor,{decisionAt,samples}={}){
 const base={id:factor?.id??null,version:factor?.version??null,
  promoted:false,validated:false,preregistered:false,holdoutInspected:false,
  trialBudgetConsumed:false,shadowWorkerEligible:false,promotionEligible:false,
  productionWeightsChanged:false,autoPromotion:false,llmDependency:'none',
  canTrade:false,canNotify:false,imputed:false};
 if(!record(factor)||factor.status!=='shadow-candidate'||!adapters.has(factor))
  return {...base,status:'invalid-factor'};
 const decision=researchInstant(decisionAt);
 if(decision===null)return {...base,status:'invalid-decision-clock'};
 const binding=BINDINGS[factor.taskRef],adapter=adapters.get(factor);
 const list=Array.isArray(samples)?samples:[];
 const results=[],rejected=[],seen=new Set();
 let unknown=0,errors=0;
 for(const sample of list){
  const symbol=typeof sample?.symbol==='string'?sample.symbol:null;
  let id;
  try{id=identity(sample,binding);}catch{id={reason:'INVALID_IDENTITY'};}
  if(id.reason){rejected.push({symbol,reason:id.reason});continue;}
  if(seen.has(id.key)){rejected.push({symbol,reason:'DUPLICATE_SAMPLE'});continue;}
  seen.add(id.key);
  const known=researchInstant(sample.firstKnownAt);
  if(known===null){rejected.push({symbol,reason:'INVALID_FIRST_KNOWN_AT'});continue;}
  if(known>decision){rejected.push({symbol,reason:'FUTURE_LEAK'});continue;}
  const missing=[],invalid=[];
  for(const field of factor.inputs){
   let problem;
   try{problem=inputProblem(sample,field.field,field.type,field.required);}
   catch{problem={invalid:field.field};}
   if(problem?.missing)missing.push(problem.missing);
   if(problem?.invalid)invalid.push(problem.invalid);
  }
  if(invalid.length){rejected.push({symbol,reason:'INVALID_INPUT_TYPE',fields:invalid});continue;}
  if(missing.length){
   unknown++;results.push(Object.freeze({symbol,identity:id.key,state:'unknown',value:null,
    missing:Object.freeze(missing),projection:null}));continue;
  }
  let projection;
  try{
   projection=adapter({sessions:sample.sessions,qs:sample.qs??null,
    baselineDate:sample.baselineDate??null,asOf:decision});
   if(!record(projection)||!Array.isArray(projection.originalConditions)||
      !projection.originalConditions.includes(factor.taskRef))throw Error('original-task-binding');
  }catch{
   errors++;results.push(Object.freeze({symbol,identity:id.key,state:'evaluation-error',value:null,
    reason:'ORIGINAL_PROJECTION_EXCEPTION',missing:Object.freeze([]),projection:null}));continue;
  }
  const observed=projection.status==='descriptive-only';
  const value=observed&&typeof projection.volumeRatio==='number'&&Number.isFinite(projection.volumeRatio)?
   projection.volumeRatio:null;
  if(!observed)unknown++;
  results.push(Object.freeze({symbol,identity:id.key,state:observed?'observed':'unknown',value,
   missing:Object.freeze(observed&&value===null?['volumeRatio']:[]),
   reason:projection.reason??null,projection}));
 }
 const evaluated=results.filter(r=>r.state==='observed').length;
 return Object.freeze({...base,status:evaluated>0?'evaluated':'insufficient-evidence',
  decisionAt:new Date(decision).toISOString(),evaluated,unknown,errors,
  rejected:Object.freeze(rejected),results:Object.freeze(results)});
}
function reboundDeclineCandidateSpec(){
 return {taskRef:'22.b',businessNeed:BINDINGS['22.b'].businessNeed,
  rationale:'复用原22.b市场路径与QS阈值，仅登记描述性量比和分类测量',
  reusedModules:[...BINDINGS['22.b'].reusedModules],inputs:cloneInputs(),
  formula:'沿用原22.b投影：峰谷涨跌幅、末日成交额/此前中位数、广度与连续确认',
  formulaRef:BINDINGS['22.b'].formulaRef,
  boundaries:['成交额必须同范围同单位且非负，前期中位数必须为正才形成量比',
   '缺QS定义只报测量不分类','不得用量或额互相替代','仅用于影子研究'],
  consumer:BINDINGS['22.b'].consumer,
  explainableBy:['峰值回撤','谷值反弹','量比','市场广度','连续确认交易日'],version:'0.1.0'};
}
function evaluateReboundDeclineCandidate({index,sessions,qs=null,baselineDate=null,asOf}={}){
 const defined=defineCandidateFactor(reboundDeclineCandidateSpec());
 if(!defined.ok)throw Error('原22.b候选业务绑定无效');
 return evaluateCandidateFactor(defined.factor,{decisionAt:asOf,samples:[{
  symbol:index?.symbol,exchange:'SSE',instrumentType:'index',
  firstKnownAt:index?.retrievedAt,sessions,qs,baselineDate}]});
}
module.exports={defineCandidateFactor,evaluateCandidateFactor,reboundDeclineCandidateSpec,
 evaluateReboundDeclineCandidate,CANDIDATE_FACTOR_BINDINGS:BINDINGS};
