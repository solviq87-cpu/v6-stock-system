'use strict';

// Independent research intake: never use the adjusted display cache in em.js.
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {createHash}=require('node:crypto');
const {mkdtemp,readFile,stat,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {marketRequests,createMarketRequestGovernor,isMarketRestrictionError}=require('./market-request-governor');
const {researchInstant}=require('./observed-market-timing');
const run=promisify(execFile),MAX_BYTES=2*1024*1024,MAX_HEADER_BYTES=64*1024;
const ENDPOINTS={eastmoney:'https://push2his.eastmoney.com/api/qt/stock/kline/get',tencent:'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get'};
const REFERENCES={
 eastmoney:'https://github.com/akfamily/akshare/blob/main/akshare/stock/quote/stock_hist_em.py',
 eastmoneyUnits:'https://github.com/akfamily/akshare/blob/main/docs/data/stock/stock_quote.md#stock_zh_a_hist',
 tencent:'https://github.com/akfamily/akshare/blob/main/akshare/stock/quote/stock_hist_tx.py',
 tencentUnits:'https://github.com/akfamily/akshare/blob/main/akshare/index/index_stock_zh.py#L335-L345'
};
const symbolOK=s=>typeof s==='string'&&/^(?:(?:600|601|603|605|688|000|001|002|003|300|301)\d{3}|302132|(?:43|83|87|88|92)\d{4})$/.test(s);
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const numeric=x=>typeof x==='number'&&Number.isFinite(x)?x:typeof x==='string'&&/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x)?Number(x):NaN;
const market=s=>s.startsWith('6')?'sh':/^(?:0|3)/.test(s)?'sz':'bj';
const failure=(code,message)=>Object.assign(new Error(message),{code});
function checkedTime(clock){const t=clock();if(!Number.isSafeInteger(t)||t<=0||!Number.isFinite(new Date(t+28800000).getTime()))throw failure('invalid-clock','采集时钟无效');return t;}
// Shares are discrete: decimal lots are converted without binary rounding.
function exactShares(value){
 const text=typeof value==='number'&&Number.isFinite(value)?String(value):value;
 if(typeof text!=='string'||text.length>64||!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text))
  throw failure('invalid-volume','成交量须为非负十进制');
 const [whole,fraction='']=text.split('.');
 if(/[^0]/.test(fraction.slice(2)))throw failure('invalid-volume','成交量不能换算为整股');
 const shares=BigInt(whole||'0')*100n+BigInt((fraction+'00').slice(0,2));
 if(shares>BigInt(Number.MAX_SAFE_INTEGER))throw failure('invalid-volume','成交量换算超出安全范围');
 return Number(shares);
}
function targetFor(provider,symbol,days){
 const params=provider==='eastmoney'?{secid:(market(symbol)==='sh'?'1.':'0.')+symbol,klt:'101',fqt:'0',lmt:String(days),end:'20500101',fields1:'f1,f2,f3,f4,f5,f6',fields2:'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61'}:{param:`${market(symbol)}${symbol},day,,,${days},`};
 return ENDPOINTS[provider]+'?'+new URLSearchParams(params);
}
function responseHeaders(raw){
 // Proxies and informational responses can add header blocks. Only the final
 // response controls status and Retry-After; headers never enter raw evidence.
 const blocks=raw.toString('latin1').trim().split(/\r?\n\r?\n/);
 const last=blocks.filter(block=>/^HTTP\/\S+\s+\d{3}(?:\s|$)/i.test(block)).at(-1);
 if(!last)throw failure('invalid-http-response','缺少HTTP响应头');
 const lines=last.split(/\r?\n/),status=Number(/^HTTP\/\S+\s+(\d{3})/i.exec(lines.shift())[1]),headers={};
 for(const line of lines){const colon=line.indexOf(':');if(colon>0)headers[line.slice(0,colon).trim().toLowerCase()]=line.slice(colon+1).trim();}
 return {status,headers};
}
function checkResponse(governor,target,response){
 try{governor.checkResponse(target,response?.status,response?.headers);}
 catch(error){error.response=response;throw error;}
 if(response?.status!==undefined&&response.status!==200)
  throw Object.assign(failure('http-error','行情网关HTTP状态非200'),{response});
 if(response?.ok!==undefined&&response.ok!==true||response?.redirected===true||response?.type==='opaqueredirect'||
    typeof response?.url==='string'&&response.url&&response.url!==target)
  throw Object.assign(failure('invalid-http-response','行情网关响应状态或最终地址无效'),{response});
 return response;
}
async function requestPublicStockJson(target,{requestGovernor=marketRequests,assertCurrent}={}){
 const u=new URL(target),provider=Object.keys(ENDPOINTS).find(p=>ENDPOINTS[p]===u.origin+u.pathname);
 if(!provider||u.protocol!=='https:'||u.username||u.password||u.hash||u.port)throw failure('invalid-endpoint','禁止任意URL');
 const params=u.searchParams;
 if(provider==='eastmoney'){
  const secid=params.get('secid')||'',symbol=secid.slice(2);
  if(!symbolOK(symbol)||secid!==(market(symbol)==='sh'?'1.':'0.')+symbol||params.get('fqt')!=='0'||params.get('klt')!=='101')throw failure('invalid-request','仅允许未复权A股日K');
 }else{
  const match=/^(sh|sz|bj)(\d{6}),day,,,(\d+),$/.exec(params.get('param')||'');
  if(!match||!symbolOK(match[2])||market(match[2])!==match[1])throw failure('invalid-request','仅允许未复权A股日K');
 }
 // Reserve the provider at the physical wire, including body completion. Header
 // stdout is capped independently; a private temporary body is size-checked and
 // removed on success, HTTP errors, curl failures and child timeouts alike.
 const directory=await mkdtemp(join(tmpdir(),'v6-public-history-')),body=join(directory,'body');
 let requestError;
 try{
  return await requestGovernor.run(target,async receipt=>{
   // Keep inherited proxy/CA, no shell, redirects or retries. --fail would hide
   // restriction bodies, so status is checked after bounded byte collection.
   // Attribute this curl invocation, its observed HTTP status and wire end to
   // the governor owning the reservation, so sustained 5xx/socket failures
   // reach the existing transport circuit instead of an endless fallback loop.
   let stdout,wireError;
   // An owner can lose its lease while queued behind the provider governor.
   assertCurrent?.();
   receipt?.start?.('curl');
   try{({stdout}=await run('curl',['--silent','--show-error','--max-time','12','--max-filesize',String(MAX_BYTES),'--proto','=https','--user-agent','Mozilla/5.0','--header','Accept: application/json','--dump-header','-','--output',body,target],{timeout:13000,maxBuffer:MAX_HEADER_BYTES,encoding:'buffer'}));}
   catch(error){wireError=error;stdout=error.stdout;}
   let metadata;
   try{metadata=responseHeaders(stdout||Buffer.alloc(0));}catch(error){receipt?.endWire?.();throw wireError||error;}
   // Receipt of body/end/error precedes local decoding and governor checks.
   receipt?.endWire?.();
   let raw,bodyError;
   try{if((await stat(body)).size>MAX_BYTES)throw failure('response-too-large','响应超过2MiB');raw=await readFile(body);}catch(error){bodyError=error;}
   const response={...metadata,...(raw?{raw}:{})};
   receipt?.response?.(metadata.status);
   // A timeout/oversized body must not hide a received 429/403 and allow a new
   // same-supplier attempt. Retain bounded bytes when available, then fail closed.
   checkResponse(requestGovernor,target,response);
   if(wireError)throw wireError;
   if(bodyError)throw bodyError;
   if(stdout.length>MAX_HEADER_BYTES)throw failure('response-headers-too-large','响应头超过64KiB');
   return response;
  });
 }catch(error){requestError=error;throw error;}
 finally{try{await rm(directory,{recursive:true,force:true});}catch(error){if(!requestError)throw error;}}
}
function rawResponse(returned){
 // A serialized object is not evidence of actual response bytes. Test adapters
 // must supply raw too; parse those bytes rather than trusting a second object.
 if(!returned||!(typeof returned.raw==='string'||Buffer.isBuffer(returned.raw)))throw failure('missing-raw-bytes','缺少原始响应字节');
 const raw=Buffer.isBuffer(returned.raw)?returned.raw:Buffer.from(returned.raw,'utf8');
 if(raw.length>MAX_BYTES)throw failure('response-too-large','响应超过2MiB');
 return {rawHash:createHash('sha256').update(raw).digest('hex'),rawByteLength:raw.length,raw};
}
function decodeHistory(returned,raw){
 const headers=returned?.headers;
 const get=name=>typeof headers?.get==='function'?headers.get(name):
  Object.entries(headers||{}).find(([k])=>k.toLowerCase()===name)?.[1]??null;
 const length=get('content-length'),encoding=get('content-encoding');
 if(length!=null&&(typeof length!=='string'||!/^\d+$/.test(length)||!Number.isSafeInteger(Number(length))||Number(length)>MAX_BYTES))
  throw failure('invalid-response-length','行情声明响应长度无效');
 if(encoding!=null&&typeof encoding!=='string')throw failure('invalid-response-length','行情声明响应编码无效');
 if(length!=null&&(!encoding||encoding.toLowerCase()==='identity')&&Number(length)!==raw.length)
  throw failure('invalid-response-length','行情实际响应长度与声明不一致');
 const text=raw.toString('utf8');
 if(!Buffer.from(text,'utf8').equals(raw))throw failure('invalid-utf8','行情原始字节不是有效UTF-8');
 return JSON.parse(text);
}
function rowsFor(json,provider,symbol){
 const containers=[json,json?.data];
 if(provider==='tencent')containers.push(json?.data?.[market(symbol)+symbol]);
 if(containers.some(value=>marketEvidenceAdverse(value,{historical:true})))
  throw failure('adverse-history','日K来源已撤回、冲突或未完成');
 if(provider==='eastmoney'){
  const d=json?.data;
  if(json?.rc!==0||!d||d.code!==symbol||d.market!==(market(symbol)==='sh'?1:0)||!Array.isArray(d.klines))throw failure('source-identity','东财日K错误或证券身份缺失/不一致');
  return {rows:d.klines,name:typeof d.name==='string'?d.name.slice(0,80):null};
 }
 const key=market(symbol)+symbol,d=json?.data?.[key];
 if(json?.code!==0||!d||!Array.isArray(d.day))throw failure('source-identity','腾讯缺少对应证券原始day日K');
 const qt=d.qt?.[key];
 if(qt!==undefined&&(!Array.isArray(qt)||qt[2]!==symbol))throw failure('source-identity','腾讯快照证券身份不一致');
 return {rows:d.day,name:typeof qt?.[1]==='string'?qt[1].slice(0,80):null};
}
function normalize(rows,{provider,symbol,receivedAt,historyDays}){
 if(rows.length>2000)throw failure('too-many-rows','日K行数超过限制');
 const date=new Date(receivedAt+8*3600000).toISOString().slice(0,10),chinaMinute=new Date(receivedAt+8*3600000).getUTCHours()*60+new Date(receivedAt+8*3600000).getUTCMinutes();
 // The old Tencent endpoint has six price/volume fields, optionally followed
 // by a dividend annotation object. Extras are raw evidence, never amount or
 // independently authenticated point-in-time corporate-action evidence.
 // Its board-specific
 // STAR/BSE unit behavior is not established by the newfqkline source above.
 const multiplier=provider==='tencent'&&(symbol.startsWith('688')||market(symbol)==='bj')?null:100;
 const bars=[],unclosedObservations=[],seen=new Map();let previous='',futureCount=0,duplicateCount=0;
 for(const rawRow of rows){
  const row=provider==='eastmoney'?(typeof rawRow==='string'?rawRow.split(','):[]):rawRow;
  if(!Array.isArray(row)||(provider==='eastmoney'?row.length!==11:row.length<6)||!dateOK(row[0]))throw failure('invalid-bar','日K日期或字段结构无效');
  const [open,close,high,low,volume]=row.slice(1,6).map(numeric);
  if(![open,close,high,low].every(x=>Number.isFinite(x)&&x>0)||!Number.isFinite(volume)||volume<0||low>Math.min(open,close)||high<Math.max(open,close)||low>high)throw failure('invalid-bar','日K缺少有效OHLCV或价格范围无效');
  const signature=JSON.stringify(row);
  if(seen.has(row[0])){if(seen.get(row[0])!==signature)throw failure('conflicting-duplicate','重复日期日K冲突');duplicateCount++;continue;}
  if(row[0]<previous)throw failure('unordered-dates','日K日期未递增');
  previous=row[0];seen.set(row[0],signature);
  if(row[0]>date){futureCount++;continue;}
  if(row[0]===date&&chinaMinute<15*60+10){unclosedObservations.push({date:row[0],rawRow,receivedAt,knownAt:receivedAt,reason:'session-not-closed'});continue;}
  if(multiplier===null)continue;
  const shares=exactShares(row[5]);
  const bar={date:row[0],open,high,low,close,volume:shares,knownAt:receivedAt};
  if(provider==='eastmoney'){const amount=numeric(row[6]);if(Number.isFinite(amount)&&amount>=0)bar.amount=amount;}
  bars.push(bar);
 }
 return {bars:bars.slice(-historyDays),unclosedObservations,futureCount,duplicateCount,unitSupported:multiplier!==null,units:{price:'CNY',volume:multiplier===null?'unknown':'shares',sourceVolume:multiplier===null?'unverified-board-unit':'lots-of-100-shares',volumeMultiplier:multiplier,amount:provider==='eastmoney'?'CNY':null}};
}
function requestedDays(requestUrl,provider,symbol){
 const url=new URL(requestUrl),param=url.searchParams.get('param')||'';
 const days=provider==='eastmoney'?Number(url.searchParams.get('lmt')):Number(/^(?:sh|sz|bj)\d{6},day,,,(\d+),$/.exec(param)?.[1]);
 return Number.isSafeInteger(days)&&days>=1&&days<=500&&requestUrl===targetFor(provider,symbol,days)?days:null;
}
// The caller has already checked the private receipt and SHA-256 of these
// bytes. Reuse the intake parser. f59 and f61 are supplier measurements,
// not values inferred from adjacent closes, share counts or market cap.
function parseEastmoneyDailyReport(json,ref,symbol){
 if(!symbolOK(symbol)||ref?.source!=='eastmoney'||!Number.isSafeInteger(ref.receivedAt))return null;
 const historyDays=requestedDays(ref.url,ref.source,symbol);
 if(!historyDays)return null;
 const {rows,name}=rowsFor(json,ref.source,symbol);
 if(!rows.length||rows.length>historyDays)return null;
 const parsed=normalize(rows,{provider:ref.source,symbol,receivedAt:ref.receivedAt,historyDays});
 if(!parsed.unitSupported||parsed.bars.length!==rows.length)return null;
 const bars=parsed.bars.map((bar,i)=>{
  const fields=rows[i].split(',');
  return {...bar,pct:numeric(fields[8]),turnover:numeric(fields[10])};
 });
 return {name,units:parsed.units,bars};
}
// Re-read an original unadjusted daily response before using it as close evidence.
// A digest over caller-authored metadata is not accepted here: the digest must
// seal the exact response bytes, and the close price/volume must parse from them.
function parsePublicStockCloseEvidence(close,{symbol=close?.symbol,sourceId=close?.sourceId,tradingDay=close?.tradingDay}={}){
 const fail=()=>{throw failure('invalid-close-evidence','收盘原件、身份、时点或量价校验失败');};
 try{
  if(!close||typeof close!=='object'||!symbolOK(symbol)||!dateOK(tradingDay)||
   !['eastmoney','tencent'].includes(sourceId)||close.symbol!==symbol||close.sourceId!==sourceId||
   close.tradingDay!==tradingDay||close.recordType!=='original-daily-close'||close.sessionPhase!=='post-market'||
   close.state!=='observed'||close.volumeStatus!=='reported'||!['CNY','CNY/share/ratio'].includes(close.unit)||
   !['none','unadjusted'].includes(close.adjust))fail();
  const originAt=researchInstant(close.originClock),receivedAt=researchInstant(close.receivedAt),firstKnownAt=researchInstant(close.firstKnownAt);
  if(![originAt,receivedAt,firstKnownAt].every(Number.isFinite)||originAt>receivedAt||receivedAt>firstKnownAt||
   new Date(originAt+8*3600000).toISOString().slice(0,10)!==tradingDay)fail();
  const p=close.provenance,e=close.rawEvidence;
  if(!p||p.source!==sourceId||p.provider!==sourceId||p.hashBasis!=='raw-response-bytes'||
   p.sourceTimestamp!==null||p.supplierFinalityConfirmed!==false||p.retrievedAt!==receivedAt||
   p.firstObservedAt!==firstKnownAt||p.endpoint!==ENDPOINTS[sourceId]||typeof p.requestUrl!=='string')fail();
  const days=requestedDays(p.requestUrl,sourceId,symbol);
  if(!days)fail();
  if(!e||e.encoding!=='base64'||typeof e.data!=='string'||!Number.isSafeInteger(e.byteLength)||
   e.byteLength<1||e.byteLength>MAX_BYTES||e.data.length!==4*Math.ceil(e.byteLength/3))fail();
  const raw=Buffer.from(e.data,'base64'),decoded=rawResponse({raw});
  if(!raw.length||raw.toString('base64')!==e.data||raw.length!==e.byteLength||
   decoded.rawHash!==e.sha256||decoded.rawHash!==close.rawHash||decoded.rawHash!==p.rawHash||
   decoded.rawByteLength!==p.rawByteLength)fail();
  const {rows}=rowsFor(decodeHistory({headers:close.responseHeaders},raw),sourceId,symbol);
  const normalized=normalize(rows,{provider:sourceId,symbol,receivedAt,historyDays:days});
  if(!normalized.unitSupported||normalized.futureCount!==0||
   normalized.unclosedObservations.some(row=>row.date===tradingDay))fail();
  const matches=normalized.bars.filter(row=>row.date===tradingDay);
  if(matches.length!==1)fail();
  const bar=matches[0];
  if(close.price!==bar.close||close.volume!==bar.volume||
   close.turnover!==undefined&&close.turnover!==null&&bar.amount!==undefined&&close.turnover!==bar.amount)fail();
  return Object.freeze({symbol,sourceId,tradingDay,price:bar.close,volume:bar.volume,
   amount:bar.amount??null,unit:'CNY',adjust:'unadjusted',receivedAt:close.receivedAt,firstKnownAt:close.firstKnownAt,
   evidenceSha256:decoded.rawHash,rawByteLength:decoded.rawByteLength,hashBasis:'raw-response-bytes',
   sourceAuthenticated:false,supplierFinalityConfirmed:false,verifiedIndependent:false,canTrade:false,canNotify:false});
 }catch(error){if(error?.code==='invalid-close-evidence')throw error;fail();}
}
async function fetchPublicStockHistory({symbol,historyDays=120,provider='auto'}={}, {now=Date.now,requestJson=requestPublicStockJson,requestGovernor,assertCurrent}={}){
 if(!symbolOK(symbol))throw Error('A股代码无效');
 if(!Number.isSafeInteger(historyDays)||historyDays<1||historyDays>500)throw Error('历史长度须为1至500');
 if(!['auto','eastmoney','tencent'].includes(provider))throw Error('历史供应商无效');
 const clock=typeof now==='function'?now:()=>now,startedAt=checkedTime(clock),errors=[],attempts=[];let lastObservedUnknown=null;
 let highWater=startedAt,clockInvalid=false;
 const readClock=()=>{try{const t=checkedTime(clock);if(t<highWater)throw failure('invalid-clock','采集时钟倒退');highWater=t;return t;}catch(e){clockInvalid=true;throw failure('invalid-clock','采集时钟无效或倒退');}};
 // Pure adapters do not cause physical requests. An explicit governor lets
 // replay/tests exercise the same shared budget with a deterministic clock.
 const governor=requestGovernor??(requestJson===requestPublicStockJson?marketRequests:createMarketRequestGovernor());
 const base={schemaVersion:1,status:'unknown',source:null,provider:null,requestedProvider:provider,priceBasis:'unadjusted',stock:{symbol,name:null,source:null,provider:null,priceBasis:'unadjusted',observedAt:null,bars:[]},startedAt,retrievedAt:null,sourceTimestamp:null,units:null,provenance:null,rawHash:null,errors,attempts,researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false};
 for(const selected of provider==='auto'?['eastmoney','tencent']:[provider]){
  const target=targetFor(selected,symbol,historyDays);let receivedAt=null,proof=null,decoded=null;
  const capture=response=>{
   receivedAt=readClock();
   decoded=rawResponse(response);proof={source:selected,provider:selected,requestUrl:target,endpoint:ENDPOINTS[selected],retrievedAt:receivedAt,firstObservedAt:receivedAt,sourceTimestamp:null,rawHash:decoded.rawHash,rawByteLength:decoded.rawByteLength,hashBasis:'raw-response-bytes',fieldMappingSource:REFERENCES[selected],unitMappingSource:REFERENCES[selected+'Units'],supplierFinalityConfirmed:false};
  };
  try{
   if(attempts.length)readClock();
   const request=async receipt=>{
    assertCurrent?.();
    receipt?.fetchStart?.();
    const response=await requestJson(target,{maxBytes:MAX_BYTES,timeoutMs:12000,requestGovernor:governor,assertCurrent});
    receipt?.fetchStatus?.(response?.status);
    return checkResponse(governor,target,response);
   };
   const response=await (requestJson!==requestPublicStockJson&&requestGovernor?governor.run(target,request):request());
   capture(response);
   const {rows,name}=rowsFor(decodeHistory(response,decoded.raw),selected,symbol),normalized=normalize(rows,{provider:selected,symbol,receivedAt,historyDays});
   attempts.push({provider:selected,status:normalized.unitSupported&&normalized.bars.length?'observed-unverified':'unknown',...proof});
   const result={...base,status:normalized.unitSupported&&normalized.bars.length?'observed-unverified':'unknown',source:selected,provider:selected,retrievedAt:receivedAt,rawHash:decoded.rawHash,rawEvidence:{encoding:'base64',data:decoded.raw.toString('base64'),sha256:decoded.rawHash,byteLength:decoded.rawByteLength},provenance:proof,units:normalized.units,stock:{symbol,name,source:selected,provider:selected,priceBasis:'unadjusted',observedAt:receivedAt,bars:normalized.bars},unclosedObservations:normalized.unclosedObservations,futureCount:normalized.futureCount,duplicateCount:normalized.duplicateCount,finality:'15:10-China-time-cutoff; supplier-finality-not-confirmed',metadataAvailability:{dailyStatus:'unknown',corporateActions:'unknown',priceLimits:'unknown'},completeness:'upstream-does-not-declare-complete-history'};
   if(!normalized.unitSupported){errors.push({provider:selected,code:'unsupported-unit',message:'此供应商端点的板种成交量单位未核验'});return result;}
   if(normalized.bars.length||selected==='tencent'||provider!=='auto')return result;
   lastObservedUnknown=result;
   errors.push({provider:selected,code:'no-closed-bars',message:'响应没有可收录的已闭合日K'});
  }catch(e){
   // Restriction/error bodies remain evidence of this supplier at this receipt
   // time, even when they are not valid JSON or cannot be used as daily bars.
   if(e.response&&!decoded){try{capture(e.response);}catch(captureError){if(captureError.code==='invalid-clock'&&!isMarketRestrictionError(e))e=captureError;}}
   const error={provider:selected,code:typeof e.code==='string'?e.code:'source-failed',message:String(e.stderr||e.message||e).trim().slice(0,240),...(isMarketRestrictionError(e)?{status:e.status,resumeAt:e.resumeAt}:{})};errors.push(error);attempts.push({provider:selected,status:'unknown',receivedAt,...(proof?{provenance:proof}:{}),error});
   // Keep the same supplier's body, hash, identity and receipt time together,
   // including parseable responses rejected by identity/OHLCV validation.
   if(decoded&&proof)lastObservedUnknown={...base,source:selected,provider:selected,retrievedAt:receivedAt,rawHash:decoded.rawHash,rawEvidence:{encoding:'base64',data:decoded.raw.toString('base64'),sha256:decoded.rawHash,byteLength:decoded.rawByteLength},provenance:proof,stock:{...base.stock,source:selected,provider:selected,observedAt:receivedAt}};
   if(clockInvalid)break;
  }
 }
 if(clockInvalid)return {...(lastObservedUnknown||base),clockInvalid:true};
 if(lastObservedUnknown)return lastObservedUnknown;
 // No received raw bytes means no successful observation clock to publish.
 return {...base,retrievedAt:null};
}
module.exports={fetchPublicStockHistory,requestPublicStockJson,parsePublicStockCloseEvidence,parseEastmoneyDailyReport,isPublicAshareSymbol:symbolOK};
