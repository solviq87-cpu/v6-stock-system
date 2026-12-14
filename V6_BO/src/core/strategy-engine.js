'use strict';

/**
 * 可组合选股条件引擎。
 * 用于逐步替换 server.js 中散落的硬编码条件，不强行改变现有策略结果。
 */
function validNumber(v) {
  return (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));
}
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
// Shared by the official ensemble and its shadow comparison. A new version
// under the same strategy ID is not an independent vote within one run.
// Trim identity parts: 'alpha' and ' alpha ' are the same strategy and must
// not cast two ensemble votes (rule ids already reject untrimmed forms).
const strategyIdentity=s=>typeof s.id==='string'&&s.id.trim()?JSON.stringify(['id',s.id.trim()]):JSON.stringify(['legacy',String(s.family||s.name||'default').trim()||'default',String(s.name||s.family||'unnamed').trim()||'unnamed']);
function ruleSignature(rule) {
  if(!rule || typeof rule.field!=='string' || !rule.field.trim() || rule.field!==rule.field.trim())return null;
  if(rule.op==='between'){
    if(!validNumber(rule.min)||!validNumber(rule.max)||Number(rule.min)>Number(rule.max))return null;
    return JSON.stringify([rule.field,rule.op,Number(rule.min),Number(rule.max)]);
  }
  if(!['>','>=','<','<=','==='].includes(rule.op)||!validNumber(rule.value))return null;
  return JSON.stringify([rule.field,rule.op,Number(rule.value)]);
}

function validMinScore(value) {
  return validNumber(value) && Number(value) >= 0;
}

function evaluateRule(snapshot, rule) {
  if (!snapshot || !ruleSignature(rule) || !own(snapshot,rule.field) || !validNumber(snapshot[rule.field])) return false;
  const value = Number(snapshot[rule.field]);
  if (rule.op === 'between') {
    return validNumber(rule.min) && validNumber(rule.max) && Number(rule.min) <= Number(rule.max)
      && value >= Number(rule.min) && value <= Number(rule.max);
  }
  if (!validNumber(rule.value)) return false;
  const target = Number(rule.value);
  switch (rule.op) {
    case '>': return value > target;
    case '>=': return value >= target;
    case '<': return value < target;
    case '<=': return value <= target;
    case '===': return value === target;
    case 'between': return false;
    default: return false;
  }
}

function evaluateStrategy(snapshot, strategy, {retainRuleEvidence=false}={}) {
  const rules = strategy && Array.isArray(strategy.rules) ? strategy.rules : [];
  const hits = [],counterEvidence=[];
  let score = 0;
  const ids=new Set(),signatures=new Set(),configurationErrors=[];
  for (const rule of rules) {
    const signature=ruleSignature(rule);
    if(!signature||!validNumber(rule?.weight)){
      configurationErrors.push('INVALID_RULE');continue;
    }
    const hasId=rule.id!=null;
    if(hasId&&(typeof rule.id!=='string'||!rule.id.trim()||rule.id!==rule.id.trim())){
      configurationErrors.push('INVALID_RULE_ID');continue;
    }
    if(signatures.has(signature)||(hasId&&ids.has(rule.id))){
      configurationErrors.push('DUPLICATE_RULE');continue;
    }
    signatures.add(signature);if(hasId)ids.add(rule.id);
    const matched=evaluateRule(snapshot,rule),weight=Number(rule.weight);
    if(matched){
      score+=weight;
      hits.push({id:rule.id||rule.field,weight,label:rule.label||rule.field});
    }
    if(retainRuleEvidence&&(!matched||weight<0)){
      const observed=snapshot&&own(snapshot,rule.field)&&validNumber(snapshot[rule.field]);
      counterEvidence.push({id:rule.id||rule.field,field:rule.field,label:rule.label||rule.field,weight,
        status:matched?'negative-weight-match':observed?'condition-not-met':'input-unavailable',
        observedValue:observed?Number(snapshot[rule.field]):null});
    }
  }
  if(!Number.isFinite(score))configurationErrors.push('NONFINITE_RULE_SCORE');
  // A corrupt rule set must not contribute a partial score to the ensemble.
  if(configurationErrors.length)return {pass:false,score:0,minScore:validMinScore(strategy?.minScore)?Number(strategy.minScore):0,
    hits:[],hitRate:0,configurationValid:false,configurationErrors:[...new Set(configurationErrors)],...(retainRuleEvidence?{counterEvidence:[]}: {})};
  // A missing/invalid threshold or zero-hit strategy must not silently select a stock.
  const configuredMinScore = strategy && strategy.minScore;
  const thresholdValid = validMinScore(configuredMinScore);
  const minScore = thresholdValid ? Number(configuredMinScore) : 0;
  return { pass: thresholdValid && rules.length > 0 && hits.length > 0 && score > 0 && score >= minScore, score, minScore, hits, hitRate: rules.length ? hits.length / rules.length : 0, ...(retainRuleEvidence?{counterEvidence}: {}) };
}

module.exports = { evaluateRule, evaluateStrategy, validMinScore, strategyIdentity };
