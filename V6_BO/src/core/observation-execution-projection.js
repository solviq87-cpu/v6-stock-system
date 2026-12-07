'use strict';
// Field projection of existing private pick/checklist/manual receipts only.
// No file reads, broker submissions, matching engine, or inferred account P&L.
const time=n=>Number.isSafeInteger(n)&&n>0&&n<8e15;
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const text=(v,max=160)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[\x00-\x1f]/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const cents=v=>finite(v)&&Number.isSafeInteger(Math.round(v*100))&&Math.round(v*100)/100===v?Math.round(v*100):null;
const day=n=>new Date(n+28800000).toISOString().slice(0,10);
function projectObservationExecution({pick,day:tradeDate,asOf,linked=null,reportHash=null,manualPlans=[],settledReturn=null}={}){
 // Query time is a validation boundary, not new evidence. Serializing it here
 // would append a different private receipt on every otherwise unchanged read.
 const result={version:1,status:'partial-source-evidence',symbol:typeof pick?.code==='string'&&/^\d{6}$/.test(pick.code)?pick.code:null,decisionId:hash(pick?.decisionId)?pick.decisionId:null,
  discovery:null,researchTarget:null,intent:null,submission:null,paperFill:null,manualFills:null,manualSettlement:null,
  paperLedgerNetReturnPct:null,nextDayReturnPct:null,observedMaxFavorableExcursionPct:null,nonexecution:null,
  missing:['exchange-submission-receipt','paper-round-trip-settlement','next-day-outcome','observed-excursion-window'],
  researchOnly:true,canTrade:false,canNotify:false,accountMutated:false,brokerVerified:false};
 if(!time(asOf)||!pick||!/^\d{6}$/.test(pick.code||'')||!hash(pick.decisionId)||!time(pick.at)||pick.at>asOf||day(pick.at)!==tradeDate)return {...result,status:'unknown',reason:'frozen-selection-identity-or-time-invalid'};
 if(positive(pick.price)&&time(pick.quoteAt)&&pick.quoteAt<=pick.at&&pick.at-pick.quoteAt<=15000&&
  time(pick.receivedAt)&&pick.receivedAt>=pick.quoteAt&&pick.receivedAt<=pick.at&&text(pick.source,80)&&hash(pick.freezeHash)){
  result.discovery={kind:'first-frozen-selection-price',price:pick.price,quoteAt:pick.quoteAt,receivedAt:pick.receivedAt,
   observedAt:pick.at,source:pick.source,freezeHash:pick.freezeHash,priceBasis:text(pick.priceBasis,80)?pick.priceBasis:null};
 }else result.missing.push('original-frozen-selection-price');
 if(pick.plan&&typeof pick.plan==='object')result.researchTarget={buyLow:positive(pick.plan.buyLow)?pick.plan.buyLow:null,
  buyHigh:positive(pick.plan.buyHigh)?pick.plan.buyHigh:null,target:positive(pick.plan.target)?pick.plan.target:null,
  stop:positive(pick.plan.stop)?pick.plan.stop:null,validThrough:time(pick.plan.validThrough)?pick.plan.validThrough:null,
  source:'original-frozen-selection-plan',executablePrice:false};
 const samePlan=linked&&linked.code===pick.code&&linked.decisionId===pick.decisionId&&linked.intendedDate===tradeDate&&text(linked.planId)&&linked.state!=='unknown';
 if(samePlan){
  const intent=linked.intent;
  if(intent&&text(intent.id)&&['pending','executed','cancelled','expired','unauthorized'].includes(intent.status)&&
   time(intent.createdAt)&&intent.createdAt>=pick.at&&time(intent.updatedAt)&&intent.updatedAt>=intent.createdAt&&intent.updatedAt<=asOf&&time(intent.expiresAt)){
   result.intent={id:intent.id,planId:linked.planId,status:intent.status,createdAt:intent.createdAt,updatedAt:intent.updatedAt,
    expiresAt:intent.expiresAt,source:'original-paper-conditional-intent',exchangeSubmissionCertified:false};
  }
  const fill=linked.entry;
  if(hash(reportHash)&&fill?.source==='original-paper-ledger'&&text(fill.eventId,120)&&positive(fill.price)&&Number.isSafeInteger(fill.quantity)&&fill.quantity>0&&
   time(fill.executionAt)&&fill.executionAt>=pick.at&&fill.executionAt<=asOf&&fill.tradeDate===tradeDate&&day(fill.executionAt)===tradeDate){
   result.paperFill={eventId:fill.eventId,planId:linked.planId,price:fill.price,quantity:fill.quantity,executionAt:fill.executionAt,
    feeCny:null,quoteAt:null,reportHash,source:'original-paper-ledger'};
  }
  if(!result.paperFill)result.nonexecution={kind:'original-checklist-state-only',state:linked.state,
   planId:linked.planId,reportHash:hash(reportHash)?reportHash:null,decisionId:pick.decisionId,symbol:pick.code,
   recordedAt:result.intent?.updatedAt??null,reason:text(linked.reason,600)?linked.reason:null,unfillableCertified:false};
 }
 if(!Array.isArray(manualPlans)||manualPlans.length!==1){result.missing.push(manualPlans?.length?'manual-plan-identity-ambiguous':'matching-manual-plan');return result;}
 const plan=manualPlans[0];
 if(plan.symbol!==pick.code||plan.participationPlan?.signalId!==pick.decisionId||!hash(plan.id)||!time(plan.frozenAt)||plan.frozenAt<pick.at||plan.frozenAt>asOf||!Array.isArray(plan.fills)||plan.fills.length>500){result.missing.push('manual-plan-source-invalid-or-over-budget');return result;}
 const fills=[];let feeCents=0;
 for(const fill of plan.fills){
  const recordedAt=plan.fillMeta?.[fill.id]?.recordedAt;
  if(!hash(fill.id)||!['buy','sell'].includes(fill.side)||!Number.isSafeInteger(fill.quantity)||fill.quantity<=0||!Number.isSafeInteger(fill.priceUnits)||fill.priceUnits<=0||
   !Number.isSafeInteger(fill.feeCents)||fill.feeCents<0||!time(fill.executedAt)||fill.executedAt<plan.frozenAt||fill.executedAt>asOf||!time(recordedAt)||recordedAt<fill.executedAt||recordedAt>asOf){result.missing.push('manual-fill-identity-or-time-invalid');return result;}
  fills.push({id:fill.id,planRecordId:plan.id,side:fill.side,quantity:fill.quantity,price:fill.priceUnits/10000,feeCny:fill.feeCents/100,
   executedAt:fill.executedAt,recordedAt,source:'user-entered-manual-journal',brokerVerified:false});
  feeCents+=fill.feeCents;
 }
 result.manualFills=fills;
 const settled=settledReturn;
 if(settled?.status==='reconciled-manual-outcome'&&settled.planRecordId===plan.id&&settled.reconciliationId===plan.reconciliation?.id&&
  plan.reconciliationCurrent===true&&plan.reconciliation?.matched===true&&hash(settled.sourceFingerprint)&&positive(settled.costBasisCny)&&
  finite(settled.netPnlCny)&&finite(settled.netReturnPct)&&finite(settled.feesCny)&&settled.feesCny>=0&&
  plan.totals?.quantity===0&&Number.isSafeInteger(plan.totals.buyCents)&&plan.totals.buyCents===cents(settled.costBasisCny)&&
  Number.isSafeInteger(plan.totals.netPnlCents)&&plan.totals.netPnlCents===cents(settled.netPnlCny)&&Number.isSafeInteger(feeCents)&&feeCents===cents(settled.feesCny)&&
  Math.abs(100*settled.netPnlCny/settled.costBasisCny-settled.netReturnPct)<=1e-8){
  result.manualSettlement={basis:'reconciled-user-manual-round-trip',planRecordId:plan.id,reconciliationId:settled.reconciliationId,
   sourceFingerprint:settled.sourceFingerprint,costBasisCny:settled.costBasisCny,netPnlCny:settled.netPnlCny,netReturnPct:settled.netReturnPct,
   feesCny:settled.feesCny,brokerVerified:false,paperLedgerReturn:false};
 }else result.missing.push('current-matched-manual-settlement');
 return result;
}
module.exports={projectObservationExecution};
