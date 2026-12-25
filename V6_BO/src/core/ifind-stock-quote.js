'use strict';
// One explicitly authorized iFinD research observation. No retries, automatic
// subscriptions, order access, credential discovery or inferred source times.
const {hasQuoteRedirect}=require('./public-quote-redirect-policy');
const {readResearchCalendar}=require('./research-calendar-source');
const ENDPOINT='https://quantapi.51ifind.com/api/v1/real_time_quotation';
const INDICATORS='tradeDate,tradeTime,latest,preClose';
const CELLS=4, LIMIT=65536;
const validClock=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const chinaDay=t=>new Date(t+28800000).toISOString().slice(0,10);
const validCode=c=>typeof c==='string'&&/^(?:60|68|00|30)\d{4}$/.test(c);
function weekdaySession(now){
 const d=new Date(now+28800000),m=d.getUTCHours()*60+d.getUTCMinutes();
 return d.getUTCDay()>=1&&d.getUTCDay()<=5&&((m>=570&&m<690)||(m>=780&&m<900));
}
function single(table,key){
 const v=table[key];if(!Array.isArray(v)||v.length!==1)throw Error('field-shape');return v[0];
}
function sourceTime(date,time){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof time!=='string'||!/^\d{2}:\d{2}:\d{2}(?:\.\d{3})?$/.test(time))throw Error('source-time');
 const ms=Date.parse(date+'T'+time+'+08:00');
 const canonical=date+'T'+(time.length===8?time+'.000':time);
 if(!validClock(ms)||new Date(ms+28800000).toISOString().slice(0,23)!==canonical)throw Error('source-time');
 return ms;
}
function parseQuote(payload,code,receivedAt){
 if(!validCode(code)||!validClock(receivedAt)||payload?.errorcode!==0||!Array.isArray(payload.tables)||payload.tables.length!==1)throw Error('payload');
 const exchange=code.startsWith('6')?'SH':'SZ',row=payload.tables[0];
 if(row?.thscode!==code+'.'+exchange||!row.table||typeof row.table!=='object'||Array.isArray(row.table))throw Error('identity');
 if(!Number.isSafeInteger(payload.dataVol)||payload.dataVol<0||payload.dataVol>CELLS)throw Error('quota-contract');
 const quoteAt=sourceTime(single(row.table,'tradeDate'),single(row.table,'tradeTime'));
 const price=single(row.table,'latest'),previousClose=single(row.table,'preClose');
 if(quoteAt>receivedAt||!Number.isFinite(price)||price<=0||!Number.isFinite(previousClose)||previousClose<=0)throw Error('quote');
 return {dataVol:payload.dataVol,quote:{code,exchange,currency:'CNY',adjustment:'unadjusted',status:'market-state-unverified',price,previousClose,quoteAt,receivedAt}};
}
async function fetchIfindStockQuote({code,token,freePlanConfirmed=false,remainingCells,clock=Date.now,fetchImpl=globalThis.fetch,readCalendar=readResearchCalendar,timeoutMs=5000}={}){
 if(!validCode(code)||typeof clock!=='function'||typeof fetchImpl!=='function'||typeof readCalendar!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>10000)throw Error('iFinD probe parameters invalid');
 const base={id:'ifind',quote:null,canTrade:false,canNotify:false,canTrain:false,verifiedLive:false,requestAttempted:false,dataVol:null};
 if(typeof token!=='string'||!token)return {...base,status:'unconfigured',reason:'credentials-required'};
 if(token.length>2048||!/^[\x21-\x7e]+$/.test(token))return {...base,status:'unavailable',reason:'invalid-credential-format'};
 if(freePlanConfirmed!==true||!Number.isSafeInteger(remainingCells)||remainingCells<CELLS)return {...base,status:'unavailable',reason:'free-entitlement-or-budget-unconfirmed'};
 // Native requests must use the persistent-budget wrapper. The numeric balance
 // alone cannot reserve quota across invocations; injected transports retain
 // their existing contract, including the governor/reservation wrapper below.
 if(fetchImpl===globalThis.fetch)return {...base,status:'unavailable',reason:'free-budget-unavailable'};
 const started=clock();if(!validClock(started)||!weekdaySession(started))return {...base,status:'unavailable',reason:'outside-weekday-session'};
 // The existing explicit research calendar is evidence of covered sessions,
 // not independent exchange authentication. Never spend quota when it is
 // missing, outside coverage, or does not list the current date.
 let calendar;
 try{calendar=readCalendar({asOf:started,symbol:code});}catch{}
 if(calendar?.status!=='available'||!Array.isArray(calendar.tradeDates)||!calendar.tradeDates.length)
  return {...base,status:'unavailable',reason:'trading-calendar-unavailable'};
 if(!calendar.tradeDates.includes(chinaDay(started)))
  return {...base,status:'unavailable',reason:'outside-research-trading-calendar'};
 let timer;const controller=new AbortController();
 try{
  const work=(async()=>{
   const r=await fetchImpl(ENDPOINT,{method:'POST',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json',Accept:'application/json',access_token:token,ifindlang:'cn'},body:JSON.stringify({codes:code+(code.startsWith('6')?'.SH':'.SZ'),indicators:INDICATORS})});
   if(r?.ok!==true||r.status!==200||hasQuoteRedirect(r,ENDPOINT)||!/^application\/json(?:;|$)/i.test(r.headers?.get('content-type')||'')||!r.body)throw Error('transport');
   const parts=[];let size=0;
   for await(const chunk of r.body){size+=chunk.length;if(size>LIMIT)throw Error('size');parts.push(chunk);}
   const payload=JSON.parse(Buffer.concat(parts).toString('utf8')),receivedAt=clock();
   if(!validClock(receivedAt)||receivedAt<started||!weekdaySession(receivedAt)||chinaDay(receivedAt)!==chinaDay(started))throw Error('receipt-clock');
   const parsed=parseQuote(payload,code,receivedAt);
   return {...base,...parsed,receivedAt,requestAttempted:true,status:receivedAt-parsed.quote.quoteAt<=15000&&chinaDay(parsed.quote.quoteAt)===chinaDay(receivedAt)?'fresh-unverified':'dated-snapshot'};
  })();
  return await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('timeout'));},timeoutMs);})]);
 }catch{return {...base,status:'unavailable',requestAttempted:true,reason:'provider-or-contract-failure'};}
 finally{clearTimeout(timer);controller.abort();}
}
// Default automatic use after actual free entitlement and a persistent grant
// are configured. No separate enable switch. A failed physical request does
// not refund reserved cells, and the original governor owns request starts.
function createBudgetedIfindQuote({env=process.env,governor=require('./market-request-governor').marketRequests,fetchImpl=globalThis.fetch,reserve=require('./ifind-free-budget').reserveIfindCells}={}){
 const empty=(reason,status='unconfigured')=>({id:'ifind',status,reason,quote:null,requestAttempted:false,dataVol:null,canTrade:false,canNotify:false,canTrain:false,verifiedLive:false});
 return async function read(code,{clock=Date.now,isOpenDay=()=>false}={}){
  const token=env.V6_IFIND_ACCESS_TOKEN;
  if(!token)return empty('credentials-required');
  if(env.V6_IFIND_FREE_PLAN_CONFIRMED!=='1')return empty('free-entitlement-or-budget-unconfirmed');
  const file=env.V6_IFIND_BUDGET_FILE;
  if(typeof file!=='string'||!file)return empty('free-budget-unavailable');
  let physical=false,blockedReason='provider-request-blocked';
  const started=clock();
  const result=await fetchIfindStockQuote({code,token,freePlanConfirmed:true,remainingCells:4,clock,
   fetchImpl:(url,options)=>governor.run(url,async receipt=>{
    options.signal.throwIfAborted();
    const at=clock();
    if(!validClock(started)||!validClock(at)||at<started||chinaDay(at)!==chinaDay(started)||!weekdaySession(at)||!isOpenDay(at)){
     blockedReason='outside-weekday-session';throw Error('probe session closed');
    }
    if(!reserve(file,at)){blockedReason='free-budget-unavailable';throw Error('free allowance unavailable');}
    physical=true;
    receipt?.fetchStart?.();
    const response=await fetchImpl(url,options);
    receipt?.fetchStatus?.(response?.status);
    governor.checkResponse(url,response.status,response.headers);
    return response;
   },{signal:options.signal})});
  if(result.requestAttempted&&!physical)return empty(blockedReason,'unavailable');
  return result;
 };
}
module.exports={fetchIfindStockQuote,parseQuote,createBudgetedIfindQuote};
