'use strict';

// Bridge only public, already nominated candidates to the owner's display.
// The existing market preview owns all storage. This handle lives for one
// acquisition and cannot write into the price cache or any strategy.
const {quoteUseEligibility,quoteRecordId,quoteConstraintsBlock,quoteConstraints}=require('../core/quote-observation-view');
const {cacheAction,notificationDenied}=require('../core/quote-publication-order');
const {continuousDeadline}=require('../core/market-snapshot-quote-time');
const {aShareCalendarDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const codeOK=c=>typeof c==='string'&&/^\d{6}$/.test(c);
const providers=new Set(['eastmoney','tencent']);
function beginPublicFocus({plan,roster,preview,state,startedAt,dispatches,clock=Date.now}){
 if(process.env.V6_LOCAL_READONLY_MARKET==='1'||!preview?.beginFocus||!dispatches?.get||
    !Array.isArray(plan?.marketCodes)||roster?.identity?.verifiedMembership!==true||
    typeof roster.codes?.has!=='function'||roster.day!==aShareCalendarDate(startedAt)||
    !Number.isSafeInteger(roster.receivedAt)||roster.receivedAt>startedAt)return;
 const deadline=continuousDeadline(startedAt);
 if(!deadline)return;
 // monitorPlan.marketCodes excludes holdings-only and watch-only seats.
 // A discovery still waiting for its publication review cannot authorize a display.
 const visible=new Set(plan.marketCodes.filter(c=>codeOK(c)&&roster.codes.has(c)&&
    plan.codes.includes(c)&&!plan.discoveryNominations.has(c)));
 if(!visible.size)return;
 const receive=preview.beginFocus(roster,startedAt,[...visible]);
 if(typeof receive!=='function'||typeof receive.finish!=='function')return;
 let done=false;
 const omitted=new Set();
 const validStamp=t=>Number.isSafeInteger(t)&&t>0&&t<=MAX_MARKET_INSTANT&&continuousDeadline(t)===deadline;
 const validRow=(row,now)=>{
  if(!visible.has(row?.code)||!providers.has(row.quoteSource)||row.priceBasis!=='unadjusted'||
     !validStamp(row.quoteAt)||!validStamp(row.receivedAt)||row.tradeDate!==roster.day||
     row.receivedAt<startedAt||row.receivedAt>now||row.quoteAt>row.receivedAt)return false;
  const eligibility=quoteUseEligibility(row,now);
  return eligibility.canNotify&&eligibility.canTrade&&!eligibility.missingReason&&!!quoteRecordId(row);
 };
 return {
  codes:[...visible],
  receive(rows,meta){
   if(done)return;
   const now=clock();
   if(!validStamp(now)||now<startedAt||!providers.has(meta.provider))return;
   if(!validStamp(meta.startedAt)||!validStamp(meta.attemptEndedAt)||meta.startedAt<startedAt||
      meta.attemptEndedAt<meta.startedAt||meta.attemptEndedAt>now||meta.notDispatched)return;
   const requestedCodes=meta.requestedCodes.filter(code=>visible.has(code));
   const wanted=new Set(requestedCodes),withdrawn=[];
   for(const tick of meta.withdrawn||[])if(wanted.has(tick.code)&&validStamp(tick.quoteAt)&&tick.quoteAt<=now)
    withdrawn.push({code:tick.code,quoteAt:tick.quoteAt});
   const accepted=[];
   for(const row of rows){
    if(!wanted.has(row?.code)||!validRow(row,now)||row.quoteSource!==meta.provider||
       row.receivedAt<meta.startedAt||row.receivedAt>meta.attemptEndedAt)continue;
    const prior=state.lastPx?.get(row.code),action=cacheAction(prior,row);
    if(action==='hold')continue;
    if(action==='conflict'||notificationDenied(state.lastPx,row,now)||
       action==='same'&&prior.wireQuote&&(prior.wireQuote.canNotify===false||
       quoteConstraintsBlock(quoteConstraints(prior.wireQuote),now))){
     withdrawn.push({code:row.code,quoteAt:row.quoteAt});
     continue;
    }
    accepted.push(row);
   }
   if(!accepted.length&&!withdrawn.length)return;
   return receive(accepted,{provider:meta.provider,startedAt:meta.startedAt,attemptEndedAt:meta.attemptEndedAt,
     requestedCodes,withdrawn,outcome:accepted.length?'returned':'invalid'});
  },
  missing(codes){
   if(!done)for(const code of codes)if(visible.has(code))omitted.add(code);
  },
  finish(rows){
   if(done)return;
   done=true;
   if(!Array.isArray(rows))return receive.finish();
   let final;
   try{
    const now=clock();
    if(validStamp(now)&&now>=startedAt)final=structuredClone(rows.filter(row=>{
     if(!validRow(row,now)||notificationDenied(state.lastPx,row,now))return false;
     const sent=dispatches.get(row);
     if(!validStamp(sent)||sent<startedAt||sent>row.receivedAt)return false;
     const prior=state.lastPx?.get(row.code);
     return prior?.wireQuote?.code===row.code&&prior.quoteSource===row.quoteSource&&
       prior.receivedAt===row.receivedAt&&cacheAction(prior,row)==='same'&&!prior.incompleteWire;
    }));
   }catch{/* No public receipt can be granted when validation fails. */}
   // Pass identifiers only. The preview must revalidate its own public
   // receipt, exact cache entry, authorization and original deadline.
   return receive.finish(final,final&&[...omitted].filter(code=>!rows.some(row=>row?.code===code)));
  }
 };
}
module.exports={beginPublicFocus};
