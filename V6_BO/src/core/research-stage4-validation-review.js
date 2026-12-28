'use strict';
// Bounded read-only consumers of ORIGINAL numeric settlements, source-checked
// paper cohorts and frozen learning candidates. No alternate model service.
const crypto=require('node:crypto');
const S=require('./research-workspace-store');
const numeric=require('./numeric-factor-model.js');
const {numericDiagnosticInputState}=require('./evolution-model-causality');
const {fitOutOfDistributionBoundary,hierarchicalShrinkage,weightedEstimate}=require('./research-group-learning');
const {interactionGainStudy}=require('./research-interaction-study');
const {spearman}=require('./factor-redundancy');
const Stats=require('./research-stats-validity');
const TASKS=['E03','E04','E05','E06','E07','E08','F01','F02','F04','F05','F08'];
const LIMITS=Object.freeze({events:2000,numericRows:2000,scoringVectors:4,factors:12,cohortRows:2000,cohortGroups:24,candidates:20,wallMs:5000});
// E07 decay is an explicit, fixed training assumption; the tunable value is capped.
const DECAY_HALF_LIFE_DAYS=20,DECAY_HALF_LIFE_MAX_DAYS=90;
const SYSTEMS=['fourteen','bazi','gpt','python'];
const finite=x=>typeof x==='number'&&Number.isFinite(x),time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const day=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),arr=x=>Array.isArray(x)?x:[];
const close=d=>Date.parse(d+'T15:10:00+08:00'),open=d=>Date.parse(d+'T00:00:00+08:00');
const flags={researchOnly:true,canTrain:false,canTrade:false,canNotify:false,productionWeightsChanged:false,autoPromotion:false,independentEffectVerified:false};
const mean=xs=>xs.length?xs.reduce((s,x)=>s+x/xs.length,0):null;
const originalHash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const item=(taskId,status,fields={})=>({taskId,status,metrics:null,inputKnownAt:null,evidenceIds:[],reason:null,limits:[],...fields,...flags});
const unknown=(id,reason,fields={})=>item(id,'unknown',{reason,...fields});
function candidate(id,reason,producer){return unknown(id,reason,{limits:['研究候选，未运行没有业务前提的数学检验；不补造事件、概率、交换性或事前登记。'],metrics:{originalProducer:producer,adopted:false}});}
function cohortInput(cohorts,asOf){
 const fail=reason=>({groups:[],reason,exclusions:cohorts?.exclusions||null});
 if(!cohorts||cohorts.asOf!==asOf||cohorts.horizon!==5||!Array.isArray(cohorts.groups))return fail('original-common-cohorts-not-supplied');
 if(cohorts.groups.length>LIMITS.cohortGroups||cohorts.groups.reduce((n,g)=>n+arr(g?.rows).length,0)>LIMITS.cohortRows)return fail('common-cohort-budget-exceeded');
 const groups=[],ids=new Set();
 for(const g of cohorts.groups){
  const versions=Object.fromEntries(SYSTEMS.map(k=>[k,g?.versions?.[k]]));
  if(!g||g.horizon!==5||!hash(g.id)||ids.has(g.id)||!['eastmoney','tencent','native-replay'].includes(g.provider)||!hash(g.costFingerprint)||!hash(g.scopeFingerprint)||
   typeof g.regime!=='string'||!g.regime||g.regime==='unknown'||!Array.isArray(g.rows)||!g.rows.length||SYSTEMS.some(k=>typeof versions[k]!=='string'||!versions[k])||
   g.id!==originalHash([g.provider,g.regime,5,g.costFingerprint,g.scopeFingerprint,versions]))return fail('common-cohort-identity-unconfirmed');
  ids.add(g.id);const seen=new Set();
  for(const r of g.rows){
   const key=r?.symbol+'|'+r?.signalDate;
   if(!r||!/^\d{6}$/.test(r.symbol)||!day(r.signalDate)||!day(r.entryDate)||!day(r.exitDate)||r.signalDate>=r.entryDate||r.entryDate>=r.exitDate||seen.has(key)||
    !time(r.outcomeKnownAt)||r.outcomeKnownAt<close(r.exitDate)||r.outcomeKnownAt>asOf||!finite(r.netReturnPct)||r.netReturnPct< -100||!finite(r.priceReturnPct)||r.netReturnPct>r.priceReturnPct+1e-8||
    SYSTEMS.some(k=>!['pass','fail'].includes(r.verdicts?.[k]))||!Array.isArray(r.evidence)||r.evidence.length!==4||!r.evidence.every(hash))return fail('common-cohort-row-unconfirmed');
   seen.add(key);
  }
  groups.push(g);
 }
 return {groups,reason:groups.length?null:'no-source-verified-common-candidates',exclusions:cohorts.exclusions||null};
}
function pairedReviews(cohorts,asOf){
 const input=cohortInput(cohorts,asOf),reports={F04:[],F05:[],F08:[]};
 for(const g of input.groups)for(const challenger of SYSTEMS.filter(x=>x!=='fourteen')){
  const rows=g.rows.map(r=>({day:r.signalDate,delta:r.netReturnPct*((r.verdicts[challenger]==='pass'?1:0)-(r.verdicts.fourteen==='pass'?1:0))}));
  const days=new Map();for(const r of rows){if(!days.has(r.day))days.set(r.day,[]);days.get(r.day).push(r.delta);}
  const daily=[...days].sort(([a],[b])=>a.localeCompare(b)).map(([id,xs])=>({id,value:mean(xs)}));
  const meta={cohortId:g.id,provider:g.provider,regime:g.regime,versions:g.versions,costFingerprint:g.costFingerprint,scopeFingerprint:g.scopeFingerprint,
   baseline:'fourteen',challenger,candidates:rows.length,signalDays:daily.length,distinctSymbols:new Set(g.rows.map(r=>r.symbol)).size,pairedInputFingerprint:S.digest(rows),
   horizon:5,unit:'percentage-points-of-paper-exposure-difference',baselineAndChallengerShareSameCandidateOutcome:true,independentTestVerified:false,
   lagUnit:'ordered-observed-signal-day-clusters',exchangeSessionSpacingVerified:false,missingSignalDaysImputed:false};
  const lags=Math.min(5,daily.length-2);
  reports.F04.push({...meta,result:Stats.neweyWest(daily.map(x=>x.value),{lags})});
  reports.F05.push({...meta,result:Stats.pairedClusterInterval(rows)});
  reports.F08.push({...meta,result:Stats.leaveOneOutInfluence(daily),influenceUnit:'one-signal-day-cluster',originalSeriesRetained:true});
 }
 const evidence=[...new Set(input.groups.flatMap(g=>g.rows.flatMap(r=>r.evidence)))],known=input.groups.flatMap(g=>g.rows.map(r=>r.outcomeKnownAt));
 return ['F04','F05','F08'].map(id=>item(id,reports[id].length?'descriptive-paired-review':'unknown',{metrics:{groups:reports[id],sourceExclusions:input.exclusions},sourceFingerprint:S.digest(input.groups),reason:input.reason,
  inputKnownAt:known.length?Math.max(...known):null,evidenceIds:evidence.slice(0,200),evidenceCount:evidence.length,evidenceIdsTruncated:evidence.length>200,
  limits:['只用原共同候选/窗口/版本/成本及可核验成熟结果；未知不当零。已知否决持有现金是原纸面暴露定义，不是实际账户。',
   '四体系不相加投票；固定十四条作为对照，未按本次收益选择对照。',
   '先按信号日形成共同样本的配对均值。HAC以已观测信号日序列至多5滞后，无缺口补零；未认证等间隔交易日、跨日独立或平稳。',
   '重叠5日标签仍有跨期依赖；这里只做描述性误差/影响诊断，不给策略优越性、因果或精确概率认证。']}));
}
const SHRINKAGE_LIMITS=Object.freeze(['E03 只读复用原共同候选的四体系 pass/fail 计数；分组身份、successes 与 trials 均来自已核验回执，不补造样本或计数。',
 'shrunkRate 只是正态经验贝叶斯部分池化的描述性层级估计，不是成功率、概率、胜率或已认证的策略优势；低样本组 note 原样保留。',
 'grandRate 与 tau2 只描述本批共同样本；未按本次收益选择对照，不认证组间可交换性、跨期独立或样本外增益。']);
const WEIGHT_LIMITS=Object.freeze(['E07 等权 / 时间衰减 / 显式权重三口径并列，互不替代；三者只复用同一批原共同候选的成熟净收益。',
 '时间衰减仅是训练假设，须固定参数后分时期评估；halfLifeDays 为显式固定值且有上限，不按结果挑选。',
 '显式权重仅当原回执确实带有正权重时计算，不补造权重；estimate 与 effectiveN 是描述性统计量，不是认证收益或概率。']);
// E03: descriptive hierarchical shrinkage over the ORIGINAL source-checked
// common cohorts. No producer here invents verdicts, successes or trials.
function groupShrinkageReview(cohorts,asOf){
 const fail=reason=>unknown('E03',reason,{limits:SHRINKAGE_LIMITS});
 const input=cohortInput(cohorts,asOf);
 if(input.reason)return fail(input.reason);
 if(input.groups.length<2)return fail('insufficient-original-common-cohort-groups');
 if(new Set(input.groups.map(g=>g.id)).size!==input.groups.length)return fail('duplicate-group');
 const groups=input.groups.map(g=>{
  let successes=0,trials=0;
  for(const r of g.rows)for(const system of SYSTEMS){trials++;if(r.verdicts[system]==='pass')successes++;}
  return {id:g.id,successes,trials};
 });
 const result=hierarchicalShrinkage(groups);
 if(result.status!=='ok')return fail(result.reason||'original-group-shrinkage-unavailable');
 const evidence=[...new Set(input.groups.flatMap(g=>g.rows.flatMap(r=>r.evidence)))],known=input.groups.flatMap(g=>g.rows.map(r=>r.outcomeKnownAt));
 return item('E03','descriptive-group-shrinkage',{metrics:{grandRate:result.grandRate,tau2:result.tau2,
  groups:result.groups.map(g=>({id:g.id,trials:g.trials,successes:g.successes,rawRate:g.rawRate,lambda:g.lambda,shrunkRate:g.shrunkRate,note:g.note})),
  systems:[...SYSTEMS],sourceFingerprint:S.digest(input.groups),shrinkageInputFingerprint:S.digest(groups)},
  inputKnownAt:Math.max(...known),evidenceIds:evidence.slice(0,200),evidenceCount:evidence.length,evidenceIdsTruncated:evidence.length>200,
  limits:SHRINKAGE_LIMITS});
}
// E07: three parallel weighted-estimate readings of the SAME original
// observed signal-day series. Decay is a fixed training assumption only.
function weightedEstimateReview(cohorts,asOf,halfLifeDays=DECAY_HALF_LIFE_DAYS){
 const fail=reason=>unknown('E07',reason,{limits:WEIGHT_LIMITS});
 const input=cohortInput(cohorts,asOf);
 if(input.reason)return fail(input.reason);
 const rows=input.groups.flatMap(g=>g.rows),points=rows.map(r=>({day:r.signalDate,value:r.netReturnPct}));
 if(new Set(points.map(p=>p.day)).size!==points.length)return fail('duplicate-signal-day');
 const hasOriginalWeights=rows.every(r=>finite(r.sampleWeight)&&r.sampleWeight>0);
 const explicitPoints=hasOriginalWeights?points.map((p,i)=>({...p,weight:rows[i].sampleWeight})):null;
 const halfLife=finite(halfLifeDays)&&halfLifeDays>0&&halfLifeDays<=DECAY_HALF_LIFE_MAX_DAYS?halfLifeDays:DECAY_HALF_LIFE_DAYS;
 const calls=[['equal',weightedEstimate(points,{mode:'equal'})],
  ['decay',weightedEstimate(points,{mode:'decay',halfLifeDays:halfLife})],
  ['explicit',explicitPoints?weightedEstimate(explicitPoints,{mode:'explicit'}):{status:'unknown',reason:'no-original-explicit-sample-weight'}]];
 const modes=calls.map(([mode,result])=>({mode,status:result.status,
  estimate:result.status==='ok'?result.estimate:null,effectiveN:result.status==='ok'?result.effectiveN:null,
  n:result.status==='ok'?result.n:null,halfLifeDays:result.status==='ok'?result.halfLifeDays:null,
  note:result.status==='ok'?result.note:null,reason:result.status==='ok'?null:result.reason||'original-weighted-estimate-unavailable'}));
 if(modes[0].status!=='ok')return fail(modes[0].reason);
 const evidence=[...new Set(rows.flatMap(r=>r.evidence))],known=rows.map(r=>r.outcomeKnownAt);
 return item('E07','descriptive-weighted-estimate-comparison',{metrics:{modes,pointsFingerprint:S.digest(points),
  sourceFingerprint:S.digest(input.groups),halfLifeDays:halfLife,halfLifeDaysMax:DECAY_HALF_LIFE_MAX_DAYS,
  originalExplicitWeightsSupplied:hasOriginalWeights},
  inputKnownAt:Math.max(...known),evidenceIds:evidence.slice(0,200),evidenceCount:evidence.length,evidenceIdsTruncated:evidence.length>200,
  limits:WEIGHT_LIMITS});
}
function definitionMatches(model,vector,id){return numeric.stable(model.definitions[id])===numeric.stable(vector?.definitions?.[id]);}
async function numericReviews(archive,asOf,code,deadlineAt){
 const fail=(reason,state=null)=>({e04:unknown('E04',reason),e08:unknown('E08',reason),state:null,inputFingerprint:state?S.digest(state):S.digest({reason})});
 if(Date.now()>=deadlineAt)return fail('validation-budget-exhausted');
 const state=await numericDiagnosticInputState({archive,cutoffAt:asOf});
 if(state.status!=='ready')return fail(state.reason||'original-numeric-input-unavailable',state);
 if(state.rows.length>LIMITS.numericRows)return fail('original-numeric-row-budget-exceeded');
 const scopes=new Set(state.rows.map(r=>r.numericFactors?.returnBasis));
 if(scopes.size>1)return fail('mixed-original-settlement-return-bases');
 const vectors=state.scoringVectors.filter(x=>!code||x.symbol===code);
 if(vectors.length>LIMITS.scoringVectors)return fail('select-an-explicit-code-for-numeric-review');
 if(Date.now()>=deadlineAt)return fail('validation-budget-exhausted');
 const model=numeric.fitNumericModel(state.rows,{dictionaryVersion:state.dictionaryVersion,trainCutoff:new Date(asOf).toISOString(),maxFactors:LIMITS.factors});
 if(!model)return fail('original-numeric-model-needs-twelve-eligible-mature-rows',state);
 const ids=model.parameters.map(p=>p.factorId),sourceIds=new Set(model.sourceIds),train=state.rows.filter(r=>sourceIds.has(r.id));
 const fingerprint=S.digest({dictionaryVersion:state.dictionaryVersion,rows:state.rows,vectors});
 const originalChecks=new Map(arr(archive.checks).map(x=>[x.id,x])),known=[model.trainingLabelKnownAtMax,...vectors.map(x=>numeric.instant(originalChecks.get(x.checkId)?.createdAt)).filter(x=>time(x)&&x<=asOf)],inputKnownAt=Math.max(...known);
 const base={modelSchema:numeric.MODEL,modelFingerprint:model.fingerprint,originalTrainingFingerprint:model.trainingFingerprint,sourceFingerprint:fingerprint,returnBasis:[...scopes],
  trainingRows:train.length,factorIds:ids,target:model.target,fitScope:'original-core-pure-in-memory-reconstruction; not approved production model',scoreIsProbability:false};
 const probes=[];
 for(const {symbol,checkId,vector} of vectors){
  const baseline=numeric.numericScore(model,vector);
  for(const id of ids){
   if(!finite(vector?.values?.[id])||!definitionMatches(model,vector,id))continue;
   const missing=structuredClone(vector),zero=structuredClone(vector);delete missing.values[id];zero.values[id]=0;
   const dropped=numeric.numericScore(model,missing),zeroed=numeric.numericScore(model,zero);
   probes.push({symbol,checkId,factorId:id,baselineScore:baseline.score,missingScore:dropped.score,zeroScore:zeroed.score,missing:dropped.missing,
    status:baseline.score===null?'baseline-not-scorable':dropped.score===null&&dropped.missing.includes(id)?'missing-rejected-by-original-model':'missing-not-rejected',
    zeroIsDistinctObservedValue:finite(zeroed.score),probability:null});
  }
 }
 const e04=item('E04',probes.some(x=>x.status==='missing-not-rejected')?'fail':probes.some(x=>x.status==='missing-rejected-by-original-model')?'original-numeric-missingness-reviewed':'unknown',{
  metrics:{...base,scoringVectors:vectors.length,probes},inputKnownAt,evidenceIds:[],reason:probes.some(x=>x.status==='missing-rejected-by-original-model')?null:probes.length?'original-baseline-vector-not-scorable':'no-compatible-original-scoring-vector',
  limits:['实际调用原numericScore，缺输入应返回null及missing，不捏造不存在的置信度字段。',
   '只审原数值因子；未声明对模型有效的盘口/财报/行业/分钟输入不伪造成相关特征。没有重训练生产模型。']});
 const boundary=fitOutOfDistributionBoundary(train.map(r=>r.numericFactors.values),ids),checks=[];
 if(boundary.status==='ok')for(const {symbol,checkId,vector} of vectors){
  const drift=ids.filter(id=>!definitionMatches(model,vector,id));
  checks.push({symbol,checkId,inTrainingChecks:train.some(r=>r.numericFactors.checkId===checkId),
   ...(drift.length?{status:'unknown-definition-drift',factorIds:drift,inDistribution:null,fallback:'original-rules'}:{status:'numeric-fence-check',...boundary.check(vector.values)})});
 }
 const e08=item('E08',checks.length?'original-numeric-fence-reviewed':'unknown',{metrics:{...base,fenceQuantile:boundary.fenceQuantile||null,
  fences:boundary.status==='ok'?Object.fromEntries(ids.map(id=>[id,boundary.fence[id]])):null,checks},inputKnownAt,evidenceIds:[],reason:boundary.status==='ok'?checks.length?null:'no-current-original-vector':boundary.reason,
  limits:['训练围栏仅拟合原模型同定义、已成熟训练行；当前向量不进入围栏拟合。样本内检查明确标记，不能当样本外覆盖率。',
   '数值因子范围不能覆盖未输入模型的交易制度、行业或市场环境；拒绝/回退只供研究，不改实际策略权限。']});
 return {e04,e08,state,inputFingerprint:fingerprint};
}
async function interactionReview(state,validationArchive,asOf,deadlineAt){
 const fail=(reason,metrics=null)=>unknown('E05',reason,{metrics,limits:['只复用原冻结候选的因子、训练/验证/测试边界与sourceIds；未登记或已反复查看的留出不认证为独立样本。']});
 if(!state)return fail('original-numeric-input-unavailable');
 const candidates=arr(validationArchive?.candidates).filter(c=>time(numeric.instant(c?.createdAt))&&numeric.instant(c.createdAt)<=asOf);
 if(!candidates.length)return fail('no-visible-original-frozen-learning-candidate');
 if(candidates.length>LIMITS.candidates||arr(validationArchive?.versions).length>200)return fail('original-candidate-budget-exceeded');
 if(Date.now()>=deadlineAt)return fail('validation-budget-exhausted');
 const {learningGovernanceReview}=await import('./shortline/learning.mjs');
 const full={...state.archive,...validationArchive},governance=learningGovernanceReview(full,asOf),out=[];
 for(const c of candidates){
  const meta=governance.rows.find(x=>x.candidateId===c.id),m=c.numericModel;
  if(meta?.fingerprintStatus!=='matched-original-validation'||!numeric.validModel(m)||m.dictionaryVersion!==state.dictionaryVersion||!day(c.trainEnd)||!day(c.validationEnd)||c.trainEnd>=c.validationEnd||!day(c.end)||c.end<c.validationEnd){out.push({candidateId:c.id,status:'unknown',reason:'original-candidate-definition-or-fingerprint-unconfirmed'});continue;}
  if(meta.sourceStatus!=='no-known-revocation'){out.push({candidateId:c.id,status:'unknown',reason:'original-candidate-sources-require-revalidation',sourceStatus:meta.sourceStatus});continue;}
  // Original candidate boundaries classify TRADE ENTRY days, not signal days.
  // The distinct signal-day gate below is additional; never shift or discard
  // the original first test-entry day to manufacture a cleaner holdout.
  const order=(a,b)=>a.numericFactors.signalDay.localeCompare(b.numericFactors.signalDay)||a.id.localeCompare(b.id);
  const allowed=new Set(arr(c.sourceIds)),trainIds=new Set(m.sourceIds),training=state.rows.filter(r=>trainIds.has(r.id)&&allowed.has(r.id)&&r.date<c.trainEnd&&r.numericFactors.settlementKnownAt<open(c.trainEnd)).sort(order);
  const test=state.rows.filter(r=>allowed.has(r.id)&&r.date>=c.validationEnd&&r.date<=c.end).sort(order);
  const factors=m.parameters.map(x=>x.factorId).slice(0,2);
  const available=new Set(state.rows.map(r=>r.id));
  if([...allowed].some(id=>!available.has(id))||[...training,...test].some(r=>factors.some(id=>!finite(r.numericFactors.values[id])||!definitionMatches(m,r.numericFactors,id)))){out.push({candidateId:c.id,status:'unknown',reason:'original-candidate-source-or-factor-definition-unavailable'});continue;}
  if(factors.length<2||training.length<30||test.length<30){out.push({candidateId:c.id,status:'unknown',reason:'two-independent-factors-or-complete-fixed-split-insufficient',training:training.length,test:test.length});continue;}
  if(training.at(-1).numericFactors.signalDay>=test[0].numericFactors.signalDay||!Array.isArray(c.counts)||test.length!==c.counts[2]){out.push({candidateId:c.id,status:'unknown',reason:'original-split-or-signal-day-separation-unconfirmed',training:training.length,test:test.length});continue;}
  const scores=[training,test].map(rows=>rows.map(r=>numeric.numericScore(m,r.numericFactors).score));
  if(scores.some(xs=>xs.some(x=>!finite(x)))){out.push({candidateId:c.id,status:'unknown',reason:'original-combination-unscorable-on-the-same-candidates'});continue;}
  const rows=[...training,...test].map(r=>({day:r.numericFactors.signalDay,a:r.numericFactors.values[factors[0]],b:r.numericFactors.values[factors[1]],returnPct:r.pnl}));
  const ratio=training.length/rows.length;
  if(Math.floor(rows.length*ratio)!==training.length||ratio<.3||ratio>.8){out.push({candidateId:c.id,status:'unknown',reason:'original-split-incompatible-with-bounded-interaction-tool'});continue;}
  const result=interactionGainStudy(rows,{factorA:'a',factorB:'b',trainRatio:ratio,minTrain:30});
  // A matched frozen identity proves which inputs were reviewed. It cannot
  // turn the original tool's unassessable interaction into a finished study.
  if(result.status!=='ok'){
   out.push({candidateId:c.id,status:'unknown',reason:result.reason||'original-interaction-study-unavailable',result,
    factorIds:factors,originalValidationFingerprint:c.validationFingerprint,sourceFingerprint:S.digest({candidate:c,training,test}),sourceRows:rows.length});
   continue;
  }
  const originalCombination={trainIC:spearman(scores[0],training.map(r=>r.pnl)),testIC:spearman(scores[1],test.map(r=>r.pnl)),modelFingerprint:m.fingerprint};
  out.push({candidateId:c.id,status:'original-frozen-split-descriptive',factorIds:factors,trainEnd:c.trainEnd,independentTestStart:c.validationEnd,registeredAt:c.createdAt,
   registeredBeforeTest:numeric.instant(c.createdAt)<open(c.validationEnd),independentTestVerified:false,originalValidationFingerprint:c.validationFingerprint,
   sourceFingerprint:S.digest({candidate:c,training,test}),sourceRows:rows.length,originalCombination,
   selectedBeyondOriginalModel:result.selected===true&&finite(originalCombination.trainIC)&&finite(result.train?.interaction)&&Math.abs(result.train.interaction)>Math.abs(originalCombination.trainIC)+.01,
   heldoutAbsICDifference:finite(result.test?.interaction)&&finite(originalCombination.testIC)?Math.abs(result.test.interaction)-Math.abs(originalCombination.testIC):null,result});
 }
 return item('E05',out.some(x=>x.status==='original-frozen-split-descriptive')?'descriptive-frozen-candidate-comparison':'unknown',{metrics:{candidates:out},sourceFingerprint:S.digest(candidates),reason:out.some(x=>x.status==='original-frozen-split-descriptive')?null:out.find(x=>x.result?.status==='unknown')?.reason||'no-complete-original-candidate-for-interaction',inputKnownAt:Math.max(...candidates.map(x=>numeric.instant(x.createdAt))),evidenceIds:[],
  limits:['仅使用原训练模型的前两个独立已入模因子，不在最终测试上挑选因子组合。验证窗口不并入训练或最终测试。',
   '原交互计算无法评估时保留未知与原原因；已登记冻结候选不代表交互比较已完成。',
   '候选创建时间和首次查看最终数据是否事前各自保留；相关性、入选与原五关通过都不证明真实因果或新交易权限。']});
}
async function buildStage4ValidationReview({archive={},events=[],cohorts=null,validationArchive={},asOf=Date.now(),code,decayHalfLifeDays,deadlineAt:outerDeadlineAt}={}){
 if(!time(asOf)||asOf>Date.now()||!Array.isArray(events)||events.length>LIMITS.events||code!==undefined&&code!==''&&!/^\d{6}$/.test(code))throw Error('研究校验输入或时点超出原诊断范围');
 const started=Date.now(),deadlineAt=Math.min(started+LIMITS.wallMs,Number.isSafeInteger(outerDeadlineAt)?outerDeadlineAt:Infinity);
 let model;
 try{model=await numericReviews(archive,asOf,code,deadlineAt);}catch{model={e04:unknown('E04','original-numeric-review-unavailable'),e08:unknown('E08','original-numeric-review-unavailable'),state:null};}
 let e05;try{e05=await interactionReview(model.state?{...model.state,archive}:null,validationArchive,asOf,deadlineAt);}catch{e05=unknown('E05','original-candidate-review-unavailable');}
 const paired=Date.now()<deadlineAt?pairedReviews(cohorts,asOf):['F04','F05','F08'].map(x=>unknown(x,'validation-budget-exhausted'));
 const grouped=Date.now()<deadlineAt?[groupShrinkageReview(cohorts,asOf),weightedEstimateReview(cohorts,asOf,decayHalfLifeDays)]:
  [unknown('E03','validation-budget-exhausted'),unknown('E07','validation-budget-exhausted')];
 const byId=new Map([model.e04,e05,model.e08,...paired,...grouped,
  candidate('E06','no-original-matching-event-probability-producer','research-crosswindow-consistency.checkNestedPredictions'),
  candidate('F01','real-event-window-and-predeclared-cluster-preserving-placebo-not-supplied','research-stats-validity.placeboShift'),
  candidate('F02','exchangeability-strata-and-preregistered-test-not-supplied','research-stats-validity.conditionalPermutation')].map(x=>[x.taskId,x]));
 return {schemaVersion:1,protocol:'stage4-validation-review-v1',asOf,code:code||null,items:TASKS.map(x=>byId.get(x)),limits:LIMITS,elapsedMs:Date.now()-started,
  inputFingerprint:S.digest({numeric:model.inputFingerprint||null,cohorts:paired[0]?.sourceFingerprint||null,validation:e05.sourceFingerprint||null}),...flags};
}
module.exports={TASKS,LIMITS,buildStage4ValidationReview};
