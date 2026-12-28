'use strict';
/** Keep partial/missing OHLCV out of research. Number(null), Number(' ') and
 * Number(false) are zero, which would otherwise manufacture valid volume. */
const numericInput = value =>
 (typeof value === 'number' && Number.isFinite(value)) ||
 (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)));
const completeOHLCV = row => !!row && typeof row === 'object' && !Array.isArray(row) &&
 ['open','high','low','close'].every(key=>numericInput(row[key])) &&
 numericInput(row.volume ?? row.vol) &&
 (row.volume==null||row.vol==null||numericInput(row.volume)&&numericInput(row.vol)&&Number(row.volume)===Number(row.vol));
const aliases=Object.freeze({BJ:'BSE',BSE:'BSE',SH:'SSE',SSE:'SSE',SZ:'SZSE',SZSE:'SZSE'});
function aShareIdentity(symbol){
 if(symbol===undefined||symbol===null||symbol==='')return null;
 if(typeof symbol!=='string')throw Error('股票代码无效');
 const s=symbol.trim().toUpperCase();
 const infer=code=>/^(4|8|92)/.test(code)?'BSE':/^[569]/.test(code)?'SSE':/^[023]/.test(code)?'SZSE':null;
 const prefix=/^(BJ|BSE|SH|SSE|SZ|SZSE)[.:-]?(\d{6})$/.exec(s),
  suffix=/^(\d{6})[.:-](BJ|BSE|SH|SSE|SZ|SZSE)$/.exec(s);
 if(prefix||suffix){
  const code=prefix?prefix[2]:suffix[1],declared=aliases[prefix?prefix[1]:suffix[2]],actual=infer(code);
  if(actual&&actual!==declared)throw Error('股票代码与声明交易所冲突');
  return {code,exchange:declared};
 }
 if(/^\d{6}$/.test(s)&&infer(s))return {code:s,exchange:infer(s)};
 throw Error('股票所属交易所未知');
}
// A main-board designation alone does not identify an exchange. Numeric market
// codes are vendor-specific; Eastmoney has one shared id for SZSE and BSE.
function marketMatches(value,exchange,{boardAllowed,provider}){
 const key=typeof value==='string'?value.trim().toUpperCase():value;
 if(boardAllowed){
  if(key==='CN')return true;
  if(key==='MAIN')return exchange==='SSE'||exchange==='SZSE';
  if(key==='STAR')return exchange==='SSE';
  if(key==='CHINEXT')return exchange==='SZSE';
  if(provider==='eastmoney'){
   if(key===1||key==='1')return exchange==='SSE';
   if(key===0||key==='0')return exchange==='SZSE'||exchange==='BSE';
  }
 }
 return typeof key==='string'&&Object.hasOwn(aliases,key)&&aliases[key]===exchange;
}
const declared=row=>row&&(row.symbol!=null||row.code!=null||row.market!=null||row.exchange!=null);
function barOwnersMatch(stock,bars){
 if(!stock||typeof stock!=='object'||Array.isArray(stock)||!Array.isArray(bars))return false;
 // A missing slot or malformed row is not an untagged legacy bar.
 for(let i=0;i<bars.length;i++)if(!Object.hasOwn(bars,i)||!bars[i]||typeof bars[i]!=='object'||Array.isArray(bars[i]))return false;
 const tagged=bars.some(declared);
 if(!tagged&&!declared(stock.feed)&&!declared(stock))return true;
 try{
  const owner=aShareIdentity(stock.code??stock.symbol);
  if(!owner)return false;
  const matches=row=>{
   if(!declared(row))return true;
   for(const field of ['code','symbol']){
    if(row[field]==null)continue;
    const id=aShareIdentity(row[field]);
    if(!id||id.code!==owner.code||id.exchange!==owner.exchange)return false;
   }
   return (row.exchange==null||marketMatches(row.exchange,owner.exchange,{boardAllowed:false}))&&
    (row.market==null||marketMatches(row.market,owner.exchange,{boardAllowed:true,provider:stock.feed?.source}));
  };
  return matches(stock)&&matches(stock.feed)&&(!tagged||bars.every(matches));
 }catch{return false;}
}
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
function assertHistoricalReceipts(stocks,stop){
 const {historicalSeriesOK}=require('../core/historical-market-receipt');
 const cutoff=Date.now();
 for(const stock of stocks){
  if(!historicalSeriesOK(stock,stop,cutoff))throw Error('历史K线原始凭据已失效或首次可知时间冲突');
  const reason=dailyMetadataError(stock,stock.bars.slice(0,stop+1),{cutoff:stock.feed?.timestamp??cutoff,execution:true});
  if(reason)throw Error(reason);
 }
}
module.exports = {completeOHLCV,aShareIdentity,barOwnersMatch,dailyMetadataError,assertHistoricalReceipts};
