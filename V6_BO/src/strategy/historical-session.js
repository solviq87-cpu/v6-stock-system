'use strict';

// DTL 36.h: explicit caller limit percentage/boundary always wins. When the
// caller did not declare one, derive the rate from the dated board/ST regime
// table (a-share-price-limit) instead of a fixed board percentage, so e.g.
// ChiNext ST before 2020-08-24 is 5%. The 2026 main-board risk-warning
// segment of the research rate table is NOT substituted here: the existing
// caller contract (phase4 B02) keeps main-board ST at 5% until A certifies
// the 2026 revision. Unknown board/date regime rejects (null).
// Legacy calls without a date keep the original fixed-percentage behaviour.
const {roundToTickCents,minimumChangeApplies,boardOf,rateBpForBoard}=require('../core/a-share-price-limit');
const {assertUnadjustedExecutionPriceBasis}=require('../core/historical-execution-price-basis');
const HISTORICAL_STATUS_POLICY='explicit-daily-unknown-rejected-legacy-omission-unverified-v1';
const legacyLimitStatus='legacy-undeclared-approximation';
function historicalLimitEvidence(value){
  const legacy=row=>row?.limitEvidenceStatus===legacyLimitStatus&&row.executionCertified===false;
  return (Array.isArray(value)?value.some(legacy):legacy(value))
    ?{limitEvidenceStatus:legacyLimitStatus,executionCertified:false}:{};
}
const centAligned=value=>Number.isFinite(value)&&Number.isSafeInteger(Math.round(value*100))&&
  Math.abs(value*100-Math.round(value*100))<=1e-6;

const boardLimits = {main:10, chinext:20, star:20, bse:30};
const marketBoards = {main:'sh-main', chinext:'chinext', star:'star', bse:'bse'};
function limitPct(stock, asOf) {
  if (stock.noPriceLimit === true || stock.ipoNoLimit === true) return null;
  if (stock.limitPct !== undefined) return Number.isFinite(stock.limitPct) && stock.limitPct > 0 && stock.limitPct <= 100 ? stock.limitPct : null;
  if (typeof asOf === 'string' && asOf) {
    const board = boardOf(stock.code === undefined ? stock.symbol : stock.code) ||
      (Object.hasOwn(marketBoards, stock.market) ? marketBoards[stock.market] : null);
    if (!board) return null;
    if ((board === 'sh-main' || board === 'sz-main') && stock.isST === true) return 5;
    const rate = rateBpForBoard(board, {st: stock.isST === true, asOf});
    return rate.status === 'ok' ? rate.rateBp / 100 : null;
  }
  if (stock.isST) return 5;
  return Object.hasOwn(boardLimits, stock.market) ? boardLimits[stock.market] : null;
}

// Preserve supplied daily state, including an explicit unknown limit.
function historicalSecurityState(stock, bar = {}) {
  return {isST:bar.isST === undefined ? stock?.isST : bar.isST,
    suspended:bar.suspended === undefined ? stock?.suspended : bar.suspended,
    tradable:bar.tradable === undefined ? stock?.tradable : bar.tradable,
    limitPct:bar.limitPct === undefined ? stock?.limitPct : bar.limitPct,
    noPriceLimit:bar.noPriceLimit === undefined ? stock?.noPriceLimit : bar.noPriceLimit,
    ipoNoLimit:bar.ipoNoLimit === undefined ? stock?.ipoNoLimit : bar.ipoNoLimit};
}

// Missing legacy declarations remain unverified; an explicit unknown is never permissive.
function invalidHistoricalStatus(state) {
  return ['isST','suspended','tradable'].some(key=>state?.[key]!==undefined&&typeof state[key]!=='boolean');
}

// A later intraday unlock is unavailable to a simulated opening order.
function atLockedLimit(bar, prior, stock, side, dataset) {
  if (!['buy','sell'].includes(side)) return {blocked:true, reason:'委托方向无效'};
  if (!(Number.isFinite(bar?.open) && bar.open > 0)) return {blocked:true, reason:'开盘价无效'};
  if (invalidHistoricalStatus(historicalSecurityState(stock,bar))) return {blocked:true, reason:'历史交易状态明确未知或无效，拒绝成交'};
  let declared=false;
  try{
    for(const record of [dataset,stock,prior,bar]){
      // Project only the current basis declarations. Passing stock.bars here
      // would let a later bar change an earlier opening decision.
      const basis=assertUnadjustedExecutionPriceBasis({priceBasis:record?.priceBasis,
        priceAdjustment:record?.priceAdjustment,provider:record?.provider});
      if(basis.basis==='declared-unadjusted-unverified')declared=true;
    }
  }catch(error){return {blocked:true,reason:error.message};}
  if(declared&&!centAligned(bar.open))return {blocked:true,reason:'未复权开盘价无法按整数分核验'};
  let legacyApproximation=!declared&&!centAligned(bar.open);
  const daily = {...stock, ...historicalSecurityState(stock,bar)};
  if (daily.noPriceLimit === true || daily.ipoNoLimit === true)
    return {blocked:true, reason:'该交易日无涨跌幅限制，当前限价撮合模型不适用'};
  let boundary = side === 'buy' ? bar.upperLimit : bar.lowerLimit;
  if (boundary === undefined) {
    const limit = limitPct(daily, bar.date);
    const reference=bar.corporateAction?.referenceClose??prior?.close;
    if (!limit || !Number.isFinite(reference) || reference <= 0) return {blocked:true, reason:'缺少涨跌停制度或前收盘价'};
    const rawCents=reference*100,cents=Math.round(rawCents),rawBp=limit*100,rateBp=Math.round(rawBp);
    if (!Number.isSafeInteger(cents) || cents < 1 ||
        !Number.isSafeInteger(rateBp) || Math.abs(rawBp-rateBp)>1e-6)
      return {blocked:true, reason:'前收盘参考价或限幅制度无法按整数分核验'};
    if(!centAligned(reference)){
      if(declared)return {blocked:true,reason:'未复权前收盘参考价无法按整数分核验'};
      // Original undeclared mathematical research only. Never round an
      // adjusted or declared raw input into a certified market reference.
      const pct=side==='buy'?limit:-limit;
      boundary=Math.round(reference*(100+pct)+1e-9)/100;legacyApproximation=true;
    }else{
      const minimumChange=['main','chinext','star'].includes(daily.market) && minimumChangeApplies({
        code:daily.code===undefined?daily.symbol:daily.code,asOf:bar.date});
      boundary=roundToTickCents(cents,rateBp,side==='buy'?'up':'down',{minimumChange})/100;
    }
  }
  if (!Number.isFinite(boundary) || boundary <= 0) return {blocked:true, reason:'涨跌停价格无效'};
  if(declared&&!centAligned(boundary))return {blocked:true,reason:'未复权涨跌停价格无法按整数分核验'};
  if(!declared&&!centAligned(boundary))legacyApproximation=true;
  // Validate explicitly supplied opposite bounds, even when the requested
  // side is known. The opposite boundary itself is not a queue restriction;
  // a price outside it or a contradictory pair is impossible evidence.
  const opposite = side === 'buy' ? bar.lowerLimit : bar.upperLimit;
  if (opposite !== undefined && (!Number.isFinite(opposite) || opposite <= 0 ||
      (side === 'buy' ? opposite >= boundary : opposite <= boundary)))
    return {blocked:true, reason:'涨跌停上下界无效或矛盾'};
  if(opposite!==undefined&&declared&&!centAligned(opposite))return {blocked:true,reason:'未复权涨跌停价格无法按整数分核验'};
  if(opposite!==undefined&&!declared&&!centAligned(opposite))legacyApproximation=true;
  if (opposite !== undefined && (side === 'buy' ? bar.open < opposite : bar.open > opposite))
    return {blocked:true, reason:'开盘价超出明确的涨跌停区间'};
  const blocked = side === 'buy' ? bar.open >= boundary : bar.open <= boundary;
  return {blocked, boundary, reason:blocked ? '开盘触及涨跌停，无法确认排队成交' : null,
    ...(legacyApproximation?{limitEvidenceStatus:legacyLimitStatus,executionCertified:false}:{})};
}

function validInstant(value){
  if(typeof value!=='string')return false;
  const match=/^(\d{4}-\d{2}-\d{2})[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if(!match)return false;
  const day=Date.parse(match[1]+'T00:00:00Z');
  return Number.isFinite(day)&&new Date(day).toISOString().slice(0,10)===match[1]&&Number.isFinite(Date.parse(value));
}

function visibleCloseFactors(bar) {
  // Legacy data assigns factors directly to the closing bar. A supplied timestamp takes precedence.
  if (bar.factorsPublishedAt === undefined) return bar.factors;
  const published = bar.factorsPublishedAt;
  if (!validInstant(published)||typeof bar.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(bar.date)||!validInstant(bar.date+'T15:00:00+08:00')) return undefined;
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
module.exports = {HISTORICAL_STATUS_POLICY,invalidHistoricalStatus,historicalSecurityState,limitPct, atLockedLimit, historicalStock, assertAligned, visibleCloseFactors,historicalLimitEvidence};
