 'use strict';
const {featuresAt}=require('./model-features');
const {validateFeed}=require('./feed-quality');
const {createHistoricalIndicatorContext,releaseHistoricalIndicatorContext}=require('./historical-indicators');
const {evaluateCandidate}=require('./research-v2-strategy-service');
const {classifyLimitLadder}=require('./research-v2-limit-ladder-engine');
const {detectPatterns,attachRps,buildPatternPools}=require('./a-share-patterns');
const {linkIssuerEvents,buildIssuerLinkage,buildIssuerPools}=require('./issuer-event-linkage');
const {optionalResearchView}=require('../core/optional-research-view');
const {evaluateLinkage,buildLinkagePools}=require('./market-sector-pattern-linkage');
const {updateLifecycle}=require('./signal-pool-lifecycle');
function scanUniverse({stocks=[],market={},now=Date.now(),maxAgeMs=900000,requireReal=false,previousStates=[],strategyResearch,opportunityResearch}={}){
 if(!Array.isArray(stocks))throw TypeError('stocks必须为数组');
 const seen=new Set(),items=[];
 const opportunityEnabled=opportunityResearch!==undefined&&opportunityResearch!==false;
 const earlyTools=opportunityEnabled?require('./early-opportunity-research'):null;
 const sectorTools=opportunityEnabled?require('./sector-rotation-history'):null;
 const sectorContext=opportunityEnabled?sectorTools.prepareSectorRotationResearch(opportunityResearch?.sectorRotation,now):null;
 const researchContext=strategyResearch===undefined?undefined:require('../core/strategy-ensemble-research').prepareStrategyResearch(strategyResearch,now);
 // One bounded read of the optional CNINFO source, never a trusted sentiment feed.
 // Missing optional data must never break legacy scanning or test-only deployments.
 let optional={status:'unconfigured',announcements:[]};
 if(process.env.V6_OPTIONAL_RESEARCH_FILE){
  try{optional=optionalResearchView(process.env.V6_OPTIONAL_RESEARCH_FILE,now);}
  catch{optional={status:'source-unavailable',announcements:[]};}
 }
 const issuerDocs=optional.status==='research-only'?[...optional.announcements,...optional.withdrawnAnnouncements]:[];
 for(const input of stocks){
  const bar=Array.isArray(input.bars)?input.bars.at(-1):null;
  const stock=bar?{...input,isST:bar.isST??input.isST,suspended:bar.suspended??input.suspended,
   tradable:bar.tradable??input.tradable}:input;
  const symbol=String(stock.symbol||stock.code||'').trim();
  const indicatorContext=createHistoricalIndicatorContext();
  try{
  const quality=validateFeed(stock,{now,maxAgeMs,requireReal,indicatorContext});
  if(!symbol){quality.errors.push('股票代码缺失');quality.usable=false;}
  if(seen.has(symbol)){quality.errors.push('重复股票代码');quality.usable=false;}
  seen.add(symbol);
  const evaluated=quality.usable?evaluateCandidate({stock,market,requireLiquidityEvidence:requireReal,researchContext,indicatorContext}):null;
  const ladder=quality.usable?classifyLimitLadder(stock,{asOf:now,indicatorContext}):null;
  const tradable=!!(evaluated&&evaluated.pass&&!stock.isST&&!stock.suspended&&stock.tradable!==false&&quality.fresh);
  const patterns=quality.usable?detectPatterns(stock):null;
  const blockedBySafety=Boolean(stock.isST||stock.suspended||stock.tradable===false||
    evaluated?.riskFilter?.pass===false);
  const issuerEvidence=linkIssuerEvents({symbol,now,announcements:[
    ...(Array.isArray(stock.announcements)?stock.announcements:[]),
    ...issuerDocs]});
  const issuerLinkage=buildIssuerLinkage({patterns,issuerEvidence});
  // Never use guessed market/sector values as evidence.
  const linkageResearch=evaluateLinkage({symbol,patterns,issuerEvidence,quality,bars:stock.bars,
    linkage:market?.linkage,asOf:now});
  const sectorRotationResearch=opportunityEnabled?sectorTools.bindSectorRotationResearch(sectorContext,{symbol,sector:market?.linkage?.sectors?.[symbol],asOf:now}):null;
  const earlyResearch=opportunityEnabled?earlyTools.evaluateEarlyOpportunity({stock,quality,patterns,issuerEvidence,linkageResearch,sectorResearch:sectorRotationResearch,volumeResearch:opportunityResearch?.volumeResearchBySymbol?.[symbol],blockedBySafety,asOf:now}):null;
  items.push({...(opportunityEnabled?{earlyResearch,sectorRotationResearch}:{}),patterns,patternDate:Array.isArray(stock.bars)?stock.bars.at(-1)?.date:null,blockedBySafety,issuerEvidence,issuerLinkage,linkageResearch,symbol,name:stock.name||'',quality,tradable,researchFeatures:quality.usable?featuresAt(stock.bars,stock.bars.length-1):null,score:evaluated?evaluated.finalScore:null,
   strategy:evaluated?{version:evaluated.strategyVersion,configHash:evaluated.strategyConfigHash,
    pass:evaluated.pass,regime:evaluated.regime,legacyScore:evaluated.legacyScore,topDrivers:evaluated.topDrivers,
    extendedFactors:evaluated.extendedFactors,playbookAnalysis:evaluated.playbookAnalysis,riskFilter:evaluated.riskFilter,...(evaluated.strategyResearch?{strategyResearch:evaluated.strategyResearch}:{})}:null,
   ladder:ladder?{eligible:ladder.eligible,reason:ladder.reason,stage:ladder.stage,next:ladder.next,streak:ladder.streak,score:ladder.score,warnings:ladder.warnings,continuationResearch:ladder.continuationResearch??null}:null});
  }finally{releaseHistoricalIndicatorContext(indicatorContext);}
 }
 attachRps(stocks,items);
 const patternPools=buildPatternPools(items);
 const issuerPools=buildIssuerPools(items);
 const linkagePools=buildLinkagePools(items);
 const lifecycle=updateLifecycle({items:opportunityEnabled?earlyTools.opportunityLifecycleItems(items):items,previous:previousStates,now});
 const lifecycleBySymbol=new Map(lifecycle.states.map(x=>[x.symbol,x]));
 for(const item of items)item.lifecycle=lifecycleBySymbol.get(item.symbol)||null;
 items.sort((a,b)=>Number(b.tradable)-Number(a.tradable)||Number(b.quality.usable)-Number(a.quality.usable)||(b.score??-1)-(a.score??-1)||a.symbol.localeCompare(b.symbol));
 return {screeningFunnel:require('../core/research-decision-review').buildScreeningFunnel(items),asOf:now,total:items.length,eligible:items.filter(x=>x.tradable).length,rejected:items.filter(x=>!x.quality.usable).length,
  simulated:items.filter(x=>x.quality.simulated).length,
  patternPoolCount:Object.values(patternPools).reduce((a,p)=>a+p.length,0),patternPools,
  issuerPools,linkagePools,lifecycle,issuerEvidenceSource:optional.status,items,disclaimer:'候选研究排行，不提供自动下单；模拟/导入/过期行情须显著标注'};
}
module.exports={scanUniverse};
