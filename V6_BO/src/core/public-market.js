'use strict';
const {validateSnapshot,analyze}=require('./parallel-market');
const {hasQuoteRedirect}=require('./public-quote-redirect-policy');
const IDS=['tencent','eastmoney','sina'];
function security(code){if(typeof code!=='string'||!/^(?:60|68|00|30)\d{4}$/.test(code))throw Error('仅支持沪深A股代码');return {code,exchange:code.startsWith('6')?'SH':'SZ',prefix:code.startsWith('6')?'sh':'sz'};}
function timestamp(s){if(!/^\d{14}$/.test(s))throw Error('报价时间无效');const iso=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8)+'T'+s.slice(8,10)+':'+s.slice(10,12)+':'+s.slice(12,14)+'+08:00',n=Date.parse(iso);if(!Number.isFinite(n)||new Date(n+28800000).toISOString().replace(/[-:T]/g,'').slice(0,14)!==s)throw Error('报价日期无效');return n;}
// Tencent field 6 and daily bars use shares for STAR, lots for the other A-share boards.
// A-share volume per lot is independent of a board's minimum order size.
function tencentVolumeUnit(code){return /^68[89]\d{3}$/.test(code)?'shares':'lots';}
// Field 37 is already converted from 万元 to CNY. The observed 920
// close carries two decimals in 万元. Match its exact published step,
// without rounding either stored source or altering any strategy input.
function sameTencentCloseAmount(code,quote,reported){
 if(typeof code!=='string'||!/^\d{6}$/.test(code)||!Number.isSafeInteger(quote)||quote<=0||
    !Number.isFinite(reported)||reported<=0)return false;
 const step=code.startsWith('920')?100:10000;
 return Math.round(reported/step)*step===quote;
}
function parse(id,raw,code){if(!IDS.includes(id))throw Error('未知公开报价来源');const s=security(code);let price,previousClose,volume,time;
 if(id==='eastmoney'){const x=JSON.parse(raw);if(x.rc!==0||x.data?.f57!==code)throw Error('证券不匹配');const d=x.data;price=d.f43;previousClose=d.f60;volume=typeof d.f47==='number'?d.f47*100:NaN;time=typeof d.f86==='number'?d.f86*1000:NaN;}
 else {const pattern=id==='tencent'?new RegExp('^\\s*v_'+s.prefix+code+'="([^"\\r\\n]*)";?\\s*$'):new RegExp('^\\s*var hq_str_'+s.prefix+code+'="([^"\\r\\n]*)";?\\s*$');const m=raw.match(pattern);if(!m)throw Error('报价文本或证券不匹配');const a=m[1].split(id==='tencent'?'~':',');const n=i=>a[i]!==undefined&&a[i].trim()!==''?Number(a[i]):NaN;if(id==='tencent'){if(a[2]!==code)throw Error('证券不匹配');price=n(3);previousClose=n(4);volume=n(6)*(tencentVolumeUnit(code)==='shares'?1:100);time=timestamp(a[30]||'');}else{price=n(3);previousClose=n(2);volume=n(8);time=timestamp((a[30]||'').replace(/-/g,'')+(a[31]||'').replace(/:/g,''));}}
 if(![price,previousClose,volume,time].every(Number.isFinite)||price<=0||previousClose<=0||volume<0||!Number.isSafeInteger(time)||time<=0)throw Error('无效报价，停牌/空字段不补零');
 return {exchange:s.exchange,code,currency:'CNY',adjustment:'unadjusted',volumeUnit:'share',status:'normal',timestamp:time,price,previousClose,volume};
}
function address(id,code){if(!IDS.includes(id))throw Error('未知公开报价来源');const s=security(code);if(id==='tencent')return 'https://qt.gtimg.cn/q='+s.prefix+code;if(id==='sina')return 'https://hq.sinajs.cn/list='+s.prefix+code;return 'https://push2.eastmoney.com/api/qt/stock/get?secid='+(s.exchange==='SH'?'1.':'0.')+code+'&fltt=2&fields=f43,f47,f57,f60,f86';}
// Keep public diagnostics bounded and redacted. An exception's free text,
// URL, response body or credential must never enter the diagnostic report.
const TRANSPORT_FAILURES=Object.freeze({
 ENOTFOUND:'dns-failed',EAI_AGAIN:'dns-failed',EAI_FAIL:'dns-failed',
 ETIMEDOUT:'timeout',UND_ERR_CONNECT_TIMEOUT:'timeout',UND_ERR_HEADERS_TIMEOUT:'timeout',
 UND_ERR_BODY_TIMEOUT:'timeout',ERR_TLS_HANDSHAKE_TIMEOUT:'timeout',
 ECONNREFUSED:'connection-failed',ECONNRESET:'connection-failed',EPIPE:'connection-failed',
 ENETUNREACH:'connection-failed',EHOSTUNREACH:'connection-failed',UND_ERR_SOCKET:'connection-failed',
 CERT_HAS_EXPIRED:'tls-failed',DEPTH_ZERO_SELF_SIGNED_CERT:'tls-failed',
 UNABLE_TO_VERIFY_LEAF_SIGNATURE:'tls-failed',UNABLE_TO_GET_ISSUER_CERT_LOCALLY:'tls-failed',
 ERR_TLS_CERT_ALTNAME_INVALID:'tls-failed',ERR_SSL_WRONG_VERSION_NUMBER:'tls-failed',
 ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION:'tls-failed'
});
function quoteTransportFailureKind(error){
 for(const code of [error?.code,error?.cause?.code])
  if(typeof code==='string'&&Object.hasOwn(TRANSPORT_FAILURES,code))return TRANSPORT_FAILURES[code];
 return 'transport-error';
}
const validHttpStatus=status=>Number.isInteger(status)&&status>=100&&status<=599;
const httpFailureKind=status=>status===401||status===403?'access-denied':status===429?'rate-limited':
 status>=300&&status<400?'redirect-refused':status>=400?'http-error':'invalid-response';
const FAILURE_KINDS=new Set([...Object.values(TRANSPORT_FAILURES),'transport-error',
 'cooldown','state-unavailable','invalid-response','invalid-quote','invalid-quote-evidence','response-too-large','unclassified-failure']);
function summarizePublicQuoteFailure(row){
 const legacy=typeof row?.error==='string'?/^HTTP ([1-5][0-9]{2})$/.exec(row.error):null;
 const httpStatus=legacy?Number(legacy[1]):validHttpStatus(row?.httpStatus)?row.httpStatus:null;
 if(row?.error==='redirect-blocked')return {failureKind:'redirect-refused',
  httpStatus:httpStatus>=300&&httpStatus<400?httpStatus:null};
 if(httpStatus!==null&&httpStatus!==200)return {failureKind:httpFailureKind(httpStatus),httpStatus};
 return {failureKind:FAILURE_KINDS.has(row?.failureKind)?row.failureKind:'unclassified-failure',httpStatus};
}
const safeClock=n=>Number.isSafeInteger(n)&&n>0&&Number.isFinite(new Date(n).getTime());
function quoteClock(clock){
 if(typeof clock!=='function')throw Error('检查时钟无效');
 let high=0,failed=false;
 return {read(){try{const now=clock();if(!safeClock(now)||now<high)throw Error('检查时钟倒退或无效');high=now;return now;}catch(e){failed=true;throw e;}},get failed(){return failed;}};
}
// Only the local reader can prove that its size limit was exceeded.
class BodyLimitError extends Error {}
async function boundedQuoteBody(response,limit){
 const header=response.headers?.get?.('content-length');
 const length=header==null?null:Number(header);
 if(header!=null&&(typeof header!=='string'||!/^\d+$/.test(header)||!Number.isSafeInteger(length)))throw Error('invalid-response');
 if(length!==null&&length>limit)throw new BodyLimitError('body-too-large');
 if(!response.body||typeof response.body[Symbol.asyncIterator]!=='function')throw Error('invalid-response');
 const chunks=[];let size=0;
 for await(const part of response.body){
  if(!(part instanceof Uint8Array))throw Error('invalid-response');
  size+=part.byteLength;if(size>limit)throw new BodyLimitError('body-too-large');chunks.push(Buffer.from(part));
 }
 const encoding=response.headers?.get?.('content-encoding');
 if(encoding!=null&&typeof encoding!=='string')throw Error('invalid-response');
 if(length!==null&&(!encoding||encoding.toLowerCase()==='identity')&&size!==length)throw Error('invalid-response');
 return Buffer.concat(chunks);
}
function decodeQuote(id,raw){return new TextDecoder(id==='eastmoney'?'utf-8':'gb18030',{fatal:true}).decode(raw);}
// The built-in fetch path shares the server supplier budget. Explicit test
// transports run offline and must not mutate the operator's cooldown file.
function readPublicQuote(url,options,fetchImpl,consume){
 const native=fetchImpl===globalThis.fetch;
 const governor=native?require('./market-request-governor').marketRequests:null;
 const read=async receipt=>{
  // The caller may have timed out while waiting for the supplier slot.
  if(options.signal.aborted)throw Error('quote request expired');
  receipt?.fetchStart?.();
  const response=await fetchImpl(url,options);
  receipt?.fetchStatus?.(response?.status);
  if(governor&&(response?.status===429||response?.status===403)){
   try{governor.checkResponse(url,response.status,response.headers);}
   catch(error){
    // Preserve the first real HTTP status. A subsequent local refusal has
    // no response and must never claim to have contacted the provider.
    if(error.code!=='MARKET_RESTRICTED'||error.stateUnavailable)throw error;
   }
  }
  return consume(response);
 };
 return governor?governor.run(url,read):read();
}
function createPublicMarket({code,fetchImpl=globalThis.fetch,clock=Date.now,timeoutMs=8000,providers=IDS}={}){
 security(code);
 if(!Array.isArray(providers)||!providers.length||providers.length>3||new Set(providers).size!==providers.length||
    providers.some(id=>!IDS.includes(id)))throw Error('公开报价来源列表无效');
 providers=[...providers];
 if(!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>10000)throw Error('超时无效');
 let busy=false;const timing=quoteClock(clock);
 return {async sync(){
  if(busy)return {busy:true};
  busy=true;
  try{
   timing.read();if(timing.failed)throw Error('检查时钟无效');
   const sources=await Promise.all(providers.map(async id=>{
    let timer,httpStatus=null,stage='transport',failureKind=null,legacyError=null;
    const c=new AbortController(),generic='网络、超时或格式校验失败';
    function reject(kind,error=generic){failureKind=kind;legacyError=error;throw Error(error);}
    try{
     const requestUrl=address(id,code);
     const options={signal:c.signal,redirect:'manual'};
     // Match the documented Sina quote view used by the bounded research transport.
     if(id==='sina')options.headers={Referer:'https://finance.sina.com.cn/'};
     const work=readPublicQuote(requestUrl,options,fetchImpl,async r=>{
      stage='response';
      httpStatus=validHttpStatus(r?.status)?r.status:null;
      if(hasQuoteRedirect(r,requestUrl)){
       if(httpStatus===null||httpStatus<300||httpStatus>=400)httpStatus=null;
       reject('redirect-refused','redirect-blocked');
      }
      // An HTTP 206/201/204 or contradictory success flag is not a full quote.
      if(httpStatus===null)reject('invalid-response');
      if(httpStatus!==200)reject(httpFailureKind(httpStatus),'HTTP '+httpStatus);
      if(r.ok!==true||!r.body||typeof r.body[Symbol.asyncIterator]!=='function')reject('invalid-response');
      stage='body';
      let raw;
      try{raw=await boundedQuoteBody(r,262144);}
      catch(e){if(e instanceof BodyLimitError)reject('response-too-large');throw e;}
      stage='quote';
      return parse(id,decodeQuote(id,raw),code);
     });
     const q=await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>{c.abort();reject(Error('timeout'));},timeoutMs);})]);
     const observedAt=timing.read();
     if(q.timestamp>observedAt)reject('invalid-quote-evidence');
     const snapshot={schemaVersion:1,provider:id,observedAt,quotes:[q]};
     try{validateSnapshot(snapshot,id,observedAt);return {id,status:'ok',snapshot};}
     catch{return {id,status:'stale-or-invalid',lastQuote:q,receivedAt:observedAt};}
    }catch(e){
     if(e?.code==='MARKET_RESTRICTED'&&stage==='transport')failureKind=e.stateUnavailable?'state-unavailable':'cooldown';
     const transport=quoteTransportFailureKind(e);
     const kind=c.signal.aborted?'timeout':failureKind||
      (stage==='quote'?'invalid-quote':transport!=='transport-error'?transport:
       stage==='transport'?'transport-error':'invalid-response');
     return {id,status:'unavailable',error:legacyError||generic,failureKind:kind,httpStatus};
    }finally{clearTimeout(timer);c.abort();}
   }));
   const now=timing.read();if(timing.failed)throw Error('检查时钟倒退或无效');
   for(const s of sources)if(s.snapshot){try{validateSnapshot(s.snapshot,s.id,now);}
    catch{s.lastQuote=s.snapshot.quotes[0];s.receivedAt=s.snapshot.observedAt;delete s.snapshot;s.status='stale-or-invalid';}}
   return {schemaVersion:1,mode:'parallel-public-quotes',generatedAt:now,validUntil:now+15000,
    canTrade:false,verifiedLive:false,sources,analysis:analyze(sources,now),
    warning:'公开网页报价，非授权稳定API；无商业转发权限声明。停牌状态未独立核验，不用于下单'};
  }finally{busy=false;}
 }};
}
// Exchange-qualified symbols are authoritative. Tencent also sends a
// six-digit inner code. Its label can be absent on compact responses.
const indexNames={
  sh000001:['上证指数','上证综指','上证'],sz399001:['深证成指','深成指','深成'],
  sz399006:['创业板指','创业板指数','创业板'],sh000688:['科创50','科创50指数']
};
function matchesIndexLabel(symbol,name){
  return Object.hasOwn(indexNames,symbol)&&indexNames[symbol].includes(String(name).replace(/\s/g,''));
}
function matchesTencentIndex(symbol,fields){
  return fields[2]===symbol.slice(2)&&(!fields[1]||fields[1]==='0'||matchesIndexLabel(symbol,fields[1]));
}
// An auction minute and a matched opening print consume the same dated
// supplier envelope. Validate its declarations before discarding any layers.
function auctionPacketMatches(provider,packet,code,day,receivedAt,quoteAt,symbol,referenceAt=quoteAt){
  if(![receivedAt,quoteAt,referenceAt].every(Number.isSafeInteger)||!packet?.data||!['tencent','eastmoney'].includes(provider))return false;
  const {barOwnersMatch}=require('../strategy/kline-bar-validation');
  const {quoteSourceAllowsUse,quoteSourceIsLiveObservation}=require('./quote-observation-view');
  const layers=[packet,packet.data];
  if(provider==='tencent'){
    // The top-level code is a protocol result, not a security identifier.
    if(packet.code!=null&&packet.code!==0)return false;
    layers[0]={...packet,code:undefined};
    const series=packet.data[symbol];
    if(!series)return false;
    layers.push(series,series.data,series.qt);
  }
  if(!barOwnersMatch({code,feed:{source:provider}},layers))return false;
  // The envelope and its nested series describe the same observation.
  // An outer receipt cannot precede a source timestamp on an inner row.
  let latestSource = Math.max(quoteAt,referenceAt);
  for(const row of layers){
    if(!row || typeof row!=='object')return false;
    for(const value of [row.quoteAt,row.sourceAt]){
      if(value==null)continue;
      if(!Number.isSafeInteger(value))return false;
      latestSource=Math.max(latestSource,value);
    }
  }
  return layers.every(row=>{
    if(!quoteSourceAllowsUse({quoteSource:provider,...row})||row.ok===false||row.success===false||
       row.rc!=null&&row.rc!==0&&row.rc!=='0'||row.canNotify!==undefined&&row.canNotify!==true||
       row.baseAnalysisAllowed!==undefined&&row.baseAnalysisAllowed!==true||
       row.day!=null&&row.day!==day||row.tradeDate!=null&&row.tradeDate!==day)return false;
    if(['status','state'].some(k=>typeof row[k]==='string'&&/^(?:error|failed|rejected|unavailable|invalid)$/i.test(row[k].trim())))return false;
    if([row.source,row.provider,row.quoteProvider,row.quoteSource].some(label=>label!=null&&
       !quoteSourceIsLiveObservation({quoteSource:provider,quoteProvider:label})))return false;
    if(provider==='eastmoney'&&row.eastmoneyMarketId!=null&&
       String(row.eastmoneyMarketId)!==(/^(?:6|9(?!2))/.test(code)?'1':'0'))return false;
    // Neither a later HTTP read nor an outer clock can repair a receipt
    // that predates the minute or the dated reference used with it.
    const clocks=[quoteAt,row.quoteAt,row.sourceAt,row.receivedAt,row.knownAt,receivedAt].filter(v=>v!=null);
    if([row.receivedAt,row.knownAt,receivedAt].some(v=>v!=null&&v<latestSource))return false;
    return clocks.every((v,i)=>Number.isSafeInteger(v)&&v>0&&(!i||clocks[i-1]<=v));
  });
}
module.exports={auctionPacketMatches,sameTencentCloseAmount,matchesIndexLabel,matchesTencentIndex,readPublicQuote,tencentVolumeUnit,createPublicMarket,parse,address,timestamp,quoteTransportFailureKind,summarizePublicQuoteFailure,safeClock,quoteClock,boundedQuoteBody,decodeQuote,BodyLimitError};
