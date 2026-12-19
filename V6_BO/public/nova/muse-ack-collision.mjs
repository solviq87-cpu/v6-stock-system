// ack/回读碰撞契约判定层（FN100 / FD064 / FD086，2026-12-19）。
// 背景：三处业务字段与信封拒绝词表同名碰撞——
//   FN100 conditions[].ok=false（业务条件未满足）被全量拒绝判定误杀；
//   FD064 ack state='approved' 非写终态词、回读 stats.pending 为计数
//         而非信封 pending 数组；
//   FD086 ack revoked=true（撤销已生效）被强负标志判 rejected。
// 本层只做判定，不改共享 gate/写链、不接正式入口、不发真实请求：
// - 仅「编号 + 精确路径 + 精确值域 + 目标绑定 + 回读一致」全满足，
//   才认作契约形态匹配；只剔除碰撞叶字段后余部仍过拒绝/模拟判定
//   真源（muse-wiring-state），嵌套同名/变体键/额外拒绝一律不洗白；
// - 契约未经主工程确认前（opts.contractConfirmed !== true）一律
//   fail-closed 报 pending-backend-contract，形态匹配也不报成功，
//   前端不自行放宽；确认后也只报本层判定，countsAsReal 恒 false、
//   formallyAcceptedNew 恒 0，真实回包与正式签收不在本层冒充。
import { payloadRejection, simulatedMarker, hasRevokedRow, rowRejection }
  from './muse-wiring-state.mjs';

export const ACK_COLLISION_IDS = Object.freeze(['FN100', 'FD064', 'FD086']);

export const ACK_COLLISION_CONTRACT = Object.freeze({
  FN100: Object.freeze({
    route: '/api/research/learning-runtime', method: 'GET', phase: 'payload',
    collisionPaths: Object.freeze(['conditions[].ok']),
    rule: 'conditions[] 每项 name/key 唯一非空、ok/met 至少一布尔且同现须一致；'
      + 'runtimeReady 须与全部条件满足一致，ok=false 是未满足非信封拒绝',
  }),
  FD064: Object.freeze({
    route: '/api/lock/pending-approve', readbackRoute: '/api/lock/pending-list',
    method: 'POST', phase: 'ack+readback',
    collisionPaths: Object.freeze(['ack.state', 'readback.stats.pending']),
    rule: 'allow=true 时 ack.state 须恰为 approved 且 req/allow 绑定写入；'
      + '回读 list 不含目标 req 且 stats.pending 为非负整数并等于 list 行数；'
      + 'allow=false 的 state 值域未登记，fail-closed 待主工程定契约',
  }),
  FD086: Object.freeze({
    route: '/api/lock/revoke', readbackRoute: '/api/lock/devices',
    method: 'POST', phase: 'ack+readback',
    collisionPaths: Object.freeze(['ack.revoked']),
    rule: 'ack.revoked 须恰为 true 且 removed=true、id 绑定写入目标；'
      + '回读 items 不含目标 id 且行 id 唯一非空',
  }),
});

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype ||
   Object.getPrototypeOf(v) === null);
const nonEmptyStr = (v) => typeof v === 'string' && v.length > 0 &&
  v === v.trim();
const nonNegInt = (v) => Number.isSafeInteger(v) && v >= 0;

// 深层纯数据校验：只收 JSON 形（plain 对象/数组/有限数/字符串/布尔/null）。
// 访问器、Symbol/不可枚举键、类实例、Map/Set、循环、undefined/bigint/
// 函数一律拒绝且不触发 getter——隐藏字段不得绕过余部扫描。
function plainDataIssue(v, depth = 0, seen = new Set()) {
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? null : 'non-finite-number';
  if (!v || typeof v !== 'object' || depth > 12) return 'non-plain-data';
  if (seen.has(v)) return 'cyclic-payload';
  seen.add(v);
  try {
    if (Array.isArray(v)) {
      if (Reflect.ownKeys(v).some((k) => typeof k === 'symbol'))
        return 'symbol-key';
      for (let i = 0; i < v.length; i++) {
        const d = Object.getOwnPropertyDescriptor(v, i);
        if (!d || !('value' in d)) return 'accessor-or-hole';
        const issue = plainDataIssue(d.value, depth + 1, seen);
        if (issue) return issue;
      }
      return null;
    }
    if (!isPlain(v)) return 'non-plain-object';
    for (const k of Reflect.ownKeys(v)) {
      if (typeof k === 'symbol') return 'symbol-key';
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d) || !d.enumerable) return 'hidden-or-accessor-key';
      const issue = plainDataIssue(d.value, depth + 1, seen);
      if (issue) return issue;
    }
    return null;
  } finally { seen.delete(v); }
}

const clone = (v) => JSON.parse(JSON.stringify(v));

// 余部全扫：全量拒绝 + 模拟标记 + 业务集合行强吊销/强拒绝逐节点。
// conditions/list/items 等集合键会让全量判定放过行内 revoked，须补扫，
// 否则剔除碰撞叶字段会连带洗白行内真拒绝。
function remainderIssue(out) {
  const rej = payloadRejection(out);
  if (rej) return `remainder-rejected:${rej}`;
  if (simulatedMarker(out)) return 'remainder-simulated';
  if (hasRevokedRow(out)) return 'remainder-revoked-row';
  const stack = [out];
  while (stack.length) {
    const node = stack.pop();
    if (Array.isArray(node)) { stack.push(...node); continue; }
    if (!isPlain(node)) continue;
    if (rowRejection(node)) return 'remainder-row-rejected';
    stack.push(...Object.values(node));
  }
  return null;
}

// 只剔除登记的碰撞叶字段（精确路径+值域），返回 gate 副本；
// 值域外、矛盾组合或余部仍被拒绝/带模拟标记时不发副本（payload:null）。
// 副本仅供信封 gate 判定，业务证据仍以原载荷为准，原载荷不修改。
export function sanitizeAckCollision(id, phase, payload) {
  const fail = (invalid) => ({ payload: null, stripped: [], invalid });
  if (!ACK_COLLISION_IDS.includes(id)) return fail(['unknown-id']);
  const issue = plainDataIssue(payload);
  if (issue || !isPlain(payload)) return fail([issue ?? 'payload-not-object']);
  const out = clone(payload);
  const stripped = [];
  if (id === 'FN100') {
    if (phase !== 'payload' || !Array.isArray(out.conditions))
      return fail(['conditions-not-array']);
    for (const row of out.conditions) {
      if (!isPlain(row)) return fail(['conditions-row-not-object']);
      if (typeof row.ok === 'boolean' && typeof row.met === 'boolean' &&
          row.ok !== row.met) return fail(['conditions-ok-met-disagree']);
      if (Object.is(row.ok, false)) { delete row.ok; stripped.push('conditions[].ok'); }
      else if ('ok' in row && row.ok !== true)
        return fail(['conditions-ok-not-boolean']);
    }
  } else if (id === 'FD064' && phase === 'ack') {
    if (out.state === 'approved') {
      if (Object.is(out.allow, false)) return fail(['state-approved-but-allow-false']);
      delete out.state; stripped.push('ack.state');
    } else if ('state' in out) return fail(['ack-state-out-of-domain']);
  } else if (id === 'FD064' && phase === 'readback') {
    if (!isPlain(out.stats) || !nonNegInt(out.stats.pending))
      return fail(['stats-pending-not-nonneg-int']);
    if (Array.isArray(out.list) && out.stats.pending !== out.list.length)
      return fail(['stats-pending-ne-list-length']);
    delete out.stats.pending; stripped.push('readback.stats.pending');
  } else if (id === 'FD086' && phase === 'ack') {
    if (out.revoked === true) {
      if (out.removed !== true) return fail(['revoked-without-removed']);
      delete out.revoked; stripped.push('ack.revoked');
    } else if ('revoked' in out) return fail(['revoked-not-true']);
  } else return fail(['phase-not-in-contract']);
  const issue2 = remainderIssue(out);
  if (issue2) return fail([issue2]);
  return { payload: out, stripped, invalid: [] };
}

const verdict = (id, state, issues, extra = {}) => ({
  id, ok: false, state, issues, collision: [],
  contractShape: 'mismatch', contractConfirmed: false,
  proof: 'contract-judgement-only', countsAsReal: false,
  formallyAcceptedNew: 0, ...extra,
});

// 形态全匹配后的统一收口：未确认契约不报成功；确认后才 ok。
function shapeMatch(id, businessState, collision, opts, extra = {}) {
  const confirmed = opts?.contractConfirmed === true;
  const positive = businessState === 'ready' || businessState === 'approved' ||
    businessState === 'revoked';
  if (!confirmed)
    return verdict(id, 'pending-backend-contract',
      ['ack/回读契约待主工程确认，前端不自行放宽'],
      { collision, contractShape: 'match', businessState, ...extra });
  return verdict(id, businessState, [],
    { ok: positive, collision, contractShape: 'match',
      contractConfirmed: true, businessState, ...extra });
}

// FN100 研究运行条件：未满足/冲突是业务结论，不是信封 error。
export function judgeFN100(payload, opts = {}) {
  const id = 'FN100';
  const issue = plainDataIssue(payload);
  if (issue || !isPlain(payload))
    return verdict(id, 'invalid', [issue ?? 'payload-not-object']);
  if ('ok' in payload && payload.ok !== true)
    return verdict(id, 'rejected', ['top-ok-not-true']);
  if (typeof payload.runtimeReady !== 'boolean')
    return verdict(id, 'invalid', ['runtimeReady-not-boolean']);
  if (!Array.isArray(payload.conditions) || payload.conditions.length === 0)
    return verdict(id, 'invalid', ['conditions-missing-or-empty']);
  const names = new Set(); const unmet = [];
  for (const row of payload.conditions) {
    if (!isPlain(row)) return verdict(id, 'invalid', ['conditions-row-not-object']);
    const name = row.name ?? row.key;
    if (!nonEmptyStr(name) ||
        (row.name != null && row.key != null && row.name !== row.key))
      return verdict(id, 'invalid', ['conditions-name-missing-or-ambiguous']);
    if (names.has(name)) return verdict(id, 'invalid', ['conditions-name-duplicate']);
    names.add(name);
    const vals = [row.ok, row.met].filter((v) => v !== undefined);
    if (!vals.length || vals.some((v) => typeof v !== 'boolean') ||
        new Set(vals).size > 1)
      return verdict(id, 'invalid', ['conditions-ok-met-invalid']);
    if (vals[0] === false) unmet.push(name);
  }
  const clean = sanitizeAckCollision(id, 'payload', payload);
  if (!clean.payload)
    return verdict(id, 'rejected', clean.invalid);
  const collision = unmet.length ? ['conditions[].ok'] : [];
  if (payload.runtimeReady && unmet.length)
    return verdict(id, 'conflict',
      [`runtimeReady但条件未满足:${unmet.join(',')}`],
      { collision, contractShape: 'match', unmet,
        contractConfirmed: opts?.contractConfirmed === true });
  if (!payload.runtimeReady && !unmet.length)
    return verdict(id, 'conflict', ['条件全满足但runtimeReady=false'],
      { collision, contractShape: 'match', unmet,
        contractConfirmed: opts?.contractConfirmed === true });
  return shapeMatch(id, payload.runtimeReady ? 'ready' : 'not-ready',
    collision, opts, { unmet });
}

function bodyIssue(body, fields) {
  const issue = plainDataIssue(body);
  if (issue || !isPlain(body)) return issue ?? 'body-not-object';
  const allowed = new Set([...fields, 'idempotencyKey']);
  if (Object.keys(body).some((k) => !allowed.has(k))) return 'body-extra-field';
  return null;
}

// FD064 审批 ack + pending-list 回读：state/stats.pending 双碰撞。
export function judgeFD064(input, opts = {}) {
  const id = 'FD064';
  const { body, ack, readback } = isPlain(input) ? input : {};
  const bi = bodyIssue(body, ['req', 'allow']);
  if (bi) return verdict(id, 'invalid', [bi]);
  if (!nonEmptyStr(body.req) || typeof body.allow !== 'boolean')
    return verdict(id, 'invalid', ['body-req-allow-invalid']);
  for (const [phase, p] of [['ack', ack], ['readback', readback]]) {
    const issue = plainDataIssue(p);
    if (issue || !isPlain(p)) return verdict(id, 'invalid', [`${phase}:${issue ?? 'not-object'}`]);
    if (p.ok !== true) return verdict(id, 'rejected', [`${phase}-ok-not-true`]);
  }
  if (ack.req !== body.req || ack.allow !== body.allow)
    return verdict(id, 'invalid', ['ack-not-bound-to-req-allow']);
  if ('name' in ack && !nonEmptyStr(ack.name))
    return verdict(id, 'invalid', ['ack-name-invalid']);
  if (Object.is(body.allow, false))
    return verdict(id, ack.state === 'approved' ? 'invalid'
      : 'pending-backend-contract',
      [ack.state === 'approved' ? 'state-approved-but-allow-false'
        : 'allow=false的ack.state值域未登记']);
  if (ack.state !== 'approved')
    return verdict(id, 'invalid', ['ack-state-not-approved']);
  if (!Array.isArray(readback.list) ||
      readback.list.some((r) => !isPlain(r) || !nonEmptyStr(r.req)))
    return verdict(id, 'invalid', ['readback-list-invalid']);
  const reqs = readback.list.map((r) => r.req);
  if (new Set(reqs).size !== reqs.length)
    return verdict(id, 'invalid', ['readback-list-duplicate-req']);
  if ('recent' in readback && !Array.isArray(readback.recent))
    return verdict(id, 'invalid', ['readback-recent-not-array']);
  if (!isPlain(readback.stats) || !nonNegInt(readback.stats.pending))
    return verdict(id, 'invalid', ['stats-pending-not-nonneg-int']);
  if (readback.stats.pending !== readback.list.length)
    return verdict(id, 'invalid', ['stats-pending-ne-list-length']);
  for (const [phase, p] of [['ack', ack], ['readback', readback]]) {
    const clean = sanitizeAckCollision(id, phase, p);
    if (!clean.payload) return verdict(id, 'rejected', clean.invalid);
  }
  if (reqs.includes(body.req))
    return verdict(id, 'postcondition-failed', ['readback-still-contains-req'],
      { collision: ['ack.state', 'readback.stats.pending'],
        contractShape: 'match',
        contractConfirmed: opts?.contractConfirmed === true });
  return shapeMatch(id, 'approved',
    ['ack.state', 'readback.stats.pending'], opts);
}

// FD086 撤销 ack + devices 回读：revoked 强负标志碰撞。
export function judgeFD086(input, opts = {}) {
  const id = 'FD086';
  const { body, ack, readback } = isPlain(input) ? input : {};
  const bi = bodyIssue(body, ['id']);
  if (bi) return verdict(id, 'invalid', [bi]);
  if (!nonEmptyStr(body.id)) return verdict(id, 'invalid', ['body-id-invalid']);
  for (const [phase, p] of [['ack', ack], ['readback', readback]]) {
    const issue = plainDataIssue(p);
    if (issue || !isPlain(p)) return verdict(id, 'invalid', [`${phase}:${issue ?? 'not-object'}`]);
    if (p.ok !== true) return verdict(id, 'rejected', [`${phase}-ok-not-true`]);
  }
  if (ack.id !== body.id) return verdict(id, 'invalid', ['ack-not-bound-to-id']);
  if (ack.removed !== true) return verdict(id, 'invalid', ['ack-removed-not-true']);
  if (ack.revoked !== true) return verdict(id, 'invalid', ['ack-revoked-not-true']);
  if (!Array.isArray(readback.items) ||
      readback.items.some((r) => !isPlain(r) || !nonEmptyStr(r.id)))
    return verdict(id, 'invalid', ['readback-items-invalid']);
  const ids = readback.items.map((r) => r.id);
  if (new Set(ids).size !== ids.length)
    return verdict(id, 'invalid', ['readback-items-duplicate-id']);
  const clean = sanitizeAckCollision(id, 'ack', ack);
  if (!clean.payload) return verdict(id, 'rejected', clean.invalid);
  const rbIssue = remainderIssue(readback);
  if (rbIssue) return verdict(id, 'rejected', [rbIssue]);
  if (ids.includes(body.id))
    return verdict(id, 'postcondition-failed', ['readback-still-contains-id'],
      { collision: ['ack.revoked'], contractShape: 'match',
        contractConfirmed: opts?.contractConfirmed === true });
  return shapeMatch(id, 'revoked', ['ack.revoked'], opts);
}

export function judgeAckCollision(id, input, opts = {}) {
  if (id === 'FN100') return judgeFN100(input, opts);
  if (id === 'FD064') return judgeFD064(input, opts);
  if (id === 'FD086') return judgeFD086(input, opts);
  return verdict(typeof id === 'string' ? id : null, 'invalid', ['unknown-id']);
}

export function ackCollisionSummary() {
  return { ids: [...ACK_COLLISION_IDS], total: ACK_COLLISION_IDS.length,
    collisionPaths: ACK_COLLISION_IDS.flatMap(
      (id) => ACK_COLLISION_CONTRACT[id].collisionPaths),
    defaultState: 'pending-backend-contract',
    note: '判定层已备；主工程确认契约并接正式入口、真实回包逐条核对前不计完成',
    countsAsReal: false, formallyAcceptedNew: 0 };
}
