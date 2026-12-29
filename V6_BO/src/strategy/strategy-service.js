'use strict';
const {loadPack}=require('./strategy-pack');
const {evaluateCandidate:score}=require('./candidate-evaluation');

// Only the independent comparison API can request optional research reports.
// Both entry points share the exact scorer, risk check and strategy pack.
function reports(stock,opts,pack){
  return {
    ...(opts.includeResearch36?{research36:require('./research36-evaluation').evaluateResearch36({
      stock:{code:String(stock.code||stock.symbol||''),bars:stock.bars,features:stock.research36Features},
      asOf:opts.asOf??Date.now(),config:opts.research36Config||{}
    })}:{}),
    ...(opts.includeRuleComparison?{ruleComparison:require('./rule-comparison').compareRuleSystems({
      scores:opts.ruleScores||{},myrulesInput:opts.myrulesInput,baziInput:opts.baziInput,
      pythonResult:opts.pythonResult,myrulesConfig:opts.myrulesConfig,pack
    })}:{}),
  };
}
function evaluateCandidate(input){return score(input,reports);}
function rankCandidates({stocks=[],market={},strategies,factorOptions}={}){
  // 批量评分禁止将一个共享 evidence 对象广播给所有股票。
  // 每只股票只能使用自身的 factorEvidence；单股 evaluateCandidate 仍支持显式 evidence。
  const isolatedOptions=factorOptions?.requireEvidence||factorOptions?.requireFeedValidation||factorOptions?.includeRuleComparison
    ? {...factorOptions,evidence:undefined,myrulesInput:undefined,baziInput:undefined,pythonResult:undefined,ruleScores:undefined} : factorOptions;
  return stocks.map(stock=>evaluateCandidate({stock,market,strategies,factorOptions:isolatedOptions}))
    .sort((a,b)=>Number(b.pass)-Number(a.pass)||b.finalScore-a.finalScore);
}
module.exports={loadPack,evaluateCandidate,rankCandidates:require('./strategy-run').bind(rankCandidates)};
