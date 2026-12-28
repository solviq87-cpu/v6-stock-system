'use strict';
const {barOwnersMatch}=require('./kline-bar-validation');
const declared=part=>['symbol','code','exchange','market'].some(field=>part[field]!=null);
// Validate nested declarations before projecting the chart, upload or cache.
// Exchange aliases use the same resolver as the outer stock. A receipt may
// disqualify a row, but cannot supply missing dates or historical status.
const layers=['quality','feed','sourceReceipt','provenance'];
function dailyMetadataError(stock,rows,{code=stock.code??stock.symbol,cutoff,series=null,execution=false}={}){
 const {dailyKlineMetadataValid}=require('../core/kline-source-continuity');
 const {aShareCalendarDate,isAShareCalendarDate}=require('../core/a-share-calendar');
 const {assertUnadjustedExecutionPriceBasis}=require('../core/historical-execution-price-basis');
 const identity={symbol:code,feed:stock.feed};
 const layersOf=(row,out,depth=0)=>{
  if(depth>4)return false;
  for(const key of layers){
   const part=row[key];
   if(part==null)continue;
   if(typeof part!=='object'||Array.isArray(part))return false;
   out.push(part);
   if(!layersOf(part,out,depth+1))return false;
  }
  return true;
 };
 const batch=series?[series,stock]:[stock];
 function inspect(row,bar){
  const nested=[];
  if(!layersOf(row,nested))return '日线嵌套凭据结构无效';
  if(!nested.length)return null;
  if(nested.some(declared)&&!barOwnersMatch(identity,nested))return '日线原始凭据证券身份或交易所冲突';
  const metadata=bar?[...batch,row,...nested]:[...batch,...nested];
  if(!dailyKlineMetadataValid(metadata[0],{rows:metadata.slice(1)}))
   return '日线原始凭据周期或复权口径冲突，请核对未复权声明';
  const raw=execution||metadata.some(x=>x.priceBasis==='unadjusted'||x.adjust==='unadjusted'||
    x.adjustment==='unadjusted'||x.priceAdjustment?.mode==='unadjusted');
  for(const part of nested){
   if(raw){
    try{assertUnadjustedExecutionPriceBasis(part);}catch(error){return error.message;}
   }
   for(const field of ['tradeDate','tradeDay','sourceTradeDate','date']){
    if(!Object.hasOwn(part,field))continue;
    const d=part[field];
    if(!isAShareCalendarDate(d)||d>aShareCalendarDate(cutoff)||bar&&d!==row.date)
     return '日线凭据交易日无效或不一致';
   }
   for(const field of ['statusKnownAt','limitKnownAt','corporateActionKnownAt']){
    if(!Object.hasOwn(part,field))continue;
    const at=part[field];
    if(!Number.isSafeInteger(at)||at<=0||at>cutoff||
       row[field]!=null&&at!==row[field]||
       bar&&execution&&isAShareCalendarDate(row.date)&&at>Date.parse(row.date+'T09:30:00+08:00'))
     return '日线开盘状态、限价或公司行为可知时点冲突';
   }
   for(const field of ['isST','tradable','suspended']){
    if(Object.hasOwn(part,field)&&(typeof part[field]!=='boolean'||row[field]!==undefined&&part[field]!==row[field]))
     return '日线原始凭据与证券状态冲突';
   }
  }
  return null;
 }
 if(series){
  const old=inspect(series,false);
  if(old)return old;
 }
 const error=inspect(stock,false);
 if(error)return error;
 for(const row of rows){
  const error=inspect(row,true);
  if(error)return error;
 }
 return null;
}
// A failed series envelope or a conflicting identity/basis is fatal even for
// a windowed study. Individual missing observations can be quarantined by
// studies that check every input and label. A ledger always needs all marks.
class UnavailableHistoricalBar extends Error {}
function unavailableHistoricalBars(stocks,stop,cutoff=Date.now(),source){
 const {historicalSeriesOK,historicalReceiptOK}=require('../core/historical-market-receipt');
 const unavailable=new Set();
 for(const stock of stocks){
  if(!historicalSeriesOK(stock,-1,cutoff))throw Error('历史K线原始凭据已失效或首次可知时间冲突');
  const stamp=stock.feed?.timestamp,at=stamp??cutoff;
  const reason=dailyMetadataError(stock,stock.bars.slice(0,stop+1),{cutoff:at,execution:true});
  if(reason)throw Error(reason);
  // Older research inputs declared simulation on the experiment and each
  // candle, with no stock feed. Never override an explicit feed or an import.
  const legacySimulation=source==='simulated'&&!Object.hasOwn(stock,'feed')&&
    (!Object.hasOwn(stock,'source')||stock.source==='simulated');
  const options={bar:true,simulated:stock.feed?.source==='simulated',undatedFeed:stamp===undefined,legacySimulation};
  for(let i=0;i<=stop;i++){
   const bar=stock.bars[i];
   if(!historicalReceiptOK(bar,at,options))unavailable.add(bar);
  }
 }
 return unavailable;
}
function assertHistoricalReceipts(stocks,stop,source){
 if(unavailableHistoricalBars(stocks,stop,Date.now(),source).size)
  throw new UnavailableHistoricalBar('历史K线原始凭据已失效或首次可知时间冲突');
}
module.exports={dailyMetadataError,assertHistoricalReceipts,unavailableHistoricalBars,UnavailableHistoricalBar};
