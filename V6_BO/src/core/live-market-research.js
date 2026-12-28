'use strict';
/** One-fetch live-source research pipeline. Does not alter production candidate ranks. */
const {fetchEastmoneySnapshot}=require('./eastmoney-market-snapshot');
const {analyzeMarketBreadth,summarizeRecentStructure}=require('./market-breadth');
const {classifyObservedMarket}=require('./observed-market-regime');
const {researchInstant}=require('./observed-market-timing');
const {assessResearchTiming}=require('./market-research-context');
const {joinObservedCandidates}=require('./live-candidate-bridge');
const {assessCandidateEvidence}=require('./research-risk-gate');
const {auditSnapshotQuoteTimes}=require('./market-snapshot-quote-time');
const {bridgeExistingMarketSector}=require('./sector-breadth-market-bridge');
const {createRecentMarketExpansion}=require('./recent-market-expansion');
const liveExpansion=createRecentMarketExpansion();
const {createTurnoverCrowding}=require('./turnover-crowding');
const liveCrowding=createTurnoverCrowding();
const {createDormantActivityReview}=require('./dormant-activity-review');
const {reviewMarketPhenomena}=require('./market-phenomenon-review');
const liveActivity=createDormantActivityReview();
const {createBreadthDailyTracker}=require('./market-breadth-daily');
const liveBreadthDaily=createBreadthDailyTracker();
// Persistent trackers are cached per store root so the original entry keeps
// one accumulation identity per private journal; a process restart rebuilds
// it from the journal instead of starting from an empty in-memory series.
const persistentBreadthDaily=new Map();
function breadthTrackerFor(root,authorize){
 if(!persistentBreadthDaily.has(root))
  persistentBreadthDaily.set(root,createBreadthDailyTracker({storeRoot:root,authorize}));
 return persistentBreadthDaily.get(root);
}
async function researchLiveMarket({fetchSnapshot=fetchEastmoneySnapshot,now,scores,scoreSource,scoreDate,minCoverage=0.8,candidates=[],sectorMembership,expansionTracker,crowdingTracker,activityTracker,breadthDailyTracker,breadthExpectedDates,breadthDailyRoot,breadthDailyAuthorize,clock,candidatePublication}={}){
 // The payload cannot advance the decision clock. Physical fetches use the
 // system clock; replay readers stay frozen unless an explicit clock is supplied.
 const defaultRead=fetchSnapshot===fetchEastmoneySnapshot&&now===undefined&&clock===undefined;
 if(now===undefined)now=Date.now();
 const sampleClock=clock??(fetchSnapshot===fetchEastmoneySnapshot?Date.now:()=>now);
 if(typeof sampleClock!=='function'||!Number.isSafeInteger(now)||researchInstant(now)===null)
  throw Error('市场研究采样时钟无效');
 const expansion=expansionTracker??(fetchSnapshot===fetchEastmoneySnapshot?liveExpansion:createRecentMarketExpansion());
 // The supplier call must not move the candidate set or the score envelope.
 if(Array.isArray(candidates))candidates=structuredClone(candidates);
 if(scores!==undefined)scores=structuredClone(scores);
 let snapshot;
 try{snapshot=defaultRead?await fetchSnapshot():await fetchSnapshot({now,clock:sampleClock});}
 catch(error){
  expansion.markCounterGap?.(now);
  if(fetchSnapshot!==fetchEastmoneySnapshot)throw error;
  const status=String(error?.message||'').match(/HTTP\s*([45]\d{2})\b/i)?.[1];
  throw Object.assign(new Error('市场研究失败，未取得可核实的东方财富行情快照，当前决策未判定',{cause:error}),
   {sourceFailed:'eastmoney-market-snapshot',upstreamStatus:status?Number(status):null});
 }
 const decisionAt=sampleClock();
 if(!Number.isSafeInteger(decisionAt)||researchInstant(decisionAt)===null||decisionAt<now){
  expansion.markCounterGap?.(now);
  throw Error('市场研究决策时钟无效或倒退');
 }
 const options={asOf:decisionAt,minCoverage};
 const snapshotTiming=assessResearchTiming(snapshot,{},decisionAt);
 const blockedCapture=snapshotTiming.status==='blocked';
 if(blockedCapture)expansion.markCounterGap?.(now);
 const unavailable=mode=>({mode,status:'unknown',reason:snapshotTiming.reason,canTrade:false,canNotify:false});
 const observedBreadth=analyzeMarketBreadth(snapshot,options);
 const breadth=blockedCapture?{...observedBreadth,usable:false,decisionUsable:false,reason:snapshotTiming.reason}:observedBreadth;
 const regime=breadth.usable&&scores!==undefined
  ?classifyObservedMarket(snapshot,{...options,scores,scoreSource,scoreDate})
  :{usable:false,reason:breadth.usable?'未提交独立市场评分，暂不判定市场环境':breadth.reason,regime:null,weights:null};
 const timingClock=decisionAt;
 const publication=candidatePublication?.(snapshot,decisionAt);
 const candidateIntersection=joinObservedCandidates(snapshot,breadth,candidates,{asOf:timingClock,publication});
 const quoteTimeAudit=auditSnapshotQuoteTimes(snapshot,{asOf:timingClock});
 const sectorBreadth=sectorMembership===undefined?undefined:
  blockedCapture?unavailable('existing-market-sector-research'):bridgeExistingMarketSector(snapshot,sectorMembership,{asOf:timingClock});
 const turnoverCrowding=blockedCapture?unavailable('same-slot-turnover-hhi-v1'):
  (crowdingTracker??(fetchSnapshot===fetchEastmoneySnapshot?liveCrowding:createTurnoverCrowding())).observe(snapshot,{asOf:timingClock,membership:sectorMembership});
 const dormantActivity=blockedCapture?unavailable('fixed-slot-dormant-activity-v1'):
  (activityTracker??(fetchSnapshot===fetchEastmoneySnapshot?liveActivity:createDormantActivityReview())).observe(snapshot,turnoverCrowding,{asOf:timingClock});
 // Reuse the existing calculation exactly once. No additional fetch or tracker.
 const recentStructure=blockedCapture?
   {...summarizeRecentStructure({...snapshot,stocks:[]},minCoverage,{asOf:timingClock}),reason:snapshotTiming.reason}:
   summarizeRecentStructure(snapshot,minCoverage,{asOf:timingClock});
 const marketExpansion=blockedCapture?unavailable('adjacent-same-sample-expansion-v1'):
   expansion.observe(snapshot,Math.max(0.8,minCoverage),{asOf:timingClock,sectorBreadth});
 // Daily breadth accumulation (09.c-f/k/s, 30.b) consumes the same explicit
 // capture this entry already fetched: no extra fetch, no ranking effect.
 // A blocked capture is a noted gap, never a stored day.
 const breadthTracker=breadthDailyTracker??(breadthDailyRoot?breadthTrackerFor(breadthDailyRoot,breadthDailyAuthorize):fetchSnapshot===fetchEastmoneySnapshot?liveBreadthDaily:createBreadthDailyTracker());
 // Breadth accumulation is a research side-projection: a throwing tracker
 // (or invalid expected-dates/minCoverage) must degrade to an explicit
 // unknown, never break the original research entry. Coverage floor matches
 // expansion/phenomena (0.8): a caller-supplied lower minCoverage must not
 // quietly admit a low-coverage day into the daily series.
 let breadthDaily;
 try{
  if(blockedCapture)breadthTracker.noteGap?.(snapshot.date,snapshotTiming.reason);
  breadthDaily=blockedCapture?{...unavailable('breadth-daily-accumulation-v1'),notedGaps:breadthTracker.read?.(breadthExpectedDates).notedGaps??[]}
    :breadthTracker.observe(snapshot,{asOf:timingClock,minCoverage:Math.max(0.8,minCoverage),expectedDates:breadthExpectedDates});
 }catch(error){
  breadthDaily={...unavailable('breadth-daily-accumulation-v1'),
   reason:'breadth-daily-tracker-error:'+String(error?.message||error).slice(0,120),
   promotionEligible:false};
 }
 return {verifiedLive:false,rankingModified:false,
  snapshotMetadata:{date:snapshot.date,source:snapshot.source,verifiedLive:false,startedAt:snapshot.startedAt,retrievedAt:snapshot.retrievedAt,samplingDurationMs:snapshot.samplingDurationMs,
   universeSize:snapshot.universeSize,pages:snapshot.pages,
   sourceCoverage:snapshot.sourceCoverage??null,warning:snapshot.warning},
  breadth,regime,candidateIntersection,quoteTimeAudit,snapshotTiming,
  recentStructure,marketExpansion,breadthDaily,
  phenomena:reviewMarketPhenomena(snapshot,{asOf:timingClock,minCoverage:Math.max(.8,minCoverage),expansion:marketExpansion,crowding:turnoverCrowding,sectorBreadth,blocked:blockedCapture}),
  turnoverCrowding:{...turnoverCrowding,dormantActivity},
  ...(sectorBreadth===undefined?{}:{sectorBreadth}),
  riskEvidence:assessCandidateEvidence(snapshot,breadth,regime,candidates,candidateIntersection,{requireOriginalQuoteTime:true,asOf:decisionAt,scores,publication}),
  note:'公开行情请求日期不等于逐股原始报价时点，缺f124原始时间不可判为近期可信行情；供应商自报时间也不是交易所认证'};
}
module.exports={researchLiveMarket};
