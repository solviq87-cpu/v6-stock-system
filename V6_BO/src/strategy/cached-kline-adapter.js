'use strict';
const {aShareCalendarDate,aShareCalendarAgeDays,assessDailyBarFinality,isAShareCalendarDate:validTradingDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const {completeOHLCV,barOwnersMatch}=require('./kline-bar-validation');
const {dailyKlineMetadataValid,dailyKlineResearchEvidenceValid}=require('../core/kline-source-continuity');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const safeClock=x=>Number.isSafeInteger(x)&&x>0&&x<=MAX_MARKET_INSTANT;
const flags=['isST','suspended','tradable'],limits=['upperLimit','lowerLimit','limitPct'];
const stateKeys=[...flags,...limits];
// Share the data-quality contract, not strategy behavior. The V2-only risk
// fields and legacy error strings are kept at their original entry points.
function adaptResearchCache(code,k,{cachedAt=0,now=Date.now()}={},detailed=false){
 if(!/^\d{6}$/.test(String(code))||!k||!Array.isArray(k.rows))return {stock:null,error:'缓存代码或结构无效'};
 const rows=k.rows.slice(-500);
 if(!barOwnersMatch({symbol:String(code),feed:k.feed},[k,...rows]))return {stock:null,error:'缓存证券身份或交易所冲突'};
 if(!dailyKlineMetadataValid(k,{expectedBasis:'qfq',rows}))return {stock:null,error:'缓存K线周期或复权口径不一致'};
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
module.exports={adaptCachedKline,validTradingDate,adaptResearchV2CachedKline};
