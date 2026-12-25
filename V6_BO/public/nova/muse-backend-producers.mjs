// 内部后端 74 缺口·可自主生产者（2026-12-19，#1149 隔离新建，未推送
// 未合并未部署不签收）。契约清单见 muse-backend-contract（52 字段+22
// 无路由=74）。181 内部中的 P1-A22（内部 17+外部守卫 5）与 P2-A7
// 后端样本契约隔离生产者在此补齐（sampleContractCoverage 对账）。
// 本模块只补「不依赖后端真值即可自主实现」的部分：
// ①纯派生算法（率/分母/排名/掩码/闲置时长/退避/汇总/窗口收益等，
//   输入由调用方给，缺输入回 null/undetermined，绝不填零冒充）；
// ②行/对象字段的白名单归一生产者（子键定型、缺键列 missing、敏感
//   键剥离），后端仍须供原始行值，归一成立≠后端已接通；
// ③权限/配置真值（lock/config）只做内部标志→回包字段的安全投影：
//   只接受布尔/掩码输入，收到明文口令/令牌直接拒绝生产。
// 每条 74 id 在 PRODUCER_REGISTRY 登记 autonomy 与 stillNeeds；
// formallyAcceptedNew 恒 0，真实回包/正式入口/签收未验。
import { backendContractList } from './muse-backend-contract.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const code6 = v => {
  const s = typeof v === 'number' ? String(v).padStart(6, '0') : str(v);
  const m = s?.match(/(\d{6})/); return m ? m[1] : null;
};
const day = v => { const s = str(v)?.replace(/-/g, '');
  if (!s || !/^\d{8}$/.test(s)) return null;
  const iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`;
  const t = Date.parse(iso + 'T00:00:00Z');
  return !Number.isNaN(t)
    && new Date(t).toISOString().slice(0, 10) === iso ? s : null; };
const out = (value, missing = [], extra = {}) => ({
  state: missing.length ? 'undetermined' : 'produced',
  value, missing, formallyAcceptedNew: 0, ...extra });
const SECRET_KEY = /pass(word)?|token|secret|credential|private/i;

// ---------- 纯派生算法 ----------
export function ratePct(numer, denom) { // R18/REVIEW11 分母为零不报 0%
  if (!fin(numer) || !fin(denom) || denom <= 0 || numer < 0
    || numer > denom) return null;
  return numer / denom * 100;
}
export function partitionCounts(parts, total) { // EV10/C37 分母守恒
  if (!Array.isArray(parts) || !parts.every(p => fin(p) && p >= 0))
    return out(null, ['parts']);
  const sum = parts.reduce((a, b) => a + b, 0);
  return out({ parts: [...parts], denominator: sum,
    ...(fin(total) ? { claimedTotal: total, conserved: sum === total }
      : {}) }, fin(total) && sum !== total ? ['conservation'] : []);
}
export function factorTotal(factors) { // R17 因子加权和，权重须齐
  // batch96: 天文量因子/负权重/乘积溢出 Infinity 此前 produced。
  if (!Array.isArray(factors) || !factors.length || factors.length > 1000)
    return out(null, ['factors']);
  const missing = [];
  let total = 0, wSum = 0;
  factors.forEach((f, i) => {
    if (!isObj(f) || !fin(f.score) || Math.abs(f.score) > 1e9)
      missing.push(`factors[${i}].score`);
    else if (fin(f.weight) && f.weight >= 0 && f.weight <= 1e6)
      { total += f.score * f.weight; wSum += f.weight; }
    else if (f.weight != null) missing.push(`factors[${i}].weight`);
    else total += f.score;
  });
  if (missing.length) return out(null, missing);
  if (!Number.isFinite(total) || !Number.isFinite(wSum))
    return out(null, ['factors-overflow']);
  const weighted = factors.some(f => fin(f.weight));
  if (weighted && !factors.every(f => fin(f.weight) && f.weight >= 0))
    return out(null, ['factors[].weight（加权须全带权重）']);
  return out({ totalScore: total, weighted,
    ...(weighted ? { weightSum: wSum } : {}) });
}
export function rankRows(rows, key) { // R20 排行：缺键行不参与、不填零
  // batch96: 整行展开把 token 等敏感字段原样带出;天文量行放大。
  if (!Array.isArray(rows) || rows.length > 10000 || !str(key) ||
      SECRET_KEY.test(key)) return out(null, ['rows/key']);
  const ranked = [], unranked = [];
  for (const r of rows) (isObj(r) && fin(r[key]) ? ranked : unranked).push(r);
  ranked.sort((a, b) => b[key] - a[key]);
  const clean = r => Object.fromEntries(Object.entries(r)
    .filter(([k, v]) => !SECRET_KEY.test(k) &&
      (v === null || typeof v === 'boolean' || Number.isFinite(v) ||
       (typeof v === 'string' && v.length <= 512)))
    .slice(0, 64));
  return out({ rankedBy: key,
    rows: ranked.map((r, i) => ({ ...clean(r), rank: i + 1 })),
    unrankedCount: unranked.length });
}
export function dedupCodes(codes) { // REVIEW12/FD126 去重保序
  if (!Array.isArray(codes)) return null;
  const seen = new Set(), kept = []; let invalid = 0;
  for (const c of codes) { const n = code6(c);
    if (!n) invalid++; else if (!seen.has(n)) { seen.add(n); kept.push(n); } }
  return { codes: kept, invalid, duplicatesRemoved: codes.length
    - kept.length - invalid };
}
export function maskPhone(raw) { // FD052/FD078 明文只进不出
  const s = typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
  if (s.length < 7) return null;
  return `${s.slice(0, 3)}****${s.slice(-4)}`;
}
export function idleLeftHours(ts, now, viewIdleHours) { // FD083
  if (!fin(ts) || !fin(now) || !fin(viewIdleHours) || viewIdleHours < 0)
    return null;
  return Math.max(0, viewIdleHours - (now - ts) / 3600000);
}
export function backoffState(input = {}) { // FD004 指数退避
  // batch94: null 入参解构 TypeError;failures 小数、天文
  // base/cap(1e15 使重试近乎永不到期)、未来 lastFailureAt
  // 此前照单全收 produced。failures 须非负整数,cap 钳上限
  // 1 小时域外判缺失,未来失败时点不产冷却结论。
  const { failures, baseMs = 1000, capMs = 60000,
    lastFailureAt = null, now = null } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  if (!Number.isSafeInteger(failures) || failures < 0
    || !fin(baseMs) || baseMs <= 0
    || !fin(capMs) || capMs < baseMs || capMs > 3600000
    || (fin(lastFailureAt) && fin(now) && lastFailureAt > now))
    return out(null, ['failures/baseMs/capMs']);
  const delayMs = failures === 0 ? 0
    : Math.min(capMs, baseMs * 2 ** (failures - 1));
  return out({ failures, delayMs, capMs,
    nextRetryAt: fin(lastFailureAt) && failures > 0
      ? lastFailureAt + delayMs : null,
    ...(fin(now) && fin(lastFailureAt) && failures > 0
      ? { coolingDown: now < lastFailureAt + delayMs } : {}) });
}
export function holdingsMarket(items) { // FD105 任一行缺市值→null 不部分求和冒充总额
  if (!Array.isArray(items)) return out(null, ['items']);
  const missing = [];
  let market = 0;
  items.forEach((h, i) => {
    // wave06: 负 qty/非正 price/负市值是非法行，不求和洗成总额
    const mv = isObj(h) ? (fin(h.marketValue) && h.marketValue >= 0
        && !(fin(h.qty) && h.qty < 0) ? h.marketValue
      : fin(h.qty) && h.qty >= 0 && fin(h.price) && h.price > 0
        ? h.qty * h.price : null) : null;
    if (mv === null) missing.push(`items[${i}].marketValue|qty*price`);
    else market += mv;
  });
  return missing.length ? out(null, missing)
    : out({ market, count: items.length, unit: 'CNY' });
}
export function klineVolumeAmount(row) { // FD024/FD025 负值/非数→null
  if (!isObj(row)) return out(null, ['row']);
  const pick = k => fin(row[k]) && row[k] >= 0 ? row[k] : null;
  const value = { volume: pick('volume'), amount: pick('amount'),
    volumeUnit: str(row.volumeUnit), amountUnit: str(row.amountUnit) };
  const missing = ['volume', 'amount'].filter(k => value[k] === null);
  return out(value, missing);
}
export function windowReturns(basePrice, windows) { // FD157/FD158
  if (!fin(basePrice) || basePrice <= 0 || !Array.isArray(windows))
    return out(null, ['price/windows']);
  const missing = [];
  const value = windows.map((w, i) => {
    const price = isObj(w) && fin(w.price) && w.price > 0 ? w.price : null;
    if (price === null) missing.push(`windows[${i}].price`);
    return { label: isObj(w) ? str(w.label) : null, price,
      returnPct: price === null ? null : (price / basePrice - 1) * 100 };
  });
  return out({ price: basePrice, windows: value }, missing);
}
export function nextTradingDay(auctionDay, tradingDays) { // C04 日历须外部供，不臆造节假日
  const d = day(auctionDay);
  if (!d || !Array.isArray(tradingDays)) return out(null, ['auctionDay/tradingDays']);
  const cal = [...new Set(tradingDays.map(day).filter(Boolean))].sort();
  const next = cal.find(x => x > d) ?? null;
  return out({ auctionDay: d, nextTradingDay: next },
    next ? [] : ['nextTradingDay（日历未覆盖）']);
}
export function logSummary(lines, startedAt) { // R14
  // batch96: Math.max(...ats) 天文量日志爆栈抛错。
  if (!Array.isArray(lines)) return out(null, ['logLines']);
  let last = null, withAt = 0;
  for (const l of lines) if (isObj(l) && fin(l.at)) {
    withAt++; if (last === null || l.at > last) last = l.at;
  }
  return out({ logLines: lines.length, lastLineAt: last,
    startedAt: fin(startedAt) ? startedAt : null },
    withAt === lines.length ? [] : ['logLines[].at']);
}

// ---------- 行/对象白名单归一（后端供原始值） ----------
const ROW_KEYS = {
  candidate: ['code', 'name', 'score', 'price', 'changePct', 'poolId',
    'signalAt', 'source'],
  signal: ['code', 'name', 'strategyId', 'signalAt', 'score', 'price',
    'source'],
  holding: ['code', 'name', 'qty', 'costPrice', 'price', 'marketValue',
    'pnl'],
  delivery: ['id', 'channel', 'status', 'sentAt', 'code', 'attempts'],
  observation: ['code', 'name', 'price', 'changePct', 'at', 'source',
    'tradeDay'],
  template: ['id', 'name', 'mode', 'version'],
};
export function normalizeRow(kind, row) {
  // batch96: kind='constructor' 原型链取到继承函数迭代抛错。
  const keys = typeof kind === 'string' && Object.hasOwn(ROW_KEYS, kind)
    ? ROW_KEYS[kind] : null;
  if (!keys) return out(null, ['unknown-kind']);
  if (!isObj(row)) return out(null, ['row']);
  const value = {}, missing = [];
  for (const k of keys) {
    let v = row[k] ?? null;
    if (k === 'code') v = code6(v);
    if (typeof v === 'number' && !Number.isFinite(v)) v = null;
    // batch96: 对象/巨型字符串字段此前原样回显。
    if (v !== null && typeof v !== 'number' && typeof v !== 'boolean' &&
        !(typeof v === 'string' && v.length <= 512)) {
      v = null; missing.push(k);
    }
    if (v === null && ['code'].includes(k)) missing.push(k);
    value[k] = v;
  }
  const stripped = Object.keys(row)
    .filter(k => SECRET_KEY.test(k) && !keys.includes(k));
  return out(value, missing, stripped.length ? { strippedSecrets: stripped } : {});
}
export function normalizeObject(label, obj, requiredKeys) {
  // batch96: requiredKeys 非数组(字符串逐字拆)/天文量、__proto__
  // 键污染、嵌套对象含敏感键原样回显,此前均照单全收或抛错。
  const safeLabel = typeof label === 'string' && label.length <= 64
    ? label : 'object';
  if (!isObj(obj)) return out(null, [safeLabel]);
  if (!Array.isArray(requiredKeys) || requiredKeys.length > 256)
    return out(null, ['requiredKeys']);
  const sanitize = (v, depth) => {
    if (v === null || typeof v === 'boolean' || Number.isFinite(v)) return v;
    if (typeof v === 'string') return v.length <= 512 ? v : null;
    if (depth >= 3) return null;
    if (Array.isArray(v)) return v.length <= 100
      ? v.map(x => sanitize(x, depth + 1)) : null;
    if (isObj(v)) {
      const entries = Object.entries(v)
        .filter(([k]) => !SECRET_KEY.test(k) &&
          !['__proto__', 'constructor', 'prototype'].includes(k));
      return entries.length <= 64 ? Object.fromEntries(
        entries.map(([k, x]) => [k, sanitize(x, depth + 1)])) : null;
    }
    return null;
  };
  const value = {}, missing = [];
  for (const k of requiredKeys) {
    if (typeof k !== 'string' || !k || k.length > 64 ||
        ['__proto__', 'constructor', 'prototype'].includes(k)) {
      missing.push('requiredKey-invalid'); continue;
    }
    if (SECRET_KEY.test(k)) { missing.push(`${k}（敏感键禁止生产）`); continue; }
    value[k] = sanitize(obj[k] ?? null, 0);
    if (value[k] === null) missing.push(k);
  }
  return out(value, missing);
}
export function priceCondition(cond) { // FD161 条件定型，缺失可省略≠无条件
  if (cond == null) return out(null, [], { omitted: true });
  if (!isObj(cond) || !['>=', '<=', '>', '<', 'crossUp', 'crossDown']
    .includes(cond.op) || !fin(cond.threshold) || cond.threshold <= 0)
    return out(null, ['condition.op/threshold']);
  return out({ op: cond.op, threshold: cond.threshold,
    field: str(cond.field) ?? 'price' });
}
export function focusList(focus) { // FD126 null（未配置）≠ []（已配置为空）
  if (focus == null) return out(null, []);
  const d = dedupCodes(focus);
  return d ? out(d.codes, d.invalid ? ['focus[]非法代码'] : [],
    { duplicatesRemoved: d.duplicatesRemoved }) : out(null, ['focus']);
}

// ---------- 权限/配置安全投影（只收标志，不收明文） ----------
function rejectSecrets(input) {
  if (!isObj(input)) return ['input'];
  return Object.keys(input).filter(k => SECRET_KEY.test(k)
    && typeof input[k] === 'string' && input[k].length > 0)
    .map(k => `${k}（明文禁止进入生产者）`);
}
const maskedPhone = v => { // 路由形状 boundPhone/masked：含 * 掩码直收，
  const s = str(v);        // 明文号码只掩码出包，绝不回显
  if (!s) return null;
  return s.includes('*') ? s : maskPhone(s);
};
export function lockStatus(flags = {}) { // FD048-053
  const bad = rejectSecrets(flags);
  if (bad.length) return out(null, bad);
  const role = ['edit', 'view'].includes(flags.role) ? flags.role : null;
  // wave06: 接受真实路由形状 boundPhone（掩码），不再只认内部键名；
  // 路由回包只有 boundPhone 时由其有无推导 hasBoundPhone（掩码有值
  // =已绑、显式 null=未绑），与显式标志冲突时下方 conflict 如实报。
  const phone = maskedPhone(flags.boundPhoneMasked)
    ?? maskedPhone(flags.boundPhone) ?? maskPhone(flags.boundPhoneRaw);
  const bound = typeof flags.hasBoundPhone === 'boolean'
    ? flags.hasBoundPhone : phone !== null;
  const conflict = flags.hasBoundPhone === false && phone !== null;
  return out({ role, hasPassword: flags.hasPassword === true,
    hasViewPassword: flags.hasViewPassword === true,
    hasBoundPhone: bound,
    boundPhone: bound ? phone : null,
    appVer: str(flags.appVer) },
    [...(role ? [] : ['role']), ...(bound && !phone ? ['boundPhone'] : []),
      ...(conflict ? ['hasBoundPhone=false但boundPhone有值'] : []),
      ...(str(flags.appVer) ? [] : ['appVer'])]);
}
export function lockPhone(flags = {}) { // FD077-079 ownershipVerified 恒 false
  const bad = rejectSecrets(flags);
  if (bad.length) return out(null, bad);
  // 路由形状只有 masked 时由其有无推导 bound，与显式标志冲突如实报
  const maskedRaw = maskedPhone(flags.masked) ?? maskPhone(flags.raw);
  const bound = typeof flags.bound === 'boolean'
    ? flags.bound : maskedRaw !== null;
  const masked = bound ? maskedRaw : null;
  return out({ bound, masked, ownershipVerified: false },
    [...(bound && !masked ? ['masked'] : []),
      ...(flags.bound === false && maskedPhone(flags.masked)
        ? ['bound=false但masked有值'] : []),
      // 路由回包自称已验证所有权与契约恒 false 冲突，不采信
      ...(flags.ownershipVerified === true
        ? ['ownershipVerified须恒false'] : [])]);
}
export function lockDevices(devices, viewIdleHours, now) { // FD080-084
  // wave06: 接受真实路由形状 {items,viewIdleHours} 单参传入
  if (isObj(devices)) {
    if (viewIdleHours === undefined) viewIdleHours = devices.viewIdleHours;
    devices = devices.items;
  }
  if (!Array.isArray(devices) || !fin(viewIdleHours) || viewIdleHours < 0)
    return out(null, ['devices/viewIdleHours']);
  const missing = [], seen = new Set();
  const items = devices.map((d, i) => {
    const id = isObj(d) ? str(d.id) : null;
    if (!id || SECRET_KEY.test(id)) missing.push(`items[${i}].id`);
    else if (seen.has(id)) missing.push(`items[${i}].id重复`);
    else seen.add(id);
    const role = isObj(d) && ['edit', 'view'].includes(d.role)
      ? d.role : null;
    if (!role) missing.push(`items[${i}].role`);
    const ts = isObj(d) && fin(d.ts) && d.ts >= 0 ? d.ts : null;
    if (ts === null) missing.push(`items[${i}].ts`);
    if (ts !== null && fin(now) && ts > now + 60000)
      missing.push(`items[${i}].ts在未来`);
    // idleLeftHours 优先由 ts 复算；无 now 时保留路由原值（校验后）
    const derivedIdle = ts !== null
      ? idleLeftHours(ts, now, viewIdleHours) : null;
    const routeIdle = isObj(d) && fin(d.idleLeftHours)
      && d.idleLeftHours >= 0 ? d.idleLeftHours : null;
    if (derivedIdle !== null && routeIdle !== null
      && Math.abs(derivedIdle - routeIdle) > 0.01)
      missing.push(`items[${i}].idleLeftHours与ts复算不一致`);
    return { id: id && !SECRET_KEY.test(id) ? id : null, role, ts,
      idleLeftHours: derivedIdle ?? routeIdle };
  });
  return out({ items, viewIdleHours }, missing);
}
export function configProjection(cfg = {}, role) { // FD259-263
  const bad = rejectSecrets(cfg);
  if (bad.length) return out(null, bad);
  const revision = Number.isInteger(cfg.revision) && cfg.revision >= 0
    ? cfg.revision : null;
  // wave06: cfgSet/cfgRange 不再原样透传——敏感键剥离并登记，
  // 防设置对象里混入的口令/令牌随投影出包
  const stripCfg = o => isObj(o) ? Object.fromEntries(
    Object.entries(o).filter(([k]) => !SECRET_KEY.test(k))) : null;
  const secretInCfg = ['cfgSet', 'cfgRange'].flatMap(k => isObj(cfg[k])
    ? Object.keys(cfg[k]).filter(x => SECRET_KEY.test(x))
      .map(x => `${k}.${x}（敏感键已剥离）`) : []);
  const ranges = stripCfg(cfg.cfgRange);
  const set = stripCfg(cfg.cfgSet);
  const outOfRange = [];
  if (set && ranges) for (const [k, v] of Object.entries(set)) {
    const r = ranges[k];
    if (isObj(r) && fin(v) && ((fin(r.min) && v < r.min)
      || (fin(r.max) && v > r.max))) outOfRange.push(k);
  }
  // wave06: 路由形状自带 writable 真值；role 已知时派生并核对冲突，
  // role 未知时采信路由布尔，不再默认 false 冒充只读
  const routeWritable = typeof cfg.writable === 'boolean'
    ? cfg.writable : null;
  const derivedWritable = ['edit', 'view'].includes(role)
    ? role === 'edit' && revision !== null : null;
  const writable = derivedWritable ?? routeWritable ?? false;
  return out({ revision, writable,
    investmentAssistant: isObj(cfg.investmentAssistant)
      ? produceInvestmentAssistant(cfg.investmentAssistant).value : null,
    cfgSet: set, cfgRange: ranges },
    [...(revision === null ? ['revision'] : []),
      ...(set ? [] : ['cfgSet']), ...(ranges ? [] : ['cfgRange']),
      ...secretInCfg,
      ...(derivedWritable !== null && routeWritable !== null
        && derivedWritable !== routeWritable
        ? ['writable与role/revision派生不一致'] : []),
      ...(derivedWritable === null && routeWritable === null
        ? ['writable/role'] : []),
      ...outOfRange.map(k => `cfgSet.${k}超出cfgRange`)]);
}

// ---------- P1-A 22：内部 17 隔离生产者 + 外部 5 守卫 ----------
// 内部 17（账本 14 + 算法 2 + 写链契约 1，见 224 重分台账）在此
// 补齐样本/账本契约：分母守恒、分页、失效隔离、授权门、回读、
// 样本不足如实标注；输入仍须隔离账本/样本管线供数，路由未指派
// 不臆造。外部 5（EV12/C18/C19/R17/R22）只做守卫判定并标
// external，估算/自报/未核权重永不冒充真实封单/成交/结论/真机。
export const P1A_INTERNAL_IDS = Object.freeze(['C03', 'EV09', 'EV10',
  'C04', 'R14', 'R15', 'R18', 'C22', 'C31', 'C37', 'C39', 'REVIEW09',
  'REVIEW11', 'REVIEW13', 'R20', 'REVIEW12', 'C26']);
export const P1A_EXTERNAL_IDS = Object.freeze(
  ['EV12', 'C18', 'C19', 'R17', 'R22']);
const pOut = (id, value, missing = [], external = false) =>
  out(value, missing, { id, isolated: true, countsAsReal: false,
    ...(external ? { external: true } : {}) });
const int = v => Number.isInteger(v) && v >= 0;
export const p1aProducers = Object.freeze({
  C03: ({ day: d, pools, page, pageSize } = {}) => { // 七池分母/分页/去重
    if (!Array.isArray(pools)) return pOut('C03', null, ['pools']);
    const missing = pools.length === 7 ? [] : ['pools7'];
    const seen = new Set();
    const value = pools.map((p, i) => {
      const poolId = isObj(p) ? str(p.poolId) : null; // 不发明池号
      if (!poolId || seen.has(poolId)) missing.push(`pools[${i}].poolId`);
      if (poolId) seen.add(poolId);
      const dd = isObj(p) && Array.isArray(p.codes)
        ? dedupCodes(p.codes) : null;
      if (dd?.invalid) missing.push(`pools[${i}].codes非法代码`);
      const count = dd ? dd.codes.length
        : isObj(p) && int(p.count) ? p.count : null;
      if (count === null) missing.push(`pools[${i}].denominator`);
      if (dd && int(p.count) && p.count !== dd.codes.length)
        missing.push(`pools[${i}].count与去重分母不一致`);
      const state = isObj(p) ? str(p.state) : null;
      if (!['locked', 'unpublished', 'snapshot', 'published', 'zero-hit']
        .includes(state)) missing.push(`pools[${i}].state`);
      if (state === 'zero-hit' && count !== 0)
        missing.push(`pools[${i}].zeroHitCount`);
      const pday = isObj(p) ? day(p.day) : null;
      if (!pday) missing.push(`pools[${i}].day`);
      return { poolId, day: pday, count, state,
        codes: dd ? dd.codes : null };
    });
    if (!day(d)) missing.push('day');
    else if (value.some(p => p.day && p.day !== day(d)))
      missing.push('dayMatch');
    const paging = page === undefined && pageSize === undefined ? null
      : { page: int(page) && page > 0 ? page : null,
        pageSize: int(pageSize) && pageSize > 0 ? pageSize : null };
    if (paging && (!paging.page || !paging.pageSize))
      missing.push('page/pageSize');
    return pOut('C03', { day: day(d), pools: value,
      denominator: value.every(p => p.count !== null)
        ? value.reduce((a, p) => a + p.count, 0) : null, paging }, missing);
  },
  EV09: ({ poolId, modelVersion, learningProfileDay, asOf } = {}) =>
    pOut('EV09', { poolId: str(poolId), modelVersion: str(modelVersion),
      learningProfileDay: day(learningProfileDay) },
      ['13', '14'].includes(str(poolId)) && str(modelVersion)
        && day(learningProfileDay)
        && !(day(asOf) && day(learningProfileDay) > day(asOf))
        ? [] : ['poolIn:13|14/modelVersion/day<=asOf']),
  EV10: ({ input, kept, invalidated } = {}) => { // 518/55 失效隔离
    const n = x => Array.isArray(x) ? x.length : int(x) ? x : null;
    const [i, k, v] = [n(input), n(kept), n(invalidated)];
    if ([i, k, v].includes(null))
      return pOut('EV10', null, ['input/kept/invalidated整数']);
    const missing = k + v === i ? [] : ['sumParts'];
    let overlap = [];
    if (Array.isArray(kept) && Array.isArray(invalidated)) {
      const bad = new Set(invalidated.map(code6).filter(Boolean));
      overlap = kept.map(code6).filter(c => c && bad.has(c));
      if (overlap.length) missing.push('kept∩invalidated隔离失败');
    }
    return pOut('EV10', { inputCount: i, keptCount: k,
      invalidatedCount: v, conserved: k + v === i, overlap }, missing);
  },
  EV12: ({ poolId, sealedAmount, sealSource, promoted } = {}) => {
    // 外部守卫：封单金额>0 本身不构成核实，须原生盘口来源
    const sealVerified = fin(sealedAmount) && sealedAmount > 0
      && sealSource === 'native-orderbook';
    const missing = [];
    if (!['05', '06', '07'].includes(str(poolId)))
      missing.push('poolIn:05|06|07');
    if (promoted === true && !sealVerified) missing.push('promotionNeedsSeal');
    return pOut('EV12', { poolId: str(poolId),
      sealedAmount: fin(sealedAmount) ? sealedAmount : null,
      sealSource: str(sealSource), promoted: promoted === true,
      sealVerified }, missing, true);
  },
  C26: ({ code, provider, mode, impactChecked, authorized,
    explicitTrigger, idempotencyKey, readbackOk } = {}) => {
    // 写链契约：采集/导入须显式触发+授权门+幂等键+影响核实
    const needsGate = mode !== 'read-archive';
    const missing = [];
    if (!code6(code) || !str(provider)
      || !['read-archive', 'capture', 'import'].includes(mode))
      missing.push('code/provider/mode');
    if (needsGate) {
      if (authorized !== true) missing.push('authorized');
      if (explicitTrigger !== true) missing.push('explicitTrigger');
      if (!str(idempotencyKey)) missing.push('idempotencyKey');
      if (impactChecked !== true) missing.push('impactChecked');
    }
    return pOut('C26', { code: code6(code), provider: str(provider),
      mode: str(mode), impactChecked: impactChecked === true,
      authorized: authorized === true,
      explicitTrigger: explicitTrigger === true,
      idempotencyKey: str(idempotencyKey),
      executable: missing.length === 0, executedClaimed: false,
      readbackOk: readbackOk === true }, missing);
  },
  C04: ({ code, auctionDay, frozenSignal, archiveState, missingReason,
    daily, tradingDays } = {}) => {
    const nt = nextTradingDay(auctionDay, tradingDays);
    const missing = [...(code6(code) ? [] : ['code']), ...nt.missing];
    if (archiveState === 'present') {
      if (!isObj(frozenSignal)) missing.push('frozenSignal');
    } else if (archiveState === 'missing') {
      if (!str(missingReason)) missing.push('missingReason（缺档须显原因）');
    } else missing.push('archiveState:present|missing');
    const dailyOut = isObj(daily) ? Object.fromEntries(
      ['open', 'high', 'low', 'close']
        .map(k => [k, fin(daily[k]) && daily[k] > 0 ? daily[k] : null]))
      : null;
    return pOut('C04', { code: code6(code), auctionDay: day(auctionDay),
      archiveState: str(archiveState),
      frozenSignal: archiveState === 'present' && isObj(frozenSignal)
        ? Object.fromEntries(Object.entries(frozenSignal)
          .filter(([k]) => !SECRET_KEY.test(k))) : null,
      missingReason: archiveState === 'missing' ? str(missingReason) : null,
      daily: dailyOut,
      nextTradingDay: nt.value?.nextTradingDay ?? null }, missing);
  },
  C18: ({ amount, unit, source, clockAt, isEstimate } = {}) =>
    pOut('C18', { amount: fin(amount) ? amount : null, unit: str(unit),
      source: str(source), clockAt: fin(clockAt) ? clockAt : str(clockAt),
      isEstimate: isEstimate === true, claimedAsTrade: false },
      fin(amount) && str(unit) && str(source) ? [] : ['amount/unit/source'],
      true),
  C19: ({ publishedAt, knownAt, source, withdrawn } = {}) => {
    const okOrder = fin(publishedAt) && fin(knownAt)
      && publishedAt <= knownAt;
    const missing = [...(okOrder ? [] : ['publishedAt<=knownAt']),
      ...(str(source) ? [] : ['source'])];
    return pOut('C19', { publishedAt: fin(publishedAt) ? publishedAt : null,
      knownAt: fin(knownAt) ? knownAt : null, source: str(source),
      withdrawn: withdrawn === true,
      conclusion: okOrder && str(source) && withdrawn !== true
        ? 'pending-backend' : null }, missing, true);
  },
  R14: ({ runId, lines, startedAt } = {}) => {
    const s = logSummary(lines, startedAt);
    const missing = [...(str(runId) ? [] : ['runId']), ...s.missing];
    if (fin(startedAt) && fin(s.value?.lastLineAt)
      && startedAt > s.value.lastLineAt)
      missing.push('startedAt<=lastLineAt');
    const levels = {};
    if (Array.isArray(lines)) for (const l of lines)
      if (isObj(l) && str(l.level)) levels[l.level] = (levels[l.level] ?? 0) + 1;
    return pOut('R14', { runId: str(runId), ...(s.value ?? {}), levels },
      missing);
  },
  R15: ({ strategyId, params, scanning, lastScanAt, scannedCount,
    denominator } = {}) => {
    const missing = [];
    let paramsOut = null;
    if (isObj(params)) {
      if (Object.keys(params).some(k => SECRET_KEY.test(k)))
        missing.push('params敏感键禁止生产');
      else if (Object.values(params).some(v => v !== null
        && typeof v === 'object')) missing.push('params须为标量');
      else paramsOut = { ...params };
    }
    if (!str(strategyId) || !(scanning === true || fin(lastScanAt)))
      missing.push('strategyId/scanState');
    if ((scannedCount !== undefined || denominator !== undefined)
      && !(int(scannedCount) && int(denominator)
        && scannedCount <= denominator))
      missing.push('scannedCount<=denominator');
    return pOut('R15', { strategyId: str(strategyId), params: paramsOut,
      scanning: scanning === true,
      lastScanAt: fin(lastScanAt) ? lastScanAt : null,
      scannedCount: int(scannedCount) ? scannedCount : null,
      denominator: int(denominator) ? denominator : null }, missing);
  },
  R17: ({ strategyId, factors, weightsSource } = {}) => {
    const f = factorTotal(factors);
    return pOut('R17', { strategyId: str(strategyId),
      factors: Array.isArray(factors) ? factors.map(f => isObj(f)
        ? { name: str(f.name), score: fin(f.score) ? f.score : null,
          weight: fin(f.weight) ? f.weight : null } : null) : null, totalScore: f.value?.totalScore ?? null,
      weightsSource: str(weightsSource), formalClaimed: false },
      [...(str(strategyId) ? [] : ['strategyId']), ...f.missing], true);
  },
  R18: ({ day: d, signalCount, hitCount } = {}) => {
    // 有效零信号日是账本事实：分母 0 时命中率 null，不填 0%
    const ok = day(d) && int(signalCount) && int(hitCount)
      && hitCount <= signalCount;
    return pOut('R18', { day: day(d),
      signalCount: int(signalCount) ? signalCount : null,
      hitCount: int(hitCount) ? hitCount : null,
      claimedHitRate: ok ? ratePct(hitCount, signalCount) : null,
      sampleState: ok && signalCount === 0 ? 'insufficient-samples'
        : ok ? 'sampled' : null }, ok ? [] : ['day/整数分母/hit<=signal']);
  },
  R20: ({ rows, rankedBy, minSample } = {}) => { // 历史排行：并列同名次
    if (!Array.isArray(rows) || !str(rankedBy))
      return pOut('R20', null, ['rows/rankedBy']);
    const ranked = [], unranked = [];
    for (const r of rows) {
      const clean = isObj(r) ? Object.fromEntries(Object.entries(r)
        .filter(([k]) => !SECRET_KEY.test(k))) : r;
      (isObj(clean) && fin(clean[rankedBy]) ? ranked : unranked).push(clean);
    }
    ranked.sort((a, b) => b[rankedBy] - a[rankedBy]);
    const outRows = ranked.map(r => ({ ...r,
      rank: 1 + ranked.filter(x => x[rankedBy] > r[rankedBy]).length }));
    const missing = int(minSample) && ranked.length < minSample
      ? ['insufficient-samples'] : [];
    return pOut('R20', { rankedBy, rows: outRows,
      unrankedCount: unranked.length, sampleSize: ranked.length,
      sampleState: missing.length ? 'insufficient-samples' : 'sampled' },
      missing);
  },
  R22: ({ desktopDay, mobileDay, desktopOk, mobileOk } = {}) =>
    pOut('R22', { desktopOk: desktopOk === true, mobileOk: mobileOk === true,
      desktopDay: day(desktopDay), mobileDay: day(mobileDay),
      sameDataDay: day(desktopDay) !== null
        && day(desktopDay) === day(mobileDay),
      selfReported: true, realDeviceVerified: false },
      day(desktopDay) && day(mobileDay) ? [] : ['desktopDay/mobileDay'],
      true),
  C22: ({ taskId, resultTaskId, cancelQueried, status } = {}) => {
    const match = str(taskId) && taskId === resultTaskId;
    return pOut('C22', { taskId: str(taskId),
      resultTaskId: str(resultTaskId), cancelQueried: cancelQueried === true,
      status: str(status),
      // 查询取消≠已停止；仅后端状态 stopped 且任务身份一致才可称停止
      claimedStopped: match === true && status === 'stopped' },
      match ? [] : ['taskMatch']);
  },
  C31: ({ scanState, cacheState, persisted, writeConfirmed,
    readbackOk, priorStateKept } = {}) => {
    const missing = [];
    if (!str(scanState) || !str(cacheState)) missing.push('scanState/cacheState');
    if (writeConfirmed === true && readbackOk !== true)
      missing.push('writeNeedsReadback');
    if (persisted === true && writeConfirmed !== true)
      missing.push('persistedNeedsWriteConfirmed');
    const ok = writeConfirmed === true && readbackOk === true
      && persisted === true;
    if (!ok && priorStateKept !== true) missing.push('priorStateKept');
    return pOut('C31', { scanState: str(scanState),
      cacheState: str(cacheState), persisted: persisted === true,
      writeConfirmed: writeConfirmed === true,
      readbackOk: readbackOk === true,
      priorStateKept: typeof priorStateKept === 'boolean'
        ? priorStateKept : null }, missing);
  },
  C37: ({ decisionId, batchId, version, selected, rejected,
    pending, arrived, denominator } = {}) => {
    const parts = [selected, rejected, pending];
    const missing = [];
    if (!str(decisionId) || !str(batchId)) missing.push('decisionId/batchId');
    if (!(str(version) || fin(version))) missing.push('version');
    if (!parts.every(int)) missing.push('selected/rejected/pending整数');
    const sum = parts.every(int) ? parts.reduce((a, b) => a + b, 0) : null;
    if (denominator !== undefined && denominator !== sum)
      missing.push('sumParts=denominator');
    if (arrived !== undefined && !(int(arrived) && int(selected)
      && arrived <= selected)) missing.push('arrived<=selected');
    return pOut('C37', { decisionId: str(decisionId),
      batchId: str(batchId),
      version: str(version) ?? (fin(version) ? version : null),
      denominator: sum, selected: int(selected) ? selected : null,
      rejected: int(rejected) ? rejected : null,
      pending: int(pending) ? pending : null,
      arrived: int(arrived) ? arrived : null }, missing);
  },
  C39: ({ mode, historyAvailable, historyCount, paginationChanged } = {}) => {
    const missing = ['preview', 'saved'].includes(mode) ? [] : ['mode'];
    if (historyAvailable === true && !int(historyCount))
      missing.push('historyCount');
    return pOut('C39', { mode: str(mode),
      historyAvailable: historyAvailable === true,
      historyCount: int(historyCount) ? historyCount : null,
      // 历史不可用/分页变化时不显示空历史；真空须可用且计数为零
      historyShownEmpty: historyAvailable === true
        && paginationChanged !== true && historyCount === 0,
      deliveredClaimed: false }, missing);
  },
  REVIEW09: ({ day: d, denominator, selected, hitCount } = {}) => {
    const ok = day(d) && int(denominator) && int(selected) && int(hitCount)
      && hitCount <= selected && selected <= denominator;
    return pOut('REVIEW09', { day: day(d),
      denominator: int(denominator) ? denominator : null,
      selected: int(selected) ? selected : null,
      hitCount: int(hitCount) ? hitCount : null,
      selectionRate: ok ? ratePct(selected, denominator) : null,
      hitRate: ok ? ratePct(hitCount, selected) : null,
      sampleState: ok && denominator === 0 ? 'insufficient-samples'
        : ok ? 'sampled' : null }, ok ? [] : ['denom/hitLeSelected']);
  },
  REVIEW11: ({ day: d, strategyId, sampleSize, winCount, minSample } = {}) => {
    const ok = day(d) && str(strategyId) && int(sampleSize) && int(winCount)
      && winCount <= sampleSize;
    const insufficient = ok && (sampleSize === 0
      || (int(minSample) && sampleSize < minSample));
    return pOut('REVIEW11', { day: day(d), strategyId: str(strategyId),
      sampleSize: int(sampleSize) ? sampleSize : null,
      winCount: int(winCount) ? winCount : null,
      claimedWinRate: ok && !insufficient
        ? ratePct(winCount, sampleSize) : null,
      sampleState: !ok ? null
        : insufficient ? 'insufficient-samples' : 'sampled' },
      ok ? [] : ['day/strategyId/整数样本/win<=sample']);
  },
  REVIEW12: ({ day: d, planDay, watchCodes, emptyReason, source } = {}) => {
    const dd = dedupCodes(watchCodes);
    const missing = [];
    if (!(day(d) && day(planDay) && day(d) < day(planDay)))
      missing.push('day<planDay');
    if (!dd) missing.push('watchCodes');
    else if (dd.invalid) missing.push('watchCodes非法代码');
    else if (dd.codes.length === 0 && !str(emptyReason))
      missing.push('emptyReason（空计划须区分未生成/无观察）');
    return pOut('REVIEW12', { day: day(d), planDay: day(planDay),
      watchCodes: dd?.codes ?? null,
      duplicatesRemoved: dd?.duplicatesRemoved ?? null,
      emptyReason: str(emptyReason), source: str(source),
      formalSignalClaimed: false }, missing);
  },
  REVIEW13: ({ day: d, archiveDay, source, sections,
    missingSections } = {}) => {
    const ok = day(d) && day(archiveDay) && day(archiveDay) <= day(d)
      && str(source);
    const secs = Array.isArray(sections)
      ? sections.filter(s => str(s)) : null;
    const missSecs = Array.isArray(missingSections)
      ? missingSections.filter(s => str(s)) : null;
    return pOut('REVIEW13', { day: day(d), archiveDay: day(archiveDay),
      source: str(source), sections: secs, missingSections: missSecs,
      archiveComplete: secs && missSecs ? missSecs.length === 0 : null },
      ok ? [] : ['archiveDay<=day/source']);
  },
});

// P1-A 隔离样本：无路由登记，route 恒 null 待指派，不臆造接口。
export function p1aSample(id, input) {
  const fn = p1aProducers[id];
  if (!fn) return { id, state: 'unknown-id', route: null,
    isolated: true, countsAsReal: false, formallyAcceptedNew: 0 };
  const r = fn(input);
  return { id, route: null, routeStatus: 'awaiting-assignment',
    external: P1A_EXTERNAL_IDS.includes(id), state: r.state,
    payload: r.value, missing: r.missing, isolated: true,
    countsAsReal: false, formallyAcceptedNew: 0 };
}


// ---------- P2-A 7 内键契约隔离生产者 ----------
// 旧口径卡「后端真回包样本定内键」；扩围后内键契约由 #1149 新定
// （字段/单位/空值语义写死）+ 隔离生产者产出 + 深消费双读。
// 敏感项：若主工程认定内键真值归其生产后端且与本契约冲突，此 7
// 条整组移 E3 重算；确认前不转完整、countsAsReal 恒 false。
export const P2A7_IDS = Object.freeze(['FD004', 'FD005', 'FD017',
  'FD091', 'FD118', 'FD119', 'FD261']);
const cf = (name, type, unit, nullable, semantics, requiredWhen) =>
  ({ name, type, unit, nullable, semantics,
    ...(requiredWhen ? { requiredWhen } : {}) });
export const P2A7_CONTRACTS = Object.freeze({
  FD004: { route: '/api/diag', path: 'backoff', permission: 'V',
    nullable: true,
    nullSemantics: 'null=无退避（failures=0）；非 null 须带下述内键',
    fields: [cf('failures', 'integer', 'count', false, '连续失败次数>=1'),
      cf('delayMs', 'integer', 'ms', false, '本次退避时长'),
      cf('capMs', 'integer', 'ms', false, '退避上限'),
      cf('nextRetryAt', 'epoch-ms', 'epoch ms', true,
        '下次可重试时点；无 lastFailureAt 时 null 不填零'),
      cf('coolingDown', 'boolean', '-', true,
        '是否仍在冷却；无 now 时 null')] },
  FD005: { route: '/api/diag', path: 'dayGuard', permission: 'V',
    nullable: true,
    nullSemantics: 'null=守卫未评估（无日历源）；休市/跨日拦截须非 null 明示',
    fields: [cf('tradingDay', 'yyyymmdd', 'YYYYMMDD', false, '数据交易日'),
      cf('calendarDay', 'yyyymmdd', 'YYYYMMDD', false, '评估当日'),
      cf('isTradingDay', 'boolean', '-', false, '当日是否交易日'),
      cf('guardState', 'enum:open|closed|cross-day-blocked', '-', false,
        '守卫状态，由生产者派生不自报'),
      cf('intercept', 'boolean', '-', false,
        '是否拦截跨日/休市使用（避开信封键 blocked）'),
      cf('reason', 'string', '-', true, '拦截原因；open 时 null'),
      cf('checkedAt', 'epoch-ms', 'epoch ms', false, '评估时点')] },
  FD017: { route: '/api/push-log', path: 'result', permission: 'E',
    nullable: false,
    nullSemantics: '仅单条计划通知详情有值；列表回包无 result 不冒充回执',
    fields: [cf('kind', 'enum:plan-notice', '-', false, '详情类型'),
      cf('noticeId', 'string', '-', false,
        '通知 id（避开派发串项守卫键 result.id）'),
      cf('channel', 'string', '-', false, '通道名'),
      cf('receiptState',
        'enum:accepted|rejected|timeout|unknown|terminal-confirmed',
        '-', false, '受理/拒绝/超时/未知/终端确认分列'),
      cf('sentAt', 'epoch-ms', 'epoch ms', true, '发送时点；未发送 null'),
      cf('code', 'code6', '6-digit', true, '关联个股；无则 null'),
      cf('attempts', 'integer', 'count', false, '尝试次数'),
      cf('deliveredClaimed', 'boolean', '-', false,
        '仅 terminal-confirmed 为 true，受理不等于实收')] },
  FD091: { route: '/api/research/evidence-workbench', path: 'result',
    permission: 'E', nullable: false,
    nullSemantics: 'mode-specific 对象；未知 mode 不生产',
    fields: [cf('mode', 'enum:templates|evidence-gaps', '-', false, '模式'),
      cf('templates', 'object[]', '-', false, '模板行（白名单归一）',
        'mode:templates'),
      cf('templateCount', 'integer', 'count', false, '模板数',
        'mode:templates'),
      cf('code', 'code6', '6-digit', false, '个股代码', 'mode:evidence-gaps'),
      cf('gaps', 'object[]', '-', false,
        '缺口行 {field,state,detail,code}', 'mode:evidence-gaps'),
      cf('gapCount', 'integer', 'count', false, '缺口数',
        'mode:evidence-gaps'),
      cf('gapsComplete', 'boolean', '-', false,
        'gaps 显式为空才 true（避开信封键 complete）',
        'mode:evidence-gaps')] },
  FD118: { route: '/api/shortline', path: 'timing', permission: 'V',
    nullable: false, nullSemantics: '非 null；阶段由日历/时钟源供数不臆造',
    fields: [cf('tradeDay', 'yyyymmdd', 'YYYYMMDD', false, '交易日'),
      cf('phase', 'enum:pre-open|auction|morning|midday-break|afternoon'
        + '|close-auction|after-close|non-trading', '-', false, '时段阶段'),
      cf('sessionOpen', 'boolean', '-', false, '由 phase 派生'),
      cf('observedAt', 'epoch-ms', 'epoch ms', false, '观测时点'),
      cf('nextPhaseAt', 'epoch-ms', 'epoch ms', true,
        '下一阶段时点；未知 null，须晚于 observedAt'),
      cf('source', 'string', '-', false, '阶段来源')] },
  FD119: { route: '/api/shortline', path: 'cycle', permission: 'V',
    nullable: false,
    nullSemantics: '非 null；样本为零时 stage=unknown 且比率 null',
    fields: [cf('tradeDay', 'yyyymmdd', 'YYYYMMDD', false, '交易日'),
      cf('stage', 'enum:expansion|contraction|transition|unknown', '-',
        false, '周期阶段'),
      cf('breadthUpRatio', 'number', 'percentage points', true,
        '上涨家数占比 0-100；无样本 null'),
      cf('upCount', 'integer', 'count', true, '上涨家数；未知 null'),
      cf('limitUpCount', 'integer', 'count', true, '涨停家数；未知 null'),
      cf('limitDownCount', 'integer', 'count', true, '跌停家数；未知 null'),
      cf('sampleSize', 'integer', 'count', false, '样本分母'),
      cf('observedAt', 'epoch-ms', 'epoch ms', false, '观测时点'),
      cf('source', 'string', '-', false, '来源')] },
  FD261: { route: '/api/config', path: 'investmentAssistant',
    permission: 'E', nullable: false,
    nullSemantics: '偏好对象非 null；watchCodes null=未配置、[]=已配置为空',
    fields: [cf('enabled', 'boolean', '-', false, '是否启用'),
      cf('mode', 'enum:off|observe|assist', '-', false,
        '与 enabled 一致：关=off、开≠off'),
      cf('riskProfile', 'enum:conservative|balanced|aggressive', '-',
        true, '风险偏好；未设 null'),
      cf('watchCodes', 'code6[]', '6-digit', true, '关注清单去重'),
      cf('notify', 'boolean', '-', false, '是否通知')] },
});
const p2Out = (id, value, missing = []) => out(value, missing,
  { id, route: P2A7_CONTRACTS[id].route, path: P2A7_CONTRACTS[id].path,
    isolated: true, countsAsReal: false,
    sampleContract: 'muse-isolated-v1' });
const secretKeysIn = o => isObj(o)
  ? Object.keys(o).filter(k => SECRET_KEY.test(k)) : [];

export function produceInvestmentAssistant(pref) { // FD261
  if (!isObj(pref)) return p2Out('FD261', null, ['investmentAssistant']);
  const missing = secretKeysIn(pref).map(k => `${k}（敏感键禁止生产）`);
  const enabled = typeof pref.enabled === 'boolean' ? pref.enabled : null;
  if (enabled === null) missing.push('enabled');
  let mode = str(pref.mode);
  if (enabled === false && mode === null) mode = 'off';
  if (!['off', 'observe', 'assist'].includes(mode)) missing.push('mode');
  else if (enabled === false && mode !== 'off')
    missing.push('enabled=false须mode=off');
  else if (enabled === true && mode === 'off')
    missing.push('enabled=true须mode≠off');
  const risk = pref.riskProfile == null ? null : str(pref.riskProfile);
  if (risk !== null
    && !['conservative', 'balanced', 'aggressive'].includes(risk))
    missing.push('riskProfile');
  let watch = null;
  if (pref.watchCodes != null) {
    const dd = dedupCodes(pref.watchCodes);
    if (!dd || dd.invalid) missing.push('watchCodes非法代码');
    watch = dd?.codes ?? null;
  }
  if (typeof pref.notify !== 'boolean') missing.push('notify');
  return p2Out('FD261', missing.length ? null
    : { enabled, mode, riskProfile: risk, watchCodes: watch,
      notify: pref.notify }, missing);
}

export const p2aProducers = Object.freeze({
  FD004: (input = {}) => {
    const b = backoffState(input);
    if (b.state !== 'produced') return p2Out('FD004', null, b.missing);
    if (b.value.failures === 0) return p2Out('FD004', null, []); // 合契约 null
    return p2Out('FD004', { failures: b.value.failures,
      delayMs: b.value.delayMs, capMs: b.value.capMs,
      nextRetryAt: b.value.nextRetryAt,
      coolingDown: b.value.coolingDown ?? null }, []);
  },
  FD005: ({ evaluated, tradingDay, calendarDay, isTradingDay,
    reason, checkedAt } = {}) => {
    if (evaluated === false) return p2Out('FD005', null, []);
    const missing = [];
    if (!day(tradingDay)) missing.push('tradingDay');
    if (!day(calendarDay)) missing.push('calendarDay');
    if (typeof isTradingDay !== 'boolean') missing.push('isTradingDay');
    if (!fin(checkedAt) || checkedAt <= 0) missing.push('checkedAt');
    if (missing.length) return p2Out('FD005', null, missing);
    const guardState = !isTradingDay ? 'closed'
      : day(tradingDay) !== day(calendarDay) ? 'cross-day-blocked' : 'open';
    const intercept = guardState !== 'open';
    if (intercept && !str(reason)) missing.push('reason（拦截须显原因）');
    return p2Out('FD005', { tradingDay: day(tradingDay),
      calendarDay: day(calendarDay), isTradingDay, guardState, intercept,
      reason: intercept ? str(reason) : null, checkedAt }, missing);
  },
  FD017: (input = {}) => {
    const d = isObj(input) ? input.detail : null;
    if (!isObj(d)) return p2Out('FD017', null,
      ['detail（列表回包不冒充单条计划通知详情）']);
    const missing = secretKeysIn(d).map(k => `${k}（敏感键禁止生产）`);
    if (d.kind !== 'plan-notice') missing.push('kind=plan-notice');
    if (!str(d.noticeId ?? d.id)) missing.push('noticeId');
    if (!str(d.channel)) missing.push('channel');
    if (!['accepted', 'rejected', 'timeout', 'unknown',
      'terminal-confirmed'].includes(d.receiptState))
      missing.push('receiptState');
    if (!int(d.attempts)) missing.push('attempts');
    else if (['accepted', 'timeout', 'terminal-confirmed']
      .includes(d.receiptState) && d.attempts < 1)
      missing.push('attempts>=1（已受理/超时/终端确认须有尝试）');
    if (['accepted', 'terminal-confirmed'].includes(d.receiptState)
      && d.sentAt == null)
      missing.push('sentAt（已受理/终端确认须有发送时点）');
    if (d.sentAt != null && !(fin(d.sentAt) && d.sentAt > 0))
      missing.push('sentAt');
    if (d.code != null && !code6(d.code)) missing.push('code');
    return p2Out('FD017', missing.length ? null
      : { kind: 'plan-notice', noticeId: str(d.noticeId ?? d.id),
        channel: str(d.channel),
        receiptState: d.receiptState,
        sentAt: fin(d.sentAt) ? d.sentAt : null,
        code: d.code == null ? null : code6(d.code),
        attempts: d.attempts,
        deliveredClaimed: d.receiptState === 'terminal-confirmed' },
      missing);
  },
  FD091: ({ mode, templates, code, gaps } = {}) => {
    if (mode === 'templates') {
      if (!Array.isArray(templates))
        return p2Out('FD091', null, ['templates']);
      const rows = templates.map(t => normalizeRow('template', t));
      const missing = rows.flatMap((r, i) => r.missing
        .map(m => `templates[${i}].${m}`));
      const seenTpl = new Set();
      templates.forEach((t, i) => {
        if (!isObj(t) || !str(t.id)) missing.push(`templates[${i}].id`);
        else if (seenTpl.has(str(t.id)))
          missing.push(`templates[${i}].id重复`);
        else seenTpl.add(str(t.id));
      });
      return p2Out('FD091', { mode, templates: rows.map(r => r.value),
        templateCount: rows.length }, missing);
    }
    if (mode === 'evidence-gaps') {
      const missing = [];
      if (!code6(code)) missing.push('code');
      if (!Array.isArray(gaps)) missing.push('gaps');
      const rows = Array.isArray(gaps) ? gaps.map((g, i) => {
        if (!isObj(g) || !str(g.field)
          || !['missing', 'stale', 'invalid'].includes(g.state))
          missing.push(`gaps[${i}].field/state`);
        if (isObj(g) && g.code != null
          && code6(g.code) !== code6(code))
          missing.push(`gaps[${i}].code与result.code不一致（串股）`);
        if (isObj(g) && secretKeysIn(g).length)
          missing.push(`gaps[${i}]含敏感键`);
        return { field: isObj(g) ? str(g.field) : null,
          state: isObj(g) ? str(g.state) : null,
          detail: isObj(g) ? str(g.detail) : null,
          code: isObj(g) && g.code != null ? code6(g.code) : null };
      }) : [];
      return p2Out('FD091', { mode, code: code6(code), gaps: rows,
        gapCount: rows.length,
        gapsComplete: Array.isArray(gaps) && rows.length === 0 }, missing);
    }
    return p2Out('FD091', null, ['mode:templates|evidence-gaps']);
  },
  FD118: ({ tradeDay, phase, observedAt, nextPhaseAt, source } = {}) => {
    const phases = ['pre-open', 'auction', 'morning', 'midday-break',
      'afternoon', 'close-auction', 'after-close', 'non-trading'];
    const missing = [];
    if (!day(tradeDay)) missing.push('tradeDay');
    if (!phases.includes(phase)) missing.push('phase');
    if (!fin(observedAt) || observedAt <= 0) missing.push('observedAt');
    if (nextPhaseAt != null && !(fin(nextPhaseAt)
      && fin(observedAt) && nextPhaseAt > observedAt))
      missing.push('nextPhaseAt>observedAt');
    if (!str(source)) missing.push('source');
    return p2Out('FD118', missing.length ? null
      : { tradeDay: day(tradeDay), phase,
        sessionOpen: ['auction', 'morning', 'afternoon', 'close-auction']
          .includes(phase),
        observedAt, nextPhaseAt: fin(nextPhaseAt) ? nextPhaseAt : null,
        source: str(source) }, missing);
  },
  FD119: ({ tradeDay, stage, breadthUpRatio, upCount, limitUpCount,
    limitDownCount, sampleSize, observedAt, source } = {}) => {
    const missing = [];
    if (!day(tradeDay)) missing.push('tradeDay');
    if (!int(sampleSize)) missing.push('sampleSize');
    if (!fin(observedAt) || observedAt <= 0) missing.push('observedAt');
    if (!str(source)) missing.push('source');
    for (const [k, v] of [['upCount', upCount],
      ['limitUpCount', limitUpCount], ['limitDownCount', limitDownCount]])
      if (v != null && !(int(v) && int(sampleSize) && v <= sampleSize))
        missing.push(`${k}<=sampleSize`);
    if (int(limitUpCount) && int(upCount) && limitUpCount > upCount)
      missing.push('limitUpCount<=upCount');
    if (int(limitDownCount) && int(upCount) && int(sampleSize)
      && limitDownCount > sampleSize - upCount)
      missing.push('limitDownCount<=sampleSize-upCount');
    let ratio = fin(breadthUpRatio) ? breadthUpRatio : null;
    if (ratio !== null && (ratio < 0 || ratio > 100))
      missing.push('breadthUpRatio0-100');
    if (ratio === null && int(upCount) && int(sampleSize)
      && sampleSize > 0) ratio = upCount / sampleSize * 100;
    if (int(upCount) && fin(breadthUpRatio) && sampleSize > 0
      && Math.abs(breadthUpRatio - upCount / sampleSize * 100) > 0.51)
      missing.push('breadthUpRatio与upCount/sampleSize不一致');
    let stageOut = str(stage);
    if (sampleSize === 0) { stageOut = 'unknown'; ratio = null; }
    if (!['expansion', 'contraction', 'transition', 'unknown']
      .includes(stageOut)) missing.push('stage');
    return p2Out('FD119', missing.length ? null
      : { tradeDay: day(tradeDay), stage: stageOut,
        breadthUpRatio: ratio,
        upCount: int(upCount) ? upCount : null,
        limitUpCount: int(limitUpCount) ? limitUpCount : null,
        limitDownCount: int(limitDownCount) ? limitDownCount : null,
        sampleSize, observedAt, source: str(source) }, missing);
  },
  FD261: input => produceInvestmentAssistant(
    isObj(input) && 'investmentAssistant' in input
      ? input.investmentAssistant : input),
});

// 隔离样本包：形状与路由字段一致，但明确隔离/不计真实回包。
export function isolatedSample(id, input) {
  const fn = p2aProducers[id];
  if (!fn) return { id, state: 'unknown-id', isolated: true,
    countsAsReal: false, formallyAcceptedNew: 0 };
  const r = fn(input);
  return { id, route: r.route, state: r.state,
    payload: { [r.path]: r.value }, missing: r.missing,
    isolated: true, countsAsReal: false,
    sampleContract: 'muse-isolated-v1', formallyAcceptedNew: 0 };
}

function fieldTypeOk(type, v) {
  if (type.startsWith('enum:')) return type.slice(5).split('|').includes(v);
  switch (type) {
    case 'string': return typeof v === 'string' && v.trim().length > 0;
    case 'boolean': return typeof v === 'boolean';
    case 'integer': return int(v);
    case 'number': return fin(v);
    case 'epoch-ms': return fin(v) && v > 0;
    case 'yyyymmdd': return day(v) !== null;
    case 'code6': return code6(v) === v;
    case 'code6[]': return Array.isArray(v)
      && v.every(c => code6(c) === c)
      && new Set(v).size === v.length;
    case 'object[]': return Array.isArray(v) && v.every(isObj);
    default: return false;
  }
}

// 深消费双读：新契约对象 / 合契约 null / 旧空对象（needs-backend，
// 不消费）/ 缺失 / 非法五态分开，旧样本不因新契约被冒充已接通。
// ctx（{now,tradeDay,roster,totalStocks}，消费端传入）做日期/
// tradeDay/coverage 裁决：tradeDay 须为可信锚点（合法日历日、
// 不晚于 ctx.now 上海今日、不早于 11 天，与 p2aTradeDay 同口径，
// 本模块不反向依赖 card-candidate 故本地复刻）；字段自带交易日
// 旧于锚点记 stale、晚于记 invalid，时点未来 invalid、旧于
// 交易日 stale，roster 未覆盖记 undetermined（不冒充存在性已核）。
// 无 ctx 时只判形状/内键一致性，dated=false 如实标注不自证新鲜。
const cstDayOf = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const isoOf = yyyymmdd => `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}`
  + `-${yyyymmdd.slice(6)}`;
function trustedCtxDay(ctx) {
  const d = day(ctx?.tradeDay ?? ctx?.day);
  if (!d || !fin(ctx?.now)) return null;
  const diff = Math.round((Date.parse(cstDayOf(ctx.now) + 'T00:00:00Z')
    - Date.parse(isoOf(d) + 'T00:00:00Z')) / 86400000);
  return diff >= 0 && diff <= 11 ? isoOf(d) : null;
}
export function readP2aField(id, payload, ctx = {}) {
  const c = P2A7_CONTRACTS[id];
  const base = { id, countsAsReal: false, formallyAcceptedNew: 0,
    sampleContract: 'muse-isolated-v1' };
  if (!c) return { ...base, state: 'unknown-id' };
  if (!isObj(payload) || !(c.path in payload))
    return { ...base, state: 'missing',
      note: id === 'FD017' ? '列表回包无 result，不冒充回执' : '字段缺失' };
  const v = payload[c.path];
  if (v === null) return { ...base,
    state: c.nullable ? 'ok-null' : 'invalid',
    note: c.nullSemantics };
  if (!isObj(v)) return { ...base, state: 'invalid', note: '须为对象' };
  if (Object.keys(v).length === 0)
    return { ...base, state: 'needs-backend',
      note: '旧空对象无内键依据，不消费' };
  // 无任一无条件契约键 = 旧形状（内键无依据），记 needs-backend
  // 不判 invalid：隔离契约未经生产真值确认，旧回包不因新契约
  // 被打成非法；带部分契约键却不齐/不一致才 invalid。
  if (!c.fields.some(f => !f.requiredWhen && f.name in v))
    return { ...base, state: 'needs-backend',
      unknownKeys: Object.keys(v),
      note: '旧形状无契约内键依据，待后端真回包样本，不消费' };
  const graded = { invalid: secretKeysIn(v).map(k => `${k}敏感键`),
    stale: [], undetermined: [], missingFields: [] };
  const known = new Set(c.fields.map(f => f.name));
  const unknownKeys = Object.keys(v).filter(k => !known.has(k));
  for (const f of c.fields) {
    const required = !f.requiredWhen
      || v[f.requiredWhen.split(':')[0]] === f.requiredWhen.split(':')[1];
    if (!required) continue;
    // 仅缺键记 missingFields：旧形状不齐待样本（needs-backend），
    // 与值矛盾/类型错（invalid）分开，不把未确认契约当非法。
    if (!(f.name in v)) { graded.missingFields.push(`${f.name}缺失`);
      continue; }
    if (v[f.name] === null) {
      if (!f.nullable) graded.invalid.push(`${f.name}不可空`);
    } else if (!fieldTypeOk(f.type, v[f.name]))
      graded.invalid.push(`${f.name}类型不合契约 ${f.type}`);
  }
  if (!graded.invalid.length && !graded.missingFields.length)
    semanticProblems(id, v, ctx, graded);
  const problems = [...graded.invalid, ...graded.stale,
    ...graded.undetermined, ...graded.missingFields];
  const state = graded.invalid.length ? 'invalid'
    : graded.stale.length ? 'stale'
    : graded.undetermined.length ? 'undetermined'
    : graded.missingFields.length ? 'needs-backend' : 'contract';
  return { ...base, state,
    value: state === 'contract' ? v : null, problems, graded,
    unknownKeys, dated: Boolean(trustedCtxDay(ctx)),
    tradeDay: trustedCtxDay(ctx),
    note: unknownKeys.length ? '含契约外键，消费时忽略并登记'
      : '内键合契约' };
}

// 跨字段一致性 + 日期/tradeDay/coverage：手写样本不得绕过生产者
// 派生口径，旧日期/串股/count 谎报不得洗成 contract。
function semanticProblems(id, v, ctx, g) {
  const now = fin(ctx?.now) ? ctx.now : null;
  const anchor = trustedCtxDay(ctx); // 可信交易日 YYYY-MM-DD 或 null
  const roster = isObj(ctx?.roster) ? ctx.roster : null;
  const rosterCheck = code => {
    if (roster && code && !Object.hasOwn(roster, code))
      g.undetermined.push(`roster 未覆盖代码 ${code}，存在性未核`);
  };
  // 字段自带交易日（yyyymmdd）与可信锚点绑定
  const bindDay = (yyyymmdd, label) => {
    if (!anchor || !day(yyyymmdd)) return;
    const d = isoOf(day(yyyymmdd));
    if (d < anchor) g.stale.push(`${label}=${d} 旧于交易日 ${anchor}，记 stale`);
    else if (d > anchor)
      g.invalid.push(`${label}=${d} 晚于交易日 ${anchor}，未来日期不消费`);
  };
  // epoch 时点：未来 invalid；旧于交易日（上海零点）stale
  const bindEpoch = (t, label, { staleOld = true } = {}) => {
    if (!fin(t)) return;
    if (now !== null && t > now + 60000)
      g.invalid.push(`${label} 在未来`);
    else if (staleOld && anchor
      && t < Date.parse(anchor + 'T00:00:00+08:00'))
      g.stale.push(`${label} 旧于交易日 ${anchor}，记 stale`);
  };
  if (id === 'FD004') {
    if (v.failures < 1 || v.delayMs <= 0)
      g.invalid.push('failures>=1且delayMs>0（零失败须为 null）');
    if (v.capMs <= 0 || v.delayMs > v.capMs)
      g.invalid.push('delayMs<=capMs且capMs>0，退避计数不对账');
    if (v.coolingDown !== null && v.nextRetryAt === null)
      g.invalid.push('coolingDown 非 null 须带 nextRetryAt');
    if (now !== null && v.coolingDown !== null
      && v.nextRetryAt !== null
      && v.coolingDown !== (v.nextRetryAt > now))
      g.invalid.push('coolingDown 与 nextRetryAt/now 不一致');
  }
  if (id === 'FD005') {
    const derived = !v.isTradingDay ? 'closed'
      : day(v.tradingDay) !== day(v.calendarDay)
        ? 'cross-day-blocked' : 'open';
    if (v.guardState !== derived)
      g.invalid.push(`guardState 与派生口径不一致（应为 ${derived}）`);
    if (v.intercept !== (v.guardState !== 'open'))
      g.invalid.push('intercept与guardState不一致');
    if (v.intercept && !str(v.reason))
      g.invalid.push('intercept 须显 reason');
    if (!v.intercept && v.reason !== null)
      g.invalid.push('open 时 reason 须为 null');
    bindDay(v.calendarDay, 'dayGuard.calendarDay');
    bindEpoch(v.checkedAt, 'dayGuard.checkedAt');
    if (anchor && cstDayOf(v.checkedAt) !== isoOf(day(v.calendarDay)))
      g.invalid.push('checkedAt 上海日与 calendarDay 不一致');
  }
  if (id === 'FD017') {
    if (v.deliveredClaimed !== (v.receiptState === 'terminal-confirmed'))
      g.invalid.push('deliveredClaimed与receiptState不一致（受理≠实收）');
    if (['accepted', 'timeout', 'terminal-confirmed']
      .includes(v.receiptState) && v.attempts < 1)
      g.invalid.push('attempts>=1（已受理/超时/终端确认须有尝试）');
    if (['accepted', 'terminal-confirmed'].includes(v.receiptState)
      && v.sentAt === null)
      g.invalid.push('sentAt（已受理/终端确认须有发送时点）');
    // 单条详情可查历史：sentAt 只判未来，不判旧（不冒充当日实发
    // 由 deliveredClaimed 口径管，不以日期洗白）。
    bindEpoch(v.sentAt, 'result.sentAt', { staleOld: false });
    rosterCheck(v.code);
  }
  if (id === 'FD091' && v.mode === 'templates') {
    if (v.templateCount !== v.templates.length)
      g.invalid.push('templateCount与templates不一致');
    const seen = new Set();
    v.templates.forEach((t, i) => {
      if (!str(t.id)) g.invalid.push(`templates[${i}].id 缺失`);
      else if (seen.has(str(t.id)))
        g.invalid.push(`templates[${i}].id 重复`);
      else seen.add(str(t.id));
      if (secretKeysIn(t).length)
        g.invalid.push(`templates[${i}] 含敏感键`);
    });
  }
  if (id === 'FD091' && v.mode === 'evidence-gaps') {
    if (v.gapCount !== v.gaps.length
      || v.gapsComplete !== (v.gaps.length === 0))
      g.invalid.push('gapCount/gapsComplete与gaps不一致');
    v.gaps.forEach((row, i) => {
      if (!str(row.field)
        || !['missing', 'stale', 'invalid'].includes(row.state))
        g.invalid.push(`gaps[${i}].field/state 不合契约`);
      if (row.code != null && row.code !== v.code)
        g.invalid.push(`gaps[${i}].code 与 result.code 不一致（串股）`);
      if (row.detail != null && typeof row.detail !== 'string')
        g.invalid.push(`gaps[${i}].detail 须为字符串或 null`);
      if (secretKeysIn(row).length)
        g.invalid.push(`gaps[${i}] 含敏感键`);
    });
    rosterCheck(v.code);
  }
  if (id === 'FD118') {
    if (v.sessionOpen !== ['auction', 'morning', 'afternoon',
      'close-auction'].includes(v.phase))
      g.invalid.push('sessionOpen与phase不一致');
    if (v.nextPhaseAt !== null && v.nextPhaseAt <= v.observedAt)
      g.invalid.push('nextPhaseAt 须晚于 observedAt');
    bindDay(v.tradeDay, 'timing.tradeDay');
    bindEpoch(v.observedAt, 'timing.observedAt');
    if (anchor && cstDayOf(v.observedAt) !== isoOf(day(v.tradeDay)))
      g.stale.push('observedAt 上海日与 timing.tradeDay 不一致，记 stale');
  }
  if (id === 'FD119') {
    for (const k of ['upCount', 'limitUpCount', 'limitDownCount'])
      if (v[k] !== null && v[k] > v.sampleSize)
        g.invalid.push(`${k}>sampleSize，coverage 不对账`);
    if (v.limitUpCount !== null && v.upCount !== null
      && v.limitUpCount > v.upCount)
      g.invalid.push('limitUpCount>upCount，coverage 不对账');
    if (v.limitDownCount !== null && v.upCount !== null
      && v.limitDownCount > v.sampleSize - v.upCount)
      g.invalid.push('limitDownCount>sampleSize-upCount，coverage 不对账');
    if (v.sampleSize === 0
      && (v.stage !== 'unknown' || v.breadthUpRatio !== null))
      g.invalid.push('零样本须stage=unknown且比率null');
    if (v.breadthUpRatio !== null
      && (v.breadthUpRatio < 0 || v.breadthUpRatio > 100))
      g.invalid.push('breadthUpRatio 须在 0-100');
    if (v.breadthUpRatio !== null && v.upCount !== null
      && v.sampleSize > 0
      && Math.abs(v.breadthUpRatio - v.upCount / v.sampleSize * 100) > 0.51)
      g.invalid.push('breadthUpRatio 与 upCount/sampleSize 不一致');
    if (Number.isSafeInteger(ctx?.totalStocks) && ctx.totalStocks > 0
      && v.sampleSize > ctx.totalStocks)
      g.invalid.push('sampleSize 大于 totalStocks，coverage 不对账');
    bindDay(v.tradeDay, 'cycle.tradeDay');
    bindEpoch(v.observedAt, 'cycle.observedAt');
    if (anchor && cstDayOf(v.observedAt) !== isoOf(day(v.tradeDay)))
      g.stale.push('observedAt 上海日与 cycle.tradeDay 不一致，记 stale');
  }
  if (id === 'FD261') {
    if ((v.enabled === false) !== (v.mode === 'off'))
      g.invalid.push('enabled与mode不一致');
    if (Array.isArray(v.watchCodes))
      for (const code of v.watchCodes) rosterCheck(code);
  }
  return g;
}

export function sampleContractCoverage() {
  return {
    p1a: { total: 22, internal: P1A_INTERNAL_IDS.length,
      external: P1A_EXTERNAL_IDS.length,
      internalIds: [...P1A_INTERNAL_IDS],
      externalIds: [...P1A_EXTERNAL_IDS] },
    p2a: { total: 7, internal: P2A7_IDS.length, external: 0,
      ids: [...P2A7_IDS] },
    total: 29, internal: P1A_INTERNAL_IDS.length + P2A7_IDS.length,
    external: P1A_EXTERNAL_IDS.length,
    isolated: true, countsAsReal: false, formallyAcceptedNew: 0,
    sensitive: 'P2-A7 内键若与生产真值冲突整组移 E3 重算，确认前不转完整',
  };
}



// ---------- wave06 B4 后端类 24 条：路由回包形状供数翻译 ----------
// 范围（326 协调波 06 路）：B4 45 中非行情可供的后端类——
// 权限配置 16（FD048-053/077-084/259/260）+ 对象契约 3
// （FD006/149/150）+ 配置对象 2（FD262/263）+ 持仓 2
// （FD101/105）+ 推送 1（FD013）= 24。FD261 属 C3 内键、
// FD158 复盘窗归行情/归档路，不在本路重复计数。
// 输入是真实路由回包形状 payloadByRoute{route:payload}，逐条
// 翻译为供数值并标注来源：route-payload（回包原值）/
// derived-from-route（由回包字段复算）/ absent（无回包）。
// 缺回包/缺键记 missing 绝不造值；拒绝/模拟信封整路由 rejected
// 不采字段；类型/一致性冲突记 invalid 且敏感值只回 *** 不回显。
// supplied 只表示形状供数成立，countsAsReal/responseVerified
// 恒 false，真实登录回包核验与中央裁决前不转完整、不签收。
export const B4_BACKEND_GROUPS = Object.freeze([
  { group: 'lock-status', route: '/api/lock/status',
    ids: ['FD048', 'FD049', 'FD050', 'FD051', 'FD052', 'FD053'] },
  { group: 'lock-phone', route: '/api/lock/phone',
    ids: ['FD077', 'FD078', 'FD079'] },
  { group: 'lock-devices', route: '/api/lock/devices',
    ids: ['FD080', 'FD081', 'FD082', 'FD083', 'FD084'] },
  { group: 'config', route: '/api/config',
    ids: ['FD259', 'FD260', 'FD262', 'FD263'] },
  { group: 'holdings', route: '/api/holdings', ids: ['FD101', 'FD105'] },
  { group: 'push-log', route: '/api/push-log', ids: ['FD013'] },
  { group: 'diag-financial', route: '/api/diag', ids: ['FD006'] },
  { group: 'close-session', route: '/api/state',
    ids: ['FD149', 'FD150'] },
].map(g => Object.freeze({ ...g, ids: Object.freeze(g.ids) })));
export const B4_BACKEND_IDS = Object.freeze(
  B4_BACKEND_GROUPS.flatMap(g => g.ids));
const B4_PATHS = { FD048: 'role', FD049: 'hasPassword',
  FD050: 'hasViewPassword', FD051: 'hasBoundPhone',
  FD052: 'boundPhone', FD053: 'appVer', FD077: 'bound',
  FD078: 'masked', FD079: 'ownershipVerified', FD080: 'items[].id',
  FD081: 'items[].role', FD082: 'items[].ts',
  FD083: 'items[].idleLeftHours', FD084: 'viewIdleHours',
  FD259: 'revision', FD260: 'writable', FD262: 'cfgSet',
  FD263: 'cfgRange', FD101: 'items[]', FD105: 'summary.market',
  FD013: 'log[]', FD006: 'financial', FD149: 'closeSession',
  FD150: 'closeSession.cards' };

export function translateBackendRoutes(payloadByRoute = {}, opts = {}) {
  const P = isObj(payloadByRoute) ? payloadByRoute : {};
  const o = isObj(opts) ? opts : {};
  const now = fin(o.now) ? o.now : null;
  const rows = [];
  const push = (id, route, state, value, issues = [],
    source = 'route-payload') => rows.push({ id, route,
    path: B4_PATHS[id], state, value, issues, source,
    countsAsReal: false, formallyAcceptedNew: 0 });
  const routePayload = route => { // 返回 {p} 或 {state,issues}
    let p;
    try { p = P[route]; } catch { return { state: 'invalid',
      issues: ['回包读取异常（getter）'] }; }
    if (p == null) return { state: 'missing',
      issues: [`路由 ${route} 无回包，记 missing 不造值`] };
    if (!isObj(p)) return { state: 'invalid',
      issues: [`路由 ${route} 回包须为对象`] };
    try {
      const rej = payloadRejection(p);
      if (rej || simulatedMarker(p)) return { state: 'rejected',
        issues: [`路由 ${route} 为拒绝/模拟信封（${rej ?? 'simulated'}），字段不采`] };
    } catch { return { state: 'invalid', issues: ['回包守卫检查异常'] }; }
    return { p };
  };
  const boolField = (id, route, p, key, extra) => {
    if (!(key in p)) return push(id, route, 'missing', null,
      [`${key} 缺失`], 'absent');
    if (typeof p[key] !== 'boolean') return push(id, route, 'invalid',
      null, [`${key} 须为 boolean`]);
    const issue = extra?.(p[key]);
    return issue ? push(id, route, 'invalid', p[key], [issue])
      : push(id, route, 'supplied', p[key]);
  };
  const maskedField = (id, route, p, key) => {
    if (!(key in p)) return push(id, route, 'missing', null,
      [`${key} 缺失`], 'absent');
    const v = p[key];
    if (v === null) return push(id, route, 'supplied-null', null,
      [`${key}=null 合契约（未绑定）`]);
    if (typeof v !== 'string' || !v.includes('*')
      || /^1\d{10}$/.test(v.replace(/\s/g, '')))
      return push(id, route, 'invalid', '***',
        [`${key} 须为含 * 的脱敏字符串，未脱敏拒绝且不回显`]);
    return push(id, route, 'supplied', v);
  };

  for (const g of B4_BACKEND_GROUPS) {
    const { p, state, issues } = routePayload(g.route);
    if (!p) { for (const id of g.ids)
      push(id, g.route, state, null, issues, 'absent'); continue; }
    try {
      if (g.group === 'lock-status') {
        if (!('role' in p)) push('FD048', g.route, 'missing', null,
          ['role 缺失'], 'absent');
        else if (p.role === null) push('FD048', g.route, 'supplied-null',
          null, ['role=null 合契约（未登录/无角色）']);
        else if (['edit', 'view'].includes(p.role))
          push('FD048', g.route, 'supplied', p.role);
        else push('FD048', g.route, 'invalid', null,
          ['role 须为 edit/view/null']);
        boolField('FD049', g.route, p, 'hasPassword');
        boolField('FD050', g.route, p, 'hasViewPassword');
        boolField('FD051', g.route, p, 'hasBoundPhone', v =>
          v === true && p.boundPhone == null
            ? 'hasBoundPhone=true 但 boundPhone 为空，不一致'
            : v === false && p.boundPhone != null
              ? 'hasBoundPhone=false 但 boundPhone 有值，不一致' : null);
        maskedField('FD052', g.route, p, 'boundPhone');
        if (!('appVer' in p)) push('FD053', g.route, 'missing', null,
          ['appVer 缺失'], 'absent');
        else if (str(p.appVer)) push('FD053', g.route, 'supplied',
          p.appVer, ['appVer 不证明运行进程与源码一致']);
        else push('FD053', g.route, 'invalid', null,
          ['appVer 须为非空版本串']);
      } else if (g.group === 'lock-phone') {
        boolField('FD077', g.route, p, 'bound', v =>
          v === true && p.masked == null
            ? 'bound=true 但 masked 为空，不一致'
            : v === false && p.masked != null
              ? 'bound=false 但 masked 有值，不一致' : null);
        maskedField('FD078', g.route, p, 'masked');
        if (!('ownershipVerified' in p))
          push('FD079', g.route, 'missing', null,
            ['ownershipVerified 缺失'], 'absent');
        else if (p.ownershipVerified === false)
          push('FD079', g.route, 'supplied', false);
        else push('FD079', g.route, 'invalid', null,
          ['ownershipVerified 契约恒 false，绑定不等于所有权核验']);
      } else if (g.group === 'lock-devices') {
        const viewIdle = fin(p.viewIdleHours) && p.viewIdleHours > 0
          ? p.viewIdleHours : null;
        if (!('viewIdleHours' in p)) push('FD084', g.route, 'missing',
          null, ['viewIdleHours 缺失'], 'absent');
        else if (viewIdle !== null)
          push('FD084', g.route, 'supplied', viewIdle);
        else push('FD084', g.route, 'invalid', null,
          ['viewIdleHours 须为正数小时']);
        if (!Array.isArray(p.items)) {
          for (const id of ['FD080', 'FD081', 'FD082', 'FD083'])
            push(id, g.route, 'missing', null, ['items 缺失'], 'absent');
        } else if (p.items.length === 0) {
          for (const id of ['FD080', 'FD081', 'FD082', 'FD083'])
            push(id, g.route, 'supplied-empty', [],
              ['items=[] 为回包明示空，不冒充有设备']);
        } else {
          const r = lockDevices(p, viewIdle ?? undefined, now ?? undefined);
          const bad = r.missing;
          const pick = (id, key, label) => {
            const mine = bad.filter(m => m.includes(`.${label}`));
            const values = (r.value?.items ?? []).map(x => x[key]);
            if (mine.length) push(id, g.route, 'invalid', values, mine);
            else push(id, g.route, 'supplied', values,
              id === 'FD083' && now === null
                ? ['无 now，idleLeftHours 为路由原值未复算'] : [],
              id === 'FD083' && now !== null
                ? 'derived-from-route' : 'route-payload');
          };
          pick('FD080', 'id', 'id'); pick('FD081', 'role', 'role');
          pick('FD082', 'ts', 'ts'); pick('FD083', 'idleLeftHours',
            'idleLeftHours');
        }
      } else if (g.group === 'config') {
        const role = ['edit', 'view'].includes(o.role) ? o.role
          : isObj(P['/api/lock/status'])
            && ['edit', 'view'].includes(P['/api/lock/status'].role)
            ? P['/api/lock/status'].role : undefined;
        const r = configProjection(p, role);
        if (!('revision' in p)) push('FD259', g.route, 'missing', null,
          ['revision 缺失'], 'absent');
        else if (Number.isInteger(p.revision) && p.revision >= 0)
          push('FD259', g.route, 'supplied', p.revision);
        else push('FD259', g.route, 'invalid', null,
          ['revision 须为非负整数']);
        if (!('writable' in p) && role === undefined)
          push('FD260', g.route, 'missing', null,
            ['writable 缺失且无 role 可派生，不默认只读'], 'absent');
        else if ('writable' in p && typeof p.writable !== 'boolean')
          push('FD260', g.route, 'invalid', null,
            ['writable 须为 boolean']);
        else if (r.missing.some(m => m.includes('writable与')))
          push('FD260', g.route, 'invalid', p.writable,
            ['writable 与 role/revision 派生不一致']);
        else push('FD260', g.route, 'supplied', r.value.writable, [],
          'writable' in p ? 'route-payload' : 'derived-from-route');
        for (const [id, key] of [['FD262', 'cfgSet'], ['FD263', 'cfgRange']]) {
          if (!(key in p)) push(id, g.route, 'missing', null,
            [`${key} 缺失`], 'absent');
          else if (!isObj(p[key])) push(id, g.route, 'invalid', null,
            [`${key} 须为对象`]);
          else {
            const secrets = Object.keys(p[key])
              .filter(k => SECRET_KEY.test(k));
            const over = r.missing.filter(m => m.startsWith(`${key}.`));
            push(id, g.route, secrets.length || over.length
              ? 'invalid' : 'supplied', r.value[key],
              [...secrets.map(k => `${key}.${k} 敏感键已剥离`),
                ...over]);
          }
        }
      } else if (g.group === 'holdings') {
        if (!Array.isArray(p.items)) {
          push('FD101', g.route, 'missing', null, ['items 缺失'],
            'absent');
          push('FD105', g.route, 'missing', null,
            ['items 缺失，summary.market 无从核对不采'], 'absent');
        } else {
          const issues101 = [], norm = [];
          p.items.forEach((h, i) => {
            if (!isObj(h) || !code6(h.code)) {
              issues101.push(`items[${i}].code 非六位`); return;
            }
            const qty = h.qty ?? h.quantity ?? h.qtyShares ?? h.shares;
            if (!(Number.isSafeInteger(qty) && qty >= 0))
              issues101.push(`items[${i}].qty 须为非负整数`);
            if (!('price' in h))
              issues101.push(`items[${i}].price 子键缺失（裸行）`);
            else if (h.price !== null && !(fin(h.price) && h.price > 0))
              issues101.push(`items[${i}].price 须大于0或 null（缺价不填零）`);
            norm.push({ ...normalizeRow('holding',
              { ...h, qty }).value,
              ...(fin(h.marketValue) ? { marketValue: h.marketValue }
                : {}) });
          });
          push('FD101', g.route, issues101.length ? 'invalid'
            : p.items.length === 0 ? 'supplied-empty' : 'supplied',
            norm, issues101);
          const derived = holdingsMarket(norm);
          const summary = isObj(p.summary) ? p.summary : null;
          if (summary && 'market' in summary) {
            if (summary.market === null)
              push('FD105', g.route, 'supplied-null', null,
                ['summary.market=null 为回包明示估值未齐，不以派生值覆盖']);
            else if (!fin(summary.market) || summary.market < 0)
              push('FD105', g.route, 'invalid', null,
                ['summary.market 须为非负有限数或 null']);
            else if (derived.value
              && Math.abs(derived.value.market - summary.market)
                > Math.max(0.01, summary.market * 1e-6))
              push('FD105', g.route, 'invalid', summary.market,
                [`summary.market 与行市值复算 ${derived.value.market} 不一致`]);
            else push('FD105', g.route, 'supplied', summary.market,
              derived.value ? [] : ['行市值不齐，summary 原值未复算']);
          } else if (derived.value)
            push('FD105', g.route, 'supplied', derived.value.market,
              ['summary.market 缺失，由行市值/qty×price 复算'],
              'derived-from-route');
          else push('FD105', g.route, 'missing', null,
            [`summary.market 缺失且行市值不齐：${derived.missing.join('/')}`],
            'absent');
        }
      } else if (g.group === 'push-log') {
        if (!Array.isArray(p.log))
          push('FD013', g.route, 'missing', null, ['log 缺失'], 'absent');
        else {
          const issues = [], norm = [];
          p.log.forEach((r0, i) => {
            if (!isObj(r0)) { issues.push(`log[${i}] 非对象`); return; }
            const tsRaw = r0.ts ?? r0.time ?? r0.sentAt;
            const ts = fin(tsRaw) ? tsRaw
              : typeof tsRaw === 'string' ? Date.parse(tsRaw) : NaN;
            const status = r0.status ?? r0.result;
            if (!Number.isFinite(ts) || status == null)
              issues.push(`log[${i}] 缺 ts/status 子键（裸行）`);
            else if (now !== null && ts > now + 60000)
              issues.push(`log[${i}].ts 在未来`);
            if (r0.code != null && !code6(r0.code))
              issues.push(`log[${i}].code 非六位`);
            norm.push(normalizeRow('delivery', { ...r0,
              status: str(status), sentAt: Number.isFinite(ts) ? ts : null,
              code: r0.code ?? null }).value);
          });
          if (fin(p.shown) && p.shown !== p.log.length)
            issues.push('shown 与 log 行数不一致');
          if (fin(p.count) && p.count < p.log.length)
            issues.push('count 小于 log 行数');
          if (fin(p.sentToday) && fin(p.count) && p.sentToday > p.count)
            issues.push('sentToday 大于 count');
          push('FD013', g.route, issues.length ? 'invalid'
            : p.log.length === 0 ? 'supplied-empty' : 'supplied',
            norm, [...issues, '受理≠实收，实发待终端确认']);
        }
      } else if (g.group === 'diag-financial') {
        if (!('financial' in p)) push('FD006', g.route, 'missing', null,
          ['financial 缺失'], 'absent');
        else if (p.financial === null)
          push('FD006', g.route, 'supplied-null', null,
            ['financial=null 合契约']);
        else if (!isObj(p.financial))
          push('FD006', g.route, 'invalid', null,
            ['financial 须为对象或 null']);
        else {
          const secrets = Object.keys(p.financial)
            .filter(k => SECRET_KEY.test(k));
          const value = Object.fromEntries(Object.entries(p.financial)
            .filter(([k]) => !SECRET_KEY.test(k)));
          push('FD006', g.route, secrets.length ? 'invalid'
            : p.financial.error != null ? 'partial' : 'supplied', value,
            [...secrets.map(k => `financial.${k} 敏感键已剥离`),
              ...(p.financial.error != null
                ? ['financial 带 error：部分可用，不得报完整'] : [])]);
        }
      } else if (g.group === 'close-session') {
        if (!('closeSession' in p)) {
          push('FD149', g.route, 'missing', null,
            ['closeSession 缺失'], 'absent');
          push('FD150', g.route, 'missing', null,
            ['closeSession 缺失，cards 无从供数'], 'absent');
        } else if (p.closeSession === null) {
          push('FD149', g.route, 'supplied-null', null,
            ['closeSession=null 合契约']);
          push('FD150', g.route, 'missing', null,
            ['closeSession=null 时 cards 无值，不造空对象'], 'absent');
        } else if (!isObj(p.closeSession)) {
          push('FD149', g.route, 'invalid', null,
            ['closeSession 须为对象或 null']);
          push('FD150', g.route, 'missing', null,
            ['closeSession 非对象，cards 无从供数'], 'absent');
        } else {
          const cs = p.closeSession;
          const td = typeof cs.tradeDate === 'string'
            && /^\d{4}-\d{2}-\d{2}$/.test(cs.tradeDate)
            && day(cs.tradeDate) ? cs.tradeDate : null;
          if (!('tradeDate' in cs))
            push('FD149', g.route, 'missing', null,
              ['closeSession 无 tradeDate 子键，待后端样本不供数'],
              'absent');
          else if (!td) push('FD149', g.route, 'invalid', null,
            ['closeSession.tradeDate 须为合法 YYYY-MM-DD']);
          else push('FD149', g.route, 'supplied',
            Object.fromEntries(Object.entries(cs)
              .filter(([k]) => !SECRET_KEY.test(k) && k !== 'cards')));
          if (!('cards' in cs))
            push('FD150', g.route, 'missing', null,
              ['closeSession.cards 缺失'], 'absent');
          else if (!isObj(cs.cards))
            push('FD150', g.route, 'invalid', null,
              ['closeSession.cards 须为对象']);
          else {
            const bad = Object.entries(cs.cards)
              .filter(([, c]) => !isObj(c)).map(([k]) => k);
            push('FD150', g.route, bad.length ? 'invalid'
              : Object.keys(cs.cards).length === 0
                ? 'supplied-empty' : 'supplied',
              Object.fromEntries(Object.entries(cs.cards).map(([k, c]) =>
                [k, isObj(c) ? Object.fromEntries(Object.entries(c)
                  .filter(([x]) => !SECRET_KEY.test(x))) : c])),
              bad.length ? [`cards 值须为对象，异常键: ${bad.join(',')}`]
                : []);
          }
        }
      }
    } catch {
      for (const id of g.ids) if (!rows.some(r => r.id === id))
        push(id, g.route, 'invalid', null, ['回包翻译异常（getter 等）']);
    }
  }
  const byState = {};
  for (const r of rows) byState[r.state] = (byState[r.state] ?? 0) + 1;
  const suppliedStates = ['supplied', 'supplied-null', 'supplied-empty'];
  return { total: B4_BACKEND_IDS.length, rows, byState,
    suppliedIds: rows.filter(r => suppliedStates.includes(r.state))
      .map(r => r.id),
    partialIds: rows.filter(r => r.state === 'partial').map(r => r.id),
    missingIds: rows.filter(r => r.state === 'missing').map(r => r.id),
    invalidIds: rows.filter(r => r.state === 'invalid').map(r => r.id),
    rejectedIds: rows.filter(r => r.state === 'rejected').map(r => r.id),
    provenance: o.provenance ?? null,
    countsAsReal: false, responseVerified: false, success: false,
    formallyAcceptedNew: 0,
    note: '形状供数成立≠真实回包已验/转完整；缺回包不造，待登录回包+中央裁决' };
}

// ---------- 74 条登记：自主程度与仍缺 ----------
const derived = (fn, still) => ({ autonomy: 'derived', producer: fn, stillNeeds: still });
const shape = (fn, still) => ({ autonomy: 'shape-normalizer', producer: fn, stillNeeds: still });
const project = (fn, still) => ({ autonomy: 'safe-projection', producer: fn, stillNeeds: still });
const isolated = (fn, still) => ({ autonomy: 'isolated-contract', producer: fn, stillNeeds: still });
const extGuard = (fn, still) => ({ autonomy: 'external-guard', producer: fn, stillNeeds: still });
const P2A_STILL = '隔离内键契约已定+生产者/双读就绪；待生产真值确认与真回包样本，冲突整组移E3';
const CAND = ['FD140', 'FD116', 'FD173', 'FD178', 'FD196', 'FD225', 'FD243'];
const QUOTE = ['FD182', 'FD200', 'FD229'];
export const PRODUCER_REGISTRY = Object.freeze({
  ...Object.fromEntries(CAND.map(id => [id,
    shape('normalizeRow:candidate', '后端供候选原始行+真回包样本')])),
  ...Object.fromEntries(QUOTE.map(id => [id,
    shape('normalizeRow:observation', '后端供报价原始值；wire08 消费已另有模块')])),
  FD138: shape('normalizeRow:observation', '后端供指数原始行'),
  FD141: shape('normalizeRow:signal', '后端供信号原始行'),
  FD101: shape('normalizeRow:holding', '后端供持仓原始行'),
  FD013: shape('normalizeRow:delivery', '后端供投递原始行'),
  FD092: shape('normalizeRow:template', '后端供模板原始行'),
  FD006: shape('normalizeObject:financial', '后端定 financial 子键真值'),
  FD005: isolated('p2aProducers.FD005', P2A_STILL),
  FD149: shape('normalizeObject:closeSession', '后端供收盘会话原始状态'),
  FD150: shape('normalizeObject:closeSession.cards', '后端供卡片原始状态'),
  FD118: isolated('p2aProducers.FD118', P2A_STILL),
  FD119: isolated('p2aProducers.FD119', P2A_STILL),
  FD091: isolated('p2aProducers.FD091', P2A_STILL),
  FD096: shape('normalizeObject:capital-policy', '后端供政策结果子键'),
  FD017: isolated('p2aProducers.FD017', P2A_STILL),
  FD004: isolated('p2aProducers.FD004', P2A_STILL),
  FD105: derived('holdingsMarket', '后端供持仓行市值或 qty*price'),
  FD024: derived('klineVolumeAmount', '后端供量额原始值与单位'),
  FD025: derived('klineVolumeAmount', '后端供量额原始值与单位'),
  FD157: derived('windowReturns', '后端供基准价'),
  FD158: derived('windowReturns', '后端供窗口价'),
  FD160: shape('normalizeRow:candidate.name', '后端供名称真值（名册核对）'),
  FD161: derived('priceCondition', '后端供条件或明确省略'),
  FD126: derived('focusList', '后端供 focus 原始清单或 null'),
  FD048: project('lockStatus', '后端供 role 真值'),
  FD049: project('lockStatus', '后端供 hasPassword 标志'),
  FD050: project('lockStatus', '后端供 hasViewPassword 标志'),
  FD051: project('lockStatus', '后端供 hasBoundPhone 标志'),
  FD052: project('lockStatus+maskPhone', '后端供掩码或内部明文（不出包）'),
  FD053: project('lockStatus', '后端供 appVer'),
  FD077: project('lockPhone', '后端供 bound 标志'),
  FD078: project('lockPhone+maskPhone', '后端供掩码或内部明文（不出包）'),
  FD079: derived('lockPhone.ownershipVerified=false', '无；恒 false 不冒充已验证'),
  FD080: project('lockDevices', '后端供不透明设备 id'),
  FD081: project('lockDevices', '后端供设备 role'),
  FD082: project('lockDevices', '后端供设备 ts'),
  FD083: derived('idleLeftHours', '后端供 ts/viewIdleHours/now'),
  FD084: project('lockDevices', '后端供 viewIdleHours 配置真值'),
  FD259: project('configProjection', '后端供 revision 真值'),
  FD260: derived('configProjection.writable', '后端供 role+revision'),
  FD261: isolated('p2aProducers.FD261', P2A_STILL),
  FD262: shape('configProjection.cfgSet', '后端供设置原始值'),
  FD263: shape('configProjection.cfgRange', '后端供范围原始值'),
  ...Object.fromEntries(P1A_INTERNAL_IDS.map(id => [id,
    derived(`p1aProducers.${id}`,
      '隔离账本/样本输入真值+路由指派+真回包样本')])),
  ...Object.fromEntries(P1A_EXTERNAL_IDS.map(id => [id,
    extGuard(`p1aProducers.${id}`,
      '外部事实/治理裁决/真机不可自产，仅守卫判定不冒充')])),
});

export function producerCoverage() {
  const ids = backendContractList().contracts.flatMap(c => c.ids);
  const registered = ids.filter(id => PRODUCER_REGISTRY[id]);
  const byAutonomy = {};
  for (const id of registered)
    byAutonomy[PRODUCER_REGISTRY[id].autonomy] =
      (byAutonomy[PRODUCER_REGISTRY[id].autonomy] ?? 0) + 1;
  return { total: ids.length, registered: registered.length,
    unregistered: ids.filter(id => !PRODUCER_REGISTRY[id]),
    extra: Object.keys(PRODUCER_REGISTRY).filter(id => !ids.includes(id)),
    byAutonomy, formallyAcceptedNew: 0,
    note: '生产者就绪≠后端接通/签收；shape/projection 仍需后端原始真值' };
}

// 判定真源自检：拒绝信封不报正常（架构门禁）
export const envelopeRejection = (payload) => payloadRejection(payload);
