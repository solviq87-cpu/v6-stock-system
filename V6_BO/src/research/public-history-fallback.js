'use strict';
const {createHash}=require('node:crypto');
const {fetchPublicStockHistory,isPublicAshareSymbol}=require('../core/public-stock-history');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {barOwnersMatch}=require('../strategy/kline-bar-validation');
const {researchInstant}=require('../core/observed-market-timing');
const {requestResearchBytes}=require('../core/research-curl-bytes');

// Keep the narrower Shanghai/Shenzhen scope at both the wire and archive boundaries.
const sinaSymbol=s=>isPublicAshareSymbol(s)&&/^(?:60|68|00|30)/.test(s);
const clockOK=t=>Number.isSafeInteger(t)&&researchInstant(t)!==null;
// Bind explicit declarations before projecting a daily price or cash flow.
// Older responses can omit metadata, but cannot override the contacted feed.
function historyRowsMatch(code,provider,rows){
 return barOwnersMatch({code,feed:{source:provider}},rows)&&rows.every(row=>
  !marketEvidenceAdverse(row,{historical:true})&&
  ['provider','source'].every(k=>row[k]==null||row[k]===provider)&&
  ['priceBasis','adjustment','adjust','priceAdjustment'].every(k=>!Object.hasOwn(row,k)||row[k]==='unadjusted'));
}
function blockedHistory(original,symbol){
 if(!original)return false;
 return original.clockInvalid===true||original.stock?.symbol!=null&&original.stock.symbol!==symbol||
  [original,original.stock,original.provenance].some(x=>marketEvidenceAdverse(x,{historical:true}))||
  !original.stock?.bars?.length&&original.errors!=null&&(!Array.isArray(original.errors)||original.errors.some(e=>
   /conflict|identity|adverse|invalid-(?:bar|clock|volume)|unordered|duplicate/i.test(e?.code||'')));
}
// Preserve the receipts and the reason. An incomplete history must also veto the
// optional credentialed fallback in the existing close-flags consumer.
const incomplete=original=>({...original,complete:false});
const invalidClock=original=>({...incomplete(original),clockInvalid:true});

async function fetchResearchHistory(input,{primary=fetchPublicStockHistory,request=requestResearchBytes,clock=Date.now}={}){
 const original=await primary(input).catch(e=>({status:'unavailable',stock:null,
  ...(typeof e?.code==='string'?{errors:[{code:e.code}]}:{})}));
 if(original.stock?.bars?.length||!['auto',undefined].includes(input.provider))return original;
 return fetchSinaHistory(input,{request,clock,original});
}
async function fetchSinaHistory(input,{request=requestResearchBytes,clock=Date.now,original={status:'unavailable',stock:null}}={}){
 const {symbol,historyDays=120}=input;
 if(!sinaSymbol(symbol)||!Number.isSafeInteger(historyDays)||historyDays<1||historyDays>500)return original;
 if(blockedHistory(original,symbol))return incomplete(original);
 const url=sinaUrl(symbol,historyDays);
 try{
  const start=clock();
  if(!clockOK(start)||[original.startedAt,original.retrievedAt].some(t=>t!=null&&(!clockOK(t)||t>start)))
   return invalidClock(original);
  const {raw,status}=await request(url,{timeoutMs:8000,maxBytes:512*1024});
  if(status!=null&&status!==200)return original;
  const at=clock();
  if(!clockOK(at)||at<start)return invalidClock(original);
  return parseSina(symbol,historyDays,raw,at,original);
 }catch{return original;}
}
function sinaUrl(symbol,historyDays){
 const sid=(symbol.startsWith('6')?'sh':'sz')+symbol;
 return 'https://quotes.sina.cn/cn/api/openapi.php/CN_MarketDataService.getKLineData?'+new URLSearchParams({symbol:sid,scale:'240',ma:'no',datalen:String(historyDays)});
}
function parseSina(symbol,historyDays,raw,at,original){
 const url=sinaUrl(symbol,historyDays);
 try{
  const packet=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)),data=packet.result;
  const invalid=v=>['symbol','code'].some(k=>v?.[k]!=null&&v[k]!==symbol&&v[k]!==((symbol.startsWith('6')?'sh':'sz')+symbol));
  // status.code is a response code, not a security identifier.
  const {code:responseCode,...status}=data?.status??{};
  const envelope=data==null?[packet]:[packet,data,status];
  if(!historyRowsMatch(symbol,'sina',envelope)||envelope.some(invalid))return original&&incomplete(original);
  if(responseCode!==0||!Array.isArray(data.data)||data.data.length>historyDays)return original;
  if(!historyRowsMatch(symbol,'sina',data.data)||data.data.some(invalid))return original&&incomplete(original);
  const bars=[];let prior='';
  const number=v=>typeof v==='number'?v:typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v)?Number(v):NaN;
  for(const r of data.data){
   if(!/^\d{4}-\d\d-\d\d$/.test(r.day)||r.day<=prior||new Date(r.day).toISOString().slice(0,10)!==r.day)return original;
   prior=r.day;if(Date.parse(r.day+'T15:10:00+08:00')>at)continue;
   const [open,high,low,close,volume]=['open','high','low','close','volume'].map(k=>number(r[k]));
   if(![open,high,low,close].every(v=>Number.isFinite(v)&&v>0)||high<Math.max(open,close,low)||low>Math.min(open,close)||!Number.isSafeInteger(volume)||volume<0)return original;
   bars.push({date:r.day,open,high,low,close,volume,knownAt:at});
  }
  if(!bars.length)return original;
  const rawHash=createHash('sha256').update(raw).digest('hex');
  const proof={source:'sina',provider:'sina',requestUrl:url,retrievedAt:at,firstObservedAt:at,sourceTimestamp:null,rawByteLength:raw.length,rawHash,hashBasis:'raw-response-bytes'};
  return {...original,status:'observed-unverified',source:'sina',provider:'sina',priceBasis:'unadjusted',retrievedAt:at,
   researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false,
   stock:{symbol,source:'sina',provider:'sina',priceBasis:'unadjusted',observedAt:at,bars},
   rawHash,provenance:proof,units:{price:'CNY',volume:'shares',sourceVolume:'shares',volumeMultiplier:1,amount:null},
   rawEvidence:{encoding:'base64',data:raw.toString('base64'),sha256:rawHash,byteLength:raw.length}};
 }catch{return original;}
}
function archivedSinaRows(symbol,evidence,raw){
 const days=Number(new URL(evidence.requestUrl).searchParams.get('datalen'));
 if(!sinaSymbol(symbol)||!clockOK(evidence.retrievedAt)||!Number.isSafeInteger(days)||days<1||days>500||
    raw.length>512*1024||sinaUrl(symbol,days)!==evidence.requestUrl)throw Error('原始请求与证券不符');
 const parsed=parseSina(symbol,days,raw,evidence.retrievedAt,null);
 if(!parsed||parsed.rawHash!==evidence.rawHash)throw Error('原始日线不一致');
 return new Map(parsed.stock.bars.map(row=>[row.date,{...row,amount:null}]));
}
module.exports={fetchResearchHistory,fetchSinaHistory,archivedSinaRows,sinaSymbol,blockedHistory,historyRowsMatch};
