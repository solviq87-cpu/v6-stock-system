'use strict';
const {aShareCalendarDate,aShareCalendarAgeDays,assessDailyBarFinality,isAShareCalendarDate:validTradingDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const {completeOHLCV,barOwnersMatch}=require('./kline-bar-validation');
const {dailyMetadataError}=require('./historical-receipt-validation');
const {dailyKlineMetadataValid,dailyKlineResearchEvidenceValid}=require('../core/kline-source-continuity');
const providerCode=value=>({tencent:'tx',eastmoney:'em',tonghuashun:'ths'})[value]??value;
function validateLedgerMetadata(k){
 const {assertUnadjustedExecutionPriceBasis:check}=require('../core/historical-execution-price-basis');
 check(k);
 if(k.feed)check(k.feed);
 if(k.src&&k.provider!=null&&k.src!==providerCode(k.provider))throw Error('缓存K线存在不同来源');
}
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const safeClock=x=>Number.isSafeInteger(x)&&x>0&&x<=MAX_MARKET_INSTANT;
const flags=['isST','suspended','tradable'],limits=['upperLimit','lowerLimit','limitPct'];
const stateKeys=[...flags,...limits];
// Share the data-quality contract, not strategy behavior. The V2-only risk
// fields and legacy error strings are kept at their original entry points.
function adaptResearchCache(code,k,{cachedAt=0,now=Date.now()}={},detailed=false,expectedBasis='qfq'){
 if(!/^\d{6}$/.test(String(code))||!k||!Array.isArray(k.rows))return {stock:null,error:'缓存代码或结构无效'};
 const rows=k.rows.slice(-500);
 if(!barOwnersMatch({symbol:String(code),feed:k.feed},[k,...rows]))return {stock:null,error:'缓存证券身份或交易所冲突'};
 if(!dailyKlineMetadataValid(k,{expectedBasis,rows}))return {stock:null,error:'缓存K线周期或复权口径不一致'};
 if(rows.some(r=>!completeOHLCV(r)))return {stock:null,error:detailed?'缓存K线字段缺失':'缓存K线字段缺失或非数字'};
 if(detailed)for(const row of rows){
  if(flags.some(key=>row[key]!==undefined&&typeof row[key]!=='boolean')||
     limits.some(key=>row[key]!==undefined&&(!finite(row[key])||row[key]<=0))||
     row.lowerLimit>row.upperLimit||row.limitPct>100)return {stock:null,error:'逐日限价或交易状态无效'};
 }
 // Keep declarations at their original scope. A later row cannot rewrite
 // the evidence available to an earlier opening.
 const basis=r=>r.priceBasis??r.adjust??r.adjustment??r.priceAdjustment?.mode;
 const bars=rows.map(r=>({date:String(r.date||''),open:Number(r.open),high:Number(r.high),low:Number(r.low),close:Number(r.close),volume:Number(r.volume??r.vol),
  ...(basis(r)!=null?{priceBasis:basis(r)}:{}),
  ...(detailed?Object.fromEntries(stateKeys.filter(key=>r[key]!==undefined).map(key=>[key,r[key]])):{})}));
 if(bars.length<27||bars.some(b=>![b.open,b.high,b.low,b.close,b.volume].every(finite)||b.open<=0||b.close<=0||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)||b.high<b.low||b.low<=0||b.volume<0))return {stock:null,error:'缓存K线不足或OHLCV无效'};
 if(bars.some(b=>!validTradingDate(b.date)))return {stock:null,error:detailed?'K线不是有效交易日期':'K线日期格式无效或日历日期不存在'};
 for(let i=1;i<bars.length;i++)if(bars[i].date<=bars[i-1].date)return {stock:null,error:'缓存K线日期重复或倒序'};
 const observedAt=k.receivedAt??cachedAt;
 const clockError='缓存无可信采集时间或超过24小时，拒绝研究扫描';
 if(!safeClock(now)||!safeClock(observedAt))return {stock:null,error:clockError};
 const metadataError=dailyMetadataError(k,rows,{code:String(code),cutoff:observedAt,execution:expectedBasis==='unadjusted'});
 if(metadataError)return {stock:null,error:metadataError};
 const last=bars.at(-1),age=now-observedAt;
 if(age<0||age>86400000)return {stock:null,error:clockError};
 if(last.date>aShareCalendarDate(now))return {stock:null,error:'K线日期位于未来'};
 const finality=assessDailyBarFinality(last.date,{observedAt,now});
 if(!finality.usable)return {stock:null,error:finality.reason};
 if(!dailyKlineResearchEvidenceValid(k,{rows,observedAt,now}))
  return {stock:null,error:'原始K线明确未完成、观察时点异常或与缓存采集时间冲突'};
 return {stock:{...(basis(k)!=null?{priceBasis:basis(k)}:{}),symbol:String(code),name:String(k.name||'').slice(0,50),market:/^(30)/.test(code)?'chinext':/^(68)/.test(code)?'star':/^(8|4|920)/.test(code)?'bse':'main',bars,
  feed:{source:'imported',timestamp:observedAt},dataAudit:{origin:'existing-server-memory-cache',lastBarDate:last.date,cachedAt,observedAt,cacheAgeMs:age,verifiedLive:false,barAgeDays:aShareCalendarAgeDays(last.date,now),dailyBarFinality:finality.status,dailyBarProviderConfirmed:false}},error:null};
}
function adaptCachedKline(code,k,options){return adaptResearchCache(code,k,options,false);}
function adaptResearchV2CachedKline(code,k,options){return adaptResearchCache(code,k,options,true);}
// Interactive memory research accepts an explicitly raw series as well as the
// chart cache. Keep the older refresh and V2 contracts qfq-only.
function adaptMemoryResearch(code,k,{cachedAt=0,now=Date.now(),ledger=false}={}){
 const reject=error=>({stock:null,error});
 const rows=Array.isArray(k?.rows)?k.rows.slice(-500):[];
 const basis=dailyKlineMetadataValid(k,{expectedBasis:'qfq',rows})?'qfq':'unadjusted';
 const receivedAt=k?.receivedAt??k?.observedAt;
 // Reloading a chart refreshes its memory TTL, not the supplier observation.
 if(!safeClock(receivedAt))return reject('缺少原始日线采集时间，不能用缓存写入时间替代');
 const result=adaptResearchCache(code,k,{cachedAt:receivedAt,now},true,basis);
 if(!result.stock)return result;
 const {stock}=result;
 stock.dataAudit.cachedAt=cachedAt;
 const provider=k.src;
 if([k,...rows].some(row=>row.src!=null&&row.src!==provider||
   row.provider!=null&&provider!=null&&providerCode(row.provider)!==provider))return reject('缓存K线存在不同来源，无法按单个供应商核验');
 if(['em','tx','ths','sina'].includes(provider))stock.dataAudit.provider=provider;
 if(k.originalArchive===true){
  if(ledger||basis!=='unadjusted'||k.volumeUnit!=='shares'||!/^[a-f0-9]{64}$/.test(k.observationHash))
   return reject('自动研究原档仅供形态扫描，不作逐日成交依据');
  stock.dataAudit.observationHash=k.observationHash;
 }
 // The chart stores lots rounded for display. Preserve the source row and
 // use the original shares for research, in the strategy's existing lot scale.
 const {dailyMeasureFields}=require('../core/quote-observation-view');
 const hasUnits=k.volumeUnit!=null||rows.some(r=>r.volumeUnit!=null||r.reportedVolumeShares!=null||r.volumeShares!=null);
 const clocks=['knownAt','priceKnownAt','amountKnownAt','firstKnownAt','firstObservedAt','availableAt','retrievedAt','recordedAt','observedAt','receivedAt'];
 const evidence=[...clocks,'limitUpPrice','limitDownPrice','limitReferencePrice','statusKnownAt','limitKnownAt','corporateActionKnownAt','corporateAction',
  'noLimit','noPriceLimit','ipoNoLimit','factors','factorsPublishedAt','securityType','provider','source','priceAdjustment','adjust','adjustment'];
 for(let i=0;i<rows.length;i++){
  const row=rows[i],bar=stock.bars[i];
  if(k.volumeUnitConflict===true||row.volumeUnitConflict===true||row.volumeStatus==='conflict'||k.volumeStatus==='conflict')return reject('缓存日线成交量冲突');
  if(hasUnits){
   const m=dailyMeasureFields({...row,volume:bar.volume},k);
   if(m.volumeStatus!=='reported'||!Number.isSafeInteger(m.volumeShares)||
      row.volumeShares!=null&&row.volumeShares!==m.volumeShares)
    return reject('缓存日线成交量单位或原始股数冲突');
   bar.volumeUnit='lots';bar.sharesPerLot=100;
   bar.volumeShares=m.volumeShares;
   bar.volume=m.volumeShares/100;
   // Research receipts only. Never feed a reconstructed turnover into the strategy.
   if(i===rows.length-1&&row.amount!=null){
    stock.dataAudit.lastAmountStatus=m.amountStatus;
    stock.dataAudit.lastAmountMethod=typeof m.amountMethod==='string'?m.amountMethod:null;
    stock.dataAudit.lastAmountYuan=m.amountYuan;
   }
  }
  if(row.suspended&&(bar.volume!==0||row.tradable))return reject('停牌状态与成交或可交易状态矛盾');
  if(['priceKnownAt','amountKnownAt','statusKnownAt','limitKnownAt','corporateActionKnownAt'].some(key=>
     row[key]!==undefined&&(!safeClock(row[key])||row[key]>stock.feed.timestamp)))
   return reject('缓存日线、状态或限价可知时间无效');
  for(const key of evidence)if(Object.hasOwn(row,key))bar[key]=row[key];
 }
 if(!ledger){
  const last=stock.bars.at(-1);
  for(const key of flags){
   if(k[key]!==undefined&&(typeof k[key]!=='boolean'||last[key]!==undefined&&last[key]!==k[key]))
    return reject('缓存证券状态与最新日线冲突');
   if((last[key]??k[key])!==undefined)stock[key]=last[key]??k[key];
  }
  return result;
 }
 if(!stock.dataAudit.provider)return reject('内存账本缺少原始来源或采集时间');
 // Do not use the cache write time or a current security flag to fill in
 // missing per-session declarations. Preserve original adjustment aliases.
 for(const key of ['provider','source','priceAdjustment','adjust','adjustment','securityType'])
  if(Object.hasOwn(k,key))stock[key]=k[key];
 try{validateLedgerMetadata(k);}catch(e){return reject(e.message);}
 const {validateLedgerUpload}=require('./research-upload-validator');
 const error=validateLedgerUpload({stocks:[stock],strictLedgerEvidence:true,strictHistoricalStatus:true},{now});
 if(error)return reject(error);
 // The ledger reports the basis of consumed bars. A validated whole-series
 // declaration applies to each bar, never infer it from the latest row alone.
 if(stock.priceBasis==='unadjusted')for(const bar of stock.bars)bar.priceBasis??=stock.priceBasis;
 return result;
}
module.exports={validateLedgerMetadata,adaptMemoryResearch,adaptCachedKline,validTradingDate,adaptResearchV2CachedKline};
