// 回包信封 schema 单一真源（架构收敛第二/三轮）。
// 根因：各模块各自猜回包形态——标量/数组/矛盾信封（ok:true+error）/
// 类型错位（items 是对象、total 与行数矛盾、时间垃圾）都被当正常数据。
// 统一入口校验：形态不对 = invalid，业务拒绝 = rejected，缺失 = missing，
// 三者都不报正常。业务字段本身不在此校验（归 semantics 逐项语义）。
import { payloadRejection, simulatedMarker, isStrictDateString, isTruthyFlag, isExplicitFalseFlag,
  normalizeEnvelopeKey } from './muse-wiring-state.mjs';

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const normKey = normalizeEnvelopeKey;

const ENVELOPE_TYPES = {
  ok: ['boolean', 'number', 'string'],
  success: ['boolean', 'number', 'string'],
  allowed: ['boolean', 'number', 'string'],
  locked: ['boolean', 'number', 'string'],
  stale: ['boolean', 'number', 'string'],
  expired: ['boolean', 'number', 'string'],
  simulated: ['boolean'],
  dryrun: ['boolean', 'number', 'string'],
  noop: ['boolean', 'number', 'string'],
  applied: ['boolean', 'number', 'string'],
  changed: ['boolean', 'number', 'string'],
  status: ['string', 'number'],
  state: ['string'],
  code: ['string', 'number'],
  httpstatus: ['number', 'string'],
  statuscode: ['number', 'string'],
  errno: ['number', 'string'],
  total: ['number'],
  count: ['number'],
  revision: ['number'],
};
const COLLECTION_KEYS = ['items', 'rows', 'list', 'results', 'holdings', 'positions',
  'devices', 'pending', 'alerts', 'watchlist', 'members', 'bars'];
const DATE_KEYS = ['at', 'timestamp', 'generatedat', 'tradedate', 'date', 'asof', 'updatedat', 'createdat'];
const WRAPPER_KEYS = ['data', 'result', 'meta'];

function wrapperNodes(payload, depth = 0, out = []) {
  if (!isPlain(payload) || depth > 4) return out;
  out.push(payload);
  for (const k of Object.keys(payload)) {
    if (WRAPPER_KEYS.includes(normKey(k)) && isPlain(payload[k]))
      wrapperNodes(payload[k], depth + 1, out);
  }
  return out;
}
// 任意嵌套统一扫描（第四轮）：信封/模拟/身份判定不再限定包装键名，
// detail/info/meta2 等任意嵌套层同口径；深度由 validateEnvelope 先行 fail-closed。
function allNodes(payload, depth = 0, out = [], seen = new WeakSet()) {
  if (!payload || typeof payload !== 'object' || depth > 12 || seen.has(payload)) return out;
  seen.add(payload);
  if (isPlain(payload)) out.push(payload);
  for (const v of Object.values(payload))
    if (v && typeof v === 'object') allNodes(v, depth + 1, out, seen);
  seen.delete(payload);
  return out;
}
const nodeView = (node) => {
  const view = Object.create(null);
  for (const k of Object.keys(node)) {
    const nk = normKey(k);
    if (nk && !(nk in view)) view[nk] = node[k];
  }
  return view;
};
const PENDING_STATUS = new Set(['pending', 'queued', 'queue', 'waiting', 'wait',
  'processing', 'in-progress', 'inprogress', 'accepted-pending', 'accepted',
  'submitted', 'draft', '处理中', '等待中', '排队中', '待处理',
  '已受理', '受理中', '待确认', '进行中']);
const TERMINAL_OK_STATUS = new Set(['done', 'completed', 'complete', 'success',
  'succeeded', 'ok', 'applied', 'finished', '成功', '已完成', '完成', '已生效']);
const normStatus = (v) => String(v).trim().toLowerCase()
  .replace(/[_\s]+/g, '-').replace(/[!。.:：]+$/, '');

export function validateEnvelope(payload, { kind = 'any' } = {}) {
  if (payload == null) return { ok: false, state: 'missing', reason: '回包缺失' };
  if (!isPlain(payload)) return { ok: false, state: 'invalid', reason: '回包信封必须是普通对象' };
  let keys;
  try { keys = Object.keys(payload); } catch { return { ok: false, state: 'invalid', reason: '回包不可读' }; }
  for (const k of keys) {
    let v; try { v = payload[k]; } catch { return { ok: false, state: 'invalid', reason: `字段 ${k} 读取异常` }; }
    const nk = normKey(k);
    const types = Object.prototype.hasOwnProperty.call(ENVELOPE_TYPES, nk) ? ENVELOPE_TYPES[nk] : null;
    if (types && v != null && !types.includes(typeof v))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 类型应为 ${types.join('/')}` };
    if (['total', 'count', 'revision'].includes(nk) && v != null &&
        (!Number.isSafeInteger(v) || v < 0))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 必须是非负整数` };
    if (COLLECTION_KEYS.includes(nk) && v != null && !Array.isArray(v))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 必须是数组` };
    if (DATE_KEYS.includes(nk) && v != null &&
        (typeof v !== 'string' || (v !== '' && !isStrictDateString(v))))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 不是严格日期` };
    if (nk === 'error' && v != null && typeof v !== 'string' && !isPlain(v) && v !== false && v !== 0)
      return { ok: false, state: 'invalid', reason: '信封字段 error 类型非法' };
  }
  const seenNorm = new Map();
  for (const k of keys) {
    const nk = normKey(k);
    if (!nk) continue;
    if (seenNorm.has(nk) && JSON.stringify(seenNorm.get(nk)) !== JSON.stringify(payload[k]))
      return { ok: false, state: 'invalid', reason: `信封归一化重复键 ${nk} 值矛盾` };
    seenNorm.set(nk, payload[k]);
  }
  const deep = (v, d, seen) => {
    if (!v || typeof v !== 'object') return false;
    if (d > 12) return true;
    if (seen.has(v)) return false;
    seen.add(v);
    const r = Object.values(v).some((x) => deep(x, d + 1, seen));
    seen.delete(v);
    return r;
  };
  if (deep(payload, 0, new WeakSet()))
    return { ok: false, state: 'invalid', reason: '回包嵌套过深，拒绝不可见' };
  const view = nodeView(payload);
  for (const dk of ['total', 'count']) {
    if (view[dk] == null) continue;
    for (const ak of COLLECTION_KEYS) {
      if (Array.isArray(view[ak]) && view[dk] < view[ak].length)
        return { ok: false, state: 'invalid', reason: `信封 ${dk} 小于 ${ak} 行数` };
    }
  }
  for (const node of allNodes(payload)) {
    for (const k of Object.keys(node)) {
      const nk = normKey(k); const v = node[k];
      if (COLLECTION_KEYS.includes(nk) && v != null && !Array.isArray(v))
        return { ok: false, state: 'invalid', reason: `信封字段 ${k} 必须是数组` };
      if (DATE_KEYS.includes(nk) && v != null &&
          (typeof v !== 'string' || (v !== '' && !isStrictDateString(v))))
        return { ok: false, state: 'invalid', reason: `信封字段 ${k} 不是严格日期` };
      if (['total','count'].includes(nk) && v != null &&
          (!Number.isSafeInteger(v) || v < 0))
        return { ok: false, state: 'invalid', reason: `信封字段 ${k} 必须是非负整数` };
    }
  }
  if (simulatedMarker(payload))
    return { ok: false, state: 'invalid', reason: '模拟/干跑数据不作真实回包' };
  const rejection = payloadRejection(payload);
  if (rejection) return { ok: false, state: 'rejected', reason: `业务拒绝：${rejection}`, rejection };
  if (kind === 'ack') {
    let positive = false;
    for (const node of allNodes(payload)) {
      const v = nodeView(node);
      if (isTruthyFlag(v.simulated) || isTruthyFlag(v.dryrun) || isTruthyFlag(v.noop) ||
          isExplicitFalseFlag(v.applied) || isExplicitFalseFlag(v.changed))
        return { ok: false, state: 'invalid', reason: '写确认是模拟/未生效，不报成功' };
      for (const sk of ['status', 'state']) {
        if (v[sk] == null || v[sk] === '') continue;
        if (typeof v[sk] === 'number') {
          if (!(v[sk] >= 200 && v[sk] <= 299))
            return { ok: false, state: 'invalid', reason: '写确认状态码非成功终态，不报成功' };
          positive = true; continue;
        }
        const st = normStatus(v[sk]);
        if (PENDING_STATUS.has(st) || PENDING_STATUS.has(st.replace(/-/g, '')))
          return { ok: false, state: 'invalid', reason: '写确认仍在处理中，不报成功' };
        if (!TERMINAL_OK_STATUS.has(st))
          return { ok: false, state: 'invalid', reason: `写确认状态 ${v[sk]} 非成功终态，不报成功` };
        positive = true;
      }
      if (v.ok === true || v.success === true || v.allowed === true ||
          v.ok === 1 || v.success === 1 ||
          (Number.isSafeInteger(v.revision) && v.revision > 0) ||
          (typeof v.id === 'string' && v.id.length > 0))
        positive = true;
    }
    if (!positive) return { ok: false, state: 'invalid', reason: '写确认无正向证据，不报成功' };
  }
  return { ok: true, state: 'ok' };
}

const ENV_KEYS = new Set(['ok', 'success', 'allowed', 'locked', 'islocked', 'stale', 'isstale',
  'expired', 'isexpired', 'error', 'status', 'state', 'result', 'code', 'httpstatus', 'statuscode',
  'errno', 'errcode', 'errorcode', 'ret', 'denied', 'isdenied', 'failed', 'isfail', 'isfailed',
  'hasfailed', 'failedflag', 'failure', 'iserror', 'haserror', 'errorflag', 'unauthorized',
  'isunauthorized', 'forbidden', 'isforbidden', 'blocked', 'isblocked', 'permissiondenied',
  'accessdenied', 'rejected', 'isrejected', 'simulated', 'dryrun']);
const IDENTITY_KEYS = new Set(['id', 'bindingid', 'taskid', 'itemid', 'binding']);
export function semanticsEntryGate(id, payload) {
  if (payload == null) return { ok: true, empty: true };
  if (Array.isArray(payload)) {
    if (!payload.length) return { ok: true, empty: true };
    if (payloadRejection(payload))
      return { ok: false, state: 'rejected', reason: '数组载荷含信封拒绝，不进 handler' };
    for (const el of payload) {
      if (!isPlain(el)) continue;
      for (const k of Object.keys(el)) {
        if (IDENTITY_KEYS.has(normKey(k)) && el[k] != null &&
            (typeof el[k] !== 'string' || el[k] !== String(id)))
          return { ok: false, state: 'rejected', reason: `数组载荷身份 ${k}=${el[k]} 与任务 ${id} 不一致，串项拒绝` };
      }
    }
    return { ok: true, empty: false };
  }
  if (!isPlain(payload)) return { ok: false, state: 'invalid', reason: '载荷必须是普通对象' };
  if (Object.keys(payload).length === 0) return { ok: true, empty: true };
  // 任意嵌套对象层扫描（detail/info 等），但业务数组行是数据不是信封，不深扫行内字段
  const scanNodes = [];
  const collect = (v, d = 0, seen = new WeakSet()) => {
    if (!isPlain(v) || d > 12 || seen.has(v)) return;
    seen.add(v); scanNodes.push(v);
    for (const val of Object.values(v)) if (isPlain(val)) collect(val, d + 1, seen);
    seen.delete(v);
  };
  collect(payload);
  for (const node of scanNodes) {
    for (const k of Object.keys(node)) {
      if (IDENTITY_KEYS.has(normKey(k)) && node[k] != null &&
          (typeof node[k] !== 'string' || node[k] !== String(id)))
        return { ok: false, state: 'rejected', reason: `载荷身份 ${k}=${node[k]} 与任务 ${id} 不一致，串项拒绝` };
    }
    const layer = {};
    for (const k of Object.keys(node)) if (!Array.isArray(node[k])) layer[k] = node[k];
    const rej = payloadRejection(layer);
    if (rej) return { ok: false, state: 'rejected', reason: `业务拒绝：${rej}` };
  }
  if (simulatedMarker(payload))
    return { ok: false, state: 'rejected', reason: '模拟载荷不判真实通过' };
  const shallow = {};
  for (const k of Object.keys(payload)) {
    const nk = normKey(k);
    if (ENV_KEYS.has(nk) || /(error|fail|denied|blocked|unauthor|forbidden|locked|stale|expired)/.test(nk))
      shallow[k] = payload[k];
  }
  for (const wk of Object.keys(payload)) {
    if (!WRAPPER_KEYS.includes(normKey(wk))) continue;
    const w = payload[wk];
    if (isPlain(w) && Object.keys(w).some((k) => ENV_KEYS.has(normKey(k)) ||
        /(error|fail|denied|blocked|unauthor|forbidden|locked|stale|expired)/.test(normKey(k))))
      shallow[wk] = w;
  }
  const env = validateEnvelope(shallow);
  if (!env.ok) return env;
  // 深层包装（data.meta 等）逐层同口径，不靠顶层 shallow 漏检
  for (const node of scanNodes) {
    const layer = {};
    for (const k of Object.keys(node)) {
      const nk = normKey(k);
      if (ENV_KEYS.has(nk) || /(error|fail|denied|blocked|unauthor|forbidden|locked|stale|expired)/.test(nk))
        layer[k] = node[k];
    }
    const layerEnv = validateEnvelope(layer);
    if (!layerEnv.ok) return layerEnv;
    const lv = nodeView(node);
    if (isTruthyFlag(lv.simulated) || isTruthyFlag(lv.dryrun))
      return { ok: false, state: 'rejected', reason: '模拟载荷不判真实通过' };
  }
  const view = nodeView(payload);
  if (isTruthyFlag(view.simulated) || isTruthyFlag(view.dryrun))
    return { ok: false, state: 'rejected', reason: '模拟载荷不判真实通过' };
  return { ok: true, empty: false };
}

// 写后置条件：权威集合口径（顶层集合键/data·result 包装内集合/顶层实体），
// ops/history/audit 历史节点不冒充权威集合。
function authoritative(back) {
  const collections = [];
  const entities = [];
  const collectFrom = (node, depth) => {
    if (Array.isArray(node)) { collections.push(node); return; }
    if (!isPlain(node) || depth > 2) return;
    let found = false;
    for (const k of Object.keys(node)) {
      if (COLLECTION_KEYS.includes(normKey(k)) && Array.isArray(node[k])) {
        collections.push(node[k]); found = true;
      }
    }
    for (const k of Object.keys(node)) {
      if (['data', 'result'].includes(normKey(k))) collectFrom(node[k], depth + 1);
    }
    if (!found && collections.length === 0) entities.push(node);
    for (const k of Object.keys(node)) {
      if (['paper', 'account', 'entity', 'item'].includes(normKey(k)) && isPlain(node[k]))
        entities.push(node[k]);
    }
  };
  collectFrom(back, 0);
  const rows = collections.length
    ? collections.flatMap((c) => c.filter((x) => isPlain(x)))
    : entities;
  return { collections, entities, rows, hasCollection: collections.length > 0 };
}
const numEq = (a, b) => a != null && b != null && Number.isFinite(Number(a)) && Number(a) === Number(b);
const strEq = (a, b) => a != null && b != null && String(a) === String(b);

export function writePostcondition(route, body = {}, back, opts = {}) {
  const fail = (reason) => ({ ok: false, reason });
  const pass = (checked, sufficient = true) => ({ ok: true, checked, sufficient });
  if (!isPlain(back) && !Array.isArray(back)) return fail('回读缺失，后置条件无从核对');
  const env = validateEnvelope(Array.isArray(back) ? { items: back } : back);
  if (!env.ok) return fail(`回读信封不通过：${env.reason}`);
  const auth = authoritative(back);
  // echo 回读（实体字段全是写入字段+信封键、无任何服务端新增字段）不证明生效
  if (!auth.hasCollection && body && typeof body === 'object') {
    const bodyKeys = new Set(Object.keys(body));
    const envKeys = new Set(['ok', 'success', 'error']); // state/status 是服务端实体字段，不算 echo
    auth.rows = auth.rows.filter((n) => {
      const ks = Object.keys(n);
      const echo = ks.length > 0 && ks.every((k) => bodyKeys.has(k) || envKeys.has(k)) &&
        ks.some((k) => bodyKeys.has(k) && JSON.stringify(n[k]) === JSON.stringify(body[k]));
      return !echo;
    });
  }
  const absenceOk = (checked) => auth.hasCollection ? pass(checked)
    : fail('回读无权威集合，目标缺席不能证明已删除');
  switch (route) {
    case '/api/holdings': {
      const codeEq = (n) => strEq(n.code ?? n.symbol, body.code);
      const idEq = (n) => strEq(n.id ?? n.holdingId, body.id);
      if (body.action === 'remove') {
        if (body.code == null && body.id == null) return fail('remove 缺 code/id，无从核对');
        const remaining = auth.rows.filter((n) =>
          (body.id != null ? idEq(n) : codeEq(n)) &&
          (body.accountId == null || n.accountId == null || strEq(n.accountId, body.accountId)));
        return remaining.length === 0 ? absenceOk('持仓已移除')
          : fail('权威集合仍含该持仓，删除未生效');
      }
      const ackId = isPlain(opts.ack) ? (opts.ack.id ?? opts.ack.holdingId ??
        opts.ack.data?.id ?? opts.ack.result?.id) : null;
      if (ackId != null && !auth.rows.some((n) => strEq(n.id ?? n.holdingId, ackId)))
        return fail('回读权威集合无 ack 绑定 id，旧行不冒充本次写入');
      let rows = auth.rows.filter((n) => codeEq(n) && String(n.action ?? '') !== 'removed');
      if (ackId != null) rows = rows.filter((n) => strEq(n.id ?? n.holdingId, ackId));
      if (body.id != null) rows = rows.filter(idEq);
      if (body.accountId != null) rows = rows.filter((n) => strEq(n.accountId, body.accountId));
      if (!rows.length)
        return fail(body.accountId != null
          ? '权威集合无本账户该持仓，串户/无绑定不算生效' : '权威集合无该持仓，写入未生效');
      const qty = body.qty ?? body.quantity ?? body.shares;
      const price = body.price ?? body.cost;
      for (const n of rows) {
        if (qty != null && !numEq(n.qty ?? n.quantity ?? n.shares, qty))
          return fail('回读持仓数量与写入不一致或矛盾');
        if (price != null && !numEq(n.price ?? n.cost, price))
          return fail('回读持仓价格/成本与写入不一致或缺失');
        if (body.name != null && !strEq(n.name, body.name))
          return fail('回读持仓名称与写入不一致或缺失');
        if (body.date != null && !strEq(n.date, body.date))
          return fail('回读持仓日期与写入不一致或缺失');
      }
      const checkedAny = ackId != null || body.id != null || body.accountId != null;
      if (!checkedAny)
        return { ok: false, reason: '持仓回读无 ack/账户绑定，旧行不证明本次写入', bindingRequired: true };
      return pass('持仓存在且字段一致', checkedAny);
    }
    case '/api/fast-stock-moves/watch': {
      const rows = auth.rows.filter((n) => strEq(n.code ?? n.symbol, body.code) &&
        typeof n.enabled === 'boolean');
      if (!rows.length || rows.some((n) => n.enabled !== (body.enabled === true)))
        return fail('权威集合关注开关与写入不一致或矛盾');
      return pass('关注开关一致');
    }
    case '/api/paper': {
      const want = { start: ['running', 'started', 'on'], stop: ['stopped', 'off'],
        pause: ['paused'], resume: ['running', 'resumed'] }[body.action];
      let nodes = auth.rows.filter((n) => n.state != null || n.status != null || n.accountId != null);
      if (body.accountId != null) {
        nodes = nodes.filter((n) => strEq(n.accountId, body.accountId));
        if (!nodes.length) return fail('权威回读无本账户模拟盘状态，串账不算生效');
      }
      if (!nodes.length) return fail('权威回读无模拟盘状态');
      if (!want) {
        const known = ['running', 'started', 'on', 'stopped', 'off', 'paused', 'resumed'];
        if (!nodes.some((n) => known.includes(String(n.state ?? n.status ?? '').toLowerCase())))
          return fail('toggle 回读无已知模拟盘状态');
        return pass('paper toggle 实体与状态存在（严格回读核对）', false);
      }
      const states = nodes.map((n) => String(n.state ?? n.status ?? '').toLowerCase()).filter(Boolean);
      if (!states.length || states.some((s) => !want.includes(s)))
        return fail(`权威回读模拟盘状态不在期望 ${want.join('/')} 内或矛盾`);
      return pass('模拟盘状态一致');
    }
    case '/api/opportunity-radar/receiver': {
      const prefs = body.prefs ?? body.preferences;
      let checked = false;
      if (prefs != null) {
        const match = auth.rows.some((n) => {
          const rp = n.prefs ?? n.preferences;
          return isPlain(rp) && Object.entries(prefs).every(([k, v]) =>
            JSON.stringify(rp[k]) === JSON.stringify(v));
        });
        if (!match) return fail('权威回读接收偏好与写入不一致或缺失');
        checked = true;
      }
      if (body.revision != null) {
        const revs = auth.rows.filter((n) => Number.isSafeInteger(n.revision)).map((n) => n.revision);
        if (!revs.some((r) => r > body.revision)) return fail('回读 revision 未推进，偏好未生效');
        checked = true;
      }
      if (!checked && !auth.rows.some((n) => n.prefs != null || n.preferences != null ||
          n.enabled != null || n.revision != null))
        return fail('权威回读无接收偏好实体');
      return pass(checked ? '接收偏好已核对' : '接收偏好以严格回读核对', checked);
    }
    case '/api/risk-workbench/alerts': {
      if (['ack', 'acknowledge', 'dismiss', 'resolve'].includes(body.action)) {
        if (body.id == null || body.id === '') return fail('提醒 ack 缺 id，无从核对');
        const rows = auth.rows.filter((n) => strEq(n.id ?? n.alertId, body.id));
        const done = ['acked', 'acknowledged', 'dismissed', 'resolved', 'closed'];
        if (rows.length)
          return rows.every((n) => done.includes(String(n.state ?? n.status ?? '').toLowerCase()))
            ? pass('提醒状态已处理') : fail('权威回读提醒状态未转为已处理');
        return absenceOk('提醒已移除');
      }
      if (body.action === 'update' && (body.id == null || body.id === ''))
        return fail('提醒 update 缺 id，无从核对');
      const ackId = isPlain(opts.ack) ? (opts.ack.id ?? opts.ack.alertId ??
        opts.ack.data?.id ?? opts.ack.result?.id) : null;
      if (body.action === 'create' && ackId == null && body.id == null)
        return { ok: false, reason: '提醒创建回读无 ack id 绑定，旧提醒不证明本次创建', bindingRequired: true };
      if (ackId != null && !auth.rows.some((n) => strEq(n.id ?? n.alertId, ackId)))
        return fail('回读权威集合无 ack 绑定 id，旧提醒不冒充本次创建');
      const rows = auth.rows.filter((n) =>
        (ackId != null ? strEq(n.id ?? n.alertId, ackId)
          : body.id != null ? strEq(n.id ?? n.alertId, body.id)
          : strEq(n.code ?? n.symbol, body.code)) &&
        (body.level == null || strEq(n.level, body.level)) &&
        (body.note == null || strEq(n.note, body.note)));
      if (!auth.hasCollection || !rows.length)
        return fail('权威集合无该提醒，创建/更新未生效');
      return pass('提醒存在且字段一致');
    }
    case '/api/lock/revoke': {
      if (body.id == null || body.id === '') return fail('撤销缺 id，无从核对');
      const rows = auth.rows.filter((n) => strEq(n.id ?? n.deviceId, body.id));
      return rows.length === 0 ? absenceOk('设备已撤销') : fail('权威集合仍含该设备，撤销未生效');
    }
    case '/api/lock/devices': {
      if (!auth.hasCollection) return fail('回读无权威设备集合，清理无从核对');
      const bad = auth.rows.some((n) => n.id == null && n.deviceId == null);
      return bad ? fail('设备集合含非设备行（疑似 echo），不报成功')
        : pass('设备集合为权威集合（严格回读核对）', false);
    }
    case '/api/lock/pending-approve': {
      if (body.req == null || body.req === '') return fail('待审批缺 req，无从核对');
      const rows = auth.rows.filter((n) => strEq(n.req ?? n.id ?? n.requestId, body.req));
      return rows.length === 0 ? absenceOk('待审批已处理') : fail('权威集合仍含待审批请求');
    }
    case '/api/backtest': {
      const neg = (v) => typeof v === 'string' && /failed|failure|error|失败|错误/i.test(v);
      const metricsOf = (n) => {
        const m = n.result ?? n.metrics;
        return isPlain(m) && Object.values(m).some((v) =>
          (typeof v === 'number' && Number.isFinite(v)) ||
          (isPlain(v) && Object.values(v).some((x) => typeof x === 'number' && Number.isFinite(x))));
      };
      const candidates = auth.rows.filter((n) => !neg(n.summary) && metricsOf(n));
      if (!candidates.length) return fail('权威回读无回测结果指标');
      const ack = opts.ack;
      const bindOf = (o) => o?.runId ?? o?.jobId ?? o?.id;
      const ackBind = isPlain(ack) ? bindOf(ack) : null;
      if (ackBind != null) {
        if (!candidates.some((n) => strEq(bindOf(n), ackBind) || strEq(n.runId ?? n.jobId, ackBind)))
          return fail('回测结果与本次运行标识不绑定（疑似旧结果）');
        return pass('回测结果存在且绑定本次运行');
      }
      return pass('回测结果存在（无运行绑定，严格回读核对）', false);
    }
    default:
      return fail('未知写路由，无后置条件定义，不报成功');
  }
}

// executor 会话信任（第三轮）：登记权收归服务端权威对象（闭包 WeakMap 快照），
// 公开 registerTrustedSession 自登记已废弃；登记后改 role/sub 视为篡改拒绝。
export function createSessionTrustAuthority() {
  const snapshots = new WeakMap();
  return Object.freeze({
    register(session) {
      if (!isPlain(session)) throw new Error('session-authority: 会话必须是普通对象');
      if (typeof session.sub !== 'string' || !session.sub)
        throw new Error('session-authority: 会话缺 sub');
      if (!['edit', 'view'].includes(session.role))
        throw new Error('session-authority: 会话角色非法');
      if (!Number.isFinite(session.expiresAt))
        throw new Error('session-authority: 会话缺过期时间');
      // accountIds（服务端会话归属账户清单，第五轮）：登记时快照冻结，
      // 登记后增删账户视为篡改；缺失=null（未声明归属，集成义务另行核对）。
      let accountIds = null;
      if (session.accountIds != null) {
        if (!Array.isArray(session.accountIds) ||
            session.accountIds.some((a) => typeof a !== 'string' || !a || a.trim() !== a))
          throw new Error('session-authority: accountIds 必须是无空白字符串数组');
        accountIds = Object.freeze([...new Set(session.accountIds)]);
      }
      snapshots.set(session, Object.freeze({
        sub: session.sub, role: session.role, sid: session.sid ?? null,
        expiresAt: session.expiresAt, accountIds,
      }));
      return session;
    },
    revoke(session) { snapshots.delete(session); },
    gate({ role, session, now = Date.now() } = {}) {
      if (!session || typeof session !== 'object' || Array.isArray(session))
        return { ok: false, reason: '会话形态非法' };
      const snap = snapshots.get(session);
      if (!snap) return { ok: false, reason: '会话未经服务端权威登记，不可信' };
      if (session.role !== snap.role || session.sub !== snap.sub ||
          ((session.sid ?? null) !== snap.sid))
        return { ok: false, reason: '会话登记后被篡改，拒绝执行' };
      const curAccounts = session.accountIds == null ? null
        : Array.isArray(session.accountIds) ? [...new Set(session.accountIds)] : 'invalid';
      if (JSON.stringify(curAccounts) !== JSON.stringify(snap.accountIds))
        return { ok: false, reason: '会话账户归属登记后被篡改，拒绝执行' };
      if (isTruthyFlag(session.revoked)) return { ok: false, reason: '会话已吊销' };
      const exp = Number.isFinite(session.expiresAt)
        ? Math.min(snap.expiresAt, session.expiresAt) : snap.expiresAt;
      if (exp <= now) return { ok: false, reason: '会话已过期' };
      if (role != null && role !== snap.role)
        return { ok: false, reason: '自报角色与会话角色不一致，拒绝执行' };
      // trusted 恒 false：本对象可在任何 JS 环境自建自登记，代码层无法
      // 证明它由服务端持有；registered 只证明登记后未篡改。服务端授权
      // 真源是 auth 实例签发记录 + token 验签，不是本标记。
      return { ok: true, role: snap.role, trusted: false, registered: true,
        sub: snap.sub, accountIds: snap.accountIds };
    },
  });
}
/** 已废弃：公开自登记等于无信任。保留导出仅为旧导入 fail-closed 报错。 */
export function registerTrustedSession() {
  throw new Error('registerTrustedSession 已废弃：须由服务端 createSessionTrustAuthority 登记');
}
export function executorSessionGate({ role, session, authority, allowUntrusted = false,
  now = Date.now() } = {}) {
  if (session == null) {
    return allowUntrusted === true
      ? { ok: true, role, trusted: false, registered: false }
      : { ok: false, reason: '无服务端会话，自报角色不执行' };
  }
  if (!authority || typeof authority.gate !== 'function')
    return { ok: false, reason: '会话无服务端权威核验，不可信' };
  return authority.gate({ role, session, now });
}

// 前端幂等键保留：同意图重试复用同一键；成功终态后释放，失败/未知保留 30 分钟。
const IDEM_RETENTION_MS = 30 * 60 * 1000;
const retainedKeys = new Map();
export function idempotencyScope(actor, route, body) {
  const canon = (v) => {
    if (typeof v === 'number' && !Number.isFinite(v)) return { __num: String(v) };
    if (v === undefined) return { __undef: true };
    if (typeof v === 'bigint') return { __bigint: String(v) };
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object')
      return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]));
    return v;
  };
  return JSON.stringify([actor ?? null, route ?? null, canon(body ?? {})]);
}
export function retainIdempotencyKey(scope, explicitKey) {
  if (typeof explicitKey === 'string' && explicitKey) return explicitKey;
  const now = Date.now();
  for (const [k, v] of retainedKeys) if (now - v.at > IDEM_RETENTION_MS) retainedKeys.delete(k);
  const hit = retainedKeys.get(scope);
  if (hit) return hit.key;
  const key = 'w-' + now + '-' + Math.random().toString(36).slice(2, 12);
  retainedKeys.set(scope, { key, at: now });
  return key;
}
export function settleIdempotencyKey(scope, done) {
  if (done === true) retainedKeys.delete(scope);
}
