// 15号蒸馏：回测/模拟撮合/事前风控（独立实现，只借鉴成熟框架公开机制）
// 借鉴来源（机制，非代码）：vn.py 事前风控（流量/单量/撤单上限，MIT）、
// LEAN 事件驱动数据订阅与订单状态机（Apache-2.0）、RQAlpha/Backtrader
// 次根撮合与交易日历语义（RQAlpha 非商用、Backtrader GPL-3.0，均不复制代码）。
// 红线：信号确认时刻之前的数据不得成交；涨跌停/停牌不成交；
// T+1 可卖量、现金、整手（买入100股）事前拦截；缺数据=未判定不放行。
import { derivePaperOrder } from './muse-core-order.mjs';
import { tradeCost } from './takeover-04.mjs';
import { payloadRejection, isStrictDateString } from './muse-wiring-state.mjs';
import { validateSnapshot } from './muse-distill-core.mjs';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const bad = (reason) => ({ ok: false, verdict: 'rejected', reason });
const und = (reason) => ({ ok: false, verdict: 'undetermined', reason });

// 唯一事前风控门（重叠裁决1，2026-12-19）：15 号版为正式口径，
// core.preTradeCheck 已标 legacy 禁正式入口。core 独有三项以可选
// ctx 并入本函数：snapshot 快照新鲜门（validateSnapshot，stale/
// 未来/拒绝阻断、缺失未判定）、suspended/limitLocked 停牌涨跌停
// 锁定、buyFrozen/sellFrozen 冻结扣减（ctx 或 account 任一处声明，
// 两处冲突未判定）。ctx 不传时历史回放口径不变（不强制新鲜门）；
// 正式/盘中入口必须传 snapshot+suspended/limitLocked+冻结证据。
// 给了但畸形（非布尔/负冻结/冻结超账户）一律未判定不放行，不填零。
// 红队 H1（2026-12-19）：快照门必须绑定本股——snapshot.code
// （可带 sh/sz/bj 前缀）须与订单 code 一致、snapshot.price 须为
// 本股正价且订单价偏离报价 >50% 未判定（胖手指/串股证据不足，
// 非策略阈值）；新鲜度只认宿主时钟 Date.now()，ctx.nowMs 与宿主
// 差 >15 秒视为时点回拨/自报时钟未判定，ctx.maxAgeMs 只能收紧
// 不能放大超过定版 15 秒。历史回放不传 snapshot，不受此门影响。
const SNAPSHOT_MAX_AGE_MS = 15_000;
const canonCode = (c) => {
  const m = typeof c === 'string'
    ? /^(?:sh|sz|bj)?(\d{6})$/i.exec(c.trim()) : null;
  return m ? m[1] : null;
};
export function preTradeRiskCheck(order = {}, account = {}, limits = {}, ctx = {}) {
  const { code, side, qty, price, at } = order ?? {};
  const acct = account && typeof account === 'object' ? account : {};
  if (!code || !['buy', 'sell'].includes(side) || !Number.isSafeInteger(qty) || qty <= 0 || !fin(price) || price <= 0 || !fin(at)) return und('order-incomplete');
  if (ctx == null || typeof ctx !== 'object' || Array.isArray(ctx)) return und('risk-ctx-invalid');
  for (const k of ['suspended', 'limitLocked', 'limitUp', 'limitDown'])
    if (ctx[k] != null && typeof ctx[k] !== 'boolean') return und(`risk-ctx-invalid:${k}`);
  if (ctx.snapshot !== undefined) {
    if (!ctx.snapshot || typeof ctx.snapshot !== 'object' || Array.isArray(ctx.snapshot))
      return und('quote-snapshot-missing');
    // 绑定本股：无 code/串股的新鲜快照不得放行本单（H1 原反例：
    // 000001 新鲜快照放行 600000 以 999 元买入）。
    const snapCode = canonCode(ctx.snapshot.code);
    if (!snapCode) return und('quote-snapshot-code-unbound');
    if (snapCode !== canonCode(code))
      return bad('quote-snapshot-cross-stock');
    if (!fin(ctx.snapshot.price) || ctx.snapshot.price <= 0)
      return und('quote-snapshot-price-unbound');
    if (Math.abs(price - ctx.snapshot.price) > ctx.snapshot.price * 0.5)
      return und('quote-price-deviation-unverified');
    // 时点不可回拨：新鲜度以宿主时钟为准，调用方 nowMs 只能作
    // 一致性申报（与宿主差 >15 秒即回拨/自报，未判定）；订单时点
    // 在宿主未来 >15 秒同样未判定。maxAgeMs 只能收紧、不能放大。
    const hostNowMs = Date.now();
    if (ctx.nowMs !== undefined &&
        (!fin(ctx.nowMs) || Math.abs(ctx.nowMs - hostNowMs) > SNAPSHOT_MAX_AGE_MS))
      return und('risk-clock-rollback');
    if (at > hostNowMs + SNAPSHOT_MAX_AGE_MS)
      return und('risk-clock-rollback');
    if (ctx.maxAgeMs !== undefined &&
        (!fin(ctx.maxAgeMs) || ctx.maxAgeMs <= 0))
      return und('risk-max-age-invalid');
    const v = validateSnapshot(ctx.snapshot, {
      nowMs: hostNowMs,
      maxAgeMs: Math.min(ctx.maxAgeMs ?? SNAPSHOT_MAX_AGE_MS,
        SNAPSHOT_MAX_AGE_MS) });
    if (!v.ok) return v.state === 'missing'
      ? und('quote-snapshot-missing') : bad(`quote-not-fresh:${v.state}`);
  }
  if (ctx.suspended === true) return bad('suspended');
  if (ctx.limitLocked === true) return bad('limit-locked');
  if (side === 'buy' && ctx.limitUp === true) return bad('limit-up-locked');
  if (side === 'sell' && ctx.limitDown === true) return bad('limit-down-locked');
  // 冻结扣减：ctx 与 account 双声明须一致，冲突不任选一处。
  const frozenOf = (key) => {
    const a = ctx[key], b = acct[key];
    if (a != null && b != null && a !== b) return { conflict: true };
    return { value: a ?? b ?? 0 };
  };
  const buyFrozen = frozenOf('buyFrozen'), sellFrozen = frozenOf('sellFrozen');
  if (buyFrozen.conflict || sellFrozen.conflict) return und('frozen-conflict');
  if (!fin(buyFrozen.value) || buyFrozen.value < 0) return und('buy-frozen-invalid');
  if (!Number.isSafeInteger(sellFrozen.value) || sellFrozen.value < 0) return und('sell-frozen-invalid');
  const effectiveCash = fin(acct.cash) ? acct.cash - buyFrozen.value : acct.cash;
  const effectiveSellable = Number.isSafeInteger(acct.sellableQty)
    ? acct.sellableQty - sellFrozen.value : acct.sellableQty;
  if (side === 'buy' && fin(acct.cash) && buyFrozen.value > acct.cash)
    return und('buy-frozen-exceeds-cash');
  if (side === 'sell' && Number.isSafeInteger(acct.sellableQty) && sellFrozen.value > acct.sellableQty)
    return und('sell-frozen-exceeds-sellable');
  if (side === 'buy' && qty % 100 !== 0) return bad('buy-lot-100');
  // A股卖出碎股（非整手）只能一次性全部卖出：可卖600卖50放行是
  // 红队反例；可卖50卖50（清仓碎股）、可卖650卖650合法，
  // 可卖650卖550不合法（须卖500整手或650全清）。清仓口径按
  // 扣冻结后的有效可卖量计（冻结部分本就卖不了）。
  if (side === 'sell' && qty % 100 !== 0 && fin(effectiveSellable) && qty !== effectiveSellable)
    return bad('sell-odd-lot-must-clear-all');
  // 只要求与方向相关的账户证据：买入须现金、卖出须 T+1 可卖量；
  // 买入时可卖量未知（双账 sellableQty=null）不误杀，卖出时现金
  // 未知不误杀。相关证据缺失仍未判定不放行。
  if (side === 'buy' && !fin(acct.cash)) return und('account-incomplete');
  if (side === 'sell' && (!Number.isSafeInteger(acct.sellableQty) || acct.sellableQty < 0)) return und('account-incomplete');
  if (side === 'buy' && qty * price > effectiveCash) return bad('insufficient-cash');
  if (side === 'sell' && qty > effectiveSellable) return bad('t1-sellable-exceeded');
  const { maxOrderQty, maxOrdersPerMinute, ordersLastMinute, maxCancelsPerMinute, cancelsLastMinute } = limits;
  if (fin(maxOrderQty) && qty > maxOrderQty) return bad('order-qty-cap');
  if (fin(maxOrdersPerMinute) && fin(ordersLastMinute) && ordersLastMinute >= maxOrdersPerMinute) return bad('order-flow-cap');
  if (fin(maxCancelsPerMinute) && fin(cancelsLastMinute) && cancelsLastMinute >= maxCancelsPerMinute) return bad('cancel-flow-cap');
  return { ok: true, verdict: 'allowed', reason: null };
}

// 次根撮合：只能用信号确认后第一根已完成K的开盘价（可加滑点），
// 同根/确认前K、未完成K、停牌、涨停买/跌停卖一律不成交，不造价。
export function nextBarFill(signal = {}, bars = [], opts = {}) {
  const { side, qty, confirmedAt } = signal;
  if (!['buy', 'sell'].includes(side) || !Number.isSafeInteger(qty) || qty <= 0 || !fin(confirmedAt) || !Array.isArray(bars)) return und('signal-incomplete');
  // 滑点显式校验：给了就须合法，不得静默归零；>=100%（10000bps）
  // 卖出成交价<=0（200% 时为负价，红队反例），买卖同口径拒绝。
  if (opts.slippageBps != null &&
      (!fin(opts.slippageBps) || opts.slippageBps < 0 || opts.slippageBps >= 10000))
    return und('slippage-out-of-range');
  // 次根 = 确认后 startAt 最小的一根，与数组顺序无关（未排序时
  // find 会取到更晚的K，红队反例）；同刻多根口径冲突未判定，
  // 不任选一根造价。
  const candidates = bars.filter((b) => b && fin(b.startAt) && b.startAt >= confirmedAt);
  if (!candidates.length) return und('no-next-bar');
  const nextAt = Math.min(...candidates.map((b) => b.startAt));
  const sameAt = candidates.filter((b) => b.startAt === nextAt);
  const bar = sameAt[0];
  if (sameAt.length > 1 && sameAt.some((b) =>
      b.open !== bar.open || b.completed !== bar.completed ||
      (b.suspended === true) !== (bar.suspended === true)))
    return und('next-bar-conflict');
  if (bar.completed !== true) return und('bar-forming');
  if (bar.suspended === true || !fin(bar.open) || bar.open <= 0) return bad('suspended-or-no-price');
  if (side === 'buy' && bar.limitUp === true) return bad('limit-up-no-fill');
  if (side === 'sell' && bar.limitDown === true) return bad('limit-down-no-fill');
  const slip = fin(opts.slippageBps) ? opts.slippageBps / 10000 : 0;
  const fillPrice = bar.open * (side === 'buy' ? 1 + slip : 1 - slip);
  if (!fin(fillPrice) || fillPrice <= 0) return und('fill-price-invalid');
  return { ok: true, verdict: 'filled', fillPrice, fillAt: bar.startAt, basis: 'next-completed-bar-open', slippageBps: slip * 10000 };
}

// 模拟双账闭环（隔离验证，零真实交易）：
// 双账 ready 组装订单（derivePaperOrder，真实意图/串股/旧账在此拒绝）
// → 事前风控（现金/T+1/整手/流量，findings 不吞单但阻断撮合）
// → 次根撮合（防未来/涨跌停/停牌，成交价须守限价）
// → 费用后现金复核（tradeCost，买入金额+费用不得超可用现金）
// → 账目投影（只投影不落账：买入新股 T+1 不进可卖量）。
// 全程 execution='none-evidence-only'、countsAsReal=false，
// 无网络/下单/写操作；投影不是成交回执，不冒充真实账本变更。
export function simulatePaperOrderLoop(input = {}) {
  const inp = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const base = { execution: 'none-evidence-only', countsAsReal: false,
    acceptance: 'not-formally-accepted', fill: null, projection: null };
  const derived = derivePaperOrder(inp);
  if (derived.status !== 'ok' || !derived.order)
    return { ...base, ok: false, stage: 'dual-ledger', verdict: derived.status,
      reasons: derived.reasons, order: null };
  const order = derived.order;
  const risk = preTradeRiskCheck(
    { code: order.code, side: order.side, qty: order.qty,
      price: order.price, at: inp.confirmedAt },
    { cash: order.availableCash, sellableQty: order.sellableQty },
    inp.limits ?? {},
    // 盘中/正式口径证据（快照新鲜/停牌涨跌停/冻结）由调用方显式
    // 注入 riskCtx；availableCash/sellableQty 已是可用口径，不在此
    // 重复扣冻结。未注入时维持隔离回放口径，不冒充盘中已验。
    inp.riskCtx ?? {});
  if (!risk.ok || derived.findings.length)
    return { ...base, ok: false, stage: 'pre-trade-risk',
      verdict: risk.ok ? 'rejected' : risk.verdict,
      reasons: [...derived.findings, ...(risk.ok ? [] : [risk.reason])], order };
  if (!Array.isArray(inp.bars) || payloadRejection({ bars: inp.bars }))
    return { ...base, ok: false, stage: 'next-bar-fill',
      verdict: 'undetermined', reasons: ['bars-missing-or-rejected'], order };
  const crossed = inp.bars.some((b) => b && b.code != null &&
    String(b.code) !== order.code);
  if (crossed)
    return { ...base, ok: false, stage: 'next-bar-fill', verdict: 'rejected',
      reasons: ['bar-cross-stock'], order };
  const fill = nextBarFill(
    { side: order.side, qty: order.qty, confirmedAt: inp.confirmedAt },
    inp.bars, { slippageBps: inp.slippageBps });
  if (!fill.ok)
    return { ...base, ok: false, stage: 'next-bar-fill',
      verdict: fill.verdict, reasons: [fill.reason], order };
  // 限价保护：次根开盘越过限价不成交，不以市价冒充限价单成交。
  if ((order.side === 'buy' && fill.fillPrice > order.price) ||
      (order.side === 'sell' && fill.fillPrice < order.price))
    return { ...base, ok: false, stage: 'next-bar-fill', verdict: 'rejected',
      reasons: [`limit-not-met:fill${fill.fillPrice}-vs-limit${order.price}`], order };
  const amount = Math.round(order.qty * fill.fillPrice * 100) / 100;
  const cost = tradeCost(amount, order.side, inp.rates ?? {});
  if (!fin(cost.value))
    return { ...base, ok: false, stage: 'fee-check', verdict: 'undetermined',
      reasons: ['trade-cost-unverifiable'], order };
  const fee = Math.round(cost.value * 100) / 100;
  if (order.side === 'buy' && amount + fee > order.availableCash)
    return { ...base, ok: false, stage: 'fee-check', verdict: 'rejected',
      reasons: [`insufficient-cash-incl-fees:${amount}+${fee}>${order.availableCash}`],
      order };
  const projection = {
    cashAfter: Math.round((order.side === 'buy'
      ? order.availableCash - amount - fee
      : order.availableCash + amount - fee) * 100) / 100,
    // T+1：买入新股当日不可卖，可卖量不变；卖出扣减可卖量。
    sellableAfter: order.sellableQty == null ? null
      : order.side === 'buy' ? order.sellableQty
      : order.sellableQty - order.qty,
    persisted: false,
    note: '隔离投影未落账，非成交回执',
  };
  return { ...base, ok: true, stage: 'filled-projection', verdict: 'filled',
    reasons: [], order,
    fill: { fillPrice: fill.fillPrice, fillAt: fill.fillAt, amount, fee,
      basis: fill.basis, slippageBps: fill.slippageBps },
    projection };
}

// 真实历史K回放对账（隔离模拟，零真实交易）：
// 输入 bars 必须是带 day 的真实历史K（调用方标注来源），本函数不
// 生成、不补齐任何行情：确认日不在 bars、无次根K（如样本末日确认）
// 一律未判定，绝不拿收盘价冒充次根开盘、绝不虚构下一交易日。
// 逐笔：事前风控 → 次根开盘撮合（nextBarFill）→ 限价保护 →
// tradeCost 费用 → 现金/持仓/可卖投影（买入次日才进可卖，T+1）
// → 对账 checks（成交价=次根开盘、金额分位守恒、现金守恒、
// OHLC 区间、量手/股口径差披露）。任一笔阻断即停在该笔，
// 后续不跑（账目已分歧不继续造价）。投影 persisted:false。
const cent = (v) => Math.round(v * 100) / 100;
export function replayPaperHistory(input = {}) {
  const inp = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const base = { execution: 'none-evidence-only', countsAsReal: false,
    acceptance: 'not-formally-accepted', persisted: false, entries: [] };
  const { code, bars, intents, initialCash } = inp;
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) ||
      !Array.isArray(bars) || !bars.length || !Array.isArray(intents) ||
      !fin(initialCash) || initialCash < 0)
    return { ...base, ok: false, verdict: 'undetermined', reason: 'replay-input-incomplete' };
  if (payloadRejection({ bars }) || payloadRejection({ intents }))
    return { ...base, ok: false, verdict: 'undetermined', reason: 'replay-payload-rejected' };
  // K线完整性：day 唯一且严格递增、OHLC 有限正数且开/收在高低区间内；
  // 量手/股双口径都在时差须在手取整容差内（<=50股），超差=口径冲突。
  const seenDays = new Set();
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    // day 须真实日历日（2026-02-30 曾放行回放）；声明了 barState
    // 的K须已完成，未完成（forming）K不得作次根成交价。
    if (!b || typeof b.day !== 'string' || !isStrictDateString(b.day) ||
        (b.barState != null && b.barState !== 'closed') ||
        seenDays.has(b.day) ||
        (i > 0 && b.day <= bars[i - 1].day) ||
        ![b.open, b.high, b.low, b.close].every((v) => fin(v) && v > 0) ||
        b.low > Math.min(b.open, b.close) || b.high < Math.max(b.open, b.close) ||
        (b.code != null && String(b.code) !== code))
      return { ...base, ok: false, verdict: 'undetermined', reason: `bar-invalid:${b?.day ?? i}` };
    seenDays.add(b.day);
    if (fin(b.volumeHands) && fin(b.volumeShares) &&
        Math.abs(b.volumeHands * 100 - b.volumeShares) > 50)
      return { ...base, ok: false, verdict: 'undetermined', reason: `bar-volume-unit-conflict:${b.day}` };
  }
  let cash = cent(initialCash);
  let holdings = Number.isSafeInteger(inp.initialHoldings) ? inp.initialHoldings : 0;
  let sellable = Number.isSafeInteger(inp.initialSellable) ? inp.initialSellable : 0;
  if (holdings < 0 || sellable < 0 || sellable > holdings)
    return { ...base, ok: false, verdict: 'undetermined', reason: 'initial-position-invalid' };
  // 买入批次按成交日登记，跨到更晚交易日才解锁可卖（T+1）。
  const pendingUnlock = [];
  const entries = [];
  for (const intent of intents) {
    const idx = bars.findIndex((b) => b.day === intent?.confirmedDay);
    if (idx < 0)
      return { ...base, entries, ok: false, verdict: 'undetermined',
        reason: `confirmed-day-not-in-bars:${intent?.confirmedDay ?? 'missing'}` };
    const next = bars[idx + 1];
    if (!next)
      return { ...base, entries, ok: false, verdict: 'undetermined',
        reason: `no-next-bar-in-sample:${intent.confirmedDay}` };
    for (let i = pendingUnlock.length - 1; i >= 0; i--)
      if (pendingUnlock[i].fillDay < next.day) {
        sellable += pendingUnlock[i].qty; pendingUnlock.splice(i, 1);
      }
    const risk = preTradeRiskCheck(
      { code, side: intent.side, qty: intent.qty,
        price: intent.limitPrice, at: idx },
      { cash, sellableQty: sellable }, inp.limits ?? {});
    if (!risk.ok)
      return { ...base, entries, ok: false, verdict: risk.verdict,
        reason: `pre-trade-risk:${risk.reason}` };
    const fill = nextBarFill(
      { side: intent.side, qty: intent.qty, confirmedAt: idx + 1 },
      bars.map((b, i) => ({ startAt: i, open: b.open, completed: true,
        suspended: b.suspended === true, limitUp: b.limitUp === true,
        limitDown: b.limitDown === true })),
      { slippageBps: inp.slippageBps });
    if (!fill.ok)
      return { ...base, entries, ok: false, verdict: fill.verdict, reason: fill.reason };
    if ((intent.side === 'buy' && fill.fillPrice > intent.limitPrice) ||
        (intent.side === 'sell' && fill.fillPrice < intent.limitPrice))
      return { ...base, entries, ok: false, verdict: 'rejected',
        reason: `limit-not-met:fill${fill.fillPrice}-vs-limit${intent.limitPrice}` };
    const amount = cent(intent.qty * fill.fillPrice);
    const cost = tradeCost(amount, intent.side, inp.rates ?? {});
    if (!fin(cost.value))
      return { ...base, entries, ok: false, verdict: 'undetermined', reason: 'trade-cost-unverifiable' };
    const fee = cent(cost.value);
    if (intent.side === 'buy' && amount + fee > cash)
      return { ...base, entries, ok: false, verdict: 'rejected',
        reason: `insufficient-cash-incl-fees:${amount}+${fee}>${cash}` };
    const cashBefore = cash;
    cash = cent(intent.side === 'buy' ? cash - amount - fee : cash + amount - fee);
    if (intent.side === 'buy') {
      holdings += intent.qty;
      pendingUnlock.push({ fillDay: next.day, qty: intent.qty });
    } else { holdings -= intent.qty; sellable -= intent.qty; }
    const checks = {
      fillEqualsNextOpen: fill.fillPrice === cent(next.open * (1 +
        (intent.side === 'buy' ? 1 : -1) * ((inp.slippageBps ?? 0) / 10000))) ||
        Math.abs(fill.fillPrice - next.open) < 1e-9 && !inp.slippageBps,
      amountConserved: Math.round(amount * 100) ===
        Math.round(intent.qty * fill.fillPrice * 100),
      cashConserved: cash === cent(intent.side === 'buy'
        ? cashBefore - amount - fee : cashBefore + amount - fee),
      sellableWithinHoldings: sellable >= 0 && sellable <= holdings,
      barOhlcConsistent: next.low <= Math.min(next.open, next.close) &&
        next.high >= Math.max(next.open, next.close),
      volumeUnitDiffShares: fin(next.volumeHands) && fin(next.volumeShares)
        ? next.volumeHands * 100 - next.volumeShares : null,
    };
    if (!checks.amountConserved || !checks.cashConserved ||
        !checks.sellableWithinHoldings || !checks.barOhlcConsistent)
      return { ...base, entries, ok: false, verdict: 'undetermined',
        reason: `reconciliation-failed:${next.day}` };
    entries.push({ confirmedDay: intent.confirmedDay, fillDay: next.day,
      side: intent.side, qty: intent.qty, limitPrice: intent.limitPrice,
      fillPrice: fill.fillPrice, amount, fee,
      feeBreakdown: { commission: cent(cost.commission),
        stamp: cent(cost.stamp), transfer: cent(cost.transfer) },
      cashBefore, cashAfter: cash, holdingsAfter: holdings,
      sellableAfter: sellable, checks });
  }
  return { ...base, entries, ok: true, verdict: 'replayed',
    finalProjection: { cash, holdings, sellable,
      pendingT1Qty: pendingUnlock.reduce((s, p) => s + p.qty, 0),
      lastBarDay: bars[bars.length - 1].day,
      lastClose: bars[bars.length - 1].close } };
}
