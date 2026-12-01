'use strict';

const boardLimits = {main:10, chinext:20, star:20, bse:30};
function limitPct(stock) {
  if (stock.noPriceLimit === true || stock.ipoNoLimit === true) return null;
  if (stock.limitPct !== undefined) return Number.isFinite(stock.limitPct) && stock.limitPct > 0 && stock.limitPct <= 100 ? stock.limitPct : null;
  if (stock.isST) return 5;
  return Object.hasOwn(boardLimits, stock.market) ? boardLimits[stock.market] : null;
}

// Preserve supplied daily state, including an explicit unknown limit.
function historicalSecurityState(stock, bar = {}) {
  return {isST:bar.isST ?? stock?.isST, suspended:bar.suspended ?? stock?.suspended,
    tradable:bar.tradable ?? stock?.tradable,
    limitPct:bar.limitPct === undefined ? stock?.limitPct : bar.limitPct,
    noPriceLimit:bar.noPriceLimit === undefined ? stock?.noPriceLimit : bar.noPriceLimit,
    ipoNoLimit:bar.ipoNoLimit === undefined ? stock?.ipoNoLimit : bar.ipoNoLimit};
}

// A later intraday unlock is unavailable to a simulated opening order.
function atLockedLimit(bar, prior, stock, side) {
  if (!['buy','sell'].includes(side)) return {blocked:true, reason:'委托方向无效'};
  if (!(Number.isFinite(bar?.open) && bar.open > 0)) return {blocked:true, reason:'开盘价无效'};
  const daily = {...stock, ...historicalSecurityState(stock,bar)};
  if (daily.noPriceLimit === true || daily.ipoNoLimit === true)
    return {blocked:true, reason:'该交易日无涨跌幅限制，当前限价撮合模型不适用'};
  let boundary = side === 'buy' ? bar.upperLimit : bar.lowerLimit;
  if (boundary === undefined) {
    const limit = limitPct(daily);
    const reference=bar.corporateAction?.referenceClose??prior?.close;
    if (!limit || !Number.isFinite(reference) || reference <= 0) return {blocked:true, reason:'缺少涨跌停制度或前收盘价'};
    const pct = side === 'buy' ? limit : -limit;
    boundary = Math.round(reference * (100 + pct) + 1e-9) / 100;
  }
  if (!Number.isFinite(boundary) || boundary <= 0) return {blocked:true, reason:'涨跌停价格无效'};
  // Validate explicitly supplied opposite bounds, even when the requested
  // side is known. The opposite boundary itself is not a queue restriction;
  // a price outside it or a contradictory pair is impossible evidence.
  const opposite = side === 'buy' ? bar.lowerLimit : bar.upperLimit;
  if (opposite !== undefined && (!Number.isFinite(opposite) || opposite <= 0 ||
      (side === 'buy' ? opposite >= boundary : opposite <= boundary)))
    return {blocked:true, reason:'涨跌停上下界无效或矛盾'};
  if (opposite !== undefined && (side === 'buy' ? bar.open < opposite : bar.open > opposite))
    return {blocked:true, reason:'开盘价超出明确的涨跌停区间'};
  const blocked = side === 'buy' ? bar.open >= boundary : bar.open <= boundary;
  return {blocked, boundary, reason:blocked ? '开盘触及涨跌停，无法确认排队成交' : null};
}

function visibleCloseFactors(bar) {
  // Legacy data assigns factors directly to the closing bar. A supplied timestamp takes precedence.
  if (bar.factorsPublishedAt === undefined) return bar.factors;
  const published = bar.factorsPublishedAt;
  if (typeof published !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/.test(published)) return undefined;
  const close = Date.parse(bar.date + 'T15:00:00+08:00');
  return Date.parse(published) <= close ? bar.factors : undefined;
}

function historicalStock(stock, day, source, timestamp) {
  const bars = stock.bars.slice(0, day + 1);
  const bar = bars[day];
  const prev = bars[day - 1];
  // Only dated, as-of-close factors are eligible. Latest stock-level scores never travel back in time.
  return {...visibleCloseFactors(bar), symbol:stock.symbol || stock.code, market:stock.market,
    ...historicalSecurityState(stock,bar),
    close:bar.close, pctChange:(bar.close / prev.close - 1) * 100, bars, feed:{source,timestamp}};
}

function assertAligned(stocks, stop, tradingDates) {
  if (tradingDates !== null && (!Array.isArray(tradingDates) || tradingDates.length <= stop)) throw Error('交易日历覆盖不足');

  for (let day = 0; day <= stop; day++) {
    const date = stocks[0].bars[day]?.date;
    if (tradingDates !== null && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date ||
        tradingDates[day] !== date)) throw Error('行情日期与指定交易日历不符');
    for (const stock of stocks) {
      const bar = stock.bars[day];
      if (!bar || bar.date !== date || (day && (date === undefined) !== (stock.bars[day-1].date === undefined)) ||
          (day && date !== undefined && date <= stock.bars[day-1].date)) {
        throw Error('历史交易日缺失或未对齐，请按共同交易日提供停牌占位');
      }
    }
  }
}

// Strict dated inputs for optional research only. Preserve the legacy adapter.
function prepareDatedResearchStock(stock,day,source,asOf){
 const {researchInstant}=require('../core/observed-market-timing');
 const {contextVisible}=require('./research-context-evidence');
 const t=researchInstant(asOf),bars=Array.isArray(stock?.bars)?stock.bars.slice(0,day+1):[],bar=bars.at(-1),prev=bars.at(-2);
 const symbol=stock?.symbol??stock?.code,base={symbol,market:stock?.market,bars,feed:{source:'imported',timestamp:null},tradable:false,
  researchInputStatus:'unknown',researchInputReason:'original-closed-bar-and-clock-required'};
 if(source!=='imported'||t===null||!bar||!prev||typeof symbol!=='string'||!/^\d{6}$/.test(symbol)||
  stock.symbol!=null&&stock.code!=null&&stock.symbol!==stock.code||!contextVisible(stock,t))return base;
 const closeAt=Date.parse(bar.date+'T15:00:00+08:00'),known=researchInstant(bar.knownAt??bar.availableAt??bar.recordedAt??bar.receivedAt);
 const basis=stock.priceBasis??bar.priceBasis??bars[0]?.priceBasis;
 if(!Number.isFinite(closeAt)||t<closeAt||known===null||known<closeAt||known>t||!(bar.closed===true||bar.isClosed===true)||
  !contextVisible(bar,t)||!['isST','suspended','tradable'].every(k=>typeof bar[k]==='boolean')||
  basis!=='unadjusted'||bars.some(b=>!contextVisible(b,t)||b.priceBasis!=null&&b.priceBasis!==basis))return base;
 const published=researchInstant(bar.factorsPublishedAt),factors=published!==null&&published<=t&&bar.factors&&typeof bar.factors==='object'&&!Array.isArray(bar.factors)&&contextVisible(bar.factors,t)?bar.factors:{};
 const {auditStrategyInputProvenance,inspectStrategyScore}=require('./strategy-input-provenance');
 const audit=auditStrategyInputProvenance(factors),direct={};
 for(const f of Object.keys(audit.fields))if(audit.fields[f].status==='raw_observed')direct[f]=inspectStrategyScore(factors,f).value;
 return {...direct,symbol,market:stock.market,name:typeof stock.name==='string'?stock.name:undefined,
  priceBasis:basis,bars,close:bar.close,price:bar.close,volume:bar.volume,
  pctChange:Number.isFinite(prev.close)&&prev.close>0?(bar.close/prev.close-1)*100:undefined,
  ...historicalSecurityState(stock,bar),isST:bar.isST,suspended:bar.suspended,tradable:bar.tradable,
  feed:{source:'imported',timestamp:known},researchInputStatus:'declared-unverified',researchInputReason:null,
  factorInputStatus:published!==null&&published<=t?'dated-direct-only':'missing-factor-knowledge'};
}
module.exports = {historicalSecurityState,limitPct, atLockedLimit, historicalStock, assertAligned, visibleCloseFactors,prepareDatedResearchStock};
