// batch71 线3/10 独立修复（未接共享层，待主线集成审查）：
// batch68 剩余对账五项——FN038 账实差异计划 / FN043 结算勾稽 /
// FN046 证据齐备清单 / 动作回读必填键全等 / study extra 类型值域。
// 现共享层反例（2026-12-19 实测）：FN038 垃圾持仓+空 ledger 仍 partial；
// FN043 equity 与 cash/marketValue/prevEquity 全矛盾仍 partial；
// FN046 仅 account 即 partial、回读仅 account 即 executed；
// 动作回读任一键相等即 executed（add 只回 code、settle 回读
// equity/date 全错仅 account 对也 executed）；study extra 除
// day/count 类外任意类型/越域值（categories='x'/[]、breadthPct=9999、
// codes=['X','X',123]、liquidityTier={}）均 partial。
// 口径：本模块只做计划/勾稽/清单判定，不执行写、不冒充后端真源；
// 无回读至多 partial，回读必填键全等才 verified。缺失不填零。
import { payloadRejection } from './muse-wiring-state.mjs';
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const dayOk = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v + 'T00:00:00Z')) &&
  new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const hash64 = v => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v);
const cents = v => Math.round(v * 100);
const moneyOk = v => fin(v) && Math.abs(v * 100 - cents(v)) < 1e-6;
const SENTINEL = /^(unknown|none|null|undefined|n\/a|无|未知|没有)$/i;
const strOk = v => typeof v === 'string' && !!v.trim() && !SENTINEL.test(v.trim());
const out = (state, reason, extra = {}) =>
  ({ ok: state === 'partial' || state === 'executed', state, reason, ...extra,
     acceptance: 'not-formally-accepted' });

// ---- 持仓行聚合（同股多批次加权，与 reconcileLedgers 同口径）----
function aggPositions(rows, label) {
  const errors = [], missing = [], m = new Map();
  if (!Array.isArray(rows)) return { errors: [`${label} 须为数组`], missing, map: m };
  for (const r of rows) {
    if (!isObj(r)) { errors.push(`${label} 行须为对象`); continue; }
    const code = r.code ?? r.symbol;
    if (!code6(code)) { errors.push(`${label}.code 须六位`); continue; }
    if (r.code != null && r.symbol != null && String(r.code) !== String(r.symbol))
      errors.push(`${label}.${code} code/symbol 别名冲突`);
    const qty = r.shares ?? r.quantity ?? r.qty;
    if ([r.shares, r.quantity, r.qty].filter(v => v != null).length > 1 &&
        new Set([r.shares, r.quantity, r.qty].filter(v => v != null)).size > 1)
      errors.push(`${label}.${code} 数量别名冲突`);
    if (!Number.isSafeInteger(qty) || qty < 0) { errors.push(`${label}.${code} qty 须非负整数`); continue; }
    const avail = r.available ?? r.availableQty ?? null;
    const frozen = typeof r.frozen === 'number' ? r.frozen : (r.frozenQty ?? null);
    if (avail != null && (!Number.isSafeInteger(avail) || avail < 0 || avail > qty))
      errors.push(`${label}.${code} available 越界`);
    if (frozen != null && (!Number.isSafeInteger(frozen) || frozen < 0 || frozen > qty))
      errors.push(`${label}.${code} frozen 越界`);
    if (qty > 0 && r.cost == null) missing.push(`${label}.${code}.cost`);
    else if (r.cost != null && (!fin(r.cost) || r.cost < 0)) errors.push(`${label}.${code} cost 非法`);
    const price = r.price ?? null, mv = r.marketValue ?? null;
    if (price != null && (!fin(price) || price < 0)) errors.push(`${label}.${code} price 非法`);
    if (mv != null && !moneyOk(mv)) errors.push(`${label}.${code} marketValue 须分币金额`);
    const cur = m.get(code) || { qty: 0, costAmount: 0, costKnown: true,
      avail: 0, availKnown: true, frozen: 0, frozenKnown: true, mv: 0, mvKnown: true };
    cur.qty += qty;
    if (fin(r.cost)) cur.costAmount += qty * r.cost; else if (qty > 0) cur.costKnown = false;
    if (avail == null) cur.availKnown = false; else cur.avail += avail;
    if (frozen == null) cur.frozenKnown = false; else cur.frozen += frozen;
    const rowMv = mv ?? (price != null ? qty * price : null);
    if (rowMv == null) cur.mvKnown = false; else cur.mv += rowMv;
    m.set(code, cur);
  }
  for (const [c, v] of m) if (v.qty === 0 && v.costAmount === 0) m.delete(c);
  return { errors, missing, map: m };
}
const accountOf = p => {
  if (p.account != null && p.accountId != null && String(p.account) !== String(p.accountId))
    return { error: 'account/accountId 别名冲突' };
  const a = p.account ?? p.accountId;
  return strOk(a) ? { account: a } : { missing: true };
};

// ---- FN038 paper.repairPositions：账实差异修复计划（只计划不执行）----
// 契约：positions=账面待修复持仓，ledger.positions=权威持仓真源；
// ledger 现金三项如给出须齐全且勾稽。真实回包字段名不同时主线做
// 映射，不得放宽为「任意数组+任意对象」。
export function repairPositionsPlan(p = {}) {
  if (!isObj(p)) return out('rejected', '入参须为对象');
  const acc = accountOf(p);
  if (acc.error) return out('rejected', acc.error);
  const missing = [], errors = [];
  if (acc.missing) missing.push('account');
  if (!Array.isArray(p.positions)) missing.push('positions[]');
  if (!isObj(p.ledger)) missing.push('ledger');
  else if (!Array.isArray(p.ledger.positions)) missing.push('ledger.positions[]（权威持仓真源）');
  if (p.apply === true || p.execute === true) {
    if (p.confirm !== true) errors.push('实际执行修复须 confirm=true（本模块只出计划）');
  }
  if (missing.length) return out('missing', `必需入参缺失：${missing.join('、')}`, { missingFields: missing });
  const book = aggPositions(p.positions, 'positions');
  const auth = aggPositions(p.ledger.positions, 'ledger.positions');
  errors.push(...book.errors, ...auth.errors);
  const miss2 = [...book.missing, ...auth.missing];
  // ledger 现金勾稽：给出任一须三项齐全、非负、分币、equity=cash+marketValue
  const L = p.ledger, cashKeys = ['cash', 'marketValue', 'equity'];
  const unverified = [];
  if (cashKeys.some(k => L[k] != null)) {
    for (const k of cashKeys) if (L[k] == null) miss2.push(`ledger.${k}`);
    if (cashKeys.every(k => L[k] != null)) {
      for (const k of cashKeys)
        if (!moneyOk(L[k]) || L[k] < 0) errors.push(`ledger.${k} 须非负分币金额`);
      if (cashKeys.every(k => moneyOk(L[k])) && cents(L.cash) + cents(L.marketValue) !== cents(L.equity))
        errors.push('ledger 勾稽不平：equity≠cash+marketValue');
      const rows = [...auth.map.values()];
      if (rows.length && rows.every(r => r.mvKnown)) {
        if (Math.abs(rows.reduce((s, r) => s + r.mv, 0) - L.marketValue) >= 0.005)
          errors.push('权威持仓市值合计≠ledger.marketValue');
      } else if (!rows.length && moneyOk(L.marketValue) && cents(L.marketValue) !== 0)
        errors.push('权威空仓但 ledger.marketValue 非零');
      else unverified.push('ledger.marketValue 无逐行市值证据，未交叉核对');
    }
  } else unverified.push('ledger 未给现金三项，市值/权益未勾稽');
  if (miss2.length) return out('missing', `必需入参缺失：${[...new Set(miss2)].join('、')}`,
    { missingFields: [...new Set(miss2)] });
  if (errors.length) return out('rejected', [...new Set(errors)].join('；'), { errors: [...new Set(errors)] });
  const plan = [];
  for (const code of new Set([...book.map.keys(), ...auth.map.keys()])) {
    const b = book.map.get(code), a = auth.map.get(code);
    const from = b || { qty: 0, costAmount: 0, avail: 0, availKnown: true, frozen: 0, frozenKnown: true };
    const to = a || { qty: 0, costAmount: 0, avail: 0, availKnown: true, frozen: 0, frozenKnown: true };
    const item = { code,
      type: !b ? 'add-missing' : !a ? 'remove-phantom' : 'adjust',
      fromQty: from.qty, toQty: to.qty, deltaQty: to.qty - from.qty,
      fromCostAmount: Math.round(from.costAmount * 100) / 100,
      toCostAmount: Math.round(to.costAmount * 100) / 100,
      deltaCostAmount: Math.round((to.costAmount - from.costAmount) * 100) / 100 };
    if (from.availKnown && to.availKnown && from.avail !== to.avail)
      Object.assign(item, { fromAvailable: from.avail, toAvailable: to.avail });
    else if (from.availKnown !== to.availKnown) unverified.push(`${code} 可卖量一侧缺失，未核对`);
    if (from.frozenKnown && to.frozenKnown && from.frozen !== to.frozen)
      Object.assign(item, { fromFrozen: from.frozen, toFrozen: to.frozen });
    else if (from.frozenKnown !== to.frozenKnown) unverified.push(`${code} 冻结量一侧缺失，未核对`);
    if (item.deltaQty !== 0 || Math.abs(item.deltaCostAmount) >= 0.005 ||
        item.fromAvailable !== undefined || item.fromFrozen !== undefined) plan.push(item);
  }
  const base = { account: acc.account, plan, diffCount: plan.length,
    balanced: plan.length === 0, unverified };
  if (p.readback !== undefined) {
    const rb = actionReadbackCheck('repairPositions',
      { account: acc.account, positions: p.ledger.positions }, p.readback);
    if (!rb.verified) return out('rejected', `回读未全等：${rb.reason}`, { ...base, readback: rb });
    return out('executed', '修复计划回读必填键全等（后端真源仍归主工程）', { ...base, readbackVerified: true });
  }
  return out('partial', plan.length
    ? `账实差异 ${plan.length} 项已出修复计划；未执行/未回读`
    : '账实无差异（计划为空）；未执行/未回读', base);
}

// ---- FN043 authority.settle：导入权益结算勾稽 ----
export function settleCheck(p = {}) {
  if (!isObj(p)) return out('rejected', '入参须为对象');
  const acc = accountOf(p);
  if (acc.error) return out('rejected', acc.error);
  const missing = [];
  if (acc.missing) missing.push('account');
  for (const k of ['date', 'equity', 'cash', 'marketValue'])
    if (p[k] == null) missing.push(k);
  // 流量勾稽：给出任一流量项，须 prevEquity+pnl+fees+netInflow 齐全
  const flowKeys = ['prevEquity', 'pnl', 'fees', 'netInflow'];
  if (flowKeys.some(k => p[k] != null))
    for (const k of flowKeys) if (p[k] == null) missing.push(k);
  if (missing.length) return out('missing',
    `结算勾稽必需入参缺失：${missing.join('、')}（仅 equity+date 不构成勾稽）`,
    { missingFields: missing });
  const errors = [];
  if (!dayOk(p.date)) errors.push('date 须合法日期');
  const today = dayOk(p.today) ? p.today : new Date().toISOString().slice(0, 10);
  if (dayOk(p.date) && p.date > today) errors.push('结算日不得在未来');
  if (p.prevDate != null && (!dayOk(p.prevDate) || (dayOk(p.date) && p.prevDate >= p.date)))
    errors.push('prevDate 须合法且早于 date');
  for (const k of ['equity', 'cash', 'marketValue'])
    if (!moneyOk(p[k]) || p[k] < 0) errors.push(`${k} 须非负分币金额`);
  if (['equity', 'cash', 'marketValue'].every(k => moneyOk(p[k])) &&
      cents(p.cash) + cents(p.marketValue) !== cents(p.equity))
    errors.push(`勾稽不平：equity ${p.equity} ≠ cash ${p.cash} + marketValue ${p.marketValue}`);
  if (flowKeys.every(k => p[k] != null)) {
    if (!moneyOk(p.prevEquity) || p.prevEquity < 0) errors.push('prevEquity 须非负分币金额');
    if (!moneyOk(p.pnl)) errors.push('pnl 须分币金额（可负）');
    if (!moneyOk(p.fees) || p.fees < 0) errors.push('fees 须非负分币金额');
    if (!moneyOk(p.netInflow)) errors.push('netInflow 须分币金额（可负）');
    if (flowKeys.every(k => moneyOk(p[k])) && moneyOk(p.equity) &&
        cents(p.prevEquity) + cents(p.pnl) - cents(p.fees) + cents(p.netInflow) !== cents(p.equity))
      errors.push('流量勾稽不平：equity≠prevEquity+pnl-fees+netInflow');
  }
  if (p.kind != null && !['paper', 'declared', 'broker', 'research'].includes(p.kind))
    errors.push('kind 须 paper/declared/broker/research');
  if (p.fingerprint != null && !hash64(p.fingerprint)) errors.push('fingerprint 须 sha256');
  if (p.revision != null && !(Number.isSafeInteger(p.revision) && p.revision >= 1))
    errors.push('revision 须正整数');
  const unverified = [];
  if (p.positions !== undefined) {
    const agg = aggPositions(p.positions, 'positions');
    errors.push(...agg.errors);
    if (agg.missing.length) return out('missing',
      `必需入参缺失：${agg.missing.join('、')}`, { missingFields: agg.missing });
    const rows = [...agg.map.values()];
    if (rows.length && rows.every(r => r.mvKnown)) {
      if (moneyOk(p.marketValue) &&
          Math.abs(rows.reduce((s, r) => s + r.mv, 0) - p.marketValue) >= 0.005)
        errors.push('持仓市值合计≠marketValue');
    } else if (!rows.length && moneyOk(p.marketValue) && cents(p.marketValue) !== 0)
      errors.push('空仓但 marketValue 非零');
    else unverified.push('持仓无逐行市值证据，marketValue 未交叉核对');
  } else unverified.push('未给 positions，marketValue 未与持仓交叉核对');
  if (!flowKeys.some(k => p[k] != null)) unverified.push('未给流量项，权益变动未勾稽');
  if (errors.length) return out('rejected', [...new Set(errors)].join('；'),
    { errors: [...new Set(errors)] });
  const base = { account: acc.account, date: p.date, equity: p.equity,
    cash: p.cash, marketValue: p.marketValue, unverified };
  if (p.readback !== undefined) {
    const rb = actionReadbackCheck('settle',
      { account: acc.account, date: p.date, equity: p.equity, cash: p.cash, marketValue: p.marketValue },
      p.readback);
    if (!rb.verified) return out('rejected', `回读未全等：${rb.reason}`, { ...base, readback: rb });
    return out('executed', '结算勾稽通过且回读必填键全等（导入真源仍归主工程）',
      { ...base, readbackVerified: true });
  }
  return out('partial', '结算勾稽通过；未真实导入/未回读', base);
}

// ---- FN046 authority.risk-evidence-status：证据齐备清单 ----
export function riskEvidenceStatus(p = {}) {
  if (!isObj(p)) return out('rejected', '入参须为对象');
  const acc = accountOf(p);
  if (acc.error) return out('rejected', acc.error);
  const missing = [];
  if (acc.missing) missing.push('account');
  const required = p.requiredEvidence ?? p.required;
  if (!Array.isArray(required) || !required.length) missing.push('requiredEvidence[]（齐备清单真源）');
  if (!Array.isArray(p.evidence)) missing.push('evidence[]');
  const asOf = p.asOf ?? p.date;
  if (!dayOk(asOf)) missing.push('asOf（合法日期，判证据时效）');
  if (missing.length) return out('missing',
    `齐备核对必需入参缺失：${missing.join('、')}（仅 account 不构成齐备结论）`,
    { missingFields: missing });
  const errors = [];
  if (!required.every(strOk)) errors.push('requiredEvidence 须非空非哨兵字符串');
  if (new Set(required).size !== required.length) errors.push('requiredEvidence 重复');
  if (p.requiredCount != null && p.requiredCount !== required.length)
    errors.push('requiredCount 与清单长度矛盾');
  if (p.evidenceCount != null && p.evidenceCount !== p.evidence.length)
    errors.push('evidenceCount 与 evidence 长度矛盾');
  const byType = new Map(), seenId = new Set();
  for (const e of p.evidence) {
    if (!isObj(e)) { errors.push('evidence 行须为对象'); continue; }
    const type = e.type ?? e.kind;
    if (!strOk(type)) { errors.push('evidence.type 须非空字符串'); continue; }
    if (e.id != null) {
      if (seenId.has(String(e.id))) errors.push(`evidence id 重复：${e.id}`);
      seenId.add(String(e.id));
    }
    if (e.account != null && String(e.account) !== String(acc.account))
      errors.push(`evidence ${type} 账户串项`);
    const hash = e.hash ?? e.fingerprint;
    if (hash != null && !hash64(hash)) errors.push(`evidence ${type} hash 须 sha256`);
    const prev = byType.get(type);
    if (prev && hash && prev.hash && hash.toLowerCase() !== prev.hash.toLowerCase())
      errors.push(`evidence ${type} 同类多份 hash 冲突`);
    if (!prev) byType.set(type, { ...e, type, hash });
  }
  if (errors.length) return out('rejected', [...new Set(errors)].join('；'),
    { errors: [...new Set(errors)] });
  const checklist = required.map(type => {
    const e = byType.get(type);
    if (!e) return { type, present: false, reason: 'absent' };
    const status = String(e.status ?? '').toLowerCase();
    if (!['present', 'verified', 'complete', 'ready', 'ok'].includes(status))
      return { type, present: false, reason: `status=${e.status ?? '未标'}` };
    if (!e.hash) return { type, present: false, reason: 'hash 缺失，未绑定指纹' };
    const eDate = e.date ?? e.asOf;
    if (eDate == null) return { type, present: false, reason: 'date 缺失，时效无从判' };
    if (!dayOk(eDate)) return { type, present: false, reason: 'date 非法' };
    if (eDate != null && eDate > asOf) return { type, present: false, reason: '证据日期晚于 asOf' };
    if (e.expiresAt != null && (!dayOk(e.expiresAt) || e.expiresAt < asOf))
      return { type, present: false, reason: '已过期/expiresAt 非法' };
    return { type, present: true, evidenceId: e.id ?? null,
      hashPrefix: e.hash.slice(0, 12), date: eDate ?? null };
  });
  const missingTypes = checklist.filter(c => !c.present).map(c => c.type);
  const complete = missingTypes.length === 0;
  const claimed = p.complete ?? p.claimedComplete;
  if (claimed !== undefined && claimed !== complete)
    return out('rejected',
      `自报 complete=${claimed} 与清单复核 complete=${complete} 矛盾`,
      { checklist, missingTypes, complete });
  const extraTypes = [...byType.keys()].filter(t => !required.includes(t));
  const base = { account: acc.account, asOf, checklist, missingTypes, complete, extraTypes };
  if (!complete) return out('missing',
    `证据未齐备，缺：${missingTypes.join('、')}`, { ...base, missingFields: missingTypes });
  return out('partial', '证据清单齐备且逐项绑定指纹；证据真伪/后端状态未验', base);
}

// ---- 动作回读必填键全等（任一键相等不再算 verified）----
export const ACTION_READBACK_REQUIRED = {
  add: ['code', 'qty', 'cost'], update: ['code'], remove: ['code'],
  removeMany: ['codes'], clear: ['scope'], mute: ['muted'],
  setlocked: ['locked'], lock: ['code', 'locked'], capital: ['capital'],
  cfg: ['cfg'], check: ['account'], reset: ['account'],
  setInitial: ['initial'], setInitialKeep: ['initial'],
  repairPositions: ['account', 'positions'],
  archivePhantomTrades: ['tradeIds'], read: ['account'], audit: ['account'],
  configure: ['limits'], settle: ['account', 'date', 'equity', 'cash', 'marketValue'],
  'preview-risk-evidence-import': ['evidence'],
  'import-risk-evidence-batch': ['previewId', 'evidence'],
  'risk-evidence-status': ['account', 'complete', 'missingTypes'],
  historicalPaper: ['account', 'date'],
};
// 计划中出现即须回读的动态键（update 的 qty/cost、add 的 account 等）
const DYNAMIC_KEYS = ['account', 'accountId', 'qty', 'cost', 'date', 'equity',
  'cash', 'marketValue', 'revision', 'initial', 'capital', 'muted', 'locked', 'code'];
const MONEY_KEYS = new Set(['equity', 'cash', 'marketValue', 'capital', 'initial', 'cost']);
function deepEq(a, b, key) {
  if (MONEY_KEYS.has(key) && fin(a) && fin(b)) return moneyOk(a) && moneyOk(b) && cents(a) === cents(b);
  if (key === 'positions' && Array.isArray(a) && Array.isArray(b)) {
    const x = aggPositions(a, 'plan'), y = aggPositions(b, 'readback');
    if (x.errors.length || y.errors.length || x.map.size !== y.map.size) return false;
    for (const [c, u] of x.map) {
      const v = y.map.get(c);
      if (!v || u.qty !== v.qty || Math.abs(u.costAmount - v.costAmount) >= 0.005 ||
          u.availKnown !== v.availKnown || (u.availKnown && u.avail !== v.avail) ||
          u.frozenKnown !== v.frozenKnown || (u.frozenKnown && u.frozen !== v.frozen))
        return false;
    }
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => deepEq(v, b[i], key));
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter(k => a[k] !== undefined);
    return ka.length === Object.keys(b).filter(k => b[k] !== undefined).length &&
      ka.every(k => deepEq(a[k], b[k], k));
  }
  return a === b;
}
export function actionReadbackCheck(action, plan = {}, readback) {
  const short = String(action ?? '').split('.').pop();
  const required0 = ACTION_READBACK_REQUIRED[short];
  if (!required0) return { verified: false, state: 'rejected',
    reason: `未知动作 ${action}，回读必填键未定义，fail-closed`,
    missingKeys: [], mismatchedKeys: [], checkedKeys: [] };
  if (!isObj(plan)) return { verified: false, state: 'rejected', reason: 'plan 须为对象',
    missingKeys: required0, mismatchedKeys: [], checkedKeys: [] };
  if (!isObj(readback)) return { verified: false, state: 'missing', reason: 'readback 缺失',
    missingKeys: required0, mismatchedKeys: [], checkedKeys: [] };
  // 移除类：回读须证明缺席，code 仍在回读集合中不算成功
  if (short === 'remove' || short === 'removeMany') {
    const codes = short === 'remove' ? [plan.code] : plan.codes;
    if (!Array.isArray(codes) || !codes.length || !codes.every(code6))
      return { verified: false, state: 'missing', reason: 'plan 缺合法 code/codes',
        missingKeys: required0, mismatchedKeys: [], checkedKeys: [] };
    const absent = readback.absentCodes ?? readback.codesAbsent;
    const present = Array.isArray(readback.positions)
      ? readback.positions.map(r => r?.code ?? r?.symbol) : null;
    if (Array.isArray(absent) && codes.every(c => absent.includes(c)) &&
        !(present && codes.some(c => present.includes(c))))
      return { verified: true, state: 'executed', reason: '移除回读缺席证明齐全',
        missingKeys: [], mismatchedKeys: [], checkedKeys: required0 };
    if (present && codes.every(c => !present.includes(c)) &&
        Number.isSafeInteger(readback.positionsCount) &&
        readback.positionsCount === present.length)
      return { verified: true, state: 'executed', reason: '移除回读集合缺席且计数绑定',
        missingKeys: [], mismatchedKeys: [], checkedKeys: required0 };
    return { verified: false, state: 'rejected',
      reason: '移除回读未证明缺席（须 absentCodes 全含或 positions 缺席+计数绑定）',
      missingKeys: ['absentCodes'], mismatchedKeys: [], checkedKeys: [] };
  }
  const required = [...new Set([...required0,
    ...DYNAMIC_KEYS.filter(k => plan[k] !== undefined && required0.length &&
      // 动态键只在与本动作相关时追加：计划里带了就须回读对上
      true)])];
  const planMissing = required.filter(k => plan[k] === undefined);
  if (planMissing.length) return { verified: false, state: 'missing',
    reason: `plan 缺必填键：${planMissing.join('、')}`,
    missingKeys: planMissing, mismatchedKeys: [], checkedKeys: [] };
  const missingKeys = required.filter(k => readback[k] === undefined);
  const mismatchedKeys = required.filter(k =>
    readback[k] !== undefined && !deepEq(plan[k], readback[k], k));
  // 身份矛盾：双方都给 account/accountId 且不一致，即使不在必填表也拒
  for (const k of ['account', 'accountId'])
    if (plan[k] !== undefined && readback[k] !== undefined &&
        String(plan[k]) !== String(readback[k]) && !mismatchedKeys.includes(k))
      mismatchedKeys.push(k);
  const verified = !missingKeys.length && !mismatchedKeys.length;
  return { verified, state: verified ? 'executed' : 'rejected',
    reason: verified ? `回读必填键 ${required.join('、')} 全等`
      : [missingKeys.length ? `回读缺键：${missingKeys.join('、')}` : '',
         mismatchedKeys.length ? `回读不一致：${mismatchedKeys.join('、')}` : '']
        .filter(Boolean).join('；'),
    missingKeys, mismatchedKeys, checkedKeys: required.filter(k => readback[k] !== undefined) };
}

// ---- study extra 类型值域（17 条 STUDY 逐字段）----
const strArr = v => Array.isArray(v) && v.length > 0 && v.every(strOk) &&
  new Set(v).size === v.length;
const pct = v => fin(v) && v >= 0 && v <= 100;
const nonNegInt = v => Number.isSafeInteger(v) && v >= 0;
export const STUDY_EXTRA_SPECS = {
  '04.a': { tradeDay: ['合法日期', dayOk],
            rosterCount: ['正整数且≥denominator', (v, s) =>
              Number.isSafeInteger(v) && v > 0 && (!nonNegInt(s?.denominator) || v >= s.denominator)] },
  '04.b': { categories: ['非空无重复字符串数组', strArr] },
  '17.a': { pattern: ['非空非哨兵字符串', strOk] },
  '27.a': { regimes: ['非空无重复字符串数组', strArr],
            strategies: ['非空无重复字符串数组', strArr] },
  '28.a': { regime: ['非空非哨兵字符串', strOk] },
  '31.a': { strategies: ['非空无重复字符串数组', strArr] },
  '31.b': { strategies: ['非空无重复字符串数组', strArr] },
  '32.j': { patterns: ['非空无重复字符串数组', strArr],
            tradability: ['0–100 数值或可成交枚举', v => pct(v) ||
              ['tradable', 'partial', 'untradable', '可成交', '部分可成交', '不可成交'].includes(v)] },
  STR05: { singleRatePct: ['0–100', pct], combinedRatePct: ['0–100', pct] },
  '11.a': { breadthPct: ['0–100', pct] },
  '11.b': { exposurePct: ['0–100', pct] },
  '13.a': { limitUpCount: ['非负整数', nonNegInt] },
  '14.b': { repeatCount: ['非负整数', nonNegInt] },
  '30.d': { sectors: ['非空无重复字符串数组', strArr] },
  '30.f': { codes: ['非空无重复六位代码数组', v =>
              Array.isArray(v) && v.length > 0 && v.every(code6) && new Set(v).size === v.length] },
  '30.g': { strategies: ['非空无重复字符串数组', strArr] },
  '40.a': { liquidityTier: ['非空字符串或 1–5 整数档位', v =>
              strOk(v) || (Number.isSafeInteger(v) && v >= 1 && v <= 5)] },
};
export function validateStudyExtra(id, sample = {}) {
  const spec = STUDY_EXTRA_SPECS[id];
  if (!spec) return out('rejected', `未知 study 编号 ${id}，extra 值域未定义，fail-closed`);
  if (!isObj(sample)) return out('missing', 'sample 缺失', { missingFields: ['sample'] });
  const missing = Object.keys(spec).filter(k =>
    sample[k] === undefined || sample[k] === null || sample[k] === '');
  if (missing.length) return out('missing',
    `sample extra 缺失：${missing.join('、')}`, { missingFields: missing });
  const errors = [];
  for (const [k, [label, fn]] of Object.entries(spec))
    if (!fn(sample[k], sample)) errors.push(`sample.${k} 须为${label}`);
  if (id === 'STR05' && sample.gainPct !== undefined &&
      !(fin(sample.gainPct) && pct(sample.singleRatePct) && pct(sample.combinedRatePct) &&
        Math.abs(sample.gainPct - (sample.combinedRatePct - sample.singleRatePct)) <= 0.11))
    errors.push('sample.gainPct 须等于 combinedRatePct-singleRatePct');
  if (errors.length) return out('rejected', errors.join('；'), { errors });
  return out('partial', 'study extra 类型值域通过；研究本身未重跑',
    { checkedExtra: Object.keys(spec) });
}

export function dispatchLine03(id, p = {}) {
  const rej = payloadRejection(p);
  if (rej) return out('rejected', `判定真源拒绝：${rej}`);
  if (id === 'FN038') return repairPositionsPlan(p);
  if (id === 'FN043') return settleCheck(p);
  if (id === 'FN046') return riskEvidenceStatus(p);
  if (STUDY_EXTRA_SPECS[id]) return validateStudyExtra(id, p.sample ?? p.evidence ?? p);
  return out('rejected', `线3 范围外编号 ${id}`);
}
