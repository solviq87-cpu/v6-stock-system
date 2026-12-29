'use strict';
// f70ee237 server.js 6715, 6910, 17081, 19132, 19169, 24104,
// 24321. These are the original producer-side windows, not a right to send.
// No alias, retrospective auction or read-only research row creates a trigger.
const {continuousDeadline}=require('../core/market-snapshot-quote-time');
const {reviewRecommendationEvidence}=require('../core/recommendation-evidence-review');
const {currentSectorReceipt,currentBigMoneyProof,sectorFlowReceipt}=require('../core/candidate-fund-evidence');
const {QUOTE_NOTIFY_MAX_AGE_MS,quoteRecordId,mainFlowAtTick}=require('../core/quote-evidence');
const {notificationDenied}=require('../core/quote-publication-constraints');
const {evaluateParticipationPlan}=require('../core/participation-plan');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {historicalInput}=require('../server/personal-risk');
const liveRules={
 ranked:{module:'pool',max:10},trend:{module:'trend',max:10},
 auction:{module:'aucres',max:3},movement:{module:'abmove',max:3},
 wash:{module:'wash',max:3},buzhang:{module:'buzhang',max:4},
 pre:{module:'pre',max:5,compare:(a,b)=>b.ztP-a.ztP||(b._fz?.prob||b.prob)-(a._fz?.prob||a.prob)}
};
function liveEligible(id,row,day,now){
 if(!Object.hasOwn(liveRules,id)||row.canNotify!==true||row.canRecommend===false||
   row.canTrade===false||row.quoteUse==='base-research-only'||row.boardRiskEvidence?.blocked||
   row.fundsProof&&!currentBigMoneyProof(row,now)||
   !reviewRecommendationEvidence(row,{purpose:'intraday-recommendation',now}).canRecommend)return false;
 const minute=Math.floor(now/60000+480)%1440;
 if(id==='auction'){
  const p=row.openingEvidence;
  return minute>=565&&minute<570&&p?.code===row.code&&['eastmoney','tencent'].includes(p.source)&&
   Number.isFinite(p.price)&&p.price>0&&Number.isFinite(p.amount)&&p.amount>0&&
   Number.isSafeInteger(p.quoteAt)&&Number.isSafeInteger(p.receivedAt)&&
   p.quoteAt>=Date.parse(day+'T09:25:00+08:00')&&p.quoteAt<=p.receivedAt&&p.receivedAt<=now;
 }
 if(!continuousDeadline(now))return false;
 if(id==='movement')return row.evidenceDay===day&&Number.isFinite(row.gain);
 if(id==='wash'){
  const w=row.washInputs;
  return w?.code===row.code&&Number.isSafeInteger(w.flowAt)&&Number.isSafeInteger(w.flowReceivedAt)&&
   w.flowAt<=w.flowReceivedAt&&w.flowReceivedAt<=now&&now-w.flowAt<=QUOTE_NOTIFY_MAX_AGE_MS&&
   !(row.signal==='洗盘'&&['repair_candidate','repair_confirmed'].includes(row.repairSignal?.state));
 }
 if(id==='pre'||id==='buzhang'){
  if(row.boardLink&&row.boardLink.status!=='observed'||!Number.isFinite(row.prob))return false;
  if(id==='buzhang')return row.prob>=50;
  return row.contraction?.status!=='unavailable'&&Number.isFinite(row.ztP)&&row.ztP>=(minute>=570&&minute<600?7:12);
 }
 return true;
}
function frozenFlow(q){
 return [q.fundsSourceTimestamp,q.fundsRetrievedAt,q.mainInflow,q.mainPct,q.superNet,q.bigNet,q.midNet,q.smallNet];
}
// Supply only independent originals from the worker generation. A later
// read for the same code cannot fill a missing sector or revise an amount.
function liveProof(row,quote,sectors,now){
 if(!quote||!Array.isArray(sectors)||!row.sector||row.sector==='未知'||!quoteRecordId(row)||
    quoteRecordId(quote)!==quoteRecordId(row)||quote.name!==row.name||
    !reviewRecommendationEvidence(quote,{purpose:'intraday-recommendation',now}).canRecommend||
    !mainFlowAtTick(quote,now))return null;
 const matches=sectors.filter(s=>s?.name===row.sector);
 if(matches.length!==1||[matches[0],quote].some(r=>historicalInput(r)||marketEvidenceAdverse(r)||r.researchOnly))return null;
 const f=row.sectorFlowReceipt??sectorFlowReceipt(matches[0],now);
 if(!f||f.code!==matches[0].code||!currentSectorReceipt(f,sectors,now))return null;
 return {sector:f,flow:frozenFlow(quote)};
}
// Require current provider receipts from the independent authority. A later
// tick may veto a frozen quote, never supply a missing input or refresh its age.
function reviewLive(id,row,v,now){
 const q=v.quote,current=v.lastPx?.get?.(row.code);
 if(current?.priceConflict&&current.quoteAt>=row.quoteAt||
    current?.wireQuote?.quoteAt>=row.quoteAt&&current.wireQuote.price!==row.price)return false;
 if(!liveEligible(id,row,row.day,now)||!(v.lastPx instanceof Map)||notificationDenied(v.lastPx,row,now)||
   !row.liveProof||JSON.stringify(liveProof(row,q,v.sectors,now))!==JSON.stringify(row.liveProof))return false;
 if(row.participationPlan){
  const plan=evaluateParticipationPlan(row.participationPlan,{quote:q,now,signal:v.signal,
    confirmations:v.signal?.confirmations,riskFacts:v.riskFacts});
  if(plan.code!==row.code||['invalid','over-limit'].includes(plan.state))return false;
 }
 if(id==='ranked'||id==='trend')return Array.isArray(v.previousCodes)&&v.previousCodes.length>0&&
  !v.previousCodes.includes(row.code);
 return true;
}
module.exports={liveRules,liveEligible,liveProof,reviewLive};
