'use strict';
// Same four exchange-qualified symbols and supplier budget as fetchIdxRt.
// The permitted observation path cannot accept a URL from a caller.
const {marketRequests}=require('./market-request-governor');
const {hasQuoteRedirect}=require('./public-quote-redirect-policy');
const {indexTarget,parseIndices,boundedQuoteBody}=require('./index-quote-protocol');
const {quoteObservationView,QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-evidence');
const {aShareCalendarDate}=require('./a-share-calendar');
function indices(packet,day,now){
 const {original,startedAt,receivedAt}=packet??{};
 if(typeof original!=='string'||original.length>32768||!Number.isSafeInteger(startedAt)||
   !Number.isSafeInteger(receivedAt)||startedAt<=0||startedAt>receivedAt||receivedAt>now||
   now-receivedAt>QUOTE_NOTIFY_MAX_AGE_MS||aShareCalendarDate(startedAt)!==day||
   aShareCalendarDate(now)!==day)return null;
 const bytes=Buffer.from(original,'base64');
 if(bytes.toString('base64')!==original)return null;
 const items=parseIndices(bytes,receivedAt,(r,t)=>({...r,quoteFreshness:quoteObservationView(r,t).quoteStatus}));
 if(items.length!==4||new Set(items.map(i=>i.code)).size!==4||items.some(i=>i.tradeDate!==day||
    !Number.isFinite(i.pct)||i.quoteAt>receivedAt||now-i.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS||
    i.quoteFreshness!=='recent-unverified'))return null;
 return {at:receivedAt,items};
}
async function collectIndices({clock=Date.now,check,fetchImpl=globalThis.fetch,governor=marketRequests}){
 if(!check())throw Error('指数来源未获准');
 return governor.run(indexTarget,async receipt=>{
  if(!check())throw Error('指数权限变更');
  const startedAt=clock();
  receipt?.fetchStart?.();
  const response=await fetchImpl(indexTarget,{redirect:'manual',signal:AbortSignal.timeout(4000)});
  receipt?.fetchStatus?.(response.status);
  governor.checkResponse(indexTarget,response.status,response.headers);
  if(hasQuoteRedirect(response,indexTarget)||response.status!==200||!response.ok)throw Error('指数回包异常');
  const bytes=await boundedQuoteBody(response,16384);
  const receivedAt=clock();
  if(!check()||receivedAt<startedAt)throw Error('指数时点或权限变化');
  return {startedAt,receivedAt,original:bytes.toString('base64')};
 });
}
module.exports={indices,collectIndices};
