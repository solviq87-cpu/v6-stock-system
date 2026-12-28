'use strict';
// Official HiThink Financial-API, isolated research-only daily bar fallback.
// https://github.com/Hithink-Tech-Org/Financial-API/blob/main/docs/api/a-share/prices.md
const {createHash}=require('node:crypto');
const {aShareCalendarDate,assessDailyBarFinality}=require('./a-share-calendar');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {hasQuoteRedirect}=require('./public-quote-redirect-policy');
const {marketRequests}=require('./market-request-governor');
const {barOwnersMatch}=require('../strategy/kline-bar-validation');
const {researchInstant}=require('./observed-market-timing');
const {readHithinkKey}=require('./hithink-credential');
const {reserveHithinkDispatch,stopHithink,hithinkRefusal}=require('./hithink-free-budget');
const ENDPOINT='https://fuyao.aicubes.cn/api/a-share/prices/historical-batch';
const SOURCE='hithink-finance', MAX_BYTES=512*1024, DAY=86400000;
const keyPresent=k=>typeof k==='string'&&k.length>0&&k.length<=1024&&!/[\r\n\s]/.test(k);
const sourceError=code=>Object.assign(new Error(code),{code});
const clockOK=t=>Number.isSafeInteger(t)&&t>0&&Number.isFinite(new Date(t+28800000).getTime());
const validSymbol=s=>typeof s==='string'&&/^(?:600|601|603|605|688|000|001|002|003|300|301)\d{3}$|^302132$/.test(s);
const number=v=>typeof v==='number'&&Number.isFinite(v);
function identity(symbol){if(!validSymbol(symbol))throw sourceError('HITHINK_INVALID_SYMBOL');return symbol+(symbol.startsWith('6')?'.SH':'.SZ');}
function requestFor(symbol,historyDays,at){
 if(!Number.isSafeInteger(historyDays)||historyDays<1||historyDays>500||!clockOK(at))throw sourceError('HITHINK_INVALID_REQUEST');
 const dayStart=Date.parse(aShareCalendarDate(at)+'T00:00:00+08:00');
 const start=dayStart-(historyDays*2+30)*DAY;
 if(start<0)throw sourceError('HITHINK_INVALID_REQUEST');
 const thscode=identity(symbol);
 const url=ENDPOINT+'?'+new URLSearchParams({thscodes:thscode,interval:'1d',start:String(start),end:String(at),adjust:'none'});
 return {url,start,end:at,thscode,symbol,historyDays};
}
function decodeEnvelope(raw){
 if(!Buffer.isBuffer(raw)||!raw.length||raw.length>MAX_BYTES)throw sourceError('HITHINK_INVALID_RECEIPT');
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
}
function parseHistory(raw,request,receivedAt){
 return historyFromEnvelope(decodeEnvelope(raw),raw,request,receivedAt);
}
// Validate optional declarations before the provider-specific projection
// discards them. A response business code belongs to the envelope only.
const knowledgeFields=['knownAt','firstKnownAt','firstObservedAt','availableAt','retrievedAt','receivedAt',
 'observedAt','recordedAt','quoteAt','revisedAt','publishedAt','sourceAt','sourceTimestamp','priceKnownAt','volumeKnownAt','amountKnownAt'];
function declarationsMatch(row,symbol,at,{envelope=false,daily=false,auction=false,day=null}={}){
 const owner={code:symbol,feed:{source:SOURCE}}, expected=identity(symbol);
 // date_ms is a session label, never a declaration of when the final
 // value became known. Keep incomplete intraday observations separate.
 const finalBar=daily&&day&&assessDailyBarFinality(day,{observedAt:at,now:at}).usable;
 const earliest=finalBar?Date.parse(day+'T15:00:00+08:00'):null;
 for(const layer of [row,row?.feed,row?.quality,row?.provenance]){
  if(layer==null)continue;
  if(typeof layer!=='object'||Array.isArray(layer)||marketEvidenceAdverse(layer,{historical:daily}))return false;
  const {symbol:declared,exchange,market,code,ticker,thscode,units}=layer;
  if(!barOwnersMatch(owner,[{symbol:declared,exchange,market,code:envelope&&layer===row?undefined:code}])||
     ticker!=null&&ticker!==symbol||thscode!=null&&thscode!==expected||
     daily&&layer.interval!=null&&layer.interval!=='1d'||
     ['source','provider','quoteSource'].some(k=>layer[k]!=null&&layer[k]!==SOURCE)||
     ['adjust','adjustment','priceBasis','priceAdjustment'].some(k=>layer[k]!=null&&!['unadjusted','none'].includes(layer[k])))return false;
  if(day&&['tradeDate','trade_date','date'].some(k=>layer[k]!=null&&![day,day.replaceAll('-','')].includes(layer[k])))return false;
  for(const k of knowledgeFields)if(layer[k]!=null){
   const known=researchInstant(layer[k]);
   if(known===null||known>at||day&&aShareCalendarDate(known)<day||finalBar&&known<earliest)return false;
  }
  if(units!=null&&(typeof units!=='object'||Array.isArray(units)))return false;
  if([layer.currency,layer.amountUnit,layer.amount_unit,layer.priceUnit,layer.turnoverUnit,units?.price,units?.amount]
    .some(u=>u!=null&&!['CNY','元'].includes(u)))return false;
  // The auction source has not declared a verified volume multiplier.
  if(!auction&&([layer.volumeUnit,layer.volume_unit,units?.volume,units?.sourceVolume].some(u=>u!=null&&!['shares','股'].includes(u))||
     [layer.volumeMultiplier,units?.volumeMultiplier].some(u=>u!=null&&u!==1)))return false;
 }
 return true;
}
function historyFromEnvelope(packet,raw,request,receivedAt){
 if(!clockOK(receivedAt)||!clockOK(request?.end)||receivedAt<request.end||request.thscode!==identity(request.symbol))throw sourceError('HITHINK_INVALID_RECEIPT');
 const d=packet?.data;
 if(packet?.code!==0||!d||d.interval!=='1d'||d.adjust!=='none'||!Array.isArray(d.item)||d.item.length!==1||
  !declarationsMatch(packet,request.symbol,receivedAt,{daily:true,envelope:true})||
  !declarationsMatch(d,request.symbol,receivedAt,{daily:true}))throw sourceError('HITHINK_INVALID_ENVELOPE');
 const group=d.item[0];
 if(!group||group.thscode!==request.thscode||!Array.isArray(group.item)||group.item.length>2000||
    !declarationsMatch(group,request.symbol,receivedAt,{daily:true}))throw sourceError('HITHINK_IDENTITY_MISMATCH');
 if(!group.item.length){if(group.timestamp!==null)throw sourceError('HITHINK_INVALID_EMPTY');throw sourceError('HITHINK_NO_BARS');}
 if(!clockOK(group.timestamp)||group.timestamp>receivedAt)throw sourceError('HITHINK_INVALID_SOURCE_TIME');
 let prior='',priorMs=0;const bars=[],unclosedObservations=[];
 for(const row of group.item){
  if(!row||!clockOK(row.date_ms)||row.date_ms<request.start||row.date_ms>request.end||
   row.date_ms<=priorMs||row.date_ms>group.timestamp||
   !declarationsMatch(row,request.symbol,receivedAt,{daily:true,day:aShareCalendarDate(row.date_ms)}))
   throw sourceError('HITHINK_INVALID_BAR_IDENTITY_TIME');
  const date=aShareCalendarDate(row.date_ms),{open_price:open,high_price:high,low_price:low,close_price:close,volume,turnover:amount}=row;
  if(date<=prior||![open,high,low,close].every(x=>number(x)&&x>0)||high<Math.max(open,close)||low>Math.min(open,close)||high<low||
   !Number.isSafeInteger(volume)||volume<0||!number(amount)||amount<0)throw sourceError('HITHINK_INVALID_OHLCV');
  prior=date;priorMs=row.date_ms;
  if(!assessDailyBarFinality(date,{observedAt:receivedAt,now:receivedAt}).usable){unclosedObservations.push({date,knownAt:receivedAt,reason:'session-not-closed'});continue;}
  bars.push({date,open,high,low,close,volume,amount,knownAt:receivedAt});
 }
 if(!bars.length)throw sourceError('HITHINK_NO_CLOSED_BARS');
 const rawHash=createHash('sha256').update(raw).digest('hex');
 return {schemaVersion:1,status:'observed-unverified',provider:SOURCE,source:SOURCE,priceBasis:'unadjusted',startedAt:request.end,retrievedAt:receivedAt,sourceTimestamp:null,
  stock:{symbol:request.symbol,provider:SOURCE,source:SOURCE,priceBasis:'unadjusted',observedAt:receivedAt,bars:bars.slice(-request.historyDays)},
  rawHash,rawEvidence:{encoding:'base64',data:raw.toString('base64'),sha256:rawHash,byteLength:raw.length},
  provenance:{provider:SOURCE,source:SOURCE,requestUrl:request.url,retrievedAt:receivedAt,firstObservedAt:receivedAt,sourceTimestamp:null,
   supplierDataReadyAt:group.timestamp,supplierFinalityConfirmed:false,sourceAuthenticated:false,hashBasis:'raw-response-bytes',rawHash,rawByteLength:raw.length},
  units:{price:'CNY',volume:'shares',sourceVolume:'shares',volumeMultiplier:1,amount:'CNY'},unclosedObservations,
  completeness:'upstream-does-not-declare-complete-history',researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false};
}
async function boundedBody(response){
 const length=response.headers?.get?.('content-length');
 if(length!=null&&(!/^\d+$/.test(length)||!Number.isSafeInteger(Number(length))||Number(length)>MAX_BYTES))throw sourceError('HITHINK_BODY_LIMIT');
 if(!response.body||typeof response.body[Symbol.asyncIterator]!=='function')throw sourceError('HITHINK_INVALID_BODY');
 const chunks=[];let size=0;
 for await(const chunk of response.body){
  if(!(chunk instanceof Uint8Array))throw sourceError('HITHINK_INVALID_BODY');
  size+=chunk.byteLength;if(size>MAX_BYTES)throw sourceError('HITHINK_BODY_LIMIT');chunks.push(Buffer.from(chunk));
 }
 const encoding=response.headers?.get?.('content-encoding');
 if(length!=null&&(!encoding||encoding.toLowerCase()==='identity')&&size!==Number(length))throw sourceError('HITHINK_INVALID_BODY');
 return Buffer.concat(chunks);
}
function retryHeadersForDaily(headers,now){
 const nextChinaMidnight=(Math.floor((now+28800000)/DAY)+1)*DAY-28800000;
 const seconds=Math.ceil((nextChinaMidnight-now)/1000);
 // The provider documents a daily limit but not the account reset time. Use a
 // conservative 24-hour cooldown rather than assume midnight is a reset.
 const existing=headers?.get?.('retry-after');
 const retryAt=existing&&/^\d+$/.test(existing)?Number(existing):Math.max(0,Math.ceil((Date.parse(existing)-now)/1000));
 return {'retry-after':String(Math.max(86400,seconds,Number.isFinite(retryAt)?retryAt:0))};
}
async function fetchHithinkHistory({symbol,historyDays=30}={},{
 key,fetchImpl=globalThis.fetch,clock=Date.now,governor=marketRequests,canUseHithink=()=>true
}={}){
 // An adapter with its own transport must also supply its own credential.
 // Only the native transport can use the local credential and allowance.
 const managed=fetchImpl===globalThis.fetch;
 const grant=process.env.FAYO_HITHINK_BUDGET_FILE;
 const allowed=()=>canUseHithink()===true && process.env.HITHINK_FINANCE_ENABLED==='1' &&
  !!grant && grant===process.env.FAYO_HITHINK_BUDGET_FILE;
 if(managed){
  if(!allowed())return null;
  const current=readHithinkKey();
  if(key!==undefined&&key!==current)return null;
  key=current;
 }
 if(!keyPresent(key))return null;
 const halt=()=>{if(managed)stopHithink(grant);};
 let request;
 try{request=requestFor(symbol,historyDays,clock());}catch{return null;}
 const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),12000);
 try{
  return await governor.run(request.url,async receipt=>{
   if(ctrl.signal.aborted)throw sourceError('HITHINK_TIMEOUT');
   if(managed){
    const ticket=allowed()&&readHithinkKey()===key&&reserveHithinkDispatch(grant,clock(),'history',[symbol]);
    if(!ticket)throw sourceError('HITHINK_NO_FREE_RESERVATION');
    if(!allowed()||readHithinkKey()!==key||ctrl.signal.aborted||!ticket(clock))throw sourceError('HITHINK_CANCELLED');
   }
   receipt?.fetchStart?.();
   const response=await fetchImpl(request.url,{headers:{'X-api-key':key,Accept:'application/json'},redirect:'manual',signal:ctrl.signal});
   receipt?.fetchStatus?.(response?.status);
   if(hasQuoteRedirect(response,request.url)){halt();throw sourceError('HITHINK_REDIRECT');}
   if(response?.status>=400&&response.status<500)halt();
   if([401,402,403].includes(response?.status)){governor.checkResponse(request.url,403,response.headers);throw sourceError('HITHINK_FORBIDDEN');}
   if(response?.status===429){
    let daily=false;try{const raw=await boundedBody(response);daily=JSON.parse(raw.toString('utf8'))?.message==='daily_limited';}catch{}
    governor.checkResponse(request.url,429,daily?retryHeadersForDaily(response.headers,clock()):response.headers);
    throw sourceError('HITHINK_LIMITED');
   }
   // An explicit denial survives an HTTP error or a backwards local clock.
   // Neither condition can admit market data, even with a valid-looking body.
   const ok=response?.status===200&&response.ok===true;
   if(!ok&&!/^application\/json(?:;|$)/i.test(response?.headers?.get?.('content-type')||''))throw sourceError('HITHINK_HTTP');
   const raw=await boundedBody(response),packet=decodeEnvelope(raw);
   const receivedAt=clock(),refusal=hithinkRefusal(packet?.code);
   if(refusal){
    halt();
    if(refusal!=='invalid')governor.checkResponse(request.url,refusal==='limited'?429:403,retryHeadersForDaily(response.headers,receivedAt));
    throw sourceError('HITHINK_REFUSED');
   }
   if(!ok)throw sourceError('HITHINK_HTTP');
   const result=historyFromEnvelope(packet,raw,request,receivedAt);
   if(managed&&(!allowed()||readHithinkKey()!==key))throw sourceError('HITHINK_CANCELLED');
   return result;
  },{signal:ctrl.signal});
 }catch(error){
  // A transport or upstream error must never expose credentials, body or URL.
  return {schemaVersion:1,status:'unknown',provider:SOURCE,source:SOURCE,stock:null,
   error:typeof error?.code==='string'&&/^HITHINK_[A-Z_]+$/.test(error.code)?error.code:error?.code==='MARKET_RESTRICTED'?'HITHINK_RESTRICTED':'HITHINK_UNAVAILABLE',
   researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false};
 }finally{clearTimeout(timer);ctrl.abort();}
}
module.exports={fetchHithinkHistory,requestFor,parseHistory,SOURCE,identity,declarationsMatch,boundedBody,retryHeadersForDaily};
