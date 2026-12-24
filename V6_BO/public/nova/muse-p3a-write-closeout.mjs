// P3-A 剩余 77 条可自主项隔离闭环（2026-12-19，#1149；中央集成5 经
// muse-p3a77-write-loop 接 muse-integration-hub 汇总层，见 hub 注释）。
// 四档互斥：lock4 真干跑（mock）/ query15 只读隔离 / pool35 响应终态校验 /
// sensitive23 fail-closed 零调用。全部 proof:'isolated'、countsAsReal:false，
// 不扩白名单、不发真实通知/账户写、不计签收。pool 校验片段经 gpt-5.6-sol
// 产出后本地审查适配 quote 真路径 currentCardObservation.quote。
import { planWrite, executeWrite } from './muse-wiring-write.mjs';
import { createSessionTrustAuthority } from './muse-wiring-envelope.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { P3A_GROUPS } from './muse-p3a-write-classify.mjs';
import { p3aRoleGate, checkP3aClaims, ownClaimValue }
  from './muse-p3a-role-gate.mjs';

const range = (p, a, b) => Array.from({ length: b - a + 1 },
  (_, i) => `${p}${String(a + i).padStart(3, '0')}`);
export const P3A77_GROUPS = {
  lockDryRun: ['FD064', 'FD065', 'FD085', 'FD086'],
  queryRead: ['FN055', 'FD059', 'FD060', 'FD061', 'FD062', 'FD063',
    'FN086', 'FN087', 'FD093', 'FD094', 'FD095',
    'FN093', 'FN108', 'FN101', 'FN105'],
  poolResponse: [...range('FD', 187, 195), ...range('FD', 205, 213),
    ...range('FD', 234, 242), ...range('FD', 251, 258)],
  sensitiveGate: ['FN078', 'FN082', 'FN083', 'FN077',
    'FD074', 'FD075', 'FD076', 'FD054', 'FD055', 'FD056', 'FD058',
    'FD067', 'FD068', 'FD069', 'FD070', 'FD073', 'FD088', 'FD089',
    'FD264', 'FD265', 'FD266', 'FD267', 'FD268'],
};
export const P3A77_IDS = Object.values(P3A77_GROUPS).flat();
export function p3a77Tier(id) {
  for (const [tier, ids] of Object.entries(P3A77_GROUPS))
    if (ids.includes(id)) return tier;
  return null;
}
const copy = (v) => JSON.parse(JSON.stringify(v));
const base = (id, tier) => ({ id, tier, proof: 'isolated', countsAsReal: false });
// 隔离环 role 入口门（直调同 hub 口径）：缺失/view/串项零调用拒绝。
const gateReject = (id, tier, gate, extra = {}) => ({ ...base(id, tier),
  ok: false, state: 'rejected', role: gate.role, reason: gate.reason,
  calls: 0, ...extra });

// ---- lock4：白名单内敏感写，隔离 mock 干跑（真实执行仍须后台身份）----
const LOCK_CASES = {
  // 碰撞登记：ack 业务 state='approved' 被信封终态词表判 error-unknown、
  // 回读 stats.pending 被信封判非数组 invalid（scenario='collision' 复跑）。
  // 干跑 ack 不带 state/stats，FD064 以执行终态 done 为 state 证据，
  // 真实 ack 字段形态待主工程契约，不冒充已核。
  FD064: { route: '/api/lock/pending-approve', body: { req: 'r1', allow: true },
    ack: { ok: true, req: 'r1', allow: true, name: 'dev-a' },
    readback: { ok: true, list: [], recent: [] },
    field: 'state', expect: 'done', from: 'exec' },
  FD065: { route: '/api/lock/pending-approve', body: { req: 'r1', allow: true },
    ack: { ok: true, req: 'r1', allow: true, name: 'dev-a' },
    readback: { ok: true, list: [], recent: [] },
    field: 'name', expect: 'dev-a', from: 'ack' },
  FD085: { route: '/api/lock/devices', body: { action: 'prune' },
    ack: { ok: true, prunedIds: ['d-old'], prunedCount: 1, remainingCount: 1, removed: true },
    readback: { ok: true, items: [{ id: 'd1' }] },
    field: 'removed', expect: true, from: 'ack' },
  // 碰撞登记：ack 带 revoked:true 被判定真源强负标志判 rejected
  // （scenario='collision' 复跑）；干跑 ack 只带 removed，revoked 由
  // done+removed 推导，真实 ack 形态待主工程契约。
  FD086: { route: '/api/lock/revoke', body: { id: 'd1' },
    ack: { ok: true, id: 'd1', removed: true },
    readback: { ok: true, items: [{ id: 'd2' }] },
    field: 'revoked', expect: true, from: 'derived' },
};
// 每跑唯一 actor：pending-unknown 登记按 actor 作用域，隔离场景
// 互不串扰（上一场景未知登记不误杀下一独立场景）
let drySeq = 0;
const freshSession = () => {
  const authority = createSessionTrustAuthority();
  const session = authority.register({ sub: `u1-${++drySeq}`,
    role: 'edit', sid: 's1', expiresAt: Date.now() + 1e6 });
  return { authority, session };
};

// 子模块场景白名单（红队 P3-A H4）：直调未知/跨档/大小写变体场景
// 一律 unsupported-scenario 零调用，不落 ok 分支假 done。
export const LOCK_DRYRUN_SCENARIOS = Object.freeze(['ok', 'view',
  'disabled', 'unknown', 'collision', 'mismatch']);
export async function runLockDryRun(id, scenario = 'ok', opts) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return gateReject(id, 'lockDryRun', gate);
  if (!LOCK_DRYRUN_SCENARIOS.includes(scenario))
    return { ...base(id, 'lockDryRun'),
      scenario: typeof scenario === 'string' ? scenario : typeof scenario,
      ok: false, state: 'unsupported-scenario', calls: 0,
      reason: '不支持场景，零调用' };
  const c = LOCK_CASES[id];
  if (!c) return { ...base(id, null), ok: false, state: 'not-lock', calls: 0 };
  if (scenario === 'view') {
    const p = planWrite({ role: 'view', route: c.route, body: copy(c.body) });
    return { ...base(id, 'lockDryRun'), ok: false, state: 'rejected-view',
      calls: 0, reason: p.reason };
  }
  let calls = 0;
  const client = { api: async (route, { method } = {}) => {
    calls++;
    if (String(method).toUpperCase() === 'POST') {
      if (scenario === 'unknown') throw new Error('ECONNRESET');
      if (scenario === 'collision')
        return id === 'FD086' ? { ...copy(c.ack), revoked: true }
          : { ...copy(c.ack), state: 'approved' };
      return copy(c.ack);
    }
    return copy(scenario === 'mismatch'
      ? { ok: true, list: [{ req: 'r1' }], items: [{ id: 'd1' }, { id: 'd-old' }] }
      : c.readback);
  } };
  const { authority, session } = freshSession();
  const r = await executeWrite({ client, route: c.route, role: 'edit',
    body: copy(c.body), confirmed: true, writeEnabled: scenario !== 'disabled',
    session, sessionAuthority: authority });
  const fieldValue = c.from === 'exec' ? r.state
    : c.from === 'derived' ? (r.state === 'done' && c.ack.removed === true)
    : c.ack[c.field];
  const ok = r.state === 'done' && fieldValue === c.expect
    && !payloadRejection(c.ack) && !payloadRejection(c.readback);
  return { ...base(id, 'lockDryRun'), ok, state: r.state, calls, fieldValue,
    sensitive: true, note: '隔离干跑；真实执行须后台真实身份+归属核定' };
}

// ---- query15：查询型 POST / research 读取计算扫描，只读隔离接线 ----
const pendingResp = { ok: true,
  list: [{ req: 'r1', name: 'dev-a', ts: 1766100000000 }],
  stats: { pending: 1 }, recent: [{ req: 'r0' }] };
export const QUERY_CASES = {
  FN055: { route: '/api/lock/pending-list', body: {}, resp: pendingResp, field: 'stats.pending', expect: 1 },
  FD059: { route: '/api/lock/pending-list', body: {}, resp: pendingResp, field: 'list[].req', expect: 'r1' },
  FD060: { route: '/api/lock/pending-list', body: {}, resp: pendingResp, field: 'list[].name', expect: 'dev-a' },
  FD061: { route: '/api/lock/pending-list', body: {}, resp: pendingResp, field: 'list[].ts', expect: 1766100000000 },
  FD062: { route: '/api/lock/pending-list', body: {}, resp: pendingResp, field: 'stats.pending', expect: 1,
    check: (r) => r.stats?.pending === r.list?.length || 'pending≠list.length' },
  FD063: { route: '/api/lock/pending-list', body: {}, resp: pendingResp, field: 'recent[].req', expect: 'r0' },
  FN086: { route: '/api/research/public-context', body: { code: '600000' },
    resp: { ok: true, code: '600000', publicContext: { sector: '银行' } },
    field: 'publicContext.sector', expect: '银行',
    check: (r, b) => r.code === b.code || 'code未绑定' },
  FN087: { route: '/api/research/linked-intelligence', body: { code: '600000' },
    resp: { ok: true, code: '600000', linkedIntelligence: [{ code: '601398' }] },
    field: 'linkedIntelligence[].code', expect: '601398',
    check: (r, b) => r.code === b.code || 'code未绑定' },
  FD093: { route: '/api/research/evidence-workbench', body: {},
    resp: { ok: true, result: { templates: [{ id: 't1' }] } }, field: 'ok', expect: true,
    check: (r) => Array.isArray(r.result?.templates) || 'result.templates缺失' },
  // FD094=result 本体、FD095=result.templates[]（batch13 登记路径）：
  // 两条字段独立核，不再共用 templates[].id 一份证据冒充两条。
  FD094: { route: '/api/research/evidence-workbench', body: {},
    resp: { ok: true, result: { templates: [{ id: 't1' }] } },
    field: 'result', expect: { templates: [{ id: 't1' }] },
    check: (r) => (!!r.result && typeof r.result === 'object'
      && !Array.isArray(r.result) && Array.isArray(r.result.templates))
      || 'result非对象或templates缺失' },
  FD095: { route: '/api/research/evidence-workbench', body: {},
    resp: { ok: true, result: { templates: [{ id: 't1' }] } },
    field: 'result.templates', expect: [{ id: 't1' }],
    check: (r) => (Array.isArray(r.result?.templates)
      && r.result.templates.length > 0
      && r.result.templates.every((t) => typeof t?.id === 'string' && t.id))
      || 'result.templates[]行id缺失' },
  FN093: { route: '/api/research/public-factors', body: { factorIds: ['f1'], day: '2026-12-19' },
    resp: { ok: true, day: '2026-12-19', factors: [{ id: 'f1', value: 0.5 }] },
    field: 'factors[].id', expect: 'f1',
    check: (r, b) => r.day === b.day || 'day未绑定' },
  FN108: { route: '/api/research/disk-scan', body: {},
    resp: { ok: true, scannedFiles: 8, totalFiles: 10 }, field: 'scannedFiles', expect: 8,
    check: (r) => Number.isFinite(r.scannedFiles) && r.scannedFiles <= r.totalFiles || 'scanned>total' },
  FN101: { route: '/api/research/learning-runtime', body: { modelId: 'm1' },
    resp: { ok: true, modelId: 'm1', probeOk: true }, field: 'probeOk', expect: true,
    check: (r, b) => r.modelId === b.modelId || 'modelId未绑定' },
  FN105: { route: '/api/research/cache-scan', body: {},
    resp: { ok: true, scannedEntries: 3, totalEntries: 5 }, field: 'scannedEntries', expect: 3,
    check: (r) => Number.isFinite(r.scannedEntries) && r.scannedEntries <= r.totalEntries || 'scanned>total' },
};
export function extractPath(obj, path) {
  return path.replace(/\[\]/g, '.0').split('.')
    .reduce((v, k) => (v == null ? undefined : v[k]), obj);
}
// 只读隔离：显式 edit 才调注入 transport（默认 mock），缺失/view
// 零调用拒绝（旧口径 role 默认 'edit'，无角色直调即出 ok 证据，
// 已整改）；永不报写 done。client/resp 经描述符读防 getter 翻转。
export async function runQueryIsolated(id, opts = {}) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return gateReject(id, 'queryRead', gate);
  const client = ownClaimValue(opts, 'client').value;
  const resp = ownClaimValue(opts, 'resp').value;
  const c = QUERY_CASES[id];
  if (!c) return { ...base(id, null), ok: false, state: 'not-query', calls: 0 };
  let calls = 0;
  const transport = client || { api: async () => { calls++; return copy(resp ?? c.resp); } };
  let r;
  try { r = await transport.api(c.route, { method: 'POST', body: copy(c.body) }); }
  catch (e) { return { ...base(id, 'queryRead'), ok: false,
    state: 'error-unknown', calls: client ? 1 : calls, reason: String(e.message || e) }; }
  if (client) calls = 1;
  const fieldValue = extractPath(r, c.field);
  const chk = c.check ? c.check(r, c.body) : true;
  const ok = !!r && r.ok === true && !payloadRejection(r)
    && JSON.stringify(fieldValue) === JSON.stringify(c.expect) && chk === true;
  return { ...base(id, 'queryRead'), ok,
    state: ok ? 'isolated-query-ok' : 'isolated-query-mismatch',
    calls, fieldValue, ...(chk !== true ? { reason: chk } : {}),
    note: '查询/计算隔离证据；落库与否与真实回包待主工程裁决' };
}

// ---- pool35：POST 契约未定性，只做响应终态校验，永不报写成功 ----
const POOL_ROUTES = [
  ['/api/quant-picks', 187], ['/api/auction-resonance', 205],
  ['/api/intraday-strong', 234], ['/api/wash-trend', 251]];
const POOL_FIELDS = ['items', 'count', 'boardFallback', 'note',
  'items[].currentCardObservation.quote', 'marketFrozen',
  'freezeUnavailable', 'snapshotRetained', 'snapshotDay'];
export const POOL_CASES = {};
for (const [route, start] of POOL_ROUTES) {
  const fields = route === '/api/wash-trend'
    ? POOL_FIELDS.filter((f) => !f.includes('quote')) : POOL_FIELDS;
  fields.forEach((field, i) => {
    POOL_CASES[`FD${start + i}`] = { route, field };
  });
}
export function validatePoolPayload(p, tradeDay) {
  const issues = [], bad = [];
  if (!p || typeof p !== 'object' || Array.isArray(p))
    return { state: 'invalid', issues: ['payload:invalid'] };
  const rej = payloadRejection(p);
  if (rej && rej !== 'locked') bad.push('payload:rejected:' + rej);
  const items = p.items;
  if (!Array.isArray(items)) bad.push('items:not-array');
  else {
    if (p.count !== items.length) bad.push('count:mismatch');
    const codes = items.map((x) => x?.code).filter(Boolean);
    if (new Set(codes).size !== codes.length) bad.push('code:duplicate');
    items.forEach((x, i) => {
      const obs = x?.currentCardObservation;
      if (!obs || typeof obs !== 'object' || !Object.hasOwn(obs, 'quote'))
        bad.push(`items[${i}].quote:missing`);
      else if (obs.quote !== null &&
        (typeof obs.quote !== 'object' || !Number.isFinite(obs.quote.price)
          || obs.quote.price <= 0))
        bad.push(`items[${i}].quote:invalid`);
    });
  }
  for (const f of ['boardFallback', 'marketFrozen', 'freezeUnavailable',
    'snapshotRetained'])
    if (typeof p[f] !== 'boolean') bad.push(`${f}:not-boolean`);
  if (typeof p.note !== 'string') bad.push('note:not-string');
  if (!/^\d{8}$/.test(String(p.snapshotDay ?? ''))) bad.push('snapshotDay:invalid');
  if (p.locked === true) issues.push('locked');
  if (p.freezeUnavailable === true) issues.push('freezeUnavailable');
  if (p.marketFrozen === true) issues.push('marketFrozen');
  if (/^\d{8}$/.test(String(p.snapshotDay)) && tradeDay
      && String(p.snapshotDay) !== String(tradeDay)) issues.push('stale');
  if (p.boardFallback === true) issues.push('boardFallback');
  if (p.snapshotRetained === true && issues.includes('stale'))
    issues.push('snapshotRetained-stale');
  const all = [...issues, ...bad];
  if (bad.length) return { state: 'invalid', issues: all };
  if (!items.length)
    return { state: issues.length ? 'degraded'
      : (p.ran === true && p.judged === true ? 'zeroHit' : 'not-run'),
      issues: all };
  return { state: issues.length ? 'degraded' : 'response-ok', issues: all };
}
export function runPoolResponse(id, payload, tradeDay = '20261219', opts) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return gateReject(id, 'poolResponse', gate,
    { writeState: 'pending-backend' });
  const c = POOL_CASES[id];
  if (!c) return { ...base(id, null), ok: false, state: 'not-pool', calls: 0 };
  const p = payload ?? { ok: true, count: 1, boardFallback: false, note: '',
    marketFrozen: false, freezeUnavailable: false, snapshotRetained: false,
    snapshotDay: tradeDay, ran: true, judged: true,
    items: [{ code: '600000',
      currentCardObservation: { quote: { price: 10.5 } } }] };
  const v = validatePoolPayload(p, tradeDay);
  const fieldValue = extractPath(p, c.field);
  const present = c.field === 'items' ? Array.isArray(p.items)
    : fieldValue !== undefined;
  // ok 仅表隔离响应校验通过；写链仍 pending-backend，绝不冒充 POST 已执行
  return { ...base(id, 'poolResponse'), ok: v.state === 'response-ok' && present,
    state: v.state, issues: v.issues, field: c.field, present, calls: 0,
    writeState: 'pending-backend',
    note: 'POST 定性/幂等/回读待主工程契约；本项只封假成功终态' };
}

// ---- sensitive23：认证/配置/采集封存，fail-closed 零调用登记 ----
export const SENSITIVE_ROUTES = {
  FN078: '/api/research/observe-stock', FN082: '/api/research/public-sectors',
  FN083: '/api/research/sector-capture-relations', FN077: '/api/research/workspace',
  FD074: '/api/lock/bind-phone', FD075: '/api/lock/bind-phone',
  FD076: '/api/lock/bind-phone', FD054: '/api/lock/change',
  FD055: '/api/lock/change', FD056: '/api/lock/change', FD058: '/api/lock/change',
  FD067: '/api/lock/forgot', FD068: '/api/lock/forgot',
  FD069: '/api/lock/forgot', FD070: '/api/lock/forgot',
  FD073: '/api/lock/verify-code', FD088: '/api/auth/code', FD089: '/api/auth/code',
  FD264: '/api/config', FD265: '/api/config', FD266: '/api/config',
  FD267: '/api/config', FD268: '/api/config',
};
export async function runSensitiveGate(id, opts) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return gateReject(id, 'sensitiveGate', gate);
  const route = SENSITIVE_ROUTES[id];
  if (!route) return { ...base(id, null), ok: false, state: 'not-sensitive', calls: 0 };
  let calls = 0;
  const client = { api: async () => { calls++; return { ok: true }; } };
  const plan = planWrite({ role: 'edit', route, body: {} });
  const { authority, session } = freshSession();
  const r = await executeWrite({ client, route, role: 'edit', body: {},
    confirmed: true, writeEnabled: true, session, sessionAuthority: authority });
  return { ...base(id, 'sensitiveGate'),
    ok: !plan.ok && r.state === 'invalid' && calls === 0,
    state: 'pending-backend-contract', execState: r.state, calls,
    reason: plan.reason,
    note: '须后台真实身份/认证/配置 revision/采集契约+授权，不扩白名单' };
}

export async function runP3a77Isolated(opts) {
  const gate = checkP3aClaims({ opts, id: null, requireRole: true });
  if (!gate.ok) return { ok: false, state: 'rejected', role: gate.role,
    reason: gate.reason, results: [], proof: 'isolated',
    countsAsReal: false };
  const out = [];
  for (const id of P3A77_GROUPS.lockDryRun)
    out.push(await runLockDryRun(id, 'ok', { role: 'edit' }));
  for (const id of P3A77_GROUPS.queryRead)
    out.push(await runQueryIsolated(id, { role: 'edit' }));
  for (const id of P3A77_GROUPS.poolResponse)
    out.push(runPoolResponse(id, undefined, undefined, { role: 'edit' }));
  for (const id of P3A77_GROUPS.sensitiveGate)
    out.push(await runSensitiveGate(id, { role: 'edit' }));
  return out;
}
// 与既有分类对账：77 = medium19 + complex58，简单 12 不重叠
export function p3a77Reconcile() {
  const rest = [...P3A_GROUPS.medium, ...P3A_GROUPS.complex];
  return { total: P3A77_IDS.length, unique: new Set(P3A77_IDS).size,
    matchesRest: rest.length === 77
      && rest.every((id) => P3A77_IDS.includes(id)),
    overlapsSimple: P3A77_IDS.some((id) => P3A_GROUPS.simple.includes(id)) };
}
