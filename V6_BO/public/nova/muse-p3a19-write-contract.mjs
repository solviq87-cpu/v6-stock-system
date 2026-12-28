import { retiredOwnerItem } from './muse-wiring-permissions.mjs';
// P3-A19+ 写链定性层（2026-12-19，#1149 本地源；不推送/不合并/不部署）。
// 承接 A19 裁决保留项，把「身份落库定性 / ack 契约 / 隔离闭环补全」
// 落成机器可核的逐条契约，而不是口头登记：
// (1) 身份：19 条真实启用一律须服务端会话核验，调用方自报 role
//     （self-asserted）永不构成授权；lock4 另须目标归属核定，
//     pending-list 6 条含他人设备名/请求标识，须按归属过滤。
// (2) 落库：lock4 定性为改状态真写（须幂等键+回读+未知结果同键
//     重试）；query15 只定性到「查询/计算/扫描，落库未确认」——
//     扫描/探针/工作台可能写缓存/索引/运行状态，未经主工程确认
//     不得按纯只读启用，更不得据隔离 ok 报写 done。
// (3) ack 契约：逐条登记 ack/响应字段、目标绑定、回读与碰撞路径；
//     FD064 state/stats.pending、FD086 revoked 走 ack-collision
//     窄判定，FD065 name、FD085 prunedIds、FD094 result、
//     FD095 result.templates[] 各自独立核（反例互不串扰）。
// 契约确认权在主工程：本层 contractConfirmed 恒 false，形态匹配
// 只报 pending-backend-contract，调用方自报确认不采信；全部
// proof:'isolated'、countsAsReal:false、realPost:false，正式
// 签收新增 0（仍 453/1229）。隔离环只用内存 mock client，
// 本模块无 fetch/XMLHttpRequest/外链调用，零真实 POST。
import { P3A_GROUPS } from './muse-p3a-write-classify.mjs';
import { P3A77_GROUPS, QUERY_CASES, extractPath }
  from './muse-p3a-write-closeout.mjs';
import { runLockWriteLoop, runQueryRepeatLoop }
  from './muse-p3a77-write-loop.mjs';
import { judgeFD086 } from './muse-ack-collision.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { checkP3aClaims } from './muse-p3a-role-gate.mjs';

export const P3A19_IDS = Object.freeze([...P3A_GROUPS.medium]);
export const P3A19_LOCK_IDS = Object.freeze([...P3A77_GROUPS.lockDryRun]);
export const P3A19_QUERY_IDS = Object.freeze([...P3A77_GROUPS.queryRead]);

const freeze = (o) => Object.freeze(o);
const identity = (ownership, sensitive) => freeze({
  required: 'server-session-verified',
  selfAssertedRoleSufficient: false,
  ownership, sensitiveFields: freeze(sensitive),
  realEnablement: 'blocked-pending-backend-contract',
});
const persistWrite = (readbackRoute) => freeze({
  kind: 'state-changing-write', confirmed: false,
  idempotencyKeyRequired: true, readbackRoute,
  unknownOutcome: 'same-key-retry-only',
});
const persistQuery = (kind, mayPersist) => freeze({
  kind, confirmed: false, mayPersist: freeze(mayPersist),
  idempotencyKeyRequired: null, // 落库未确认前不预设
  readbackRoute: null,
  note: '落库未确认，不得按纯只读启用',
});
const ack = (fields, binding, collisionPaths = []) => freeze({
  fields: freeze(fields), binding,
  collisionPaths: freeze(collisionPaths), contractConfirmed: false,
});

// lock4：真写 + 归属 + ack 绑定逐条登记。
const LOCK = {
  FD085: { route: '/api/lock/devices', field: 'ack.prunedIds',
    identity: identity('owner-owns-device-set', ['prunedIds']),
    persistence: persistWrite('/api/lock/devices'),
    ack: ack(['ok', 'prunedIds', 'prunedCount', 'remainingCount', 'removed'],
      'prunedCount=prunedIds 行数、remainingCount=回读行数、prunedIds 回读全缺席') },
  FD086: { route: '/api/lock/revoke', field: 'ack.revoked',
    identity: identity('owner-owns-device', ['id']),
    persistence: persistWrite('/api/lock/devices'),
    ack: ack(['ok', 'id', 'removed', 'revoked'],
      'ack.id=body.id 且 removed=true、revoked=true；回读 items 缺席目标 id',
      ['ack.revoked']) },
};

// query15：按副作用风险分三档定性，不一刀切「只读」。
const QUERY_KIND = {
  FN086: ['read-compute-unconfirmed', ['cache']],
  FN087: ['read-compute-unconfirmed', ['cache']],
  FD093: ['read-compute-unconfirmed', ['cache', 'workspace-state']],
  FD094: ['read-compute-unconfirmed', ['cache', 'workspace-state']],
  FD095: ['read-compute-unconfirmed', ['cache', 'workspace-state']],
  FN093: ['read-compute-unconfirmed', ['cache']],
  FN108: ['scan-unconfirmed', ['cache', 'index']],
  FN101: ['probe-unconfirmed', ['runtime-state', 'logs']],
  FN105: ['scan-unconfirmed', ['cache', 'index']],
};
const QUERY_BINDING = {
  FN086: 'resp.code=body.code', FN087: 'resp.code=body.code',
  FD093: 'ok=true 且 result.templates 为数组',
  FD094: 'result 为对象且含 templates 数组',
  FD095: 'result.templates[] 每行 id 非空',
  FN093: 'resp.day=body.day', FN108: 'scannedFiles≤totalFiles',
  FN101: 'resp.modelId=body.modelId', FN105: 'scannedEntries≤totalEntries',
};

export const P3A19_CONTRACT = freeze(Object.fromEntries(P3A19_IDS.map((id) => {
  if (retiredOwnerItem(id)) return [id, freeze({id, tier:'retired',method:null,route:null,
    persistence:freeze({kind:'retired'}),state:'retired',countsAsReal:false})];
  if (LOCK[id]) return [id, freeze({ id, tier: 'lockDryRun', method: 'POST',
    ...LOCK[id] })];
  const c = QUERY_CASES[id];
  const [kind, mayPersist] = QUERY_KIND[id];
  return [id, freeze({ id, tier: 'queryRead', method: 'POST',
    route: c.route, field: c.field,
    identity: identity('authenticated-reader', []),
    persistence: persistQuery(kind, mayPersist),
    ack: ack(['ok', c.field], QUERY_BINDING[id], []) })];
})));

export function classifyP3a19(id) {
  const u = typeof id === 'string' ? id.trim().toUpperCase() : null;
  return u && P3A19_CONTRACT[u] ? P3A19_CONTRACT[u] : null;
}

const verdict = (id, state, issues = [], extra = {}) => ({
  id, ok: false, state, issues, contractShape: 'mismatch',
  contractConfirmed: false, proof: 'isolated', countsAsReal: false,
  realPost: false, formallyAcceptedNew: 0, ...extra,
});
const shapeMatch = (id, extra = {}) => verdict(id,
  'pending-backend-contract',
  ['形态匹配但契约待主工程确认，不报成功'],
  { contractShape: 'match', ...extra });
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const nonEmptyStr = (v) => typeof v === 'string' && v.length > 0
  && v === v.trim();

// ack/响应形态判定：只判形态与绑定，永不因调用方自报确认而 ok。
export function judgeP3a19Ack(id, input = {}) {
  const u = typeof id === 'string' ? id.trim().toUpperCase() : null;
  const spec = u && P3A19_CONTRACT[u];
  if (!spec) return verdict(u, 'invalid', ['unknown-id']);
  if (retiredOwnerItem(u)) return verdict(u,'retired',['旧共享条件已取消，不计通过']);
  if (!isPlain(input)) return verdict(u, 'invalid', ['input-not-object']);
  if (u === 'FD086') {
    const r = judgeFD086(input);
    return verdict(u, r.state, r.issues,
      { contractShape: r.contractShape, collision: r.collision ?? [] });
  }
  if (u === 'FD085') {
    const { body, ack: a, readback } = input;
    if (!isPlain(body) || !isPlain(a) || !isPlain(readback)
        || a.ok !== true || readback.ok !== true)
      return verdict(u, 'invalid', ['body/ack/readback 形态非法']);
    const rej = payloadRejection(a) ?? payloadRejection(readback);
    if (rej) return verdict(u, 'rejected', [`判定真源拒绝:${rej}`]);
    if (body.action !== 'prune')
      return verdict(u, 'invalid', ['body-action-not-prune']);
    if (!Array.isArray(a.prunedIds)
        || a.prunedIds.some((x) => !nonEmptyStr(x))
        || new Set(a.prunedIds).size !== a.prunedIds.length
        || a.prunedCount !== a.prunedIds.length || a.removed !== true)
      return verdict(u, 'invalid', ['ack-pruned-binding-invalid']);
    if (!Array.isArray(readback.items)
        || a.prunedIds.some((p) => readback.items.some((x) => x?.id === p))
        || a.remainingCount !== readback.items.length)
      return verdict(u, 'postcondition-failed',
        ['readback-pruned-or-remaining-mismatch'],
        { contractShape: 'match' });
    return shapeMatch(u, { fieldValue: [...a.prunedIds] });
  }
  // query15 响应形态：字段值 + 跨字段绑定 + 判定真源。
  const { body = QUERY_CASES[u].body, resp } = input;
  if (!isPlain(resp) || resp.ok !== true)
    return verdict(u, 'invalid', ['resp-ok-not-true']);
  const rej = payloadRejection(resp);
  if (rej) return verdict(u, 'rejected', [`判定真源拒绝:${rej}`]);
  const c = QUERY_CASES[u];
  const fieldValue = extractPath(resp, c.field);
  const chk = c.check ? c.check(resp, body) : true;
  // 形态判定不绑 mock 具体值（t1/r1 等只是隔离用例）：字段须在场
  // 且类型合登记路径，跨字段绑定由 check 核。
  const shapeOk = fieldValue !== undefined && (
    u === 'FD094' ? isPlain(fieldValue)
    : u === 'FD095' ? Array.isArray(fieldValue)
    : typeof fieldValue === typeof c.expect);
  if (!shapeOk || chk !== true)
    return verdict(u, 'invalid',
      [chk !== true ? String(chk) : 'field-shape-mismatch'],
      { fieldValue });
  return shapeMatch(u, { fieldValue });
}

// 字段级独立性探针：改一字段只杀对应条，不串扰同路由邻条。
export function p3a19FieldIndependence() {
  const wb = { ok: true, result: { templates: [{ id: 't1' }] } };
  const wbNoTemplates = { ok: true, result: {} };
  const wbBadRow = { ok: true, result: { templates: [{}] } };
  const probes = {
    fd094ResultOnly: judgeP3a19Ack('FD094', { resp: wb })
      .contractShape === 'match'
      && judgeP3a19Ack('FD094', { resp: wbNoTemplates })
        .contractShape !== 'match',
    fd095TemplatesOnly: judgeP3a19Ack('FD095', { resp: wb })
      .contractShape === 'match'
      && judgeP3a19Ack('FD095', { resp: wbBadRow })
        .contractShape !== 'match'
      && judgeP3a19Ack('FD094', { resp: wbBadRow })
        .contractShape === 'match',
    fd086RevokedDirect: judgeP3a19Ack('FD086', {
      body: { id: 'd1' },
      ack: { ok: true, id: 'd1', removed: true, revoked: true },
      readback: { ok: true, items: [{ id: 'd2' }] },
    }).contractShape === 'match',
  };
  return { ...probes, ok: Object.values(probes).every(Boolean),
    proof: 'isolated', countsAsReal: false, realPost: false };
}

const LOCK_ACK_PROBE = {
  FD085: () => judgeP3a19Ack('FD085', {
    body: { action: 'prune' },
    ack: { ok: true, prunedIds: ['d-old'], prunedCount: 1,
      remainingCount: 1, removed: true },
    readback: { ok: true, items: [{ id: 'd1' }] } }),
  FD086: () => judgeP3a19Ack('FD086', {
    body: { id: 'd1' },
    ack: { ok: true, id: 'd1', removed: true, revoked: true },
    readback: { ok: true, items: [{ id: 'd2' }] } }),
};

// 19 条隔离闭环汇总：lock ok+conflict、query 重复+漂移、逐条 ack
// 形态、字段独立性。ok 只表隔离证据齐全，契约恒待主工程确认。
export async function runP3a19Isolated(opts) {
  const gate = checkP3aClaims({ opts, id: null, requireRole: true });
  if (!gate.ok) return { ok: false, state: 'rejected', role: gate.role,
    reason: gate.reason, results: [], total: 0, proof: 'isolated',
    countsAsReal: false, realPost: false, formallyAcceptedNew: 0 };
  const results = [];
  const skipRetired = id => {
    if(!retiredOwnerItem(id)) return false;
    results.push({...verdict(id,'retired',['原共享条件已取消，不计通过']),tier:'retired',calls:0});
    return true;
  };
  for (const id of P3A19_LOCK_IDS) {
    if(skipRetired(id))continue;
    const okRun = await runLockWriteLoop(id, 'ok', { role: 'edit' });
    const conflict = await runLockWriteLoop(id, 'conflict',
      { role: 'edit' });
    const ackJudge = LOCK_ACK_PROBE[id]();
    results.push({ id, tier: 'lockDryRun', state: okRun.state,
      ok: okRun.ok && conflict.ok
        && ackJudge.contractShape === 'match',
      conflictOk: conflict.ok, ackShape: ackJudge.contractShape,
      contractState: ackJudge.state, contract: classifyP3a19(id),
      proof: 'isolated', countsAsReal: false, realPost: false });
  }
  for (const id of P3A19_QUERY_IDS) {
    if(skipRetired(id))continue;
    const run = await runQueryRepeatLoop(id,
      { role: 'edit', scenario: 'repeat' });
    const ackJudge = judgeP3a19Ack(id, { resp: QUERY_CASES[id].resp });
    results.push({ id, tier: 'queryRead', state: run.state,
      ok: run.ok && ackJudge.contractShape === 'match',
      calls: run.calls, callBreakdown: run.callBreakdown,
      evidenceUnits: run.evidenceUnits,
      ackShape: ackJudge.contractShape, contractState: ackJudge.state,
      contract: classifyP3a19(id),
      proof: 'isolated', countsAsReal: false, realPost: false });
  }
  const independence = p3a19FieldIndependence();
  return { total: results.length,
    unique: new Set(results.map((r) => r.id)).size,
    okCount: results.filter((r) => r.ok).length,
    ok: results.length === 19 && results.every((r) => r.ok)
      && independence.ok,
    retiredCount:results.filter(r=>r.state==='retired').length,
    state: 'partial-with-retired-items',
    independence, results, transport: 'in-memory-mock-only',
    proof: 'isolated', countsAsReal: false, realPost: false,
    contractConfirmed: false, formallyAcceptedNew: 0,
    formalSignoff: '453/1229',
    note: '历史编号保留。撤销项不执行，不作完成或签收。' };
}

export function p3a19Summary() {
  const byPersistence = {};
  for (const id of P3A19_IDS) {
    const k = P3A19_CONTRACT[id].persistence.kind;
    byPersistence[k] = (byPersistence[k] ?? 0) + 1;
  }
  return { total: P3A19_IDS.length, lock: P3A19_LOCK_IDS.length,
    query: P3A19_QUERY_IDS.length, byPersistence,
    matchesMedium19: P3A19_IDS.length === 19
      && P3A19_IDS.every((id) => P3A_GROUPS.medium.includes(id)),
    contractConfirmed: false, proof: 'isolated', countsAsReal: false,
    realPost: false, formallyAcceptedNew: 0, formalSignoff: '453/1229' };
}
