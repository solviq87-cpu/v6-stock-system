'use strict';
const { evaluateStrategy, validMinScore, strategyIdentity } = require('./strategy-engine');
const { classifyMarket } = require('./market-regime');

const numeric=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v));
const clamp=(v,a=0,b=100)=>Math.max(a,Math.min(b,v));
// Invalid or negative weights must not reverse score contributions or create negative denominators.
const nonnegative=(v,defaultValue=1)=>v===null||v===undefined||v===''?defaultValue:(numeric(v)&&Number(v)>=0?Number(v):0);

function scoreStrategy(snapshot, strategy, regimeWeights) {
  const base=evaluateStrategy(snapshot,strategy,{retainRuleEvidence:true});
  const family=strategy.family||strategy.name||'default';
  const multiplier=nonnegative(regimeWeights[family],1);
  // Invalid configuration cannot inflate the aggregate score of another passing strategy.
  const normalized=base.configurationValid!==false&&validMinScore(strategy.minScore)
    ? (base.minScore>0?clamp(base.score/base.minScore*100):clamp(base.score)) : 0;
  return {...base,family,strategyId:typeof strategy.id==='string'&&strategy.id.trim()?strategy.id:null,strategyIdentity:strategyIdentity(strategy),strategyWeight:nonnegative(strategy.strategyWeight,1),multiplier,normalized:+normalized.toFixed(2),
    adjusted:+clamp(normalized*multiplier).toFixed(2)};
}

function evaluateMultiStrategy({snapshot={},market={},strategies=[],researchContext,rawSnapshot}={}) {
  const regime=classifyMarket(market);
  const configured=strategies.filter(s=>s&&Array.isArray(s.rules));
  const identity=strategyIdentity;
  const counts=new Map();for(const strategy of configured){const key=identity(strategy);counts.set(key,(counts.get(key)||0)+1);}
  const results=configured.map(strategy=>{
    const result={name:strategy.name||strategy.family||'unnamed',...scoreStrategy(snapshot,strategy,regime.weights)};
    if(counts.get(identity(strategy))>1)return {...result,pass:false,score:0,hits:[],counterEvidence:[],normalized:0,adjusted:0,configurationValid:false,configurationErrors:['DUPLICATE_STRATEGY_IDENTITY'],duplicateIdentity:true};
    return result;
  });
  // Retain disputed configurations for diagnosis, but never count their votes.
  const unique=results.filter(r=>!r.duplicateIdentity);
  const totalWeight=unique.reduce((a,r)=>a+r.strategyWeight,0)||1;
  const weighted=unique.reduce((a,r)=>a+r.adjusted*r.strategyWeight,0);
  const arithmeticValid=Number.isFinite(totalWeight)&&Number.isFinite(weighted);
  const score=arithmeticValid?weighted/totalWeight:0;
  const winners=arithmeticValid?unique.filter(r=>r.pass && r.strategyWeight>0 && r.multiplier>0).sort((a,b)=>b.adjusted-a.adjusted):[];
  const rawRisk=snapshot.riskScore;
  const riskObserved=numeric(rawRisk)&&Number(rawRisk)>=0&&Number(rawRisk)<=100;
  const riskPenalty=(riskObserved?Number(rawRisk):50)*0.22;
  const finalScore=clamp(score-riskPenalty);
  return {
    finalScore:+finalScore.toFixed(2),
    regime,
    pass:winners.length>0 && finalScore>=45,
    strategies:results.sort((a,b)=>b.adjusted-a.adjusted),
    topDrivers:winners.slice(0,3).map(r=>({strategy:r.name,strategyId:r.strategyId,strategyIdentity:r.strategyIdentity,score:r.adjusted,hits:r.hits.slice(0,4)})),
    riskPenalty:+riskPenalty.toFixed(2),
    aggregationStatus:!arithmeticValid?'invalid-aggregate':results.some(r=>r.duplicateIdentity)?'duplicate-strategy-identity-excluded':'computed',
    ...(researchContext===undefined?{}:{strategyResearch:require('./strategy-ensemble-research').compareStrategyEnsemble({raw:rawSnapshot,strategies,prepared:researchContext})})
  };
}
module.exports={evaluateMultiStrategy};
