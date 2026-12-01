'use strict';
// Existing complete-run worker consumes this bounded, optional research view.
const {researchInstant}=require('./observed-market-timing');
const {prepareDatedResearchStock}=require('../strategy/dated-research-stock');
const {scanUniverseWithRationale}=require('../strategy/scan-with-rationale');
const {replayEarlyOpportunity}=require('../strategy/early-opportunity-research');
const {compareStrategyResearch}=require('../strategy/walk-forward-policy-adapter');
const {universeObservation}=require('./historical-universe');
const {assertUnadjustedExecutionPriceBasis}=require('./historical-execution-price-basis');
const flags=()=>({researchOnly:true,verifiedLive:false,effectVerified:false,canTrade:false,canNotify:false,canTrain:false,weightsChanged:false,autoPromotion:false});
const unavailable=reason=>({status:'unavailable',reason,rows:[],...flags()});
// Preserve original per-security documents and externally supplied multi-security
// documents. The original issuer linker still owns identity, revision, time,
// conflict and source validation; never truncate conflicting revisions here.
function issuerDocumentsForStock(stock,announcements){
 const symbol=stock?.symbol??stock?.code;
 return [...(Array.isArray(stock?.announcements)?stock.announcements:[]),...(Array.isArray(announcements)?announcements:[])]
  .filter(x=>x&&typeof x==='object'&&(x.symbol===symbol||x.code===symbol||Array.isArray(x.codes)&&x.codes.includes(symbol)));
}
function runEightCoreOpportunityReview(history,input,{calendar,market={},announcements=[],previousWatchStates=[]}={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||history?.source!=='imported')return unavailable('explicit-imported-research-required');
 const allowed=new Set(['asOf','marketEvidenceByDate','familyCaps','sectorRotation','compareDynamic','replayEarly','horizon','targetPct','includeVolumeResearch','estimateHoldings','adaptivePolicy']);
 if(Object.keys(input).some(k=>!allowed.has(k))||['compareDynamic','replayEarly','includeVolumeResearch','estimateHoldings','adaptivePolicy'].some(k=>input[k]!==undefined&&typeof input[k]!=='boolean'))return unavailable('unsupported-research-option');
 const t=researchInstant(input.asOf),stocks=history.stocks,dates=stocks?.[0]?.bars?.map(b=>b.date),day=dates?.at(-1);
 if(t===null||!dates?.length||t<Date.parse(day+'T15:00:00+08:00')||t>Date.parse(day+'T23:59:59+08:00')||t>Date.now()||day>history.asOf)
  return unavailable('explicit-same-day-close-decision-required');
 const records=input.marketEvidenceByDate??[];
 if(!Array.isArray(records)||records.length>1000||records.some(r=>!r||!dates.includes(r.date)||r.date!==r.snapshot?.date||r.date!==r.scoreDate||
   researchInstant(r.decisionAt)===null||researchInstant(r.decisionAt)>t||!Array.isArray(r.snapshot?.stocks))||
  new Set(records.map(r=>r.date)).size!==records.length||records.reduce((n,r)=>n+r.snapshot.stocks.length,0)>100000)return unavailable('dated-market-evidence-invalid-or-over-budget');
 const byDate=new Map(records.map(r=>[r.date,r])),latest=byDate.get(day);
 const prepared=stocks.map(s=>{
  const raw=prepareDatedResearchStock(s,s.bars.length-1,history.source,t);
  const membership=universeObservation(history.universeHistory,raw.symbol,day,{at:'close'});
  if(!membership.eligible)raw.tradable=false;
  raw.announcements=issuerDocumentsForStock(s,announcements);
  return raw;
 });
 const volumeResearchBySymbol=Object.create(null);
 if(input.includeVolumeResearch===true){
  const {evaluateQualifiedVolumeResearch}=require('../strategy/qualified-volume-research');
  for(const s of stocks)volumeResearchBySymbol[s.symbol??s.code]=evaluateQualifiedVolumeResearch({stock:s,history,calendar,asOf:t,estimateHoldings:input.estimateHoldings===true});
 }
 const prior=byDate.get(dates.at(-2));
 const scan=scanUniverseWithRationale({stocks:prepared,now:t,market,maxAgeMs:1200000,
  strategyResearch:latest&&researchInstant(latest.decisionAt)===t?{...latest,familyCaps:input.familyCaps??{},adaptivePolicy:input.adaptivePolicy===true,tradeDates:calendar?.valid===true?dates:[],previousMarketEvidence:prior}:null,
  opportunityResearch:{sectorRotation:input.sectorRotation,volumeResearchBySymbol},previousStates:previousWatchStates});
 const rows=scan.items.map(x=>({symbol:x.symbol,originalScore:x.score,originalEligible:x.tradable,
  inputStatus:prepared.find(s=>s.symbol===x.symbol)?.researchInputStatus??'unknown',
  strategyResearch:x.strategy?.strategyResearch??null,earlyResearch:x.earlyResearch,sectorRotationResearch:x.sectorRotationResearch,
  rationale:x.rationale,lifecycle:scan.lifecycle.states.find(s=>s.symbol===x.symbol)??null}));
 if(input.includeVolumeResearch===true)for(const row of rows)row.volumePriceResearch=volumeResearchBySymbol[row.symbol]??null;
 let replay=null,dynamicComparison=null;
 if(input.replayEarly===true){
  if(calendar?.valid!==true)replay=unavailable('explicit-exchange-calendar-required');
  else replay={status:'descriptive-replay',stocks:stocks.map(s=>({symbol:s.symbol??s.code,...replayEarlyOpportunity({stock:{...s,announcements:issuerDocumentsForStock(s,announcements)},tradeDates:dates,horizon:input.horizon??5,targetPct:input.targetPct??6,asOf:t})})),...flags()};
 }
 if(input.compareDynamic===true){
  try{
   if(calendar?.valid!==true||!Array.isArray(history.universeHistory)||!history.universeHistory.length)throw Error('缺少明确交易日历或历史时点股票池');
   assertUnadjustedExecutionPriceBasis(history);
   const cfg=Object.fromEntries(['start','end','initialCash','topN','holdDays','feeBps','slippageBps','sellTaxBps','lotSize','stopLossPct','maxPositionPct','drawdownAlertPct','maxDrawdownPausePct','maxDailyLossPausePct','maxParticipationPct','minPriorTurnover','feeSchedules','riskPolicy','universeHistory','settlements'].filter(k=>history[k]!==undefined).map(k=>[k,history[k]]));
   dynamicComparison=compareStrategyResearch({...cfg,stocks,asOf:t,source:'imported',tradingDates:dates,marketEvidenceByDate:records,familyCaps:input.familyCaps??{},adaptivePolicy:input.adaptivePolicy===true});
   const count=['fixed','dynamic'].reduce((n,k)=>n+['orders','trades','equity','openPositions','decisions'].reduce((s,f)=>s+(dynamicComparison[k][f]?.length||0),0),0);
   if(count>40000)throw Error('完整比较证据超过交互预算；未作有利截断');
   for(const k of ['fixed','dynamic']){
    const lane=dynamicComparison[k],entered=lane.signalExecution?.enteredCohorts??0;
    lane.comparisonReturnPct=entered>0&&Number.isFinite(lane.metrics?.returnPct)?lane.metrics.returnPct:null;
    lane.comparisonReturnStatus=entered>0?'descriptive-paper-only':'no-executed-buy-evidence';
   }
  }catch(e){dynamicComparison=unavailable(String(e.message).slice(0,180));}
 }
 return {schemaVersion:1,status:'research-only',asOf:t,tradeDate:day,source:history.source,provider:history.provider??null,
  rows,coverage:{input:stocks.length,qualified:prepared.filter(x=>x.researchInputStatus==='declared-unverified').length,
   earlyEvaluated:rows.filter(x=>x.earlyResearch?.status==='observed-unverified').length,sectorEvaluated:rows.filter(x=>x.sectorRotationResearch?.status==='descriptive-unverified').length,
   dynamicEvaluated:rows.filter(x=>x.strategyResearch?.status==='research-comparison').length},
  lifecycle:scan.lifecycle,watchlist:scan.researchWatchlist,replay,dynamicComparison,...flags()};
}
module.exports={runEightCoreOpportunityReview};
