'use strict';
// I03 结构化研究任务约束：AI 研究工具的输入输出只允许登记过的字段、
// 枚举、时间与资源预算；任意文本不得直接成为执行命令；未知字段与
// 未登记策略不能触发正式操作。
// I05 反向证据完整度：每个重点机会必须独立检查已知利空、风险门禁、
// 板块衰退与反例方向；尚未核验的方向显式列出。不得为平衡叙述捏造
// 反向事件，也不得仅用肯定性资料支撑高置信判断。
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.:/-]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
function createResearchTaskSchema({allowedFields,enums={},maxBudgetMs=60000,registeredStrategies}){
 if(!Array.isArray(allowedFields)||!allowedFields.length||!allowedFields.every(id))return null;
 if(!Array.isArray(registeredStrategies)||!registeredStrategies.every(id))return null;
 if(!Number.isSafeInteger(maxBudgetMs)||maxBudgetMs<1000)return null;
 const allowed=new Set(allowedFields),enumMap=new Map(Object.entries(enums));
 for(const [k,v] of enumMap)if(!allowed.has(k)||!Array.isArray(v)||!v.every(x=>typeof x==='string'))return null;
 const strategies=new Set(registeredStrategies);
 return Object.freeze({
  validate(task){
   if(!task||typeof task!=='object'||Array.isArray(task))return {status:'rejected',reason:'task-not-object'};
   const keys=Object.keys(task);
   const unknown=keys.filter(k=>!allowed.has(k));
   if(unknown.length)return {status:'rejected',reason:'unknown-fields',unknownFields:unknown};
   for(const [k,values] of enumMap)if(task[k]!==undefined&&!values.includes(task[k]))return {status:'rejected',reason:'enum-violation',field:k};
   if(task.strategyId!==undefined&&!strategies.has(task.strategyId))return {status:'rejected',reason:'unregistered-strategy'};
   if(task.budgetMs!==undefined&&(!Number.isSafeInteger(task.budgetMs)||task.budgetMs<0||task.budgetMs>maxBudgetMs))return {status:'rejected',reason:'budget-exceeded'};
   if(task.asOf!==undefined&&!time(task.asOf))return {status:'rejected',reason:'invalid-time'};
   return {status:'accepted',normalized:Object.freeze({...task,budgetMs:task.budgetMs??maxBudgetMs}),
    note:'通过校验仅代表结构合法；研究结论仍须证据绑定（I01）与逐字段认证（I02）'};
  }
 });
}
function checkReverseEvidence(assessment){
 // assessment: {opportunityId, upsideEvidenceIds[], downsideChecked: {knownRisks, riskGate, sectorDecline, counterExamples},
 //   unverifiedDirections[], confidence}
 if(!assessment||!id(assessment.opportunityId))return {status:'unknown',reason:'invalid-assessment'};
 if(!Array.isArray(assessment.upsideEvidenceIds)||!assessment.upsideEvidenceIds.every(id))return {status:'unknown',reason:'invalid-upside'};
 const dc=assessment.downsideChecked;
 if(!dc||typeof dc!=='object')return {status:'unknown',reason:'missing-downside-check'};
 for(const k of ['knownRisks','riskGate','sectorDecline','counterExamples']){
  const v=dc[k];
  if(v!=='checked-negative'&&v!=='checked-found'&&v!=='not-available')return {status:'unknown',reason:'downside-direction-unverified:'+k};
 }
 if(!Array.isArray(assessment.unverifiedDirections)||!assessment.unverifiedDirections.every(x=>typeof x==='string'&&x.length<=200))return {status:'unknown',reason:'invalid-unverified-list'};
 const foundRisks=['knownRisks','riskGate','sectorDecline','counterExamples'].filter(k=>dc[k]==='checked-found');
 // A missing direction is unknown even if the caller forgot to list it again.
 // This offline schema is not a source verifier or a production confidence gate.
 const unavailable=['knownRisks','riskGate','sectorDecline','counterExamples'].filter(k=>dc[k]==='not-available');
 const unverified=[...new Set([...assessment.unverifiedDirections,...unavailable])];
 const highConfidence=assessment.confidence==='high';
 return {status:'ok',opportunityId:assessment.opportunityId,
  risksFound:foundRisks,unverified,
  verdict:highConfidence&&(foundRisks.length>0||unverified.length>0||!assessment.upsideEvidenceIds.length)
   ?'confidence-downgrade-required':'consistent',
  note:'高置信判断要求四个反向方向均已核验且无发现、无未核验方向、且有正向证据；禁止捏造反向事件凑平衡'};
}
module.exports={createResearchTaskSchema,checkReverseEvidence};
