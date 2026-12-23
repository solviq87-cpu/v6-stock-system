'use strict';
/**
 * Candidate factor registry for the isolated research branch (清单 76-78).
 * Every candidate must name its original task id, business need, reused modules,
 * input fields, formula, boundaries, real consumer, explainable drivers and a
 * version. Candidates stay shadow research: no automatic promotion, no weight
 * or risk-gate change, no live LLM dependency, no notification or trading.
 * Inputs must be legally knowable at the decision clock: a sample whose
 * firstKnownAt is after decisionAt is a future leak and is rejected, and a
 * missing input stays unknown instead of being filled with zero.
 */
const REQUIRED=['taskRef','rationale','inputs','formula','boundaries','consumer','explainableBy','version'];
const nonEmpty=x=>typeof x==='string'&&x.trim().length>0&&x===x.trim();
const stringList=x=>Array.isArray(x)&&x.length>0&&x.every(nonEmpty);
const VERSION=/^\d+\.\d+\.\d+$/;
const clock=x=>nonEmpty(x)&&Number.isFinite(Date.parse(x))?Date.parse(x):null;
function defineCandidateFactor(spec){
 if(!spec||typeof spec!=='object')return {ok:false,reason:'INCOMPLETE_SPEC'};
 for(const k of ['taskRef','rationale','formula','consumer','version']){
  if(!nonEmpty(spec[k]))return {ok:false,reason:'INCOMPLETE_SPEC',field:k};
 }
 for(const k of ['inputs','boundaries','explainableBy']){
  if(!stringList(spec[k]))return {ok:false,reason:'INCOMPLETE_SPEC',field:k};
 }
 if(!Array.isArray(spec.reusedModules)||!spec.reusedModules.every(nonEmpty))
  return {ok:false,reason:'INCOMPLETE_SPEC',field:'reusedModules'};
 if(!VERSION.test(spec.version))return {ok:false,reason:'INVALID_VERSION'};
 if(typeof spec.compute!=='function')return {ok:false,reason:'MISSING_COMPUTE'};
 return {ok:true,factor:Object.freeze({id:spec.taskRef+':'+spec.version,
  taskRef:spec.taskRef,rationale:spec.rationale,
  reusedModules:Object.freeze([...spec.reusedModules]),inputs:Object.freeze([...spec.inputs]),
  formula:spec.formula,boundaries:Object.freeze([...spec.boundaries]),
  consumer:spec.consumer,explainableBy:Object.freeze([...spec.explainableBy]),
  version:spec.version,compute:spec.compute,status:'shadow-candidate',
  promoted:false,llmDependency:'none',canTrade:false,canNotify:false})};
}
function evaluateCandidateFactor(factor,{decisionAt,samples}={}){
 const base={id:factor?.id??null,version:factor?.version??null,
  promoted:false,llmDependency:'none',canTrade:false,canNotify:false,imputed:false};
 if(!factor||factor.status!=='shadow-candidate')return {...base,status:'invalid-factor'};
 const decision=clock(decisionAt);
 if(decision===null)return {...base,status:'invalid-decision-clock'};
 const list=Array.isArray(samples)?samples:[];
 const results=[],rejected=[];
 let unknown=0;
 for(const s of list){
  const symbol=nonEmpty(s?.symbol)?s.symbol:null;
  const known=clock(s?.firstKnownAt);
  if(known===null||known>decision){
   rejected.push({symbol,reason:'FUTURE_LEAK'});
   continue;
  }
  const missing=factor.inputs.filter(k=>s[k]===undefined||s[k]===null);
  if(missing.length>0){
   unknown++;
   results.push(Object.freeze({symbol,state:'unknown',value:null,missing:Object.freeze(missing)}));
   continue;
  }
  const value=factor.compute(s);
  results.push(Object.freeze({symbol,state:typeof value==='number'&&Number.isFinite(value)?'observed':'unknown',
   value:typeof value==='number'&&Number.isFinite(value)?value:null,missing:Object.freeze([])}));
 }
 const observed=results.filter(r=>r.state==='observed').length;
 return Object.freeze({...base,status:observed>0?'evaluated':'insufficient-evidence',
  decisionAt:new Date(decision).toISOString(),evaluated:observed,unknown,
  rejected:Object.freeze(rejected),results:Object.freeze(results)});
}
module.exports={defineCandidateFactor,evaluateCandidateFactor};
