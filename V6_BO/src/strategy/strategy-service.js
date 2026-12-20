'use strict';
const fs=require('fs'), path=require('path');
const {createHash}=require('node:crypto');
const {normalizeStock}=require('./snapshot-normalizer');
const {createHistoricalIndicatorContext,releaseHistoricalIndicatorContext}=require('./historical-indicators');
const {prepareCandidateRisk}=require('./risk-filter');
const {evaluateMultiStrategy}=require('../core/multi-strategy-engine');
const {scoreExtendedFactors,mergeLegacyAndExtended}=require('./extended-factor-engine');
const {evaluatePlaybooks}=require('./research-playbook-engine');
const {validateFeed}=require('./feed-quality');

function loadPack(file=path.join(__dirname,'../../strategies/a-share-strategy-pack.json')){
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
function evaluateCandidate({stock={},market={},strategies,factorOptions,researchContext,indicatorContext}={}){
  const ownedContext=indicatorContext===undefined;
  if(ownedContext)indicatorContext=createHistoricalIndicatorContext();
  try{
  const opts=factorOptions||{};
  const requireLiquidityEvidence=Boolean(opts.requireLiquidityEvidence||
    opts.requireFeedValidation&&(opts.enforceFeedGate||opts.blockUntrustedCandidates));
  const {snapshot,risk}=prepareCandidateRisk(normalizeStock(stock),stock,{requireLiquidityEvidence});
  const pack=strategies||require('./strategy-run').defaultPack(loadPack);
  const list=Array.isArray(pack)?pack:(pack.strategies||[]);
  const strategyVersion=!Array.isArray(pack)&&typeof pack.version==='string'&&pack.version.trim()&&pack.version.length<=160?pack.version:null;
  // Identify the exact original strategy pack supplied to this evaluation.
  // This is configuration provenance, not approval or a whole-model version.
  let strategyConfigHash=null;
  try{strategyConfigHash=createHash('sha256').update(JSON.stringify(pack)).digest('hex');}catch{}
  const legacy=evaluateMultiStrategy({snapshot,market,strategies:list,researchContext,rawSnapshot:stock});
  // 可选严格行情门禁：没有真实、有效且新鲜的行情，不允许扩展因子参与融合。
  // 原始策略与风险过滤仍按旧逻辑计算，绝不静默改写原始阈值。
  let feedQuality=null;
  let evidenceOptions=opts;
  if(opts.requireFeedValidation){
    feedQuality=validateFeed(stock,{now:opts.asOf??Date.now(),maxAgeMs:opts.maxAgeMs??900000,requireReal:true,indicatorContext});
    const trusted=feedQuality.usable&&feedQuality.fresh&&!feedQuality.simulated;
    const supplied=opts.evidence||stock.factorEvidence||{};
    // 严格行情模式下证据必须绑定当前标的；无标的字段的历史本地证据仍兼容。
    const matching={};
    if(trusted){
      for(const [field,proof] of Object.entries(supplied)){
        if(proof&&proof.source===feedQuality.source&&proof.simulated!==true&&proof.mode!=='simulation'&&
           (!proof.code||String(proof.code)===String(stock.code))&&
           (!proof.symbol||String(proof.symbol)===String(stock.code))){
          const t=typeof proof.timestamp==='number'?proof.timestamp:Date.parse(proof.timestamp);
          if(Number.isFinite(t)&&t<=feedQuality.timestamp+60000&&t<=Number(opts.asOf??Date.now())+60000&&Number(opts.asOf??Date.now())-t<=Number(opts.maxEvidenceAgeMs??opts.maxAgeMs??900000))matching[field]=proof;
        }
      }
    }
    evidenceOptions={...opts,requireEvidence:true,evidence:matching};
  }
  const result=mergeLegacyAndExtended(legacy,scoreExtendedFactors(stock,undefined,evidenceOptions));
  const playbookAnalysis=evaluatePlaybooks(stock,{indicatorContext});
  const feedBlocked=Boolean(opts.requireFeedValidation&&(opts.enforceFeedGate||opts.blockUntrustedCandidates)&&(!feedQuality.usable||!feedQuality.fresh||feedQuality.simulated));
  return {
    ...result,
    strategyVersion,strategyConfigHash,
    pass: !feedBlocked && risk.pass && result.pass,
    ...(opts.requireFeedValidation?{feedBlocked,feedGateMode:opts.enforceFeedGate?'strict':(opts.blockUntrustedCandidates?'strict-compat':'evidence-only')}:{}),
    blocked:risk.hardBlock,
    riskFilter:risk,
    ...(opts.requireFeedValidation?{feedQuality}:{}),
    playbookAnalysis,
    ...(opts.includeResearch36?{research36:require('./research36').evaluateResearch36({
      stock:{code:String(stock.code||stock.symbol||''),bars:stock.bars,features:stock.research36Features},
      asOf:opts.asOf??Date.now(),config:opts.research36Config||{}
    })}:{}),
    ...(opts.includeRuleComparison?{ruleComparison:require('./rule-comparison').compareRuleSystems({
      scores:opts.ruleScores||{},myrulesInput:opts.myrulesInput,baziInput:opts.baziInput,
      pythonResult:opts.pythonResult,myrulesConfig:opts.myrulesConfig,pack
    })}:{}),
    // 战法作为独立证据展示，不叠加未经回测验证的分数。
    snapshot
  };
  }finally{if(ownedContext)releaseHistoricalIndicatorContext(indicatorContext);}
}
function rankCandidates({stocks=[],market={},strategies,factorOptions}={}){
  // 批量评分禁止将一个共享 evidence 对象广播给所有股票。
  // 每只股票只能使用自身的 factorEvidence；单股 evaluateCandidate 仍支持显式 evidence。
  const isolatedOptions=factorOptions?.requireEvidence||factorOptions?.requireFeedValidation||factorOptions?.includeRuleComparison
    ? {...factorOptions,evidence:undefined,myrulesInput:undefined,baziInput:undefined,pythonResult:undefined,ruleScores:undefined} : factorOptions;
  return stocks.map(stock=>evaluateCandidate({stock,market,strategies,factorOptions:isolatedOptions}))
    .sort((a,b)=>Number(b.pass)-Number(a.pass)||b.finalScore-a.finalScore);
}
module.exports={loadPack,evaluateCandidate,rankCandidates:require('./strategy-run').bind(rankCandidates)};
