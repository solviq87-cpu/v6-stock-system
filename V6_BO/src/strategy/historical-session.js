'use strict';

// Dated A-share replay uses the existing B02 baseline. It remains pending
// regulatory audit and supplies no proof of an actual fill.
const {roundToTickCents,minimumChangeApplies,rateBpFor,rateBpForBoard,boardOf}=require('../core/a-share-price-limit');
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

// Only the original code-only portfolio and chart readers may infer a
// board. Other consumers still require their own board or explicit limits.
function researchMarket(stock) {
  if (stock.market!==undefined) return stock.market;
  const code=stock.code===undefined?stock.symbol:stock.code;
  const board=typeof code==='string'?boardOf(code):null;
  return board?.endsWith('-main')?'main':board;
}
const boardLimits = {main:10, chinext:20, star:20, bse:30};
const validDay=date=>typeof date==='string' && validInstant(date+'T09:30:00+08:00');
function sameInstrument(stock,quote) {
  const code=stock?.code===undefined?stock?.symbol:stock.code;
  return [stock?.code,stock?.symbol,quote?.code,quote?.symbol]
    .every(id=>id===undefined || (typeof id==='string' && id===code));
}
function limitPct(stock, asOf, bar={}) {
  if ([stock.noPriceLimit,stock.ipoNoLimit,stock.noLimit].some(x=>x!==undefined && x!==false)) return null;
  if ([stock.securityType,bar.securityType].some(x=>x!==undefined && x!=='A-share')) return null;
  if (asOf!==undefined && (!validDay(asOf) || !sameInstrument(stock,bar))) return null;
  if (stock.limitPct !== undefined) return Number.isFinite(stock.limitPct) && stock.limitPct > 0 && stock.limitPct <= 100 ? stock.limitPct : null;
  // The unversioned API and fully undated legacy mathematics retain their
  // original percentages. An explicitly unknown date never enters this path.
  if (asOf===undefined) {
    if (stock.isST) return 5;
    return Object.hasOwn(boardLimits, stock.market) ? boardLimits[stock.market] : null;
  }
  const code=stock.code===undefined?stock.symbol:stock.code;
  if (stock.market===undefined || (stock.isST!==undefined && typeof stock.isST!=='boolean')) return null;
  const rate=code===undefined
    ? rateBpForBoard({board:stock.market,st:stock.isST,asOf})
    : rateBpFor({code,st:stock.isST,asOf});
  if (rate.status!=='ok' || (rate.board==='star' && asOf<'2019-07-22')) return null;
  const market=rate.board.endsWith('-main')?'main':rate.board;
  if ([stock.market,stock.board,bar.market,bar.board].some(x=>x!==undefined && x!==market && x!==rate.board)) return null;
  return rate.rateBp/100;
}

// Preserve supplied daily state, including an explicit unknown limit.
function historicalSecurityState(stock, bar = {}) {
  return {isST:bar.isST === undefined ? stock?.isST : bar.isST,
    suspended:bar.suspended === undefined ? stock?.suspended : bar.suspended,
    tradable:bar.tradable === undefined ? stock?.tradable : bar.tradable,
    limitPct:bar.limitPct === undefined ? stock?.limitPct : bar.limitPct,
    noPriceLimit:bar.noPriceLimit === undefined ? stock?.noPriceLimit : bar.noPriceLimit,
    ipoNoLimit:bar.ipoNoLimit === undefined ? stock?.ipoNoLimit : bar.ipoNoLimit,
    ...(bar.noLimit!==undefined||stock?.noLimit!==undefined
      ?{noLimit:bar.noLimit===undefined?stock?.noLimit:bar.noLimit}:{})};
}

// Missing legacy declarations remain unverified; an explicit unknown is never permissive.
function invalidHistoricalStatus(state) {
  return ['isST','suspended','tradable'].some(key=>state?.[key]!==undefined&&typeof state[key]!=='boolean');
}

// A missing legacy receipt grants no verification. An explicit receipt must
// be available at the opening, including when a stock default is inherited.
function knownByOpen(value,open) {
  if (value===undefined) return true;
  const at=validInstant(value)?Date.parse(value):value;
  return Number.isSafeInteger(at) && at>0 && at<=open;
}

// Observation archives use exchange field names. Never discard a supplied
// boundary or fall back to yesterday's close on a reference-price change.
function openingLimitError(bar){
  const pairs=[
    [bar.limitUpPrice,bar.upperLimit],
    [bar.limitDownPrice,bar.lowerLimit],
    [bar.limitReferencePrice,bar.corporateAction?.referenceClose]
  ];
  for(const [value,other] of pairs){
    if(value===undefined)continue;
    if(!centAligned(value)||value<=0)return '涨跌停价格或参考价无效';
    if(other!==undefined&&other!==value)return '涨跌停价格或参考价冲突';
  }
  if(bar.date!==undefined&&bar.limitKnownAt===undefined&&pairs.some(([value])=>value!==undefined))
    return '涨跌停价格或参考价缺少开盘时点';
  return null;
}

// A later intraday unlock is unavailable to a simulated opening order.
function atLockedLimit(bar, prior, stock, side, dataset) {
  if (!['buy','sell'].includes(side)) return {blocked:true, reason:'委托方向无效'};
  if (!(Number.isFinite(bar?.open) && bar.open > 0)) return {blocked:true, reason:'开盘价无效'};
  const state=historicalSecurityState(stock,bar);
  if (invalidHistoricalStatus(state)) return {blocked:true, reason:'历史交易状态明确未知或无效，拒绝成交'};
  if ([stock?.securityType,bar.securityType].some(x=>x!==undefined && x!=='A-share'))
    return {blocked:true,reason:'该证券类型不适用当前 A 股涨跌停制度'};
  let declared=false;
  try{
    for(const record of [dataset,stock,stock?.feed,prior,bar]){
      // Project only the current basis declarations. Passing stock.bars here
      // would let a later bar change an earlier opening decision.
      const basis=assertUnadjustedExecutionPriceBasis({priceBasis:record?.priceBasis,
        priceAdjustment:record?.priceAdjustment,provider:record?.provider,
        adjust:record?.adjust,adjustment:record?.adjustment,source:record?.source});
      if(basis.basis==='declared-unadjusted-unverified')declared=true;
    }
  }catch(error){return {blocked:true,reason:error.message};}
  if(declared&&!centAligned(bar.open))return {blocked:true,reason:'未复权开盘价无法按整数分核验'};
  let legacyApproximation=!declared&&!centAligned(bar.open);
  const daily = {...stock, ...state};
  if ([daily.noPriceLimit,daily.ipoNoLimit,daily.noLimit].some(v=>v!==undefined && typeof v!=='boolean'))
    return {blocked:true, reason:'历史涨跌停制度明确未知或无效，拒绝成交'};
  if (daily.noPriceLimit === true || daily.ipoNoLimit === true || daily.noLimit===true)
    return {blocked:true, reason:'该交易日无涨跌幅限制，当前限价撮合模型不适用'};
  const error=openingLimitError(bar);
  if(error)return {blocked:true,reason:error};
  const upper=bar.limitUpPrice??bar.upperLimit,lower=bar.limitDownPrice??bar.lowerLimit;
  const referencePrice=bar.limitReferencePrice??bar.corporateAction?.referenceClose;
  let boundary = side === 'buy' ? upper : lower;
  const dated=bar.date!==undefined || prior?.date!==undefined;
  if (dated) {
    if (!validDay(bar.date) || (prior?.date!==undefined && (!validDay(prior.date) || prior.date>=bar.date)))
      return {blocked:true,reason:'历史交易日期未知或无效，无法核定涨跌停制度'};
    if (!sameInstrument(stock,bar)) return {blocked:true,reason:'开盘报价证券身份不一致'};
    const open=Date.parse(bar.date+'T09:30:00+08:00');
    // A daily override supersedes only that field. The full current OHLC
    // may naturally arrive after the open, unlike an opening declaration.
    const inherited=key=>bar[key]===undefined && stock?.[key]!==undefined;
    if (!knownByOpen(bar.statusKnownAt,open) ||
        (['isST','suspended','tradable'].some(inherited) && !knownByOpen(stock.statusKnownAt,open)))
      return {blocked:true,reason:'MISSING_OR_BLOCKED_OPEN_STATUS'};
    if (!knownByOpen(bar.limitKnownAt,open) || !knownByOpen(bar.corporateActionKnownAt,open) ||
        ((['noPriceLimit','ipoNoLimit','noLimit'].some(inherited) || (boundary===undefined && inherited('limitPct'))) &&
          !knownByOpen(stock.limitKnownAt,open)))
      return {blocked:true,reason:'历史限价或公司行为证据在开盘时不可知'};
    // Supplied exchange boundaries and ex-rights reference prices do not
    // consume yesterday's close. Otherwise bind the reference to this stock.
    if (boundary===undefined && referencePrice==null) {
      if (!sameInstrument(stock,prior)) return {blocked:true,reason:'前收盘价证券身份不一致'};
      if (!knownByOpen(prior?.knownAt,open))
        return {blocked:true,reason:'前收盘价在开盘时不可知'};
    }
  }
  if (boundary === undefined) {
    const limit = limitPct(daily,bar.date,bar);
    const reference=referencePrice??prior?.close;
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
      const code=daily.code===undefined?daily.symbol:daily.code;
      const minimumChange=typeof code==='string' && ['main','sh-main','sz-main','chinext','star'].includes(daily.market) &&
        minimumChangeApplies({code,asOf:bar.date});
      boundary=roundToTickCents(cents,rateBp,side==='buy'?'up':'down',{minimumChange})/100;
    }
  }
  if (!Number.isFinite(boundary) || boundary <= 0) return {blocked:true, reason:'涨跌停价格无效'};
  if(declared&&!centAligned(boundary))return {blocked:true,reason:'未复权涨跌停价格无法按整数分核验'};
  if(!declared&&!centAligned(boundary))legacyApproximation=true;
  // Validate explicitly supplied opposite bounds, even when the requested
  // side is known. The opposite boundary itself is not a queue restriction;
  // a price outside it or a contradictory pair is impossible evidence.
  const opposite = side === 'buy' ? lower : upper;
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

// The legacy ordinal clock is only for undated research inputs.
function historicalCloseClock(date, day) {
  return date === undefined ? Date.UTC(2020, 0, 1) + day * 86400000 : Date.parse(date + 'T15:00:00+08:00');
}

function historicalStock(stock, day, source, timestamp) {
  // The selector receives both top-level scores and the underlying candles.
  // Apply the same publication cutoff to each candle's embedded factors.
  const bars = stock.bars.slice(0, day + 1).map(row => {
    if (!row || row.factors === undefined || row.factorsPublishedAt === undefined ||
        visibleCloseFactors(row) !== undefined) return row;
    const {factors, ...visible} = row;
    return visible;
  });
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
module.exports = {openingLimitError,historicalCloseClock,HISTORICAL_STATUS_POLICY,invalidHistoricalStatus,historicalSecurityState,researchMarket,limitPct, atLockedLimit, historicalStock, assertAligned, visibleCloseFactors,historicalLimitEvidence};
