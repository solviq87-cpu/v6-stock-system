'use strict';
// Evidence accompanies a paper fill; it never grants execution permission.
const crypto = require('node:crypto');
const {aShareCalendarDate} = require('./a-share-calendar');
const {validateInputProvenance,executionPreClose,executionVolume}=require('./paper-input-provenance');
const {candidateReceiptOf,validateCandidateReceipt}=require('./paper-candidate-receipt');
const {snapshotSourceConflict,conflictingQuoteIdentity,declaredDelayedQuote,quoteConstraints,quoteConstraintsBlock,quoteReceiptLayers}=require('./quote-observation-view');
const {boardOf,priceToTickCents}=require('./a-share-price-limit');
const {researchInstant}=require('./observed-market-timing');
const fingerprint = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const timestamp = value => Number.isSafeInteger(value) && value > 0 && value <= 8e15;
const label = value => value === null || typeof value === 'string' && value.trim().length > 0 && value.length <= 80 && !/[\x00-\x1f\x7f]/.test(value);
const modes = new Set(['simulated', 'imported', 'public-live-unverified', 'unknown']);

function validateFillEvidence(value, expected = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('成交报价证据格式无效');
  const {fingerprint: saved, ...payload} = value;
  if (saved !== fingerprint(payload) || payload.schemaVersion !== 1 ||
      !['research-manual', 'automatic-paper'].includes(payload.executionKind) ||
      !modes.has(payload.mode) || !label(payload.source) || !label(payload.provider) ||
      !timestamp(payload.executionAt) || !timestamp(payload.quoteAt) ||
      payload.quoteAt > payload.executionAt || payload.executionAt - payload.quoteAt > 180000 ||
      (payload.receivedAt !== null && (!timestamp(payload.receivedAt) ||
        payload.receivedAt < payload.quoteAt || payload.receivedAt > payload.executionAt)) ||
      !/^\d{6}$/.test(payload.symbol || '') ||
      payload.tradeDate !== aShareCalendarDate(payload.executionAt) ||
      payload.tradeDate !== aShareCalendarDate(payload.quoteAt) ||
      !Number.isFinite(payload.price) || payload.price <= 0 ||
      !Number.isFinite(payload.quotePrice) || payload.quotePrice <= 0 ||
      payload.volumeUnit !== 'shares' || !Number.isFinite(payload.volume) || payload.volume <= 0 ||
      payload.suspended !== false || payload.tradable !== true ||
      !Number.isFinite(payload.upperLimit) || !Number.isFinite(payload.lowerLimit) ||
      payload.lowerLimit <= 0 || payload.upperLimit <= payload.lowerLimit ||
      payload.price <= payload.lowerLimit || payload.price >= payload.upperLimit ||
      payload.verifiedLive !== false || payload.canTrade !== false) throw Error('成交报价证据完整性或时点校验失败');
  if (payload.source === 'simulated' && payload.mode !== 'simulated' ||
      payload.source === 'imported' && payload.mode !== 'imported') throw Error('成交报价证据模式与来源不一致');
  if(Object.hasOwn(payload,'candidateReceipt'))validateCandidateReceipt(payload.candidateReceipt,payload,expected.side);
  if(payload.inputProvenance!=null)validateInputProvenance(payload.inputProvenance,{symbol:payload.symbol,provider:payload.provider,price:payload.quotePrice,
    quoteAt:payload.quoteAt,receivedAt:payload.receivedAt,volume:payload.volume,upperLimit:payload.upperLimit,lowerLimit:payload.lowerLimit,
    suspended:payload.suspended,tradable:payload.tradable});
  for (const key of ['symbol', 'tradeDate', 'price', 'executionAt']) {
    if (expected[key] !== undefined && payload[key] !== expected[key]) throw Error('成交报价证据与成交记录不一致');
  }
  return value;
}

// A positive primary quote must not erase explicit negative evidence.
// Validate the source before projecting the stable historical receipt format.
const executionStatusFields = ['state','status','quoteStatus','feedStatus','evidenceStatus','quoteFreshness','freshness','quoteMissingReason'];
const receiptStatusFields = [...executionStatusFields,'tradeStatus','tradingStatus','result'];
const unusableStatus=/^(?:blocked|failed|rejected|pending|partial|invalid|halt|halted|suspended|停牌|暂停交易|不可交易|incomplete|missing|unavailable|unknown|future|stale|delay(?:ed)?|withdrawn|revoked|expired|conflict(?:ing)?)$/i;
const basisKeys=['priceBasis','adjustment','adjust','priceAdjustment'];
const declaresUnadjustedBasis=part=>basisKeys.some(k=>part?.[k]==='unadjusted');
function executionQuoteLayers(quote) {
  const layers=quoteReceiptLayers(quote);
  return layers?layers.map(({part})=>part):[{executionEvidenceVeto:true}];
}
// A supplier can repeat the volume in a different unit. Compare complete
// declarations in shares. No supplementary quantity can fill a missing field.
function inconsistentVolume(quote,part) {
  // Sparse packets supply no capacity. A stray quantity unit on a packet
  // without volume cannot withdraw a complete quote from the same tick.
  if (part.fieldIssues?.f5) return true;
  if (quote.volume==null) return false;
  if (part.volumeConflict!==undefined&&part.volumeConflict!==false||
      part.volumeUnitConflict!==undefined&&part.volumeUnitConflict!==false||
      part.volumeStatus!=null&&part.volumeStatus!=='reported') return true;
  if (part===quote||part.volume==null&&part.volumeShares==null&&part.volumeUnit==null&&part.sharesPerLot==null) return false;
  const expected=executionVolume(quote);
  if (!expected||part.volumeShares!=null&&part.volumeShares!==expected.value) return true;
  if (part.volume==null&&part.volumeUnit==null&&part.sharesPerLot==null) return false;
  const volume=part.volume??expected.rawValue;
  const volumeUnit=part.volumeUnit??(expected.rawUnit==='engine-100-share-lot'?'lots':expected.rawUnit);
  return executionVolume({volume,volumeUnit,sharesPerLot:part.sharesPerLot})?.value!==expected.value;
}
function inconsistentReceipt(quote,part,parents) {
  if (!part||typeof part!=='object'||Array.isArray(part)||
      ['executionEvidenceVeto','atUpperLimit','atLowerLimit','isSuspended','halted','blocked','pending','failed','rejected']
        .some(k=>part[k]!==undefined&&part[k]!==false)||
      ['ok','ready','success'].some(k=>part[k]!==undefined&&part[k]!==true)||
      part.error!=null&&part.error!==false&&part.error!==''||
      receiptStatusFields.some(k=>typeof part[k]==='string'&&unusableStatus.test(part[k].trim()))||
      part!==quote&&basisKeys.some(k=>part[k]!=null&&part[k]!=='unadjusted')||
      part.fieldIssues?.f2||part.fieldIssues?.f18||part.fieldIssues?.f124||
      inconsistentVolume(quote,part)) return true;
  const at=quote.quoteAt??quote.timestamp;
  if (part.sourceTradeDate!=null) {
    const day=timestamp(at)&&aShareCalendarDate(at);
    if (!day||part.sourceTradeDate!==day&&part.sourceTradeDate!==day.replaceAll('-','')) return true;
  }
  if (part.sourceObservedAt!=null) {
    const observed=researchInstant(part.sourceObservedAt);
    if (observed===null||!timestamp(at)||observed<at||aShareCalendarDate(observed)!==aShareCalendarDate(at)||
        [...parents,part].some(p=>p.receivedAt!=null&&observed>researchInstant(p.receivedAt))) return true;
  }
  if (part.preClose!=null) {
    const previous=executionPreClose(part.preClose);
    const original=quote.inputProvenance?.limits?.preClose?.value??executionPreClose(quote.preClose);
    if (previous===null||original!==previous||previous<=quote.lowerLimit||previous>=quote.upperLimit) return true;
  }
  if (part===quote) return false;
  const provider=quote.quoteSource??quote.provider;
  return part.provider!=null&&part.provider!==provider||
    conflictingQuoteIdentity({quoteSource:provider,quoteAt:at,quoteProvider:part.quoteProvider,
      source:part.source,fundsSource:part.fundsSource??quote.fundsSource})||
    ['currentQuoteAt','timestamp','sourceAt'].some(k=>part[k]!=null&&part[k]!==at)||
    ['price','currentPrice'].some(k=>part[k]!=null&&part[k]!==quote.price)||
    ['upperLimit','limitUpPrice'].some(k=>part[k]!=null&&part[k]!==quote.upperLimit)||
    ['lowerLimit','limitDownPrice'].some(k=>part[k]!=null&&part[k]!==quote.lowerLimit);
}
function requireConsistentExecutionQuote(quote) {
  const revoked = executionStatusFields.some(k =>
    typeof quote?.[k] === 'string' &&
    /^(?:conflict(?:ing)?|retracted|withdrawn|revoked|invalidated|superseded|expired)$/i.test(quote[k].trim()));
  if (!quote || revoked || ['atUpperLimit','atLowerLimit','stale','readOnlyBackup','halt','isStale','isDelayed','delayed'].some(k =>
        Object.hasOwn(quote, k) && quote[k] !== false) ||
      (Object.hasOwn(quote, 'complete') && quote.complete !== true) ||
      (quote.currentPrice != null && quote.currentPrice !== quote.price) ||
      ['currentQuoteAt','sourceAt'].some(k => quote[k] != null && quote[k] !== (quote.quoteAt ?? quote.timestamp)) ||
      (quote.limitUpPrice != null && quote.limitUpPrice !== quote.upperLimit) ||
      (quote.limitDownPrice != null && quote.limitDownPrice !== quote.lowerLimit) ||
      executionStatusFields.some(k =>
        typeof quote[k] === 'string' &&
        /^(?:stale|future|unknown|suspended|halted|halt|incomplete|missing|invalid|delay(?:ed)?)$/i.test(quote[k].trim()))) {
    const error = Error(revoked ? '成交报价证据来源、口径或原时点冲突' : '成交报价证据冲突、过期、不完整或触及交易限制');
    error.reasonCodes = ['EXECUTION_QUOTE_CONFLICT'];
    throw error;
  }
  const layers=quoteReceiptLayers(quote);
  if (!layers||layers.some(({part,parents})=>inconsistentReceipt(quote,part,parents))) {
    const error=Error('成交报价证据来源、口径或原时点冲突');
    error.reasonCodes = ['EXECUTION_QUOTE_CONFLICT'];
    throw error;
  }
}

// A manual research import can be simulated or historical. Its declared
// availability, feed conflicts and shorter expiry still bind a new execution.
// Never infer a 15-second automatic window for the manual path.
function requireExecutionWindow(quote, now) {
  const row = {...quote, quoteAt:quote?.quoteAt ?? quote?.timestamp,
    quoteSource:quote?.quoteSource ?? quote?.provider};
  if (!timestamp(now) || quoteConstraintsBlock(quoteConstraints(row), now) ||
      quote?.valid!==undefined&&quote.valid!==true ||
      executionQuoteLayers(quote).some(part=>typeof part!=='object'||part.sourceObservedAt!=null&&researchInstant(part.sourceObservedAt)>now)) {
    const error = Error('成交报价证据来源、口径或原时点冲突，已过期或尚不可用');
    error.reasonCodes = ['EXECUTION_QUOTE_CONFLICT'];
    throw error;
  }
}

function createFillEvidence(quote, {executionAt, executionKind, symbol, tradeDate, price, limitPrice, unadjustedOrder=false} = {}) {
  // Do not relabel an explicitly different security or market day with the
  // order's identity. Legacy rows without these aliases retain compatibility.
  if ([quote?.symbol,quote?.code].some(id=>id!=null&&id!==symbol) ||
      quote?.tradeDate!=null&&quote.tradeDate!==tradeDate)
    throw Error('成交报价证据与原报价证券或交易日不一致');
  requireConsistentExecutionQuote(quote);
  // Offline imports may name the observation timestamp or provider differently.
  // Check contradictions before sealing, without applying a live-only gate to
  // manual research fills or changing the persisted receipt format.
  const observation = {...quote,quoteAt:quote.quoteAt ?? quote.timestamp,
    quoteSource:quote.quoteSource ?? quote.provider};
  if(snapshotSourceConflict(observation)||declaredDelayedQuote(observation)||
     ['sourceConflict','quoteSourceConflict','conflict',
      'retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>Object.hasOwn(quote,k)&&quote[k]!==false)||
     ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt','quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'].some(k=>quote?.[k]!=null)||
     basisKeys.some(k=>quote[k]!=null&&quote[k]!=='unadjusted'))
    throw Error('成交报价证据来源、口径或原时点冲突');
  requireExecutionWindow(quote,executionAt);
  // The verified original order can require stock-cent ticks even if a later
  // quote omits its basis. Keep the quote, ETF units and undeclared research
  // inputs intact. Existing receipts are replayed before this new-fill check.
  if(boardOf(String(symbol||''))&&(unadjustedOrder || executionQuoteLayers(quote).some(declaresUnadjustedBasis))&&
     [price,quote.price,quote.upperLimit,quote.lowerLimit,...(limitPrice===undefined?[]:[limitPrice])].some(value=>!(priceToTickCents(value)>0))){
    const error=Error('明确未复权A股的成交、委托和涨跌停价格须为安全整数分');
    if(executionKind==='research-manual')error.reasonCodes=['PAPER_INVALID_PRICE_TICK'];
    throw error;
  }
  // timestamp is the existing validated quote clock. Do not borrow a later clock.
  const quoteAt = quote?.quoteAt ?? quote?.timestamp;
  if (quote?.quoteAt != null && quote.quoteAt !== quote.timestamp) throw Error('报价原始时点字段冲突');
  const source = quote?.source ?? null;
  const provider = quote?.quoteSource ?? quote?.provider ?? null;
  if (quote?.quoteSource != null && quote?.provider != null && quote.quoteSource !== quote.provider) throw Error('报价来源字段冲突');
  const mode = quote?.mode ?? (source === 'simulated' ? 'simulated' : source === 'imported' ? 'imported' : provider ? 'public-live-unverified' : 'unknown');
  const payload = {schemaVersion: 1, executionKind, executionAt, quoteAt,
    receivedAt: quote?.receivedAt ?? null, source, provider, mode,
    symbol, tradeDate, price, quotePrice: quote?.price, volumeUnit: quote?.volumeUnit, volume: quote?.volume,
    upperLimit: quote?.upperLimit, lowerLimit: quote?.lowerLimit,
    suspended: quote?.suspended, tradable: quote?.tradable,
    inputProvenance:quote?.inputProvenance==null?null:JSON.parse(JSON.stringify(validateInputProvenance(quote.inputProvenance))),
    // This is persisted research evidence, never a reusable execution approval.
    verifiedLive: false, canTrade: false};
  const selection=candidateReceiptOf(quote);
  if(selection)payload.candidateReceipt=selection;
  const value = {...payload, fingerprint: fingerprint(payload)};
  validateFillEvidence(value);
  return value;
}

function fillEvidenceOf(event) {
  if (event?.fillEvidence == null) return null;
  return validateFillEvidence(event.fillEvidence, {
    side: event.side, symbol: event.symbol, tradeDate: event.tradeDate ?? event.date,
    price: event.price, executionAt: event.timestamp ?? event.executionAt});
}

function executionTimeOf(event) {
  const evidence = fillEvidenceOf(event);
  const at = evidence?.executionAt ?? event?.timestamp ?? event?.executionAt;
  const date = event?.tradeDate ?? event?.date;
  return timestamp(at) && (!date || aShareCalendarDate(at) === date) ? at : null;
}

module.exports = {executionQuoteLayers, declaresUnadjustedBasis, requireConsistentExecutionQuote, requireExecutionWindow, createFillEvidence, validateFillEvidence, fillEvidenceOf, executionTimeOf};
