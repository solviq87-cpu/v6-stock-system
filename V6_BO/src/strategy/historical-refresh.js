'use strict';
// Bounded historical data refresh; upstream timeouts are cooperative unless the provider supports AbortSignal.
const CODE=/^\d{6}$/;
const {aShareCalendarDate,assessDailyBarFinality}=require('../core/a-share-calendar');
const {dailySecurityIdentity,dailyKlineResearchEvidenceValid,dailyProviderRowsValid}=require('../core/kline-source-continuity');
const HISTORY_SESSIONS=120;
const MAX_MISSING_DAYS=5;
const OVERLAP_DAYS=5;
const DAY_MS=86400000;
const OVERLAP_FIELDS=['open','high','low','close','volume','reportedVolumeShares','amount'];
const RECEIPT_FIELDS=['observedAt','knownAt','firstKnownAt','recordedAt','retrievedAt','availableAt'];

function closedHistoryDates(now,isOpen){
 const today=aShareCalendarDate(now);
 let at=Date.parse(today);
 if(!assessDailyBarFinality(today,{observedAt:now,now}).usable)at-=DAY_MS;
 const dates=[];
 for(let i=0;i<366&&dates.length<HISTORY_SESSIONS;i++,at-=DAY_MS){
  const day=new Date(at).toISOString().slice(0,10), open=isOpen(day);
  if(open!==true&&open!==false)return null;
  if(open)dates.push(day);
 }
 return dates.length===HISTORY_SESSIONS?dates.reverse():null;
}

function hasUsableDailySource(k,code){
 return Array.isArray(k?.rows)&&Number.isSafeInteger(k.receivedAt)&&['em','tx','ths'].includes(k.src)&&
  dailySecurityIdentity(k,code)==='matched'&&(k.stockCode==null||k.stockCode===code)&&
  !k.dayRowRebuilt&&!k.dayRowAdjMismatch&&!k.dayRowUnverified;
}

function hasShortWindowContract(k){
 if(!['em','tx'].includes(k.src)||k.frequency!=='1d'||k.adjust!=='qfq'||k.volumeUnit!=='lots'||
    k.sharesPerLot!==100||k.amountUnit!=='CNY'||k.amountMethod!==(k.src==='em'?'reported':'close-times-volume-estimate'))return false;
 const version=k.adjustmentVersion;
 if(version!=null&&(typeof version!=='string'||!version.trim()||version.length>128))return false;
 const fields=['src','volumeUnit','sharesPerLot','amountUnit','amountMethod','adjustmentVersion'];
 const provider=k.src==='em'?'eastmoney':'tencent';
 return [k,...k.rows].every(row=>fields.every(key=>row[key]==null||row[key]===k[key])&&
  [row.provider,row.source].every(value=>value==null||value===provider||value===k.src));
}

// An extension of one receipt may prepend sessions. Preserve all evidence
// on the shared suffix, including first observations and trading flags.
function sameReceiptWindow(a,b){
 const size=Math.min(a.rows.length,b.rows.length);
 const fields=['src','volumeUnit','sharesPerLot','amountUnit','amountMethod','adjustmentVersion',
  'isST','suspended','tradable','provider','source',...RECEIPT_FIELDS];
 return fields.every(key=>a[key]===b[key])&&
  require('node:util').isDeepStrictEqual(a.rows.slice(-size),b.rows.slice(-size));
}

function inspectCachedHistory(code,snapshots,dates,adapt,now){
 let prefix=null,hit=null;
 for(const k of snapshots){
  if(!hasUsableDailySource(k,code)||k.receivedAt>now)continue;
  const covered=dates.indexOf(k.rows.at(-1)?.date)+1;
  if(covered<dates.length-MAX_MISSING_DAYS||k.rows.length<covered)continue;
  const window=k.rows.slice(-covered);
  if(!window.every((row,i)=>row?.date===dates[i]&&!row.rebuilt))continue;
  if(covered===dates.length){
   const {stock}=adapt(code,k,{cachedAt:k.receivedAt,now});
   if(stock?.priceBasis!=='qfq')continue;
   const prior=hit?.kline;
   if(prior){
    if(k.receivedAt<prior.receivedAt)continue;
    if(k.receivedAt===prior.receivedAt){
     if(!sameReceiptWindow(k,prior))return {conflict:true};
     if(k.rows.length<=prior.rows.length)continue;
    }
   }
   hit={code,ok:true,cacheHit:true,startedAt:null,receivedAt:k.receivedAt,kline:k,stock,attempts:[]};
   continue;
  }
  if(!hasShortWindowContract(k)||k.dayRowDropped||k.rows.length+dates.length-covered>500)continue;
  // The prefix stays historical. Validate it at its original receipt and
  // preserve that receipt on its rows when adding newer evidence.
  if(!adapt(code,k,{cachedAt:k.receivedAt,now:k.receivedAt}).stock)continue;
  if(prefix&&covered===prefix.covered&&k.receivedAt===prefix.k.receivedAt&&
     !sameReceiptWindow(k,prefix.k))return {conflict:true};
  if(!prefix||covered>prefix.covered||covered===prefix.covered&&
     (k.receivedAt>prefix.k.receivedAt||k.receivedAt===prefix.k.receivedAt&&k.rows.length>prefix.k.rows.length))
   prefix={k,covered};
 }
 return {prefix,hit};
}

function mergeRecentHistory(code,{k:prior,covered},recent,dates,adapt,now){
 if(!hasUsableDailySource(recent,code)||!hasShortWindowContract(recent)||recent.src!==prior.src||
    recent.dayRowDropped||recent.receivedAt<=prior.receivedAt||recent.receivedAt>now)return null;
 if((prior.adjustmentVersion??null)!==(recent.adjustmentVersion??null))return null;
 const expected=dates.slice(covered-OVERLAP_DAYS);
 if(recent.rows.length!==expected.length||!recent.rows.every((row,i)=>row?.date===expected[i]&&!row.rebuilt)||
    !dailyProviderRowsValid(recent.rows,now)||
    !dailyKlineResearchEvidenceValid(recent,{observedAt:recent.receivedAt,now}))return null;
 const overlaps=prior.rows.slice(-OVERLAP_DAYS);
 if(!overlaps.every((row,i)=>OVERLAP_FIELDS.every(key=>row[key]===recent.rows[i][key])))return null;

 const receipt={receivedAt:prior.receivedAt};
 for(const key of RECEIPT_FIELDS)if(prior[key]!=null)receipt[key]=prior[key];
 const rows=prior.rows.map(row=>({...receipt,...row,receivedAt:row.receivedAt??receipt.receivedAt}));
 rows.push(...recent.rows.slice(OVERLAP_DAYS));
 const k={...recent,rows,coverage:{requested:HISTORY_SESSIONS,observed:rows.length,last:dates.at(-1),
  calendarKnown:rows.length===HISTORY_SESSIONS,complete:rows.length===HISTORY_SESSIONS}};
 const item=adapt(code,k,{cachedAt:recent.receivedAt,now});
 return item?.stock?.priceBasis==='qfq'?{k,item}:null;
}
function validate(codes, concurrency, timeoutMs){
 if(!Array.isArray(codes)||codes.length<1||codes.length>20||codes.some(x=>typeof x!=='string'||!CODE.test(x)))throw Error('仅允许1至20个六位股票代码字符串');
 if(!Number.isInteger(concurrency)||concurrency<1||concurrency>5)throw Error('并发数必须为1至5');
 if(!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000)throw Error('超时时间必须为100至60000毫秒');
}
async function boundedFetch(fetchKline,code,timeoutMs,days=HISTORY_SESSIONS){
 const controller=new AbortController();let timer;
 try{
  return await Promise.race([
   Promise.resolve().then(()=>fetchKline(code,days,{signal:controller.signal})),
   new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('行情请求超时'));},timeoutMs);})
  ]);
 }finally{clearTimeout(timer);}
}
async function refreshHistorical({codes,fetchKline,adapt,readCached,isOpen,now=Date.now(),concurrency=3,timeoutMs=12000,retries=0,authorizedFallbacks=[]}){
 validate(codes,concurrency,timeoutMs);
 if(!Number.isInteger(retries)||retries<0||retries>2)throw Error('重试次数必须为0至2');
 if(typeof fetchKline!=='function'||typeof adapt!=='function')throw Error('行情适配器不可用');
 if(!Array.isArray(authorizedFallbacks)||authorizedFallbacks.length>2||
  authorizedFallbacks.some(p=>!p||p.authorized!==true||typeof p.name!=='string'||!p.name.trim()||typeof p.fetchKline!=='function'))throw Error('回退源须由调用方明确授权');
 const providers=[{name:'primary',fetchKline},...authorizedFallbacks];
 const dates=typeof readCached==='function'&&typeof isOpen==='function'?closedHistoryDates(now,isOpen):null;
 const unique=[...new Set(codes)],out=new Array(unique.length);let cursor=0;
 const workers=Array.from({length:Math.min(concurrency,unique.length)},async()=>{
  while(cursor<unique.length){
   const idx=cursor++,code=unique[idx];
   const attempts=[];
   try{
    const cached=dates?inspectCachedHistory(code,readCached(code),dates,adapt,now):{};
    if(cached.conflict){
     out[idx]={code,ok:false,cacheConflict:true,error:'同一接收时点的历史缓存不一致',attempts};
     continue;
    }
    if(cached.hit){out[idx]=cached.hit;continue;}
    let lastError;
    if(cached.prefix){
     const started=Date.now();
     try{
      const count=dates.length-cached.prefix.covered+OVERLAP_DAYS;
      const recent=await boundedFetch(fetchKline,code,timeoutMs,count);
      const observedAt=Date.now();
      const merged=mergeRecentHistory(code,cached.prefix,recent,dates,adapt,observedAt);
      if(!merged)throw Error('近期回执的来源、日期或前复权重叠无法核对');
      attempts.push({provider:'primary',incremental:true,ok:true,durationMs:Date.now()-started});
      out[idx]={code,ok:true,incremental:true,startedAt:started,receivedAt:observedAt,kline:merged.k,
       stock:merged.item.stock,provider:'primary',attempts};
      continue;
     }catch(error){
      attempts.push({provider:'primary',incremental:true,ok:false,error:String(error?.message||error).slice(0,120)});
      // A denied or still-pending short read is not evidence that a larger
      // transfer is appropriate. In particular a provider can ignore abort.
      if(error?.code==='MARKET_RESTRICTED'||[403,429].includes(error?.status)||/超时|abort/i.test(String(error)))throw error;
     }
    }
    for(const provider of providers){
     for(let attempt=0;attempt<=retries;attempt++){
      try{
       const started=Date.now();
       const k=await boundedFetch(provider.fetchKline,code,timeoutMs);
       if(!k?.rows?.length)throw Error('供应商未返回K线');
       // Some quote gateways can return a cached payload for another symbol.
       // Reject an explicit mismatched identity before adapting or caching it.
       for(const identity of [k.code,k.symbol,k.stockCode]){
        if(identity!==undefined&&identity!==null&&String(identity).trim()!==code)
         throw Error('供应商K线股票代码与请求不一致');
       }
       // One observation instant per response; no timezone boundary between two Date.now calls.
       const observedAt=Date.now();
       const item=adapt(code,k,{cachedAt:observedAt,now:observedAt});
       if(!item?.stock)throw Error(item?.error||'历史数据校验失败');
       attempts.push({provider:provider.name,ok:true,durationMs:Date.now()-started});
       out[idx]={code,ok:true,startedAt:started,receivedAt:observedAt,kline:k,stock:item.stock,provider:provider.name,attempts};
       break;
      }catch(error){
       lastError=error;
       attempts.push({provider:provider.name,ok:false,error:String(error?.message||error).slice(0,120)});
       if(error?.code==='MARKET_RESTRICTED'||[403,429].includes(error?.status)||/超时|abort/i.test(String(error)))break;
      }
     }
     if(out[idx])break;
    }
    if(!out[idx])throw lastError;
   }catch(e){out[idx]={code,ok:false,error:String(e?.message||e).slice(0,180),attempts};}
  }
 });
 await Promise.all(workers);
 const cacheOnly=out.filter(x=>x.cacheHit||x.cacheConflict).length;
 return {requested:unique.length,success:out.filter(x=>x.ok).length,items:out,
  verifiedLive:false,source:cacheOnly===unique.length?'existing-history-cache':
   cacheOnly?'existing-cache-and-external-history-fetch-unverified':'external-history-fetch-unverified',
  startedAt:now,retrievedAt:Date.now(),
  warning:'联网历史K线可能延迟或复权不一致；未验证供应商真实性，不是交易所认证实时行情'};
}
// Only the closing print appended from realhead is raw. Earlier qfq rows
// cannot be checked against an unadjusted series on this basis.
function compareOriginalClose(k,record){
 const row=k?.rows?.at(-1),last=record?.rows?.at(-1),meta=record?.readMeta?.snapshot;
 if(k?.src!=='ths'||row?.sourceKind!=='ths-realhead-close'||k.sessionClose?.kind!==row.sourceKind||
    !record?.researchOnly||record.canTrade!==false||record.canNotify!==false||
    !meta?.originalArchive||meta.priceBasis!=='unadjusted'||meta.volumeUnit!=='shares'||
    !['eastmoney','sina'].includes(meta.provider)||meta.observationHash!==record.observationHash||
    !last?.complete||last.date!==row.date||last.provider!==meta.provider)return null;
 const volume=require('../core/volume-consistency').dailyVolume(k.code??k.symbol,row.date,
  {source:'ths',unit:'shares',value:row.reportedVolumeShares},
  {source:meta.provider,unit:'shares',value:last.volume},{sensitive:true});
 const matched=volume.accepted&&['open','high','low','close'].every(key=>row[key]===last[key]);
 return {matched,day:row.date,provider:meta.provider,receivedAt:meta.receivedAt,
  observationHash:meta.observationHash,shares:last.volume,reportedShares:row.reportedVolumeShares};
}
module.exports={refreshHistorical,boundedFetch,compareOriginalClose};
