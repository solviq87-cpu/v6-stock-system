'use strict';
/** Deterministic offline paper-order lifecycle reducer. No broker/network/account writes. */
const crypto = require('node:crypto');
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const TERMINAL = new Set(['filled', 'canceled', 'rejected']);
const ALLOWED = {
  pending: new Set(['partial', 'filled', 'canceled', 'rejected']),
  partial: new Set(['partial', 'filled', 'canceled']),
  filled: new Set(), canceled: new Set(), rejected: new Set()
};

// Preserve scalar legacy numeric strings, but never convert arrays, booleans,
// null, or arbitrary objects into order/price/sequence evidence.
const numeric = value => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) ? Number(value) : NaN;
const identifier = value => typeof value === 'string' && value.trim() ? value : Number.isSafeInteger(value) && value > 0 ? String(value) : '';
function reducePaperOrderEvents(order, events, { averagePriceVersion = 2 } = {}) {
  if (averagePriceVersion !== 1 && averagePriceVersion !== 2) throw new Error('成交均价计算版本无效');
  if (!order || typeof order !== 'object' || Array.isArray(order)) throw new Error('订单对象无效');
  const quantity = numeric(order.quantity);
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || (quantity % 100 !== 0 && !(order.side==='sell'&&order.liquidateOddLot===true))) throw new Error('订单数量必须为正整数手');
  if (!Array.isArray(events)) throw new Error('订单事件必须为数组');
  const state = {
    orderId: identifier(order.orderId), symbol: identifier(order.symbol), side: order.side,
    quantity, status: 'pending', filledQuantity: 0, remainingQuantity: quantity,
    averageFillPrice: 0, fills: [], events: [], lastSequence: 0,
    ...(averagePriceVersion === 2 ? { averagePriceVersion: 2 } : {})
  };
  if (!state.orderId || !/^\d{6}$/.test(state.symbol) || !['buy', 'sell'].includes(state.side)) throw new Error('订单标识、股票代码或方向无效');
  const seen = new Map();
  let fillNotional = 0, notionalCorrection = 0;
  for (const event of events) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) throw new Error('订单事件格式无效');
    const id = identifier(event.eventId);
    const sequence = numeric(event.sequence);
    if (!id) throw new Error('订单事件缺少 eventId');
    const eventHash = hash(event);
    if (seen.has(id)) {
      if (seen.get(id) !== eventHash) throw new Error('相同 eventId 对应不同事件内容，拒绝幂等冲突');
      continue; // Only an identical event is an idempotent replay.
    }
    if (!Number.isSafeInteger(sequence) || sequence <= state.lastSequence) throw new Error('订单事件序号必须严格递增');
    if (TERMINAL.has(state.status)) throw new Error('终态订单不能继续变更');
    const type = event.type;
    if (type === 'fill') {
      const qty = numeric(event.quantity), price = numeric(event.price);
      if (!Number.isSafeInteger(qty) || qty <= 0 || (qty % 100 !== 0 && !(order.side==='sell'&&order.liquidateOddLot===true))) throw new Error('成交数量必须为正整数手');
      if (!Number.isFinite(price) || price <= 0) throw new Error('成交价格无效');
      if (Object.hasOwn(event, 'fee') && (!Number.isFinite(numeric(event.fee)) || numeric(event.fee) < 0)) throw new Error('成交费用无效');
      if (qty > state.remainingQuantity) throw new Error('成交数量超过剩余委托数量');
      // V1 is retained only for verifying original persisted fingerprints.
      // New events derive the displayed average from all original fill values,
      // never from an already rounded displayed price. Compensated addition
      // keeps long partial-fill histories from accumulating avoidable error.
      const oldValue = averagePriceVersion === 1 ? state.averageFillPrice * state.filledQuantity : fillNotional;
      const fillValue = qty * price;
      const correctedValue = averagePriceVersion === 1 ? fillValue : fillValue - notionalCorrection;
      const totalValue = oldValue + correctedValue;
      const nextQuantity = state.filledQuantity + qty;
      const average = Math.round((totalValue / nextQuantity + Number.EPSILON) * 10000) / 10000;
      if (![oldValue, fillValue, totalValue, average].every(Number.isFinite) || average <= 0) throw new Error('成交金额或均价超出有效计算范围');
      if (averagePriceVersion === 2) {
        notionalCorrection = (totalValue - oldValue) - correctedValue;
        fillNotional = totalValue;
      }
      state.filledQuantity = nextQuantity;
      state.remainingQuantity -= qty;
      state.averageFillPrice = average;
      state.fills.push({ eventId: id, sequence, quantity: qty, price, date: event.date || null });
      state.status = state.remainingQuantity === 0 ? 'filled' : 'partial';
    } else if (type === 'cancel') {
      if (state.status === 'pending' || state.status === 'partial') state.status = 'canceled';
      else throw new Error('当前订单不能撤销');
    } else if (type === 'reject') {
      if (state.filledQuantity > 0) throw new Error('已有部分成交的订单不能整体拒单');
      state.status = 'rejected';
      state.rejectReason = String(event.reason || '未提供拒单原因').slice(0, 240);
    } else {
      throw new Error(`未知订单事件类型：${String(type)}`);
    }
    state.lastSequence = sequence;
    state.events.push({ eventId: id, sequence, type, statusAfter: state.status });
    seen.set(id, eventHash);
  }
  state.terminal = TERMINAL.has(state.status);
  state.paperOnly = true;
  state.brokerConnected = false;
  state.accountMutated = false;
  state.fingerprint = hash(state);
  return state;
}

// Old records contain no arithmetic marker. A read must replay their exact
// original algorithm without rewriting the journal or its fingerprints. The
// caller still compares the complete rebuilt state/fingerprint to the record.
function rebuildPaperOrderState(order, events, state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('订单状态无效');
  const marked = Object.hasOwn(state, 'averagePriceVersion');
  if (marked && state.averagePriceVersion !== 2) throw new Error('成交均价计算版本无效');
  return reducePaperOrderEvents(order, events, { averagePriceVersion: marked ? 2 : 1 });
}
module.exports = { reducePaperOrderEvents, rebuildPaperOrderState };
