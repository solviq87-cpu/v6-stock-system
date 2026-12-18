'use strict';
const {createThreeSessionInspector}=require('./fund-history-cache');
const {auditFundBatch}=require('./fund-batch-coverage');
const {fundsObservationView,observedPercentOnly,baseMainFlowAtTick,mainFlowAtTick,quoteUseEligibility}=require('./quote-observation-view');
const {aShareCalendarDate}=require('./a-share-calendar');

// Ranking, score and trend must consume the same tick. A dated history
// is handled by the separate window review, never promoted to today's flow.
function candidateMainFlow(stock,at,day,base){
 const ok=base?baseMainFlowAtTick(stock,at):mainFlowAtTick(stock,at)&&quoteUseEligibility(stock,at).canNotify;
 return ok&&(day==null||aShareCalendarDate(stock.quoteAt)===day);
}

// This narrows use of the existing estimates. Neither a daily receipt nor a
// timely five-day estimate confers live signal or trading authority.
function createCandidateFundReview({day,asOf,eligible=[],batch,calendarFile}){
 const inspect=createThreeSessionInspector({day,asOf,calendarFile});
 const accepted=new Map(),baseRows=new Map(),counts={};
 let batchStatus='not-received',totals=null;
 if(batch){
  try{
   const result=auditFundBatch({roster:eligible,eligible,rows:batch,asOf});
   totals=result.total;batchStatus='inspected';
   const audited=new Map(result.details.map(r=>[r.code,r]));
   for(const row of batch){
    const check=audited.get(row.code);
    if(check?.timely)accepted.set(row.code,row);
    // The original d5 and instant checks still use timely. Base analysis
    // separately rechecks the source clock against the quote/session below.
    if(check?.valid&&!row.stale&&row.freshness!=='stale'&&row.sourceTimestamp!=null&&
       (row.tradeDate==null||row.tradeDate===day))baseRows.set(row.code,row);
   }
  }catch{batchStatus='rejected';}
 }
 function scoringRow(stock,base,applyObservedFunds){
  // Only this scan's audited, timely push2 rows can supplement a quote.
  // Never overwrite the universe, or allow a copied estimate to corroborate itself.
  const flow=(base?baseRows:accepted).get(stock.code);
  const valid=candidateMainFlow(stock,asOf,day,base);
  let selected=valid?stock:null, conflict=false;
  if(flow&&flow.sourceTimestamp===stock.quoteAt){
   const copy={...stock};
   applyObservedFunds(copy,flow);
   if(candidateMainFlow(copy,asOf,day,base)){
    // A witnessed zero percentage is an observation even without an
    // amount. It may veto an inconsistent pair, never grant a score.
    const pct=valid?stock.mainPct:observedPercentOnly(stock,asOf,base?'base-analysis':'instant');
    conflict=(valid&&stock.mainInflow!==copy.mainInflow)||
      (pct!=null&&copy.mainPct!=null&&pct!==copy.mainPct);
    if(!conflict&&(!valid||stock.mainPct==null))selected=copy;
   }
  }
  if(conflict)selected=null;
  const observed=selected||stock;
  const missing=observed.mainInflow==null&&observed.mainPct==null;
  const candidateFlow={code:stock.code,day,unit:observed.fundsUnit??null,source:observed.fundsSource??null,method:observed.fundsMethod??null,
   sourceAt:observed.fundsSourceTimestamp??null,receivedAt:observed.fundsRetrievedAt??null,
   quoteAt:stock.quoteAt??null,checkedAt:asOf,scope:base?'base':'instant',
   status:conflict?'conflict':!selected?(missing?'missing':'unverified'):selected.mainPct==null?'amount-only':'eligible'};
  return {...observed,mainInflow:selected?.mainInflow??null,mainPct:selected?.mainPct??null,candidateFlow,
   ...(conflict?{fundsConflict:true}:{})};
 }
 function review(stock,rows,flow){
  const code=stock.code;
  let status='missing',total=null,days=null,evidenceHash=null,window=[];
  if(rows!=null&&(!Array.isArray(rows)||rows.length)){
   let checked;
   try{checked=inspect(code,rows);}catch{checked={status:'rejected'};}
   status=checked.status;
   if(status==='historical-estimate'){
    // Use the same validated sessions in the weighted path and Bazi. Input
    // order need not be chronological, and prior snapshots are never spliced.
    const byDay=new Map(rows.map(r=>[r.date.replaceAll('-',''),r]));
    window=checked.expectedSessions.map(d=>byDay.get(d.replaceAll('-','')));
    days=3;total=checked.total;evidenceHash=checked.evidenceHash;
   }
  }else if(flow!=null){
   // A prior cached d5 cannot stand in for a row returned by this scan.
   if(accepted.get(code)===flow&&Number.isFinite(flow.d5)&&aShareCalendarDate(flow.sourceTimestamp)===day){
    status='five-session-estimate';total=flow.d5;days=5;
   }else status='unverified-snapshot';
  }
  const rejected=status!=='missing'&&days===null;
  const today=rejected?fundsObservationView(stock,asOf):null;
  // applyObservedFunds copies today's amount from the same push2 row.
  // A malformed batch must not corroborate itself via that copy.
  const copied=flow!=null&&today?.source===flow.upstream&&today?.receivedAt===flow.retrievedAt;
  const independent=!!(!copied&&stock.fundsMethod==='vendor-order-size-estimate'&&stock.fundsSource==='eastmoney'&&today?.analysisEligible&&today.tradeDate===day&&today.analysisValue>0);
  counts[status]=(counts[status]||0)+1;
  return {window,evidence:{day,status,days,total,evidenceHash,
   sourceTimestamp:days===5?flow.sourceTimestamp:null,independentToday:independent,
   blocked:rejected&&!independent}};
 }
 return {review,scoringRow,summary:()=>({day,batchStatus,batchTotals:totals,statusCounts:{...counts}})};
}
// Recheck the frozen pair before reserving and again at each queued send.
// Advancing the price or refreshing a receipt cannot extend the signal.
function currentBigMoneyProof(row,now){
 const f=row?.fundsProof;
 return f?.analysisEligible===true&&f.code===row.code&&f.source==='eastmoney'&&
   f.mode==='vendor-order-size-estimate'&&f.unit==='CNY'&&Number.isFinite(f.analysisValue)&&f.analysisValue>0&&
   Number.isSafeInteger(f.quoteAt)&&f.quoteAt>0&&f.quoteAt===row.quoteAt&&Number.isSafeInteger(f.receivedAt)&&
   f.quoteAt<=f.receivedAt&&f.receivedAt<=now&&now-f.quoteAt<=require('./quote-observation-view').QUOTE_NOTIFY_MAX_AGE_MS&&
   f.tradeDate===aShareCalendarDate(now)&&f.tradeDate===aShareCalendarDate(f.quoteAt);
}
module.exports={createCandidateFundReview,candidateMainFlow,currentBigMoneyProof};
