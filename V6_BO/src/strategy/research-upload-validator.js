 'use strict';
const {assertUnadjustedExecutionPriceBasis}=require('../core/historical-execution-price-basis');
const {visibleCloseFactors,assertAligned,openingLimitError}=require('./historical-session');
const {barOwnersMatch}=require('./kline-bar-validation');
const {dailyMetadataError}=require('./historical-receipt-validation');
const {assessDailyBarFinality,aShareCalendarDate}=require('../core/a-share-calendar');
const {firstDailyObservation}=require('../core/kline-source-continuity');
const {historicalReceiptOK,historicalSeriesOK}=require('../core/historical-market-receipt');
const codeOk=c=>typeof c==='string'&&/^\d{6}$/.test(c);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function validDate(d){if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
 const t=Date.parse(d+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===d;}
function validateUpload(b,{maxStocks=100,maxBars=500,now=Date.now()}={}){
 // Invalid caller limits must never disable the stock/bar-count or time gates.
 if(!Number.isSafeInteger(maxStocks)||maxStocks<1||maxStocks>10000||
    !Number.isSafeInteger(maxBars)||maxBars<27||maxBars>100000||
    typeof now!=='number'||!Number.isFinite(now)||now<=0||!Number.isFinite(new Date(now).getTime()))
  return '研究上传校验参数无效';
 if(!b||!Array.isArray(b.stocks)||!b.stocks.length||b.stocks.length>maxStocks)return `股票池须包含1至${maxStocks}只股票`;
 const seen=new Set();
 for(const s of b.stocks){
  if(!s||!Array.isArray(s.bars)||s.bars.length<27||s.bars.length>maxBars)return `每只股票须有27至${maxBars}根K线`;
  const code=s.symbol||s.code;
  if(!codeOk(code)||seen.has(code))return '股票代码须为唯一六位数字';seen.add(code);
  if(!barOwnersMatch(s,s.bars))return "K线证券身份或交易所冲突";
  if(!s.feed||!['imported','simulated'].includes(s.feed.source))return '上传数据只能声明imported或simulated';
  if(!finite(s.feed.timestamp)||s.feed.timestamp<=0||!Number.isFinite(new Date(s.feed.timestamp).getTime())||s.feed.timestamp>now+300000)return '行情时间戳非法或来自未来';
  let prevDate=null,dated=null;
  for(const x of s.bars){
   if(!x||![x.open,x.high,x.low,x.close,x.volume].every(finite)||x.low<=0||x.open<=0||x.close<=0||x.high<=0||x.volume<0||
     x.low>Math.min(x.open,x.close)||x.high<Math.max(x.open,x.close)||x.high<x.low)return '上传数据包含无效OHLCV';
   if(firstDailyObservation(x,s.feed.timestamp)==='invalid')return '逐日首次观测时间与日线收盘或原始接收时间冲突';
   const hasDate=x.date!==undefined&&x.date!==null;
   if(dated!==null&&dated!==hasDate)return 'K线日期字段必须全有或全无';dated=hasDate;
   if(hasDate){if(!validDate(x.date)||prevDate!==null&&x.date<=prevDate)return '历史K线日期无效、重复或倒序';prevDate=x.date;}
  }
  if(!historicalReceiptOK(b,Math.min(s.feed.timestamp,now),{simulated:s.feed.source==='simulated'})||
     !historicalSeriesOK(s,s.bars.length-1,now,{upload:true}))return '历史K线原始凭据已失效或首次可知时间冲突';
  const metadataError=dailyMetadataError(s,s.bars,{series:b,cutoff:Math.min(s.feed.timestamp,now)});
  if(metadataError)return metadataError;
  // HTTP uploads do not pass through either cache adapter. Gate their dated
  // last bar too, so a provisional intraday bar cannot reach scan/backtest.
  // Undated historical fixtures remain supported, but are not authenticated.
  if(dated){
   // An observation cannot contain a completed bar from a later China-market
   // calendar day. This also applies to historical imports and simulated feeds.
   if(s.bars.at(-1).date>aShareCalendarDate(s.feed.timestamp))
    return '历史K线日期晚于行情采集时间，存在未来数据风险';
   const gate=assessDailyBarFinality(s.bars.at(-1).date,{observedAt:s.feed.timestamp,now});
   if(!gate.usable)return gate.reason || '当日K线未满足收盘时间门禁';
  }
 }
 return null;
}
// The strict ledger consumes daily evidence. The generic scanner and legacy
// research endpoints retain their previous upload contract. A valid receipt
// is still a caller's declaration, never provider certification.
const declaresRaw=row=>row.priceBasis==='unadjusted'||row.adjust==='unadjusted'||
 row.adjustment==='unadjusted'||row.priceAdjustment?.mode==='unadjusted';
function validateLedgerUpload(b,options={}){
 const now=options.now===undefined?Date.now():options.now;
 const error=validateUpload(b,{...options,now});
 if(error)return error;
 if(b.strictHistoricalStatus!==true)return '严格账本必须启用逐日证券状态校验';
 try{
  assertUnadjustedExecutionPriceBasis(b);
  assertAligned(b.stocks,b.stocks[0].bars.length-1,b.tradingDates??null);
 }catch(e){return e.message;}
 for(const stock of b.stocks){
  const code=stock.symbol||stock.code;
  if(stock.bars.length!==b.stocks[0].bars.length)return '历史交易日未对齐，请核对各证券数据范围';
  const feed=stock.feed.timestamp;
  if(!Number.isSafeInteger(feed)||feed>now)return code+' 行情采集时间无效或来自未来';
  const raw=declaresRaw(b)||declaresRaw(stock);
  const error=dailyMetadataError(stock,stock.bars,{series:b,cutoff:feed,execution:true});
  if(error)return error;
  // A feed may contradict a raw declaration but cannot certify the prices
  // on its own. Check it independently from the ledger's consumed records.
  try{assertUnadjustedExecutionPriceBasis(stock.feed);}catch(e){return e.message;}
  for(const bar of stock.bars){
   const label=code+' '+(bar.date||'日期缺失')+' ';
   if(!raw&&!declaresRaw(bar))return label+'缺少未复权价格声明';
   if(!validDate(bar.date)||!['isST','suspended','tradable'].every(k=>typeof bar[k]==='boolean')||
       (bar.suspended&&(bar.tradable||bar.volume>0)))return label+'逐日ST、停牌及可交易状态缺失或冲突';
   const open=Date.parse(bar.date+'T09:30:00+08:00');
   const byOpen=t=>Number.isSafeInteger(t)&&t>0&&t<=open&&t<=feed;
   if(!byOpen(bar.statusKnownAt))return label+'缺少开盘时已知的逐日证券状态时点';
   if((bar.corporateAction!=null||bar.corporateActionKnownAt!==undefined)&&!byOpen(bar.corporateActionKnownAt))
    return label+'公司行为在开盘时不可知';
   if(['upperLimit','lowerLimit','limitUpPrice','limitDownPrice','limitReferencePrice','limitPct','noPriceLimit','noLimit','limitKnownAt'].some(k=>bar[k]!==undefined)&&!byOpen(bar.limitKnownAt))
    return label+'涨跌停制度在开盘时不可知';
   const limitError=openingLimitError(bar);
   if(limitError)return label+limitError;
   // A late bulk download cannot be backdated into the decision window.
   // Check every declared clock, including the aliases not read by the engine.
   const settled=t=>Number.isSafeInteger(t)&&t>0&&t<=feed&&aShareCalendarDate(t)===bar.date&&
     assessDailyBarFinality(bar.date,{observedAt:t,now}).usable;
   if(!settled(bar.priceKnownAt??bar.knownAt)||
      ['knownAt','priceKnownAt','firstKnownAt','firstObservedAt','amountKnownAt'].some(k=>bar[k]!==undefined&&!settled(bar[k])))
    return label+'日线首次可知时间须在当日收盘确认后且不晚于行情采集';
   if(bar.factors!=null&&(bar.factorsPublishedAt===undefined||visibleCloseFactors(bar)===undefined))
    return label+'缺少收盘时可知的因子发布时间';
  }
 }
 return null;
}
module.exports={validateUpload,validateLedgerUpload,validDate};
