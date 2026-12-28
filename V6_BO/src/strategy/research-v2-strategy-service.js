'use strict';
const fs=require('fs'), path=require('path');
const {createHash}=require('node:crypto');
const {normalizeStock}=require('./snapshot-normalizer');
const {createHistoricalIndicatorContext,releaseHistoricalIndicatorContext}=require('./historical-indicators');
const {prepareCandidateRisk}=require('./risk-filter');
const {evaluateMultiStrategy}=require('../core/multi-strategy-engine');
const {scoreExtendedFactors,mergeLegacyAndExtended}=require('./extended-factor-engine');
const {evaluatePlaybooks}=require('./research-v2-research-playbook-engine');

function loadPack(file=path.join(__dirname,'../../strategies/a-share-strategy-pack.json')){
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
function evaluateCandidate({stock={},market={},strategies,requireLiquidityEvidence=false,researchContext,indicatorContext}={}){
  const ownedContext=indicatorContext===undefined;
  if(ownedContext)indicatorContext=createHistoricalIndicatorContext();
  try{
  const {snapshot,risk}=prepareCandidateRisk(normalizeStock(stock),stock,{requireLiquidityEvidence});
  const pack=strategies||require('./strategy-run').defaultPack(loadPack);
  // Bind the actual evaluated pack, not the application release or another strategy.
  const strategyVersion=!Array.isArray(pack)&&typeof pack.version==='string'&&pack.version.trim()&&pack.version.length<=160?pack.version:null;
  let strategyConfigHash=null;
  try{strategyConfigHash=createHash('sha256').update(JSON.stringify(pack)).digest('hex');}catch{}
  const list=Array.isArray(pack)?pack:(pack.strategies||[]);
  const legacy=evaluateMultiStrategy({snapshot,market,strategies:list,researchContext,rawSnapshot:stock});
  const result=mergeLegacyAndExtended(legacy,scoreExtendedFactors(stock));
  const playbookAnalysis=evaluatePlaybooks(stock,{indicatorContext});
  return {
    ...result,
    strategyVersion,strategyConfigHash,
    pass: risk.pass && result.pass,
    blocked:risk.hardBlock,
    riskFilter:risk,
    playbookAnalysis,
    // 战法作为独立证据展示，不叠加未经回测验证的分数。
    snapshot
  };
  }finally{if(ownedContext)releaseHistoricalIndicatorContext(indicatorContext);}
}
function rankCandidates({stocks=[],market={},strategies,requireLiquidityEvidence=false}={}){
  return stocks.map(stock=>evaluateCandidate({stock,market,strategies,requireLiquidityEvidence}))
    .sort((a,b)=>Number(b.pass)-Number(a.pass)||b.finalScore-a.finalScore);
}
module.exports={loadPack,evaluateCandidate,rankCandidates:require('./strategy-run').bind(rankCandidates)};
