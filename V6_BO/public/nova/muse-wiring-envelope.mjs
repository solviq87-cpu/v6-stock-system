// 回包信封 schema 单一真源（架构收敛第二轮）。
// 根因：各模块各自猜回包形态——标量/数组/矛盾信封（ok:true+error）/
// 类型错位（items 是对象、total 与行数矛盾、时间垃圾）都被当正常数据。
// 统一入口校验：形态不对 = invalid，业务拒绝 = rejected，缺失 = missing，
// 三者都不报正常。业务字段本身不在此校验（归 semantics 逐项语义）。
import { payloadRejection, isMeaningfulValue, isStrictDateString } from './muse-wiring-state.mjs';

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

const ENVELOPE_TYPES = {
  ok: ['boolean', 'number', 'string'],
  success: ['boolean', 'number', 'string'],
  allowed: ['boolean', 'number', 'string'],
  locked: ['boolean', 'number', 'string'],
  stale: ['boolean', 'number', 'string'],
  expired: ['boolean', 'number', 'string'],
  simulated: ['boolean'],
  status: ['string', 'number'],
  state: ['string'],
  code: ['string', 'number'],
  httpStatus: ['number', 'string'],
  statusCode: ['number', 'string'],
  errno: ['number', 'string'],
  total: ['number'],
  count: ['number'],
  revision: ['number'],
};

export function validateEnvelope(payload, { kind = 'any' } = {}) {
  if (payload == null) return { ok: false, state: 'missing', reason: '回包缺失' };
  if (!isPlain(payload)) return { ok: false, state: 'invalid', reason: '回包信封必须是普通对象' };
  let keys;
  try { keys = Object.keys(payload); } catch { return { ok: false, state: 'invalid', reason: '回包不可读' }; }
  for (const k of keys) {
    let v; try { v = payload[k]; } catch { return { ok: false, state: 'invalid', reason: `字段 ${k} 读取异常` }; }
    const types = Object.prototype.hasOwnProperty.call(ENVELOPE_TYPES, k) ? ENVELOPE_TYPES[k] : null;
    if (types && v != null && !types.includes(typeof v))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 类型应为 ${types.join('/')}` };
    if ((k === 'total' || k === 'count' || k === 'revision') && v != null &&
        (!Number.isSafeInteger(v) || v < 0))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 必须是非负整数` };
    if (['items', 'rows', 'list', 'results'].includes(k) && v != null && !Array.isArray(v))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 必须是数组` };
    if (['at', 'timestamp', 'generatedAt', 'tradeDate', 'date'].includes(k) && v != null &&
        (typeof v !== 'string' || (v !== '' && !isStrictDateString(v))))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 不是严格日期` };
    if (k === 'error' && v != null && typeof v !== 'string' && !isPlain(v) && v !== false && v !== 0)
      return { ok: false, state: 'invalid', reason: '信封字段 error 类型非法' };
  }
  // 归一化重复键矛盾（ok:true + OK:false）= 信封不可信
  const seenNorm = new Map();
  for (const k of keys) {
    const nk = k.replace(/[\u200b-\u200d\ufeff]/g, '')
      .replace(/[ａ-ｚＡ-Ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .toLowerCase().replace(/[^a-z0-9]/g, '');
    if (seenNorm.has(nk) && JSON.stringify(seenNorm.get(nk)) !== JSON.stringify(payload[k]))
      return { ok: false, state: 'invalid', reason: `信封归一化重复键 ${nk} 值矛盾` };
    seenNorm.set(nk, payload[k]);
  }
  // 深嵌超限不可见拒绝：深度>12 直接 invalid，不当正常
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
  // total/count 与任一数组行数矛盾 = 信封不可信（截断/串包），不报正常
  for (const dk of ['total', 'count']) {
    if (payload[dk] == null) continue;
    for (const ak of ['items', 'rows', 'list', 'results']) {
      if (Array.isArray(payload[ak]) && payload[dk] < payload[ak].length)
        return { ok: false, state: 'invalid', reason: `信封 ${dk} 小于 ${ak} 行数` };
    }
  }
  // 矛盾信封与业务拒绝统一走单一真源
  const rejection = payloadRejection(payload);
  if (rejection) return { ok: false, state: 'rejected', reason: `业务拒绝：${rejection}`, rejection };
  if (kind === 'ack') {
    // 模拟/未生效/处理中不是成功确认
    if (payload.simulated === true || payload.dryRun === true || payload.noop === true ||
        payload.applied === false || payload.changed === false)
      return { ok: false, state: 'invalid', reason: '写确认是模拟/未生效，不报成功' };
    const st = String(payload.status ?? payload.state ?? '').trim().toLowerCase();
    if (['pending', 'queued', 'draft', 'processing', 'in-progress', 'accepted-pending'].includes(st))
      return { ok: false, state: 'invalid', reason: '写确认仍在处理中，不报成功' };
    const positive = payload.ok === true || payload.success === true || payload.allowed === true ||
      (typeof payload.id === 'string' && payload.id.length > 0) ||
      (Number.isSafeInteger(payload.revision) && payload.revision > 0) ||
      ['done', 'completed', 'success', 'succeeded', 'ok', 'applied'].includes(st) ||
      (isPlain(payload.data) && Object.keys(payload.data).length > 0) ||
      (isPlain(payload.result) && Object.keys(payload.result).length > 0);
    if (!positive) return { ok: false, state: 'invalid', reason: '写确认无正向证据，不报成功' };
  }
  return { ok: true, state: 'ok' };
}

// semantics 入口 gate：分发前统一校验载荷形态与身份，串项/拒绝/畸形不进 handler。
export function semanticsEntryGate(id, payload) {
  if (payload == null) return { ok: true, empty: true };
  if (!isPlain(payload)) return { ok: false, state: 'invalid', reason: '载荷必须是普通对象' };
  if (Object.keys(payload).length === 0) return { ok: true, empty: true };
  for (const k of ['id', 'bindingId', 'taskId', 'itemId', 'binding']) {
    if (payload[k] != null && (typeof payload[k] !== 'string' || payload[k] !== String(id)))
      return { ok: false, state: 'rejected', reason: `载荷身份 ${k}=${payload[k]} 与任务 ${id} 不一致，串项拒绝` };
  }
  // 只查顶层信封（归一化键名全集）：业务行内 stale/status 是数据字段不查
  const ENV_KEYS = new Set(['ok','success','allowed','locked','islocked','stale','isstale',
    'expired','error','status','state','result','code','httpstatus','statuscode','errno',
    'errcode','errorcode','ret','denied','failed','iserror','haserror','unauthorized','forbidden','blocked']);
  const shallow = {};
  for (const k of Object.keys(payload)) {
    const nk = k.replace(/[\u200b-\u200d\ufeff]/g, '')
      .replace(/[ａ-ｚＡ-Ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ENV_KEYS.has(nk)) shallow[k] = payload[k];
  }
  // 包装层 data/result 内信封拒绝同样拦截
  for (const wk of ['data', 'result']) {
    const w = payload[wk];
    if (isPlain(w) && ('ok' in w || 'error' in w || 'success' in w)) shallow[wk] = w;
  }
  const env = validateEnvelope(shallow);
  if (!env.ok) return env;
  return { ok: true, empty: false };
}

// 写后置条件：回读必须证明「写的效果成立」，不只是字段出现过。
// 每路由语义核对；无可核对证据 = 不通过（不报成功）。
function findNodes(v, pred, depth = 0, out = []) {
  if (depth > 10 || !v || typeof v !== 'object') return out;
  if (!Array.isArray(v) && pred(v)) out.push(v);
  for (const x of Object.values(v)) findNodes(x, pred, depth + 1, out);
  return out;
}
const numEq = (a, b) => a != null && b != null && Number.isFinite(Number(a)) && Number(a) === Number(b);

export function writePostcondition(route, body = {}, back) {
  const fail = (reason) => ({ ok: false, reason });
  const pass = (checked, sufficient = true) => ({ ok: true, checked, sufficient });
  if (!isPlain(back) && !Array.isArray(back)) return fail('回读缺失，后置条件无从核对');
  const env = validateEnvelope(Array.isArray(back) ? { items: back } : back);
  if (!env.ok) return fail(`回读信封不通过：${env.reason}`);
  const hasCollection = Array.isArray(back) ||
    ['items','rows','list','results','holdings','devices','pending','alerts','positions']
      .some((k) => Array.isArray(back[k])) ||
    findNodes(back, (n) => Array.isArray(n.items) || Array.isArray(n.rows)).length > 0;
  const absenceOk = (checked) => hasCollection ? pass(checked)
    : fail('回读无可识别集合，目标缺席不能证明已删除');
  switch (route) {
    case '/api/holdings': {
      let rows = findNodes(back, (n) => String(n.code ?? n.symbol ?? '') === String(body.code ?? '') &&
        String(n.action ?? '') !== 'removed');
      if (body.accountId != null)
        rows = rows.filter((n) => n.accountId == null || String(n.accountId) === String(body.accountId));
      const ownRows = body.accountId != null
        ? rows.filter((n) => String(n.accountId ?? '') === String(body.accountId)) : rows;
      if (body.action === 'remove')
        return rows.length === 0 ? absenceOk('持仓已移除') : fail('回读仍含该持仓，删除未生效');
      if (!rows.length) return fail('回读无该持仓，写入未生效');
      const qty = body.qty ?? body.quantity ?? body.shares;
      if (qty == null) return pass('持仓存在（无数量可核，以严格回读核对）', false);
      const pool = body.accountId != null && ownRows.length ? ownRows : rows;
      if (body.accountId != null && !ownRows.length) return fail('回读无本账户持仓，串户不算生效');
      if (!pool.some((n) => numEq(n.qty ?? n.quantity ?? n.shares, qty)))
        return fail('回读持仓数量与写入不一致');
      if (pool.some((n) => (n.qty ?? n.quantity ?? n.shares) != null &&
          !numEq(n.qty ?? n.quantity ?? n.shares, qty)) && pool.length > 1)
        return fail('回读同股多行数量矛盾');
      return pass('持仓存在且数量一致');
    }
    case '/api/fast-stock-moves/watch': {
      const rows = findNodes(back, (n) => String(n.code ?? n.symbol ?? '') === String(body.code) &&
        typeof n.enabled === 'boolean');
      if (!rows.length || rows.some((n) => n.enabled !== (body.enabled === true)))
        return fail('回读关注开关与写入不一致或矛盾');
      return pass('关注开关一致');
    }
    case '/api/paper': {
      const want = { start: ['running', 'started', 'on'], stop: ['stopped', 'off'],
        pause: ['paused'], resume: ['running', 'resumed'] }[body.action];
      if (!want) return pass('paper toggle 以严格回读核对', false);
      let nodes = findNodes(back, (n) => typeof (n.state ?? n.status) === 'string');
      if (body.accountId != null) {
        const own = nodes.filter((n) => String(n.accountId ?? '') === String(body.accountId));
        if (own.length) nodes = own;
        else if (nodes.some((n) => n.accountId != null)) return fail('回读只有其他账户状态，串户不算生效');
      }
      const states = nodes.map((n) => String(n.state ?? n.status).toLowerCase());
      if (states.some((s) => want.includes(s)) &&
          states.some((s) => ['stopped','paused','off'].includes(s) && !want.includes(s)) &&
          body.accountId == null && nodes.length > 1)
        return fail('回读模拟盘状态矛盾');
      return states.some((s) => want.includes(s)) ? pass('模拟盘状态一致')
        : fail(`回读模拟盘状态不在期望 ${want.join('/')} 内`);
    }
    case '/api/opportunity-radar/receiver': {
      if (body.revision != null) {
        const revs = findNodes(back, (n) => Number.isSafeInteger(n.revision)).map((n) => n.revision);
        if (!revs.some((r) => r > body.revision)) return fail('回读 revision 未推进，偏好未生效');
      }
      return body.revision != null ? pass('接收偏好 revision 已推进') : pass('接收偏好以严格回读核对', false);
    }
    case '/api/risk-workbench/alerts': {
      if (['ack', 'acknowledge', 'dismiss', 'resolve'].includes(body.action)) {
        const rows = findNodes(back, (n) => String(n.id ?? n.alertId ?? '') === String(body.id ?? ''));
        const done = ['acked', 'acknowledged', 'dismissed', 'resolved', 'closed'];
        if (rows.length && !rows.some((n) => done.includes(String(n.state ?? n.status ?? '').toLowerCase())))
          return fail('回读提醒状态未转为已处理');
      }
      return ['ack','acknowledge','dismiss','resolve'].includes(body.action) ? absenceOk('提醒状态已处理或已移除') : pass('提醒以严格回读核对', false);
    }
    case '/api/lock/revoke': {
      const rows = findNodes(back, (n) => String(n.id ?? n.deviceId ?? '') === String(body.id ?? ''));
      return rows.length === 0 ? absenceOk('设备已撤销') : fail('回读仍含该设备，撤销未生效');
    }
    case '/api/lock/devices':
      return pass('设备清理以严格回读核对', false);
    case '/api/lock/pending-approve': {
      const rows = findNodes(back, (n) => String(n.req ?? n.id ?? n.requestId ?? '') === String(body.req ?? ''));
      return rows.length === 0 ? absenceOk('待审批已处理') : fail('回读仍含待审批请求');
    }
    case '/api/backtest': {
      const neg = (v) => typeof v === 'string' && /failed|failure|error|失败|错误/i.test(v);
      const has = !neg(back.summary) && (findNodes(back, (n) =>
        (isPlain(n.result) || isPlain(n.metrics)) && Object.keys(n.result ?? n.metrics).length > 0).length > 0 ||
        (isPlain(back.result ?? back.metrics) && Object.keys(back.result ?? back.metrics).length > 0));
      return has ? pass('回测结果存在') : fail('回读无回测结果');
    }
    default:
      return fail('未知写路由，无后置条件定义，不报成功');
  }
}

// executor 会话信任：角色只能来自服务端会话，调用方自报 role 与会话不一致即拒绝；
// 会话吊销/过期拒绝。无会话时保持旧口径（预览层），但标注 untrusted。
const TRUSTED_SESSIONS = new WeakSet();
/** 服务端 auth 层校验通过后登记会话对象；调用方自造对象不在册 = 不可信。 */
export function registerTrustedSession(session) {
  if (session && typeof session === 'object') TRUSTED_SESSIONS.add(session);
  return session;
}
export function executorSessionGate({ role, session, now = Date.now() } = {}) {
  if (session == null) return { ok: true, role, trusted: false };
  if (!session || typeof session !== 'object' || Array.isArray(session))
    return { ok: false, reason: '会话形态非法' };
  if (!TRUSTED_SESSIONS.has(session))
    return { ok: false, reason: '会话未经服务端登记，不可信' };
  const revoked = session.revoked;
  if (revoked === true || revoked === 1 ||
      (typeof revoked === 'string' && ['true','1','yes','revoked'].includes(revoked.trim().toLowerCase())))
    return { ok: false, reason: '会话已吊销' };
  if (typeof session.sub !== 'string' || !session.sub)
    return { ok: false, reason: '会话缺 sub' };
  if (!Number.isFinite(session.expiresAt) || session.expiresAt <= now)
    return { ok: false, reason: '会话已过期或缺过期时间' };
  const sessionRole = session.role;
  if (!['edit', 'view'].includes(sessionRole)) return { ok: false, reason: '会话角色非法' };
  if (role != null && role !== sessionRole)
    return { ok: false, reason: '自报角色与会话角色不一致，拒绝执行' };
  return { ok: true, role: sessionRole, trusted: true, sub: session.sub };
}
