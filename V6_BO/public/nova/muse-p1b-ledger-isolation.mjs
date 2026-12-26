// 绯曜 #1149 任务7 · P1-B 持仓 FN022–FN032 + 模拟盘 FN035–FN039
// 账本隔离闭环（2026-12-19，本地新建，未推送/未合并/未部署/不签收）。
//
// 背景：16 条在 wiring-runtime 中全绑通用 reconcileLedgers（编号映射
// 冒充逐条实现）；p1b82 隔离层已有浅层状态机，但存在：qty 非整数、
// update qty=0 留僵尸仓、no-op 仍 bump revision、removeMany 重复码、
// 锁定仓可直接删/清、cfg 任意键静默吞、check 缺阈值/缺价仍报 ok、
// paper 未初始化可 reset（cash=null 冒充执行）、setInitialKeep 只改
// 本金不调现金破坏权益恒等、repairPositions 只报单向 diff 且不核
// 成本/现金、archivePhantom 把未结算已卖出交易当虚假归档删证据、
// 持仓与模拟盘共用同一 revision 互相干扰、快照/回读无权限校验。
// 本模块逐条补深闭环，只新增文件，不改 p1b82/runtime/正式入口：
//  1) 双账隔离：holdings 与 paper 各自 revision/幂等域/审计链，
//     一账写入不 bump 另一账、不改另一账任何字段；账号间全隔离，
//     跨账号回读一律 receipt-not-found（不泄露存在性）。
//  2) 写闭环：route+method+action 与标题契约一致、权限只认可信
//     ctx.permissions（须 E）、载荷自报 actor/permissions 剥离、
//     载荷 accountId 与 ctx 不一致直接拒绝（串户尝试）、密钥键
//     递归剥离不回显；expectedRevision 必填（乐观并发，缺失/过期
//     拒绝）、idempotencyKey 必填（同键同载荷重放不重复执行、
//     同键异载荷冲突、失败不占键可重试）。
//  3) 原子性：全部校验先于任何变更，拒绝时账本指纹不变；
//     no-op（值未变/空清/重复归档）返回 unchanged-isolated 且
//     不 bump revision、不写审计。
//  4) 金额整数分、价格整数毫元（3 位小数，ETF 价位）、qty 安全
//     整数；亚分金额/浮点股数/非正成本一律拒绝，不四舍五入冒充。
//  5) 风险计算（FN030/031/032）：市值/盈亏/单仓权重/总仓位/集中
//     度逐仓复算；缺价、缺总资金、缺阈值时巡检状态恒 incomplete，
//     绝不报 ok；静默只抑制风险告警不隐藏缺价计数；巡检只出
//     隔离告警，notifySent 恒 false，不发真实通知。
//  6) 模拟盘恒等：equityAtCost = cash + Σqty*cost 恒可复算；
//     setInitialKeep 按本金差额同步调整现金（调后现金为负拒绝）；
//     repairPositions 双向 diff（新增/移除/改量/改成本）+ 可选
//     现金校准 + 交易账导入（供 FN039 闭环，tradeId 唯一校验）；
//     archivePhantom 只归档显式 phantom 标记，未结算无持仓者
//     只列 suspect 不删证据，归档区可回读、重复归档 no-op。
//  7) 审计链：每账 append-only 哈希链（seq/prevHash/hash），
//     verifyAudit 可复算；收据回读须同账号 + V/E 权限。
// 红线：isolated=true、countsAsReal=false、formallyAcceptedNew=0；
// 不操作真实账户、模拟账不冒充真实持仓、真实数据导入不做；
// 正式入口/真实回包/主工程签收仍属外部层，本模块不冒充完成。

// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { payloadRejection } from './muse-wiring-state.mjs';
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const BASE = Object.freeze({ isolated: true, countsAsReal: false,
  formallyAcceptedNew: 0, acceptance: 'not-formally-accepted',
  externalRemainder: '正式入口集成/真实回包/主工程签收' });
const SECRET_KEY = /pass(word)?|token|secret|credential|private|api[-_]?key/i;

// 金额→整数分（亚分拒绝）；价格→整数毫元（超 3 位小数拒绝）
const toCents = v => fin(v) && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6
  && Number.isSafeInteger(Math.round(v * 100))
  ? Math.round(v * 100) : null;
const toMilli = v => fin(v) && v > 0
  && Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6
  && Number.isSafeInteger(Math.round(v * 1000))
  ? Math.round(v * 1000) : null;
// qty*价格毫元须安全整数，防天文数字静默丢精度冒充账面金额
const amountSafe = (qty, milli) => Number.isSafeInteger(qty * milli);
const qtyOk = v => Number.isSafeInteger(v) && v > 0;

function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort()
    .map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? '"#undefined"';
}
function hash53(s, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
    ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
    ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0))
    .toString(16).padStart(14, '0');
}
const fpOf = v => `${hash53(canon(v), 1)}-${hash53(canon(v), 2)}`;
const clone = v => v === undefined ? undefined
  : JSON.parse(JSON.stringify(v));
function stripSecrets(v, stripped = []) {
  if (Array.isArray(v)) return v.map(x => stripSecrets(x, stripped));
  if (!isObj(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (SECRET_KEY.test(k)) { stripped.push(k); continue; }
    out[k] = stripSecrets(x, stripped);
  }
  return out;
}

// [ledger, route, action, 标题动作名]
const CONTRACTS = {
  FN022: ['holdings', '/api/holdings', 'add', 'holdings.add'],
  FN023: ['holdings', '/api/holdings', 'update', 'holdings.update'],
  FN024: ['holdings', '/api/holdings', 'remove', 'holdings.remove'],
  FN025: ['holdings', '/api/holdings', 'removeMany', 'holdings.removeMany'],
  FN026: ['holdings', '/api/holdings', 'clear', 'holdings.clear'],
  FN027: ['holdings', '/api/holdings', 'mute', 'holdings.mute'],
  FN028: ['holdings', '/api/holdings', 'setlocked', 'holdings.setlocked'],
  FN029: ['holdings', '/api/holdings', 'lock', 'holdings.lock'],
  FN030: ['holdings', '/api/holdings', 'capital', 'holdings.capital'],
  FN031: ['holdings', '/api/holdings', 'cfg', 'holdings.cfg'],
  FN032: ['holdings', '/api/holdings', 'check', 'holdings.check'],
  FN035: ['paper', '/api/paper', 'reset', 'paper.reset'],
  FN036: ['paper', '/api/paper', 'setInitial', 'paper.setInitial'],
  FN037: ['paper', '/api/paper', 'setInitialKeep', 'paper.setInitialKeep'],
  FN038: ['paper', '/api/paper', 'repairPositions', 'paper.repairPositions'],
  FN039: ['paper', '/api/paper', 'archivePhantomTrades',
    'paper.archivePhantomTrades'],
};
export const P1B_LEDGER_HOLDINGS_IDS = Object.freeze(
  Object.keys(CONTRACTS).filter(id => CONTRACTS[id][0] === 'holdings'));
export const P1B_LEDGER_PAPER_IDS = Object.freeze(
  Object.keys(CONTRACTS).filter(id => CONTRACTS[id][0] === 'paper'));
export const P1B_LEDGER_IDS = Object.freeze(Object.keys(CONTRACTS));
export function p1bLedgerContract(id) {
  const c = CONTRACTS[id];
  if (!c) return null;
  const [ledger, route, action, titleAction] = c;
  return { id, ledger, method: 'POST', route, action, titleAction,
    letter: 'E', mutating: id !== 'FN032' };
}

// 风控参数白名单与值域（未知键拒绝，不静默吞）
const CFG_SPEC = {
  maxDrawdownPct: [0, 100],        // 单仓相对成本最大回撤 %
  maxSinglePositionPct: [0, 100],  // 单仓市值/总资金 %
  maxTotalPositionPct: [0, 100],   // 总市值/总资金 %
};

// 持仓风险复算（纯函数）：缺价逐仓标 missing 不填零；总资金缺失/
// 为零时权重恒 null 不冒充 0%；阈值缺失列入 missingThresholds。
export function computeHoldingsRisk(holdings, capitalCents, cfg, prices) {
  const rows = [], missingPrices = [];
  let totalMvMilli = 0, totalCostMilli = 0, priced = 0;
  for (const h of holdings) {
    const costMilli = h.qty * h.costMilli;
    totalCostMilli += costMilli;
    const priceMilli = prices ? toMilli(prices[h.code]) : null;
    if (priceMilli === null) {
      missingPrices.push(h.code);
      rows.push({ code: h.code, qty: h.qty, cost: h.costMilli / 1000,
        price: null, marketValue: null, pnl: null, pnlPct: null,
        weightPct: null, muted: h.muted, locked: h.locked });
      continue;
    }
    priced++;
    const mvMilli = h.qty * priceMilli;
    totalMvMilli += mvMilli;
    rows.push({ code: h.code, qty: h.qty, cost: h.costMilli / 1000,
      price: priceMilli / 1000, marketValue: mvMilli / 1000,
      pnl: (mvMilli - costMilli) / 1000,
      pnlPct: (priceMilli / h.costMilli - 1) * 100,
      weightPct: capitalCents > 0
        ? mvMilli / 10 / capitalCents * 100 : null,
      muted: h.muted, locked: h.locked });
  }
  const complete = missingPrices.length === 0;
  const maxSingle = rows.filter(r => r.weightPct !== null)
    .reduce((m, r) => !m || r.weightPct > m.weightPct ? r : m, null);
  return {
    rows, missingPrices,
    totalCost: totalCostMilli / 1000,
    totalMarketValue: complete ? totalMvMilli / 1000 : null,
    totalPnl: complete ? (totalMvMilli - totalCostMilli) / 1000 : null,
    capital: capitalCents === null ? null : capitalCents / 100,
    totalPositionPct: complete && capitalCents > 0
      ? totalMvMilli / 10 / capitalCents * 100 : null,
    maxSingle: maxSingle
      ? { code: maxSingle.code, weightPct: maxSingle.weightPct } : null,
    overCapitalByCost: capitalCents !== null && capitalCents > 0
      ? totalCostMilli / 10 > capitalCents : null,
    missingThresholds: Object.keys(CFG_SPEC)
      .filter(k => !fin(cfg?.[k])),
    pricedCount: priced,
  };
}

export function createP1bLedgerIsolation() {
  const accounts = new Map();
  const freshLedger = () => ({ revision: 0, idem: new Map(),
    receipts: new Map(), audit: [] });
  const stateOf = acct => {
    if (!accounts.has(acct)) accounts.set(acct, {
      holdings: { ...freshLedger(), rows: new Map(),
        capitalCents: null, cfg: {} },
      paper: { ...freshLedger(), epoch: 0, initialCents: null,
        cashCents: null, positions: new Map(), trades: [],
        archivedTrades: [] },
    });
    return accounts.get(acct);
  };
  const reject = (id, code, extra = {}) => ({ id, ...BASE,
    state: 'rejected', error: code, ...extra });

  const holdingView = h => ({ code: h.code, qty: h.qty,
    cost: h.costMilli / 1000, muted: h.muted, locked: h.locked });
  const paperView = pp => {
    const positions = [...pp.positions.values()].map(h => ({
      code: h.code, qty: h.qty, cost: h.costMilli / 1000 }));
    const mvAtCostMilli = [...pp.positions.values()]
      .reduce((s, h) => s + h.qty * h.costMilli, 0);
    return { epoch: pp.epoch,
      initial: pp.initialCents === null ? null : pp.initialCents / 100,
      cash: pp.cashCents === null ? null : pp.cashCents / 100,
      positions,
      marketValueAtCost: mvAtCostMilli / 1000,
      equityAtCost: pp.cashCents === null ? null
        : pp.cashCents / 100 + mvAtCostMilli / 1000,
      trades: clone(pp.trades),
      archivedTrades: clone(pp.archivedTrades) };
  };

  // ---- 持仓 11 条：返回 {error} / {unchanged,result} / {result} ----
  function applyHoldings(id, hs, p) {
    const action = CONTRACTS[id][2];
    switch (action) {
      case 'add': {
        if (!code6(p.code)) return { error: 'code6-required' };
        if (!qtyOk(p.qty)) return { error: 'qty-not-positive-integer' };
        const costMilli = toMilli(p.cost);
        if (costMilli === null) return { error: 'cost-invalid' };
        if (!amountSafe(p.qty, costMilli))
          return { error: 'amount-overflow' };
        if (hs.rows.has(p.code)) return { error: 'holding-exists' };
        const h = { code: p.code, qty: p.qty, costMilli,
          muted: false, locked: false };
        hs.rows.set(p.code, h);
        const risk = computeHoldingsRisk([...hs.rows.values()],
          hs.capitalCents, hs.cfg, null);
        return { result: { holding: holdingView(h),
          totalCost: risk.totalCost,
          overCapitalByCost: risk.overCapitalByCost } };
      }
      case 'update': {
        if (!code6(p.code)) return { error: 'code6-required' };
        const h = hs.rows.get(p.code);
        if (!h) return { error: 'holding-not-found' };
        if (p.qty === undefined && p.cost === undefined)
          return { error: 'nothing-to-update' };
        let qty = h.qty, costMilli = h.costMilli;
        if (p.qty !== undefined) {
          if (!Number.isSafeInteger(p.qty) || p.qty < 0)
            return { error: 'qty-invalid' };
          qty = p.qty;
        }
        if (p.cost !== undefined) {
          costMilli = toMilli(p.cost);
          if (costMilli === null) return { error: 'cost-invalid' };
        }
        if (qty === 0) { // 清零即移除，不留僵尸仓；锁定仓须先解锁
          if (h.locked) return { error: 'holding-locked' };
          hs.rows.delete(p.code);
          return { result: { removed: p.code, viaQtyZero: true } };
        }
        if (!amountSafe(qty, costMilli))
          return { error: 'amount-overflow' };
        if (qty === h.qty && costMilli === h.costMilli)
          return { unchanged: true,
            result: { holding: holdingView(h) } };
        h.qty = qty; h.costMilli = costMilli;
        return { result: { holding: holdingView(h) } };
      }
      case 'remove': {
        if (!code6(p.code)) return { error: 'code6-required' };
        const h = hs.rows.get(p.code);
        if (!h) return { error: 'holding-not-found' };
        if (h.locked) return { error: 'holding-locked' };
        hs.rows.delete(p.code);
        return { result: { removed: p.code } };
      }
      case 'removeMany': {
        if (!Array.isArray(p.codes) || !p.codes.length
          || !p.codes.every(code6)) return { error: 'codes-required' };
        if (new Set(p.codes).size !== p.codes.length)
          return { error: 'codes-duplicated' };
        const missing = p.codes.filter(c => !hs.rows.has(c));
        if (missing.length)
          return { error: 'holding-not-found', missing };
        const locked = p.codes.filter(c => hs.rows.get(c).locked);
        if (locked.length) return { error: 'holding-locked', locked };
        p.codes.forEach(c => hs.rows.delete(c));
        return { result: { removed: [...p.codes] } };
      }
      case 'clear': {
        const locked = [...hs.rows.values()]
          .filter(h => h.locked).map(h => h.code);
        if (locked.length) return { error: 'holding-locked', locked };
        if (!hs.rows.size)
          return { unchanged: true, result: { cleared: 0 } };
        const n = hs.rows.size;
        hs.rows.clear(); // capital/cfg 保留，显式回读
        return { result: { cleared: n,
          capitalRetained: hs.capitalCents === null
            ? null : hs.capitalCents / 100,
          cfgRetained: clone(hs.cfg) } };
      }
      case 'mute': case 'setlocked': {
        if (!code6(p.code)) return { error: 'code6-required' };
        const h = hs.rows.get(p.code);
        if (!h) return { error: 'holding-not-found' };
        const field = action === 'mute' ? 'muted' : 'locked';
        if (typeof p[field] !== 'boolean')
          return { error: `${field}-not-boolean` };
        if (h[field] === p[field])
          return { unchanged: true,
            result: { holding: holdingView(h) } };
        h[field] = p[field];
        return { result: { holding: holdingView(h) } };
      }
      case 'lock': { // 快捷锁仓：只锁不解，载荷自报解锁拒绝
        if (!code6(p.code)) return { error: 'code6-required' };
        if (p.locked === false) return { error: 'lock-shortcut-lock-only' };
        const h = hs.rows.get(p.code);
        if (!h) return { error: 'holding-not-found' };
        if (h.locked)
          return { unchanged: true,
            result: { holding: holdingView(h) } };
        h.locked = true;
        return { result: { holding: holdingView(h) } };
      }
      case 'capital': {
        const cents = toCents(p.capital);
        if (cents === null || cents < 0)
          return { error: 'capital-invalid' };
        if (hs.capitalCents === cents)
          return { unchanged: true, result: { capital: cents / 100 } };
        hs.capitalCents = cents;
        const risk = computeHoldingsRisk([...hs.rows.values()],
          cents, hs.cfg, null);
        return { result: { capital: cents / 100,
          totalCost: risk.totalCost,
          costExposurePct: cents > 0
            ? risk.totalCost / (cents / 100) * 100 : null,
          overCapitalByCost: risk.overCapitalByCost } };
      }
      case 'cfg': {
        if (!isObj(p.cfg) || !Object.keys(p.cfg).length)
          return { error: 'cfg-required' };
        for (const [k, v] of Object.entries(p.cfg)) {
          if (!CFG_SPEC[k]) return { error: `cfg-unknown-key:${k}` };
          const [lo, hi] = CFG_SPEC[k];
          if (!fin(v) || v < lo || v > hi)
            return { error: `cfg-out-of-range:${k}` };
        }
        const next = { ...hs.cfg, ...p.cfg };
        if (canon(next) === canon(hs.cfg))
          return { unchanged: true, result: { cfg: clone(hs.cfg) } };
        hs.cfg = next;
        return { result: { cfg: clone(hs.cfg),
          missingThresholds: Object.keys(CFG_SPEC)
            .filter(k => !fin(hs.cfg[k])) } };
      }
      case 'check': { // 巡检：只出隔离告警，缺价/缺资金/缺阈值恒
        // incomplete 不报 ok；静默抑制风险告警但缺价仍计数。
        if (!isObj(p.prices)) return { error: 'prices-required' };
        for (const [c, v] of Object.entries(p.prices))
          if (!code6(c) || toMilli(v) === null)
            return { error: `price-invalid:${c}` };
        const risk = computeHoldingsRisk([...hs.rows.values()],
          hs.capitalCents, hs.cfg, p.prices);
        const alerts = [];
        let suppressed = 0;
        for (const r of risk.rows) {
          if (r.price === null) {
            alerts.push({ code: r.code, kind: 'price-missing' });
            continue;
          }
          const breaches = [];
          if (fin(hs.cfg.maxDrawdownPct)
            && r.pnlPct <= -hs.cfg.maxDrawdownPct)
            breaches.push({ kind: 'drawdown', pnlPct: r.pnlPct,
              thresholdPct: hs.cfg.maxDrawdownPct });
          if (fin(hs.cfg.maxSinglePositionPct)
            && r.weightPct !== null
            && r.weightPct > hs.cfg.maxSinglePositionPct)
            breaches.push({ kind: 'single-position-over',
              weightPct: r.weightPct,
              thresholdPct: hs.cfg.maxSinglePositionPct });
          if (r.muted) suppressed += breaches.length;
          else for (const b of breaches)
            alerts.push({ code: r.code, ...b });
        }
        if (hs.rows.size && hs.capitalCents === null)
          alerts.push({ kind: 'capital-missing' });
        if (fin(hs.cfg.maxTotalPositionPct)
          && risk.totalPositionPct !== null
          && risk.totalPositionPct > hs.cfg.maxTotalPositionPct)
          alerts.push({ kind: 'total-position-over',
            totalPositionPct: risk.totalPositionPct,
            thresholdPct: hs.cfg.maxTotalPositionPct });
        const incomplete = risk.missingPrices.length > 0
          || (hs.rows.size > 0 && hs.capitalCents === null)
          || risk.missingThresholds.length > 0;
        return { patrol: true, result: {
          status: incomplete ? 'incomplete'
            : alerts.length ? 'alerts' : 'ok',
          alerts, suppressedByMute: suppressed,
          missingPrices: risk.missingPrices,
          missingThresholds: risk.missingThresholds,
          risk: { totalMarketValue: risk.totalMarketValue,
            totalPnl: risk.totalPnl,
            totalPositionPct: risk.totalPositionPct,
            maxSingle: risk.maxSingle },
          notifySent: false, channel: 'isolated-none' } };
      }
      default: return { error: 'unhandled' };
    }
  }

  // ---- 模拟盘 5 条 ----
  function applyPaper(id, pp, p) {
    const action = CONTRACTS[id][2];
    switch (action) {
      case 'reset': {
        if (pp.initialCents === null)
          return { error: 'paper-not-initialized' };
        if (!pp.positions.size && !pp.trades.length
          && pp.cashCents === pp.initialCents)
          return { unchanged: true, result: { paper: paperView(pp) } };
        pp.epoch++;
        pp.cashCents = pp.initialCents;
        pp.positions.clear(); pp.trades = [];
        return { result: { paper: paperView(pp),
          archivedRetained: pp.archivedTrades.length } };
      }
      case 'setInitial': case 'setInitialKeep': {
        const cents = toCents(p.initial);
        if (cents === null || cents <= 0)
          return { error: 'initial-invalid' };
        if (action === 'setInitial') {
          if (pp.initialCents === cents && !pp.positions.size
            && !pp.trades.length && pp.cashCents === cents)
            return { unchanged: true,
              result: { paper: paperView(pp) } };
          pp.epoch++;
          pp.initialCents = cents; pp.cashCents = cents;
          pp.positions.clear(); pp.trades = [];
          return { result: { paper: paperView(pp),
            archivedRetained: pp.archivedTrades.length } };
        }
        // 只改本金：现金同步增减差额，权益恒等不破；现金转负拒绝
        if (pp.initialCents === null)
          return { error: 'paper-not-initialized' };
        const delta = cents - pp.initialCents;
        if (delta === 0)
          return { unchanged: true, result: { paper: paperView(pp) } };
        if (pp.cashCents + delta < 0)
          return { error: 'cash-would-go-negative' };
        pp.initialCents = cents;
        pp.cashCents += delta;
        return { result: { paper: paperView(pp),
          initialDelta: delta / 100 } };
      }
      case 'repairPositions': {
        if (pp.initialCents === null)
          return { error: 'paper-not-initialized' };
        if (!Array.isArray(p.ledgerPositions))
          return { error: 'ledger-positions-required' };
        const next = new Map();
        for (const x of p.ledgerPositions) {
          if (!isObj(x) || !code6(x.code)
            || !Number.isSafeInteger(x.qty) || x.qty < 0)
            return { error: 'ledger-position-invalid' };
          if (next.has(x.code))
            return { error: `ledger-position-duplicated:${x.code}` };
          if (x.qty === 0) continue; // 零仓行与无行等价
          const costMilli = toMilli(x.cost);
          if (costMilli === null)
            return { error: `ledger-position-cost-invalid:${x.code}` };
          if (!amountSafe(x.qty, costMilli))
            return { error: 'amount-overflow' };
          next.set(x.code, { code: x.code, qty: x.qty, costMilli });
        }
        let cashCents = pp.cashCents;
        if (p.cash !== undefined) {
          cashCents = toCents(p.cash);
          if (cashCents === null || cashCents < 0)
            return { error: 'cash-invalid' };
        }
        let trades = pp.trades;
        if (p.trades !== undefined) { // 交易账导入（FN039 闭环前置）
          if (!Array.isArray(p.trades))
            return { error: 'trades-invalid' };
          const seen = new Set();
          for (const t of p.trades) {
            if (!isObj(t) || !str(t.tradeId) || !code6(t.code)
              || !['buy', 'sell'].includes(t.side) || !qtyOk(t.qty)
              || toMilli(t.price) === null
              || (t.settled !== undefined
                && typeof t.settled !== 'boolean')
              || (t.phantom !== undefined
                && typeof t.phantom !== 'boolean'))
              return { error: 'trade-invalid' };
            if (seen.has(t.tradeId))
              return { error: `trade-duplicated:${t.tradeId}` };
            seen.add(t.tradeId);
          }
          trades = clone(p.trades);
        }
        const diffs = [];
        for (const [code, h] of next) {
          const before = pp.positions.get(code);
          if (!before) diffs.push({ code, kind: 'added',
            before: null, after: { qty: h.qty,
              cost: h.costMilli / 1000 } });
          else if (before.qty !== h.qty
            || before.costMilli !== h.costMilli)
            diffs.push({ code, kind: 'changed',
              before: { qty: before.qty,
                cost: before.costMilli / 1000 },
              after: { qty: h.qty, cost: h.costMilli / 1000 } });
        }
        for (const [code, h] of pp.positions)
          if (!next.has(code)) diffs.push({ code, kind: 'removed',
            before: { qty: h.qty, cost: h.costMilli / 1000 },
            after: null });
        if (cashCents !== pp.cashCents)
          diffs.push({ kind: 'cash', before: pp.cashCents / 100,
            after: cashCents / 100 });
        const tradesChanged = canon(trades) !== canon(pp.trades);
        if (!diffs.length && !tradesChanged)
          return { unchanged: true,
            result: { diffs: [], paper: paperView(pp) } };
        pp.positions = next; pp.cashCents = cashCents;
        pp.trades = trades;
        return { result: { diffs, tradesImported: tradesChanged
          ? trades.length : null, paper: paperView(pp) } };
      }
      case 'archivePhantomTrades': {
        if (pp.initialCents === null)
          return { error: 'paper-not-initialized' };
        // 只归档显式 phantom；未结算且无持仓只列 suspect 不删证据
        const held = new Set(pp.positions.keys());
        const phantom = pp.trades.filter(t => t.phantom === true);
        const suspects = pp.trades
          .filter(t => t.phantom !== true && t.settled !== true
            && !held.has(t.code))
          .map(t => t.tradeId);
        if (!phantom.length)
          return { unchanged: true, result: { archived: 0,
            suspects, activeTrades: pp.trades.length,
            archivedTotal: pp.archivedTrades.length } };
        const ids = new Set(phantom.map(t => t.tradeId));
        pp.trades = pp.trades.filter(t => !ids.has(t.tradeId));
        pp.archivedTrades.push(...phantom);
        return { result: { archived: phantom.length,
          archivedIds: [...ids], suspects,
          activeTrades: pp.trades.length,
          archivedTotal: pp.archivedTrades.length } };
      }
      default: return { error: 'unhandled' };
    }
  }

  function dispatch(id, req = {}, ctx = {}) {
    if (!isObj(req)) req = {};
    if (!isObj(ctx)) ctx = {};
    const c = CONTRACTS[id];
    if (!c) return { id, ...BASE, state: 'out-of-scope',
      error: 'not-in-p1b-ledger16' };
    const [ledger, route, action, titleAction] = c;
    if (req.method !== 'POST') return reject(id, 'method-not-allowed');
    if (req.route !== route) return reject(id, 'route-mismatch');
    if (req.action !== undefined && req.action !== action
      && req.action !== titleAction)
      return reject(id, 'action-mismatch');
    const perms = Array.isArray(ctx.permissions) ? ctx.permissions : [];
    if (!perms.includes('E'))
      return reject(id, 'permission-denied', { requiredLetter: 'E' });
    if (!str(ctx.accountId))
      return reject(id, 'account-context-missing');
    if (!isObj(req.payload ?? {})) return reject(id, 'payload-invalid');
    const stripped = [];
    const payload = stripSecrets(clone(req.payload ?? {}), stripped);
    // 串户尝试：载荷自报账号与可信 ctx 不一致直接拒绝
    if (payload.accountId !== undefined
      && String(payload.accountId) !== ctx.accountId)
      return reject(id, 'account-mismatch');
    for (const k of ['actor', 'permissions', 'accountId'])
      if (k in payload) { delete payload[k]; stripped.push(k); }

    const env = {}; for (const k of ['ok', 'success', 'error']) if (k in payload) env[k] = payload[k];
    if (payloadRejection(env)) return reject(id, 'envelope-rejected-by-truth-source');
    const acct = stateOf(ctx.accountId);
    const book = acct[ledger];
    const mutating = id !== 'FN032';
    if (mutating) {
      if (!str(req.idempotencyKey))
        return reject(id, 'idempotency-key-required');
      const prior = book.idem.get(req.idempotencyKey);
      if (prior) {
        if (prior.fingerprint !== fpOf({ id, payload }))
          return reject(id, 'idempotency-key-conflict');
        return { ...clone(prior.receipt), replayed: true };
      }
      if (!Number.isSafeInteger(req.expectedRevision)
        || req.expectedRevision < 0)
        return reject(id, 'expected-revision-required',
          { currentRevision: book.revision });
      if (req.expectedRevision !== book.revision)
        return reject(id, 'revision-conflict',
          { currentRevision: book.revision });
    } else if (req.expectedRevision !== undefined
      && req.expectedRevision !== book.revision) {
      return reject(id, 'revision-conflict',
        { currentRevision: book.revision });
    }

    const applied = ledger === 'holdings'
      ? applyHoldings(id, book, payload)
      : applyPaper(id, book, payload);
    if (applied.error) return reject(id, applied.error, {
      ...(applied.missing ? { missing: applied.missing } : {}),
      ...(applied.locked ? { locked: applied.locked } : {}),
      currentRevision: book.revision });

    if (mutating && !applied.unchanged) {
      book.revision++;
      const prevHash = book.audit.length
        ? book.audit[book.audit.length - 1].hash : 'genesis';
      const entry = { seq: book.audit.length + 1, ledger, id, action,
        revision: book.revision, prevHash };
      entry.hash = fpOf(entry);
      book.audit.push(entry);
    }
    const receipt = { id, ...BASE, ledger, route, action,
      state: applied.unchanged ? 'unchanged-isolated'
        : applied.patrol ? 'patrol-isolated' : 'executed-isolated',
      revision: book.revision, result: applied.result,
      ...(stripped.length ? { strippedSelfReported: stripped } : {}) };
    receipt.receiptId = fpOf({ acct: ctx.accountId, ledger, id,
      rev: book.revision, payload,
      seq: book.audit.length });
    book.receipts.set(receipt.receiptId, clone(receipt));
    if (mutating) book.idem.set(req.idempotencyKey,
      { fingerprint: fpOf({ id, payload }), receipt: clone(receipt) });
    return receipt;
  }

  function readback(receiptId, ctx = {}) {
    if (!isObj(ctx)) ctx = {};
    const perms = Array.isArray(ctx.permissions) ? ctx.permissions : [];
    if (!(perms.includes('V') || perms.includes('E')))
      return reject(null, 'permission-denied');
    if (!str(ctx.accountId))
      return reject(null, 'account-context-missing');
    const acct = accounts.get(ctx.accountId);
    for (const ledger of ['holdings', 'paper']) {
      const r = acct?.[ledger].receipts.get(receiptId);
      if (r) return { ...clone(r), readback: true };
    }
    return reject(null, 'receipt-not-found');
  }

  function snapshot(ctx = {}) {
    if (!isObj(ctx)) ctx = {};
    const perms = Array.isArray(ctx.permissions) ? ctx.permissions : [];
    if (!(perms.includes('V') || perms.includes('E')))
      return reject(null, 'permission-denied');
    if (!str(ctx.accountId))
      return reject(null, 'account-context-missing');
    const acct = accounts.get(ctx.accountId);
    if (!acct) return { ...BASE, state: 'snapshot-isolated',
      accountKnown: false,
      holdings: { revision: 0, rows: [], capital: null, cfg: {},
        auditLength: 0 },
      paper: { revision: 0, ...paperView({ epoch: 0,
        initialCents: null, cashCents: null, positions: new Map(),
        trades: [], archivedTrades: [] }), auditLength: 0 } };
    return { ...BASE, state: 'snapshot-isolated', accountKnown: true,
      holdings: { revision: acct.holdings.revision,
        rows: [...acct.holdings.rows.values()].map(holdingView),
        capital: acct.holdings.capitalCents === null ? null
          : acct.holdings.capitalCents / 100,
        cfg: clone(acct.holdings.cfg),
        auditLength: acct.holdings.audit.length,
        auditHead: acct.holdings.audit.at(-1)?.hash ?? null },
      paper: { revision: acct.paper.revision,
        ...paperView(acct.paper),
        auditLength: acct.paper.audit.length,
        auditHead: acct.paper.audit.at(-1)?.hash ?? null } };
  }

  function verifyAudit(ctx = {}) {
    if (!isObj(ctx)) ctx = {};
    const perms = Array.isArray(ctx.permissions) ? ctx.permissions : [];
    if (!(perms.includes('V') || perms.includes('E')))
      return reject(null, 'permission-denied');
    if (!str(ctx.accountId))
      return reject(null, 'account-context-missing');
    const acct = accounts.get(ctx.accountId);
    const out = {};
    for (const ledger of ['holdings', 'paper']) {
      const audit = acct?.[ledger].audit ?? [];
      let prevHash = 'genesis', ok = true;
      for (const [i, e] of audit.entries()) {
        const { hash, ...rest } = e;
        if (e.seq !== i + 1 || e.prevHash !== prevHash
          || fpOf(rest) !== hash) { ok = false; break; }
        prevHash = hash;
      }
      out[ledger] = { ok, entries: audit.length, head: prevHash };
    }
    return { ...BASE, state: 'audit-verified-isolated', ...out };
  }

  return { dispatch, readback, snapshot, verifyAudit };
}
