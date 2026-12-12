'use strict';
const {createThreeSessionInspector}=require('./fund-history-cache');
const {auditFundBatch}=require('./fund-batch-coverage');
const {fundsObservationView}=require('./quote-observation-view');
const {aShareCalendarDate}=require('./a-share-calendar');

// This narrows use of the existing estimates. Neither a daily receipt nor a
// timely five-day estimate confers live signal or trading authority.
function createCandidateFundReview({day,asOf,eligible=[],batch,calendarFile}){
 const inspect=createThreeSessionInspector({day,asOf,calendarFile});
 const accepted=new Map(),counts={};
 let batchStatus='not-received',totals=null;
 if(batch){
  try{
   const result=auditFundBatch({roster:eligible,eligible,rows:batch,asOf});
   totals=result.total;batchStatus='inspected';
   const timely=new Set(result.details.filter(row=>row.timely).map(row=>row.code));
   for(const row of batch)if(timely.has(row.code))accepted.set(row.code,row);
  }catch{batchStatus='rejected';}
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
  const independent=!!(!copied&&today?.analysisEligible&&today.tradeDate===day&&today.analysisValue>0);
  counts[status]=(counts[status]||0)+1;
  return {window,evidence:{day,status,days,total,evidenceHash,
   sourceTimestamp:days===5?flow.sourceTimestamp:null,independentToday:independent,
   blocked:rejected&&!independent}};
 }
 return {review,summary:()=>({day,batchStatus,batchTotals:totals,statusCounts:{...counts}})};
}
module.exports={createCandidateFundReview};
