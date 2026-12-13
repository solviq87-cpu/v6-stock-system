'use strict';
/**
 * Offline BaoStock *research* bundle normalizer.
 *
 * This consumes the exact documented BaoStock daily K-line, trade-calendar
 * and adjustment-factor fields exported by an operator-authorized collector.
 * It never logs in, fetches web data, derives missing company actions or
 * certifies the operator's licensing and original market timestamps.
 */
const {adaptAuthorizedHistory}=require('./factor-authorized-market-bridge');
const {aShareCalendarDate}=require('./a-share-calendar');
const {assessDailyTurnoverBar}=require('./daily-turnover-sanity');
const {assertCalendarAlignment,assessTradeCalendar,
 MAX_STOCKS_PER_BUNDLE}=require('./pit-calendar-alignment');
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&
 Number.isFinite(Date.parse(x+'T00:00:00Z'))&&
 new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const time=x=>Number.isSafeInteger(x)&&x>0;
const closeAt=d=>Date.parse(d+'T16:00:00+08:00');
const number=(x,name,{nonzero=false,integer=false}={})=>{
 const s=typeof x==='number'?String(x):x;
 if(typeof s!=='string'||!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s)||
    (integer&&!Number.isSafeInteger(Number(s)))||!Number.isFinite(Number(s))||
    (nonzero&&Number(s)<=0))throw Error('BaoStock原始字段无效：'+name);
 return Number(s);
};
function validateQuery(q,source,dates,observedAt){
 if(!q||q.errorCode!=='0'||q.complete!==true||
    !date(q.startDate)||!date(q.endDate)||
    q.startDate>dates[0]||q.endDate<dates.at(-1)||
    !time(q.observedAt)||q.observedAt>observedAt||
    !Array.isArray(q.rows)||q.rows.length>10000||
    q.source!==source)
  throw Error('BaoStock查询失败、来源不一致或采集覆盖范围不完整');
}
function normalizeBaoStockBundle(bundle,{now=Date.now()}={}){
 if(!time(now)||bundle?.schemaVersion!==1||
    bundle.mode!=='baostock-eod-research-export-v1'||
    bundle.source!=='baostock'||bundle.completed!==true||
    typeof bundle.datasetId!=='string'||!/^[A-Za-z0-9_.:-]{3,120}$/.test(bundle.datasetId)||
    !date(bundle.asOf)||!time(bundle.observedAt)||
    bundle.observedAt>now||
    aShareCalendarDate(bundle.observedAt)!==bundle.asOf||
    bundle.observedAt<closeAt(bundle.asOf)||
    bundle.claimedProviderCertified===true||bundle.canTrade===true||
    !Array.isArray(bundle.stocks)||bundle.stocks.length<1)
  throw Error('BaoStock导出包必须具备真实本地收盘后采集时点与研究限制');
 const c=bundle.calendar;
 if(!c||c.source!=='baostock:query_trade_dates'||c.errorCode!=='0'||
    c.complete!==true||!time(c.observedAt)||c.observedAt>bundle.observedAt||
    !date(c.startDate)||!date(c.endDate)||c.endDate<bundle.asOf||
    !Array.isArray(c.tradeDates)||c.tradeDates.length<32||
    c.tradeDates.length>10000||c.tradeDates.at(-1)!==bundle.asOf||
    c.startDate>c.tradeDates[0])
  throw Error('需要独立BaoStock交易日查询结果，禁止根据工作日计算交易日');
 const dates=c.tradeDates;
 // Provider request completion time is a LOCAL collection clock, not an
 // exchange-original quote time. Still require a single bounded, same-day
 // capture session: a cached old page must not masquerade as a new EOD scan.
 const sessionStart=bundle.startedAt===undefined?c.observedAt:bundle.startedAt;
 if(!time(sessionStart)||sessionStart<closeAt(bundle.asOf)||
    aShareCalendarDate(sessionStart)!==bundle.asOf||
    c.observedAt<sessionStart||
    aShareCalendarDate(c.observedAt)!==bundle.asOf||
    bundle.observedAt-sessionStart>10*60*1000)
  throw Error('BaoStock源采集时点过期、跨日或单次采集时间超限');
 // Explicit PIT calendar alignment (DTL 04.a/b): equal length + positional
 // dates + duplicate identity + the unchanged 500-stock cap, fail-closed
 // with a routable reason. Alignment never certifies full-market roster.
 const calendarAlignment=assertCalendarAlignment({tradeDates:dates,
  stockCount:bundle.stocks.length,
  // Over-cap bundles are rejected by count alone; never map/scan their
  // rows first (resource bound preserved from the original early gate).
  stocks:bundle.stocks.length>MAX_STOCKS_PER_BUNDLE?[]:
   bundle.stocks.map(item=>({code:item?.code,
    rowDates:Array.isArray(item?.kline?.rows)
     ?item.kline.rows.map(r=>r?.date):null}))});
 const dateSet=assessTradeCalendar(dates).dateSet;
 let lastQueryAt=c.observedAt;
 const stocks=[],symbols=new Set();
 for(const item of bundle.stocks){
  const code=item?.code;
  if(typeof code!=='string'||!/^(?:sh|sz)\.\d{6}$/.test(code)||
     symbols.has(code)||!item.kline||!item.adjust)
   throw Error('BaoStock股票代码、查询结果缺失或重复');
  symbols.add(code);
  const q=item.kline,a=item.adjust;
  validateQuery(q,'baostock:query_history_k_data_plus',dates,bundle.observedAt);
  validateQuery(a,'baostock:query_adjust_factor',dates,bundle.observedAt);
  if(aShareCalendarDate(q.observedAt)!==bundle.asOf||
     aShareCalendarDate(a.observedAt)!==bundle.asOf||
     q.observedAt<c.observedAt||a.observedAt<q.observedAt||
     (bundle.startedAt!==undefined&&q.observedAt<lastQueryAt))
   throw Error('BaoStock逐票查询顺序、日期或本地采集时钟无效');
  lastQueryAt=a.observedAt;
  if(q.frequency!=='d'||q.adjustflag!=='3')
   throw Error('BaoStock仅接受完整日线、不复权3及所有已声明交易日');
  const actions=[],actionSet=new Set();
  for(const e of a.rows){
   const d=e?.dividOperateDate;
   if(e?.code!==code||!date(d)||d>bundle.asOf||
      !dateSet.has(d)||actionSet.has(d))
    throw Error('BaoStock公司行为事件来源、日期或重复记录无效');
   actionSet.add(d);actions.push(d);
  }
  actions.sort();
  const bars=q.rows.map((row,i)=>{
   if(row?.code!==code||row.date!==dates[i]||
      row.adjustflag!=='3'||!['0','1'].includes(row.tradestatus))
    throw Error('BaoStock行情代码、交易日、停牌字段或复权标志无效');
   const open=number(row.open,'open',{nonzero:true}),
    high=number(row.high,'high',{nonzero:true}),
    low=number(row.low,'low',{nonzero:true}),
    close=number(row.close,'close',{nonzero:true}),
    volume=number(row.volume,'volume',{integer:true}),
    amount=number(row.amount,'amount');
   if(high<Math.max(open,close,low)||low>Math.min(open,close)||volume>10000000000000||
      (row.tradestatus==='0'&&(volume!==0||amount!==0))||
      (row.tradestatus==='1'&&volume<=0))
    throw Error('BaoStock原始OHLCV/停牌成交量不一致');
   const daily={date:row.date,open,high,low,close,volume,amount,
    suspended:row.tradestatus==='0',priceBasis:'unadjusted'};
   if(!['in-range','no-trades'].includes(assessDailyTurnoverBar(daily).status))
    throw Error('BaoStock EOD未复权日K成交额/股数隐含均价超出高低价范围');
   return daily;
  });
  stocks.push({symbol:code.slice(3),corporateActions:actions,bars});
 }
 const history={schemaVersion:1,source:'imported',provider:'baostock',
  datasetId:bundle.datasetId,priceBasis:'unadjusted',
  priceAdjustment:{mode:'unadjusted',provider:'baostock-adjustflag-3'},
  volumeUnit:'shares',amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover',
  asOf:bundle.asOf,observedAt:bundle.observedAt,stocks,
  evidenceProtocol:'baostock-eod-research-export-v1',
  upstreamUsageScope:'operator-review-required',
  publisherVerified:false,commercialLicenseVerified:false,
  exchangeOriginalQuoteTimeVerified:false};
 // Pass the exact same fail-closed historic and EOD gates already used by V6.
 const market=adaptAuthorizedHistory(history,{now});
 return {history,market,calendarAlignment,
  status:'local-research-adapted-not-certified',
  observedTimeMeaning:'operator-collection-completed-at',
  canTrade:false,productionWeightsChanged:false,
  commercialLicenseVerified:false};
}
module.exports={normalizeBaoStockBundle,MAX_STOCKS_PER_BUNDLE};
