'use strict';
// Only dated historical research inputs can supply a dated explanation.
// Reuse existing strategy/linkage engines; never grant a live/official trading status.
const {scanUniverseWithRationale}=require('../strategy/scan-with-rationale');
const {candidateRationale,attachCandidateReview,compareResearchPriority}=require('../strategy/candidate-rationale');
const {catalog:openSourceCatalog,evaluateOpenSourceRules}=require('../strategy/open-source-research-signals');
const {catalog:linkedResearchCatalog,evaluateLinkedResearch}=require('../strategy/linked-factor-research');
const {catalog:qualityResearchCatalog,evaluateQualityMomentumResearch}=require('../strategy/quality-volume-reversal-research');
const {assessWeakMarketSectorPreference}=require('../strategy/weak-market-sector-preference');
const {linkIssuerEvents}=require('../strategy/issuer-event-linkage');
const {evaluateSectorCohortRps}=require('../strategy/sector-cohort-rps');
const {evaluateDailySectorStrength}=require('../strategy/daily-sector-strength');
const {historicalSecurityState}=require('../strategy/historical-session');
const {ohlcVolatilityResearch}=require('./ohlc-volatility-research');
const {featureObservation}=require('../strategy/public-factor-features');
const {readResearchCalendar}=require('./research-calendar-source');
const {validateUniverseHistory,universeObservation}=require('./historical-universe');
const {researchInstant}=require('./observed-market-timing');
const {aShareCalendarDate}=require('./a-share-calendar');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const CLOSE_SEQUENCE_FIELDS=Object.freeze(['formulaVersion','status','reason','observations','firstAvailableAt','calendarSha256','from','to',
 'longestPositive','longestNegative','flips','comparablePairs','flipFraction','permutationEntropy','serial','varianceRatios',
 'returnSpread','completedRecoveries','latestRecovery','ongoingDrawdown','largestGainDate','largestPositiveLogReturn',
 'logReturnExcludingLargestGain']);
function projectCloseSequenceResearch(sequence,upstreamReason){
 const input=sequence&&typeof sequence==='object'&&!Array.isArray(sequence)?sequence:{};
 const projected={},status=input.status??'not-evaluated';
 for(const key of CLOSE_SEQUENCE_FIELDS)if(input[key]!==undefined)projected[key]=input[key];
 if(status!=='descriptive-only'&&projected.reason===undefined)
  projected.reason=upstreamReason?'上游OHLC门禁未通过，序列研究未执行：'+upstreamReason:'序列研究未执行或不可用';
 return {...projected,status,seriesProjection:'descriptive-close-path-only',
  positiveRunSemantics:'close-to-close-only-not-bullish-candles',forwardLabelsIncluded:false,
  researchOnly:true,canTrain:false,canTrade:false,canNotify:false};
}
function projectPublicFactorResearch(stock,symbol,date,timestamp){
 const candidate=stock?.factorHistory;
 const factorHistory=candidate&&typeof candidate==='object'&&!Array.isArray(candidate)?candidate:null;
 // Do not infer sessions from either raw or adjusted bars. Only an explicit
 // research calendar known at the shared cutoff can certify the 21 sessions.
 const calendar=factorHistory?readResearchCalendar({symbol,asOf:timestamp}):
  {status:'not-requested',reason:'未提供独立factorHistory',tradeDates:[],metadata:{}};
 const observation=featureObservation({symbol,bars:factorHistory?.bars},{
  asOf:date,observedAt:timestamp,tradingDates:calendar.status==='available'?calendar.tradeDates:[],
  metadata:factorHistory?.metadataByDate?.[date]??factorHistory?.metadata,parentEvidence:factorHistory});
 return {...observation,factorHistoryProvided:factorHistory!==null,
  factorInput:'stock.factorHistory-only',executionPriceInput:'not-used',decisionEvidenceAsOf:timestamp,
  researchCalendarStatus:calendar.status,researchCalendarReason:calendar.reason??null,
  researchCalendarSha256:calendar.metadata?.sha256??null,
  researchCalendarKnowledgeAvailableAt:calendar.metadata?.knowledgeAvailableAt??null,
  researchOnly:true,canTrain:false,canTrade:false,canNotify:false,productionWeightsChanged:false,autoPromotion:false};
}
function historicalExplanations(history,{market={},announcements=[]}={}){
 if(!Array.isArray(announcements)||announcements.length>500)throw Error('上市公司公告研究输入数量无效');
 const empty={schemaVersion:1,mode:'historical-selection-evidence',source:history?.source||null,
   verifiedLive:false,canTrade:false,officialCandidates:0,asOf:null,status:'not-evaluated',
   candidates:[],researchWatchlist:[],reason:'缺少可验证交易日期，不生成当期选股解释'};
 const first=history?.stocks?.[0],bars=first?.bars,last=Array.isArray(bars)?bars.at(-1):null;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(last?.date||''))return empty;
 const date=last.date,defaultTimestamp=Date.parse(date+'T15:00:00+08:00');
 if(!finite(defaultTimestamp)||defaultTimestamp<=0)return empty;
 let timestamp=defaultTimestamp;
 // Legacy calls retain the frozen 15:00 cutoff. An explicit same-day decision
 // clock makes post-close evidence reachable without evaluating sequence and
 // selection at different instants; all consumers below share this cutoff.
 if(history.decisionAt!==undefined){
  timestamp=researchInstant(history.decisionAt);
  if(timestamp===null||aShareCalendarDate(timestamp)!==date||timestamp<defaultTimestamp||
   timestamp>Date.parse(date+'T23:59:59.999+08:00')||timestamp>Date.now())
   throw Error('历史研究决策时点必须为末柱当日15:00至23:59:59.999（北京时间），且不得位于未来');
 }
 validateUniverseHistory(history.universeHistory);
 const source=history.source==='imported'?'imported':'simulated';
 const stocks=history.stocks.map(s=>{
   const latest=s.bars.at(-1);
   return {...s,...historicalSecurityState(s,latest),symbol:String(s.symbol||s.code),close:latest.close,price:latest.close,
     volume:latest.volume,bars:s.bars,feed:{source,timestamp}};
 });
 const scan=scanUniverseWithRationale({stocks,market,now:timestamp,maxAgeMs:0,requireReal:false,
  opportunityResearch:market?.opportunityResearch??{},barEvidenceAsOf:timestamp});
 const stocksByCode=new Map(),ambiguous=new Set();
 for(const row of stocks){
  if(stocksByCode.has(row.symbol)){stocksByCode.delete(row.symbol);ambiguous.add(row.symbol);}
  else if(!ambiguous.has(row.symbol))stocksByCode.set(row.symbol,row);
 }
 const cohort=evaluateSectorCohortRps(history,{factorContexts:market?.factorContexts});
 // Optional same-day imported sector breadth is separate from historical 20-day RPS.
 // Never accept a simulated study or conflicting stock/sector provider labels.
 const sectorSnapshot=market?.sectorBreadthSnapshot;
 const dailySector=sectorSnapshot===undefined?null:
  (history.source==='imported'&&
   (!history.provider||history.provider===sectorSnapshot?.provider)?
   evaluateDailySectorStrength(sectorSnapshot,{asOf:timestamp,tradeDate:date}):
   {status:'unknown',reason:'historical-source-or-provider-mismatch',sectors:[],bySymbol:{},
    verifiedLive:false,weightsChanged:false,canTrade:false});
 const candidates=scan.items.map(item=>{
  const sourceStock=stocksByCode.get(item.symbol)||{};
  const sourceStatus=stocksByCode.has(item.symbol)?'unique':ambiguous.has(item.symbol)?'ambiguous':'unknown';
  // Early/sector research is additive evidence in this projection. Rebuild the
  // original rationale without those optional fields so their bullish/risk
  // labels cannot create eligibility or change the evidence-review ordering.
  const baselineRationale=candidateRationale({...item,earlyResearch:null,sectorRotationResearch:null},{
   stock:stocksByCode.has(item.symbol)?sourceStock:null,asOf:timestamp,sourceStatus});
  // Reuse the original bounded formulas. Their own clocks, price-basis and
  // corporate-action gates decide availability; this projection never fills
  // missing evidence or turns a descriptive risk metric into a new score.
  const {sequenceResearch,...volatility}=ohlcVolatilityResearch(sourceStock.bars,{
   asOf:timestamp,symbol:item.symbol,priceBasis:sourceStock.priceBasis??history.priceBasis,
   source:sourceStock.feed?.source??history.source,sampleSet:sourceStock.sampleSet??history.sampleSet});
  const research=evaluateOpenSourceRules(sourceStock,
    {marketRisk:market?.regime==='risk_off'?'risk_off':'unknown'});
  const linked=evaluateLinkedResearch(stocksByCode.get(item.symbol)||{},
    {marketContext:market?.factorContexts?.[item.symbol],
     marketRisk:market?.regime==='risk_off'?'risk_off':'unknown'});
  const quality=evaluateQualityMomentumResearch(stocksByCode.get(item.symbol)||{},
   {marketRisk:market?.regime==='risk_off'?'risk_off':'unknown'});
  const newRules=research.strategies.filter(x=>x.status==='candidate').map(x=>({
   id:'opensource:'+x.id,name:x.label,family:'open-source-adaptation',
   status:'matched',type:'research-candidate',evidence:x.reasons,source:x.source}));
  const linkedRules=linked.strategies.filter(x=>x.status==='candidate').map(x=>({
   id:'linked:'+x.id,name:x.label,family:x.family,
   status:'matched',type:'research-candidate',evidence:x.reasons,source:x.source}));
  const qualityRules=quality.strategies.filter(x=>x.status==='candidate').map(x=>({
   id:'quality:'+x.id,name:x.label,family:x.family,
   status:'matched',type:'research-candidate',evidence:x.reasons,source:x.source}));
  const oldRules=baselineRationale.selection.rules||[],rules=[...oldRules,...newRules,...linkedRules,...qualityRules];
  const studyBlocked=research.strategies.some(x=>x.status==='risk_blocked')||
    linked.strategies.some(x=>x.status==='risk_blocked')||
    quality.strategies.some(x=>x.status==='risk_blocked');
  // Reuse the ledger's dated membership contract at this view's close cutoff.
  // Keep every computed rule for replay; exclusion only changes eligibility.
  const membership=universeObservation(history.universeHistory,item.symbol,date,{at:'close'});
  const pointInTimeUniverse={...membership,declared:history.universeHistory!=null,
   reason:membership.eligible?null:membership.reason||'NOT_IN_POINT_IN_TIME_UNIVERSE'};
  const watchEligible=membership.eligible&&!item.blockedBySafety&&!studyBlocked&&item.quality?.usable===true&&
    item.quality?.fresh===true&&item.quality?.simulated===false&&rules.length>0&&
    stocksByCode.has(item.symbol)&&baselineRationale.reviewPriority?.sourceStatus!=='ambiguous'&&
    item.strategy?.riskFilter?.pass!==false;
  const relative=linked.contextEvidence?.metrics;
  const relativeNote=relative&&relative.stockExcessOverSectorPct>=2&&
    relative.sectorExcessOverMarketPct>=2&&baselineRationale.whyUp?.observedRise===true?
    ['同期20日个股、所属板块和境内指数呈现逐级相对强势；仅为相关现象，尚不能证明上涨驱动']: [];
  const preference=assessWeakMarketSectorPreference(baselineRationale);
  const issuer=linkIssuerEvents({symbol:item.symbol,announcements,now:timestamp});
  const issuerRiskNotes=[...issuer.riskClues,...issuer.conflicts].map(x=>'公告标题风险待核对：'+x.title);
  const cohortEvidence=cohort.bySymbol[item.symbol]||{status:'unknown',
   reason:cohort.reason||'个股所属板块不在本次可比横向研究集合中'};
  let rationale={...baselineRationale,pointInTimeUniverse,openSourceResearch:research,
   linkedFactorResearch:linked,linkedFactors:linked.factors,
   qualityResearch:quality,qualityFactors:quality.factors,
   earlyOpportunityResearch:item.earlyResearch??{status:'not-evaluated',signals:[],riskSignals:[],canTrade:false,canNotify:false},
   relativeStrengthResearch:(item.relativeStrengthResearch??[]).map(row=>({...row,
    currentSession:row.observedThrough===date})),
   sectorRotationResearch:item.sectorRotationResearch??{status:'not-evaluated',canTrade:false,canNotify:false},
   volatilityResearch:{...volatility,seriesProjection:'estimates-and-path-risk-only'},
   sequenceResearch:projectCloseSequenceResearch(sequenceResearch,volatility.reason),
   publicFactorResearch:projectPublicFactorResearch(sourceStock,item.symbol,date,timestamp),
   sectorCohortRps:cohortEvidence,
   ...(dailySector?{dailySectorStrength:dailySector.bySymbol?.[item.symbol]||[]}:{}),
   whyUp:{...baselineRationale.whyUp,possibleContributors:[
    ...(baselineRationale.whyUp?.possibleContributors||[]),...relativeNote]},
   weakMarketPreference:preference,issuerEvidence:issuer,
   risks:[...baselineRationale.risks,...issuerRiskNotes,
    ...(!membership.eligible?['原历史股票池未允许该证券进入当期候选（'+pointInTimeUniverse.reason+'）']:[]),
    ...(studyBlocked?['公开策略研究因交易风险被阻断']:[]),
    ...(preference.researchDeprioritized?[preference.reason]:[])],
   selection:{...baselineRationale.selection,rules,ruleCount:rules.length,
    independentFamilyCount:new Set(rules.map(r=>r.family)).size,
    watchEligible,officialCandidate:false,status:'historical-research-only',historicalOnly:true,
    researchDeprioritized:preference.researchDeprioritized,
    preferenceReason:preference.researchDeprioritized?preference.reason:null}};
  rationale=attachCandidateReview(item,{...rationale,ruleCoverage:{...rationale.ruleCoverage,
   providedMatchedRules:rules.length+(baselineRationale.ruleCoverage?.omittedRuleIds?.length||0),displayedMatchedRules:rules.length,
   upstreamScope:'provided-scanner-and-historical-research-matches'}},{
   sourceStatus:stocksByCode.has(item.symbol)?'unique':'ambiguous',studyBlocked});
  return {
   symbol:item.symbol,name:item.name,score:item.score,
   historicalModelPassed:item.tradable===true&&membership.eligible,
   historicalOnly:true,dataStatus:source==='imported'?'imported-unverified':'simulated',
   rationale,
   quality:{usable:item.quality.usable,source:item.quality.source,errors:item.quality.errors}
 };});
 return {schemaVersion:1,mode:'historical-selection-evidence',status:'evaluated',
   asOf:date,evidenceAsOf:timestamp,source:history.source,provider:history.provider||null,
   dataStatus:source==='imported'?'imported-unverified':'simulated',
   verifiedLive:false,canTrade:false,officialCandidates:0,
   total:scan.total,modelPassedCount:candidates.filter(c=>c.historicalModelPassed).length,rejected:scan.rejected,
   universeExcluded:candidates.filter(c=>!c.rationale.pointInTimeUniverse.eligible).length,
   candidates,openSourceCatalog,linkedResearchCatalog,qualityResearchCatalog,
   sectorCohortStudy:cohort,
   ...(dailySector?{dailySectorStudy:dailySector}:{}),
   researchWatchlist:candidates.filter(x=>x.rationale.selection.watchEligible)
    .sort(compareResearchPriority)
    .map(x=>({symbol:x.symbol,name:x.name,officialCandidate:false,historicalOnly:true,
      matchedRuleCount:x.rationale.selection.ruleCount,
      independentFamilyCount:x.rationale.selection.independentFamilyCount,
      evidenceIndependence:x.rationale.evidenceIndependence,
      matchedRules:x.rationale.selection.rules.map(r=>({id:r.id,name:r.name})),
      riskCount:x.rationale.risks.length,reviewPriority:x.rationale.reviewPriority,asOf:date,dataStatus:x.dataStatus,
      researchDeprioritized:x.rationale.selection.researchDeprioritized,
      note:x.rationale.selection.researchDeprioritized?
       '用户弱市板块偏好：观察顺序降低；保留全部规则及历史信号，不构成交易指令':
       '研究观察池，不构成实时行情或交易指令'})),
   assumptions:['解释基于提供的历史K线和可选导入市场/板块数据',
     history.decisionAt===undefined?
     '以最近一根历史K线15:00（北京时间）作为历史评估时点，不视为当前市场行情':
     '以显式decisionAt作为最近一根历史K线当日的统一评估时点，不视为当前市场行情',
     '原有评分、回测、模拟账本、风控门槛和持仓状态均不修改',
     '公告标题和市场/板块共振不证明个股上涨的因果关系',
     '任何历史模型通过不等于实盘资格，不会产生交易指令']};
}
module.exports={historicalExplanations};
