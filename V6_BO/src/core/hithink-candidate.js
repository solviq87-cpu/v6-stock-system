'use strict';
// Financial-API is a separate research receipt, never an executable price.
// Neither the latest time in a batch nor auction response assembly dates an item.
const {createHash}=require('node:crypto');
const {identity,declarationsMatch,boundedBody,retryHeadersForDaily,SOURCE}=require('./hithink-history');
const {readHithinkKey}=require('./hithink-credential');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {reserveHithinkDispatch,stopHithink,hithinkRefusal}=require('./hithink-free-budget');
const {marketRequests}=require('./market-request-governor');
const {hasQuoteRedirect}=require('./public-quote-redirect-policy');
const {aShareCalendarDate}=require('./a-share-calendar');
const {baseQuoteEligibility,QUOTE_NOTIFY_MAX_AGE_MS,negativeQuoteDeclaration}=require('./quote-observation-view');
const safe=Object.freeze({provider:SOURCE,researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false,canTrain:false});
const validTime=n=>Number.isSafeInteger(n)&&n>0&&n<8e15;
const validAmount=n=>Number.isFinite(n)&&n>=0;
const day=t=>aShareCalendarDate(t).replaceAll('-','');

function conflicting(row,at){
 return marketEvidenceAdverse(row)||negativeQuoteDeclaration(row)||
  ['source','provider'].some(k=>row?.[k]!=null&&row[k]!==SOURCE)||
  (row?.currency!=null&&row.currency!=='CNY')||
  ['tradeDate','trade_date'].some(k=>row?.[k]!=null&&![aShareCalendarDate(at),day(at)].includes(row[k]))||
  ['sourceAt','quoteAt','sourceTimestamp'].some(k=>row?.[k]!=null&&
    (!validTime(row[k])||row[k]>at||day(row[k])!==day(at)));
}
function parseCandidate(data,{scope,codes,at,stage}){
 const auction=scope==='auction';
 const phase=data?.auction_phase,status=data?.data_status;
 const finalPair=stage==='final'&&phase==='closed'&&status==='final';
 const confirmed=finalPair||(['live','final'].includes(stage)&&phase===stage&&status==='ready');
 const result={scope,stage,receivedAt:at,sourceAt:null,ageMs:null,expiresAt:null,eligible15s:false,
  batchMeaning:auction?'response-assembly':'latest-upstream-in-batch',rows:[]};
 if(auction){
  result.phase=['closed','live','final'].includes(phase)?phase:'unknown';
  result.dataStatus=['not_ready','ready','final'].includes(status)?status:'unknown';
  if(!confirmed)return {...result,status:'auction-unconfirmed'};
 }
 const timestamp=data?.timestamp;
 if(!validTime(at)||!validTime(timestamp)||timestamp>at||day(timestamp)!==day(at))
  return {...result,status:'invalid-batch-clock'};
 if(conflicting(data,at)||codes.some(code=>!declarationsMatch(data,code,at,{auction})))return {...result,status:'source-conflict'};
 result.batchAt=timestamp;
 if(!Array.isArray(data.item)||data.item.length!==codes.length)return {...result,status:'incomplete-batch'};
 const rows=[];
 for(const code of codes){
  const matches=data.item.filter(r=>r?.thscode===identity(code)&&r.ticker===code);
  if(matches.length!==1)return {...result,status:'identity-mismatch'};
  const [r]=matches,price=auction?r.auction_price:r.last_price,volume=auction?r.auction_volume:r.volume;
  if(!Number.isFinite(price)||price<=0||!Number.isSafeInteger(volume)||volume<0)
   return {...result,status:'invalid-price-or-volume'};
  if(conflicting(r,at)||!declarationsMatch(r,code,at,{auction})||
     (!auction&&[r.volumeUnit,r.volume_unit,data.volumeUnit,data.volume_unit].some(u=>u!=null&&u!=='shares')))
   return {...result,status:'source-conflict'};
  const amount=auction?r.auction_amount:r.turnover;
  const factor=amount/(volume*price);
  rows.push({code,priceCNY:price,rawVolume:volume,volumeUnit:auction?'unconfirmed':'shares',
   rawAmount:validAmount(amount)?amount:null,
   amountPriceVolumeRatio:auction&&stage==='final'&&validAmount(amount)&&Number.isFinite(factor)&&factor>0?factor:null,
   sourceAt:null,eligible15s:false});
 }
 return {...result,rows,status:'observation-only',reason:'per-stock-time-unavailable'};
}

// This observer has no per-stock clock. It cannot repair an expired
// instant quote, so do not spend the allowance for a valid base observation.
// Keep the short duplicate guard for a just-arrived tick even before the base packet is complete.
// Neither check promotes the primary or the observer to any signal layer.
function missingCodes(codes,stocks,now){
 return codes.filter(code=>!stocks.some(r=>{
  if(r?.code!==code||r.stale===true||r.suspended===true)return false;
  if(baseQuoteEligibility(r,now).eligible)return true;
  return Number.isFinite(r.price)&&r.price>0&&
   validTime(r.quoteAt)&&r.quoteAt<=now&&now-r.quoteAt<=QUOTE_NOTIFY_MAX_AGE_MS;
 }));
}
function sourceWindow(t,session){
 if(!validTime(t))return null;
 const s=session(t);
 if(s?.openDay!==true||s.trading!==true||s.day!==day(t))return null;
 const m=s.minute;
 if(m>=565&&m<570)return 'auction';
 if((m>=570&&m<690)||(m>=780&&m<897))return 'prices';
 return null;
}

function createHithinkCandidate({cadence,session,primary,stocks,authority=()=>0,env=process.env,clock=Date.now,
 keyFor=readHithinkKey,reserve=reserveHithinkDispatch,stop=stopHithink,governor=marketRequests,transport=globalThis.fetch}){
 let pending=null,halted=false;
 const receipts={};
 const enabled=()=>!!(env.FAYO_HITHINK_BUDGET_FILE&&env.FAYO_HITHINK_CODES);
 const snapshot=()=>({...safe,enabled:enabled(),halted,observations:{...receipts}});
 async function collect(scope,codes,started,grant,allowed){
  if(!allowed())return {status:'session-changed'};
  function halt(){
   halted=true;
   if(!stop(grant))receipts.runtime={status:'stop-marker-write-failed'};
  }
  const key=keyFor();
  if(!key)return {status:'credential-unavailable'};
  const stage=scope==='auction'?'final':null;
  const url='https://fuyao.aicubes.cn/api/a-share/'+scope+'/snapshot?thscodes='+codes.map(identity).join(',')+(stage?'&stage=final':'');
  const signal=AbortSignal.timeout(12000);
  let http=null,attemptedAt=null;
  try{
   return await governor.run(url,async receipt=>{
    if(keyFor()!==key)return {status:'credential-unavailable'};
    const at=clock();
    if(signal.aborted||!allowed()||at<started||day(started)!==day(at)||scope!==sourceWindow(at,session))
     return {status:'session-changed'};
    if(scope==='prices'&&missingCodes(codes,stocks(),at).length!==codes.length)return {status:'primary-recovered'};
    const ticket=reserve(grant,at,scope,codes);
    if(!ticket)return {status:'no-free-reservation'};
    const current=keyFor();
    const dispatch=ticket===true?clock():ticket(clock);
    if(!validTime(dispatch)||!current||current!==key||
       signal.aborted||!allowed()||dispatch<at||
       scope!==sourceWindow(dispatch,session)||day(dispatch)!==day(at))
     return {status:'dispatch-cancelled'};
    attemptedAt=dispatch;
    receipt?.fetchStart?.();
    const res=await transport(url,{signal,redirect:'manual',headers:{Accept:'application/json','X-api-key':key}});
    http=res.status;
    receipt?.fetchStatus?.(http);
    if(hasQuoteRedirect(res,url)){halt();return {status:'redirect-denied',http,attemptedAt};}
    if([401,402,403,429].includes(http)){
     halt();
     governor.checkResponse(url,http===429?429:403,http===429?retryHeadersForDaily(res.headers,clock()):res.headers);
     return {status:'provider-stopped',attemptedAt,http};
    }
    if(http>=400&&http<500)halt();
    if(!/^application\/json(?:;|$)/i.test(res.headers.get('content-type')||''))return {status:'invalid-content',http,attemptedAt};
    const raw=await boundedBody(res),receivedAt=clock();
    const packet=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    const code=Number.isSafeInteger(packet?.code)?packet.code:null;
    const meta={http,attemptedAt,receivedAt,code,rawHash:createHash('sha256').update(raw).digest('hex')};
    if(code!==0||http!==200||!res.ok){
     const refusal=hithinkRefusal(code);
     if(refusal&&!halted)halt();
     if(refusal==='limited'||refusal==='denied')
      governor.checkResponse(url,refusal==='limited'?429:403,retryHeadersForDaily(res.headers,receivedAt));
     return {...meta,status:halted?'provider-stopped':'business-error'};
    }
    if(!allowed()||keyFor()!==key||receivedAt<attemptedAt||sourceWindow(receivedAt,session)!==scope||day(receivedAt)!==day(at))
     return {...meta,status:'session-changed'};
    if(conflicting(packet,receivedAt)||codes.some(symbol=>!declarationsMatch(packet,symbol,receivedAt,{envelope:true,auction:scope==='auction'})))return {...meta,status:'source-conflict'};
    return {...meta,...parseCandidate(packet.data,{scope,codes,stage,at:receivedAt})};
   },{signal});
  }catch(error){
   return {status:halted?'provider-stopped':error?.code==='MARKET_RESTRICTED'?'cooldown':'transport-error',attemptedAt,http};
  }
 }
 async function run(){
  if(!enabled()||halted||!primary())return;
  const now=clock(),scope=sourceWindow(now,session);
  if(!scope)return;
  const targets=env.FAYO_HITHINK_CODES,grant=env.FAYO_HITHINK_BUDGET_FILE,epoch=authority();
  const allowed=()=>primary()&&epoch===authority()&&targets===env.FAYO_HITHINK_CODES&&grant===env.FAYO_HITHINK_BUDGET_FILE;
  let codes=targets.split(',');
  try{
   if(codes.length>2||new Set(codes).size!==codes.length)throw Error();
   codes.forEach(identity);
  }catch{receipts[scope]={status:'invalid-targets'};return;}
  if(scope==='prices')codes=missingCodes(codes,stocks(),now);
  if(!codes.length){receipts[scope]={status:'primary-covered'};return;}
  if(scope==='auction'&&receipts.auction?.attemptedAt&&day(receipts.auction.attemptedAt)===day(now))return;
  const outcome=await cadence('hithink-'+scope,day(now),60000,()=>collect(scope,codes,now,grant,allowed));
  if(!allowed())return;
  receipts[scope]=outcome.status==='fulfilled'?outcome.value:{status:'cadence-blocked'};
 }
 function tick(){
  if(!pending)pending=run().catch(()=>{receipts.runtime={status:'unavailable'};}).finally(()=>{pending=null;});
  return pending;
 }
 return {tick,snapshot};
}
module.exports={createHithinkCandidate,parseCandidate,missingCodes};
