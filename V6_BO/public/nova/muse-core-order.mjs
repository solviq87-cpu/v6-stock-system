// 核心链 order 输入生产者: 模拟盘订单证据组装(隔离, 不真实交易)。
// 此前 deriveCoreInputs 不产 order, pipeline 订单判定(现金/T+1/涨跌停
// 成交/费用)恒缺输入。本模块只组装证据对象供 pipeline 判定:
// 显式拟单意图(intent: side/qty/限价) + /api/paper 与
// /api/paper/ledger 双账对账 ready(paperView 单一真源)才产 order。
// 历史成交(trades)不是拟单, 绝不拿旧成交冒充当前订单; 无意图
// 如实 missing。真实交易意图(mode/broker 等)一律拒绝, 本模块
// 无任何下单/网络/写操作, execution 恒 none-evidence-only。
// order.source 不写 paper 字样: pipeline 模拟扫描会把含 paper 的
// source 判 simulated 整链误杀(kind:'paper' 为账本种类不误杀)。
// 金额按限价 qty*price 整数分精确计算(不含费用, 费用由 pipeline
// tradeCost 另判); 现金不足/超可卖不隐藏, 进 findings 且 order
// 照常交付 pipeline 阻断判定, 不由生产者静默吞单或改单。
import {paperView} from './muse-wiring-batch10.mjs';
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

const dateOk = s => typeof s === 'string' &&
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const idOk = v => (typeof v === 'string' && v.length > 0) ||
  (typeof v === 'number' && Number.isFinite(v));
const base = (status, reasons = []) => ({status, order: null, findings: [],
  reasons, kind: 'paper', source: 'dual-ledger-reconciled',
  execution: 'none-evidence-only', acceptance: 'not-formally-accepted'});

// 双侧本股可卖量: available/sellable 须两侧都有且一致; 缺失不以
// shares 冒充可卖(T+1 当日买入不可卖), 冲突整单停产。
function sellableEvidence(paperPayload, ledgerPayload, key, code) {
  const sideQty = payload => {
    const acct = payload?.paper?.[key];
    const rows = Array.isArray(acct?.accounting?.positions)
      ? acct.accounting.positions
      : Array.isArray(acct?.positions) ? acct.positions : null;
    if (!rows) return {state: 'missing'};
    const own = rows.filter(r => r && (r.code ?? r.symbol) === code);
    if (!own.length) return {state: 'ok', qty: 0};
    let total = 0;
    for (const r of own) {
      const q = r.available ?? r.sellable ?? r.availableQty;
      if ([r.sellable,r.available,r.availableQty].some(v => v != null && v !== q))
        return {state: 'conflict'};
      if (!Number.isSafeInteger(q) || q < 0) return {state: 'missing'};
      // 11模拟双账: 可卖量不得超过同行持仓量。双账一致也不能洗白
      // shares=1000/available=10000 的不可能账; shares/quantity
      // 别名冲突同理整单 conflict, 不静默取一。冻结量给出时
      // 可卖+冻结亦不得超持仓(T+1/冻结双重占用)。
      const shareAliases = [r.shares, r.quantity].filter(v => v != null);
      if (new Set(shareAliases).size > 1) return {state: 'conflict'};
      const shares = shareAliases[0];
      if (!Number.isSafeInteger(shares) || shares < 0 || q > shares)
        return {state: 'conflict'};
      const frozenAliases = [r.frozen, r.frozenQty].filter(v => v != null);
      if (new Set(frozenAliases).size > 1) return {state: 'conflict'};
      const frozen = frozenAliases[0];
      if (frozen != null &&
          (!Number.isSafeInteger(frozen) || frozen < 0 ||
           q + frozen > shares))
        return {state: 'conflict'};
      total += q;
      if (!Number.isSafeInteger(total)) return {state: 'conflict'};
    }
    return {state: 'ok', qty: total};
  };
  const a = sideQty(paperPayload), b = sideQty(ledgerPayload);
  if (a.state === 'conflict' || b.state === 'conflict') return {state:'conflict'};
  if (a.state !== 'ok' || b.state !== 'ok') return {state: 'missing'};
  if (a.qty !== b.qty) return {state: 'conflict'};
  return {state: 'ok', qty: a.qty};
}

export function derivePaperOrder(input = {}) {
  // batch94: null/非对象入参此前解构 TypeError 掩盖 invalid 判定。
  const {code, intent, paperPayload, ledgerPayload,
    accountKey, targetDay} =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  // batch88: 数字型 code 强转丢前导零口径与全仓不一致,须字符串。
  if (typeof code !== 'string' || !/^\d{6}$/.test(code))
    return base('invalid', ['code-not-6digit']);
  if (!dateOk(targetDay)) return base('invalid', ['targetDay-missing-or-invalid']);
  if (!intent || typeof intent !== 'object' || Array.isArray(intent))
    return base('missing', ['intent-missing:无显式拟单意图,不拿历史成交冒充订单']);
  // 隔离门: 真实交易/券商意图拒绝; 模拟标记的意图不是证据。
  // batch88: mode='REAL'/'Live' 大小写变体、realTrading=1/'true'
  // 此前绕过隔离门;mode 归一小写,真实标记非 false 即拒绝。
  const modeNorm = typeof intent.mode === 'string'
    ? intent.mode.trim().toLowerCase() : intent.mode;
  if (modeNorm === 'real' || modeNorm === 'live' ||
      (intent.realTrading != null && intent.realTrading !== false) ||
      (intent.brokerVerified != null && intent.brokerVerified !== false) ||
      intent.broker != null)
    return base('invalid', ['real-trading-intent-refused:仅模拟盘证据组装']);
  if (payloadRejection(intent) || simulatedMarker(intent))
    return base('invalid', ['intent-rejected-or-simulated-marker']);
  if (intent.day != null && intent.day !== targetDay)
    return base('conflict', ['intent-day-mismatch']);
  const side = intent.side;
  if (side !== 'buy' && side !== 'sell')
    return base('invalid', ['side-must-be-buy-or-sell']);
  if (intent.code != null && String(intent.code) !== String(code))
    return base('conflict', ['intent-code-cross-stock']);
  // batch88: qty/shares/quantity、price/limitPrice 双字段冲突此前
  // 静默取一;别名给出时须一致,不一致整单 conflict 不猜。
  const qtyAliases = [intent.qty, intent.shares, intent.quantity]
    .filter(v => v != null);
  if (new Set(qtyAliases).size > 1)
    return base('conflict', ['intent-qty-alias-conflict']);
  const qty = qtyAliases[0];
  if (!Number.isSafeInteger(qty) || qty <= 0)
    return base('invalid', ['qty-not-positive-integer']);
  if (side === 'buy' && qty % 100 !== 0)
    return base('invalid', ['buy-qty-not-100-lot:A股买入须整手']);
  const priceAliases = [intent.price, intent.limitPrice]
    .filter(v => v != null);
  if (new Set(priceAliases).size > 1)
    return base('conflict', ['intent-price-alias-conflict']);
  const price = priceAliases[0];
  // 限价须分位精确(0.01 tick), 亚分价不四舍五入造价。
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0 ||
      Math.abs(price * 100 - Math.round(price * 100)) > 1e-6)
    return base('invalid', ['limit-price-missing-or-not-cent-tick']);
  const amountCents = qty * Math.round(price * 100);
  if (!Number.isSafeInteger(amountCents))
    return base('invalid', ['amount-overflow']);
  if (intent.amount != null &&
      (typeof intent.amount !== 'number' || !Number.isFinite(intent.amount) ||
       // 亚分金额不四舍五入洗白(1000.004 != 1000)。
       Math.abs(intent.amount * 100 - Math.round(intent.amount * 100)) > 1e-6 ||
       Math.round(intent.amount * 100) !== amountCents))
    return base('conflict', ['intent-amount-ne-qty-times-limit-price']);
  if (intent.accountId != null && !idOk(intent.accountId))
    return base('invalid', ['intent-accountId-not-scalar']);
  if (!paperPayload || !ledgerPayload)
    return base('missing', ['paper-dual-ledger-unqueried']);
  if (payloadRejection(paperPayload) || payloadRejection(ledgerPayload))
    return base('invalid', ['paper-payload-rejected']);

  const views = paperView(paperPayload, ledgerPayload);
  let candidates = views.filter(v => v.state === 'ready');
  if (accountKey != null) candidates = candidates.filter(v => v.key === accountKey);
  if (intent.accountId != null)
    candidates = candidates.filter(v => String(v.accountId) === String(intent.accountId));
  if (!candidates.length)
    return base('missing', [`no-ready-paper-account(${views.map(v => `${v.key}:${v.state}`).join(',')})`]);
  if (candidates.length > 1)
    return base('conflict', ['multiple-ready-accounts:须指定accountKey或intent.accountId,不猜账户']);
  const view = candidates[0];
  if (!idOk(view.accountId)) return base('invalid', ['accountId-not-scalar']);
  if ((intent.revision != null && intent.revision !== view.revision) ||
      (intent.fingerprint != null && intent.fingerprint !== view.fingerprint))
    return base('conflict', ['intent-ledger-version-mismatch']);
  if (view.day !== targetDay)
    return base('stale', [`ledger-day-${view.day}-ne-target-${targetDay}:旧账不组装当日订单`]);
  if (typeof view.availableCash !== 'number' || !Number.isFinite(view.availableCash))
    return base('missing', ['availableCash-missing']);

  const sellable = sellableEvidence(paperPayload, ledgerPayload, view.key, code);
  if (sellable.state === 'conflict')
    return base('conflict', ['sellable-qty-dual-ledger-conflict']);
  if (side === 'sell' && sellable.state !== 'ok')
    return base('missing', ['sellable-qty-unknown:T+1可卖量无双账证据,不以持仓量冒充']);

  const amount = amountCents / 100;
  const findings = [];
  if (side === 'buy' && amountCents > Math.round(view.availableCash * 100))
    findings.push(`insufficient-cash:限价金额${amount}>可用现金${view.availableCash}(未含费用)`);
  if (side === 'sell' && qty > sellable.qty)
    findings.push(`t1-sellable-exceeded:可卖${sellable.qty}<拟卖${qty}`);

  const order = {code: String(code), accountId: view.accountId, side, qty,
    price, amount, day: view.day, kind: 'paper',
    source: 'dual-ledger-reconciled',
    availableCash: view.availableCash,
    sellableQty: sellable.state === 'ok' ? sellable.qty : null,
    revision: view.revision, fingerprint: view.fingerprint,
    execution: 'none-evidence-only'};
  // 产出自检: 不得触发 pipeline 的拒绝/模拟扫描而误杀或洗白。
  if (payloadRejection(order) || simulatedMarker(order))
    return base('invalid', ['assembled-order-fails-rejection-or-simulated-scan']);
  return {...base('ok'), order, findings,
    accountKey: view.key,
    wired: `order:${side} ${qty}股@限价${price}=${amount}(${view.key}双账ready,仅证据组装未下单${findings.length ? ',findings:' + findings.join('|') : ''})`};
}
