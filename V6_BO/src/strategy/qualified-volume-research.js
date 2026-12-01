'use strict';
// Reuse the merged repair/volume engine. Never create another chip model.
const {evaluateRepairPattern}=require('./repair-pattern-research');
const {researchInstant}=require('../core/observed-market-timing');
const {contextVisible,closedResearchBarClock}=require('./research-context-evidence');
const flags=()=>({researchOnly:true,canTrade:false,canNotify:false,actualMoneyFlow:false,actualHoldings:false,actualCost:false,effectVerified:false});
const unknown=reason=>({status:'unknown',reason,volumeProcess:null,volumeProfile:null,...flags()});
function evaluateQualifiedVolumeResearch({stock,history,calendar,asOf,estimateHoldings=false}={}){
 const t=researchInstant(asOf),code=stock?.symbol??stock?.code,source=stock?.provider??history?.provider;
 const rows=Array.isArray(stock?.bars)?stock.bars.slice(-120):null,basis=stock?.priceBasis??rows?.at(-1)?.priceBasis;
 const volumeUnit=stock?.volumeUnit??history?.volumeUnit,amountUnit=stock?.amountUnit??history?.amountUnit;
 if(t===null||history?.source!=='imported'||calendar?.valid!==true||typeof code!=='string'||!/^\d{6}$/.test(code)||
  stock.code!=null&&stock.symbol!=null&&stock.code!==stock.symbol||typeof source!=='string'||!source.trim()||
  /(?:simulat|synthetic|fixture|mock|demo|(?:^|[-_:])test(?:$|[-_:]))/i.test(source)||!contextVisible(stock,t)||
  !Array.isArray(rows)||rows.length<40||basis!=='unadjusted'||!['shares','lots'].includes(volumeUnit)||
  stock.provider!=null&&history.provider!=null&&stock.provider!==history.provider)
  return unknown('qualified-source-calendar-price-basis-and-volume-unit-required');
 const lotSize=stock.sharesPerLot??history.sharesPerLot;
 if(volumeUnit==='lots'&&(!Number.isSafeInteger(lotSize)||lotSize<1||lotSize>10000))return unknown('explicit-lot-size-required');
 if(rows.some(b=>closedResearchBarClock(b,t)===null||
  b.source!=null&&b.source!==source||b.priceBasis!=null&&b.priceBasis!==basis||
  b.volumeUnit!=null&&b.volumeUnit!==volumeUnit||b.amountUnit!=null&&b.amountUnit!==amountUnit))return unknown('original-bar-evidence-incomplete-or-conflicting');
 try{
  const result=evaluateRepairPattern({code,name:stock.name,source,priceBasis:basis,asOf:t,
   rows:rows.map(b=>({...b,knownAt:closedResearchBarClock(b,t),availableAt:closedResearchBarClock(b,t)})),tradeDates:history.stocks[0].bars.map(b=>b.date),volumeUnit,sharesPerLot:volumeUnit==='lots'?lotSize:undefined,
   amountUnit:amountUnit==='CNY'?'CNY':undefined,amountMethod:stock.amountMethod??history.amountMethod??'unknown',
   freeFloatHistory:stock.freeFloatHistory,estimateHoldings:estimateHoldings===true,
   anchor:stock.volumeAnchor,intraday:stock.intradayVolume,referenceSessions:stock.referenceVolumeSessions,
   ...(stock.previousRepairSignal?{previousSignal:stock.previousRepairSignal}:{})});
  const evidenceReady=result.volumeProcess?.status==='descriptive-unverified'||['approximation-only','observed-volume-only'].includes(result.volumeProfile?.status);
  return {status:evidenceReady?'original-engine-research':'insufficient-evidence',symbol:code,source,asOf:t,signalId:result.signalId,strategyVersion:result.strategyVersion,
   riskIds:evidenceReady&&Array.isArray(result.volumeProcess?.processes)?result.volumeProcess.processes.filter(x=>x.side==='risk'&&x.status==='matched').map(x=>x.id):[],
   evidenceFingerprint:result.evidenceFingerprint,state:result.state,lifecycle:result.lifecycle,
   signalDate:result.signalDate,availableAt:result.availableAt,validUntil:result.validUntil,
   volumeProcess:result.volumeProcess,volumeProfile:result.volumeProfile,independentEvidenceFamilies:result.independentEvidenceFamilies,
   missingEvidence:result.missingEvidence,planReviewBlockers:result.planReviewBlockers,
   originalPlanReviewEligible:result.eligibleForPlanReview===true,...flags()};
 }catch(e){return unknown('original-volume-engine-rejected:'+String(e.message).slice(0,160));}
}
module.exports={evaluateQualifiedVolumeResearch};
