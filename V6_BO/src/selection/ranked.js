'use strict';
// Original f70ee237 server.js 6028, 15392–15400 and 16363–16376.
// The same accepted generation feeds both projections of the six rules
// and the three rebuildPool boards. Never hydrate missing data on a read.
const {quoteScreenMeasures}=require('../core/quote-evidence');
const {poolDailySnapshot}=require('../core/kline-source-continuity');
const {tradeDay}=require('../core/settled-calendar');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {chinaMarketWindowHint}=require('../core/market-snapshot-quote-time');
const {candidateLease}=require('../core/candidate-scan-flight');
const {policyNames,reconcile,verifiedBoardCoverage}=require('./ranked-roster');
const {quantPicksScan}=require('./ranked-quant');
const {rebuildPool}=require('./ranked-score');
const {trendPools}=require('./ranked-trend');

function marketDisplaySession(now){
  const date=aShareCalendarDate(now);
  const minute=Math.floor(now/60000+480)%1440;
  const openDay=tradeDay(date);
  return {day:date?.replaceAll('-',''),minute,openDay,
    trading:openDay&&((minute>=555&&minute<690)||(minute>=780&&minute<900))};
}
// Bind each shared daily series once. A malformed or withdrawn row cannot
// enter one pool while being rejected by another. Keep the source immutable.
function checkedHistory(klines,day,now){
  const checked=new Map();
  return {get(code){
    if(!checked.has(code)){
      const k=poolDailySnapshot(klines.get(code),code,day,now);
      const valid=k&&['em','ths','tx'].includes(k.src)&&k.frequency==='1d'&&
        k.volumeUnit==='lots'&&k.sharesPerLot===100&&
        [k,...k.rows].every(r=>!r.imported&&!r.readOnlyBackup&&r.kind!=='archive'&&r.kind!=='local'&&
          (r.src==null||r.src===k.src)&&(r.volumeUnit==null||r.volumeUnit==='lots')&&
          (r.sharesPerLot==null||r.sharesPerLot===100)&&(r.amountUnit==null||r.amountUnit==='CNY')&&
          (r.observedAt==null||Number.isSafeInteger(r.observedAt)&&r.observedAt<=k.receivedAt)&&
          (r.sourceAt==null||Number.isSafeInteger(r.sourceAt)&&r.sourceAt<=k.receivedAt)&&
          (r.tradeDate==null||r.tradeDate===(r.date??k.rows.at(-1).date))&&
          (r.turnover==null||Number.isFinite(r.turnover)&&r.turnover>=0)&&
          (r.pct==null||Number.isFinite(r.pct)));
      checked.set(code,valid?k:null);
    }
    return checked.get(code);
  }};
}
const unavailable=(names,reason)=>Object.fromEntries(names.map(name=>
  [name,{status:'unavailable',items:[],missing:[reason]}]));
const rebuildNames=['ranked','trend','smallyang'];
const all=['quant','matches',...rebuildNames];
function evaluateRanked(state,now=Date.now()){
  if(!Number.isSafeInteger(now)||!state?.day||state.day!==aShareCalendarDate(now)||!tradeDay(state.day))
    return unavailable(all,'当日交易日历和行情日期');
  if(!Array.isArray(state.stocks)||!state.stocks.length||!Number.isSafeInteger(state.stocksAt)||
     state.stocksAt>now||aShareCalendarDate(state.stocksAt)!==state.day||state.imported||state.readOnlyBackup)
    return unavailable(all,'同日真实行情批次及接收时间');
  if(!(state.klines instanceof Map)||!state.klines.size)
    return unavailable(all,'同股前复权日线');
  const session=marketDisplaySession(now);
  const baseResearch=session.trading&&chinaMarketWindowHint(now).continuousTradingWindowHint;
  const sameDay=state.ztDayProbed===true&&state.ztDay===session.day;
  const S={...state,
    stocks:state.stocks.map(row=>row&&typeof row==='object'?{...row,...quoteScreenMeasures(row)}:row),
    klines:checkedHistory(state.klines,state.day,now),
    fundDays:state.fundDays instanceof Map?state.fundDays:new Map(),
    flow5d:state.flow5d instanceof Map?state.flow5d:new Map(),
    thsTrend:state.thsTrend instanceof Map?state.thsTrend:null,
    ztPool:sameDay&&Array.isArray(state.ztPool)?state.ztPool:[],
    ztBySector:sameDay?state.ztBySector:null,mainline:sameDay&&Array.isArray(state.mainline?.items)&&state.mainline.sourceDay===session.day?state.mainline:null};
  const roster=verifiedBoardCoverage(S.roster,S.stocksAt)?S.roster:null;
  const listing=reconcile(roster,S.stocks,S.day,S.stocksAt);
  const gaps=[];
  if(!listing)gaps.push('同日交易所名册及原件核验');
  else if(listing.missing.length||listing.outside.length)gaps.push('名册和行情代码覆盖不完整');
  if(!/^[a-f0-9]{64}$/.test(S.stocksVersion))gaps.push('原始行情批次指纹');
  const input={session,baseResearch,roster,listing,policyName:policyNames(roster,S.stocksAt),gaps};
  const result=quantPicksScan(S,now,input);
  if(!candidateLease(marketDisplaySession,now).current(now))
    return {...result,...unavailable(rebuildNames,'原选股扫描时段')};
  const pool=rebuildPool(S,now,input);
  return {...result,ranked:pool.ranked,...trendPools(S,now,pool)};
}
module.exports={evaluateRanked};
