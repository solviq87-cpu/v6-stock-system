// 实质整改第三批：partial715 中可独立补闭环部分。
// 1) FD 逐卡：40 卡按其 routes 绑定 FIELD_BINDINGS 字段规格，逐卡校验回包
//    （类型/值域/跨字段复核复用 field-semantics 真源），缺路由回包如实 missing。
// 2) 真实回包模拟契约核：模拟回包只验契约形状，simulated=true 恒标注，
//    绝不计入真实回包验收/签收；真实回包走同一 validateCardPayload 入口。
// 3) 写闭环隔离：内存隔离存储 + planWrite 真源 + 二次确认 + 幂等键 +
//    回读严格核对；不发真实请求、不碰真实账户，apply 由调用方注入隔离实现。
// 4) 正式入口集成候选：candidateEntryPlan 给出市场→池→个股→K线 的
//    候选集成清单（路由/权限/参数/字段数），供主工程集成，不切生产入口。
// 5) RT095 口径如实：期望 V 与现行 EDIT_ONLY 冲突，安全优先不放开，
//    状态恒报 conflict-pending-main，待主工程裁决。
import {deviceTiming} from './device-timing.mjs';
import { CARD_REGISTRY, FIELD_BINDINGS } from './muse-wiring-registry.mjs';
import { checkCandidateField } from './muse-p2a-complex52.mjs';
import { observationSimulated } from './muse-wiring-state.mjs';
import { planCardQuery } from './muse-wiring-cards.mjs';
import { permissionFor, normalizeRole } from './muse-wiring-permissions.mjs';
import { validateFieldValue, validateFieldSet } from './muse-wiring-field-semantics.mjs';
import { planWrite, writeVerification, WRITE_READBACK_ROUTES } from './muse-wiring-write.mjs';
import { businessRejection, strictReadbackMatch } from './muse-wiring-runtime.mjs';
import { stripSensitive } from './muse-wiring-sensitive.mjs';
import { validateEnvelope } from './muse-wiring-envelope.mjs';

const cardById = new Map(CARD_REGISTRY.map(c => [c.id, c]));
const getPath = (obj, path) => String(path).split('.').reduce(
  (o, k) => (o == null ? undefined : o[k.replace(/\[\]$/, '')]), obj);
const getPathValues = (obj, path) => {
  let vals = [obj];
  for (const k of String(path).split('.')) {
    const isArr = k.endsWith('[]');
    const key = k.replace(/\[\]$/, '');
    const next = [];
    for (const v of vals) {
      const got = v == null ? undefined : v[key];
      if (isArr) { if (Array.isArray(got)) next.push(...got); }
      else next.push(got);
    }
    vals = next;
  }
  return vals;
};

/** 逐卡 FD 规格：卡 routes 命中的全部字段绑定（method+path+field 唯一）。 */
export function fdSpecsForCard(cardId) {
  const card = cardById.get(cardId);
  if (!card) return null;
  const routes = new Set(card.routes || []);
  const seen = new Set();
  return FIELD_BINDINGS.filter(f => f.method === 'GET' && routes.has(f.path) &&
      !seen.has(f.path + ' ' + f.field) && seen.add(f.path + ' ' + f.field))
    .map(f => ({ id: `${f.method} ${f.path} ${f.field}`, method: f.method,
      route: f.path, path: f.field, type: f.type, permission: f.permission }));
}

export function fdCardCoverage() {
  const perCard = CARD_REGISTRY.map(c => ({ cardId: c.id, name: c.name,
    routes: (c.routes || []).length, fields: fdSpecsForCard(c.id).length }));
  return { cards: perCard.length,
    cardsWithFields: CARD_REGISTRY.filter(c => FIELD_BINDINGS.some(f => (c.routes||[]).includes(f.path))).length,
    totalFieldBindings: FIELD_BINDINGS.length, perCard,
    note: '逐卡字段绑定来自契约真源；无字段绑定的卡如实列 0，不虚构' };
}

/** 逐卡回包校验：payloadByRoute={route:payload}。缺回包=missing 不假成功，
 *  业务拒绝=rejected，字段异常=invalid，全部通过也只到 partial（真实性未验）。 */
// Exact contract paths only. A mismatched formula does not tell us which
// operand was wrong. Keep the raw response and isolate the related fields.
const formulaFields = new Map([
  ['positionPct=market/capital*100',['summary.positionPct','summary.market','summary.capital']],
  ['totalBalance=rz+rq',['totalBalance','rzBalance','rqBalance'].map(k=>'external.items.margin.'+k)],
  ['preRate=preN/sealedN*100',['preRate','sealedN','preN']]
]);

export function validateCardPayload(cardId, payloadByRoute = {}, ctx = {}, skippedRoutes = null) {
  const card = cardById.get(cardId);
  if (!card) return { cardId, state: 'unknown-card', fields: [], issues: ['卡片不存在'] };
  const specs = fdSpecsForCard(cardId);
  const fields = []; const issues = []; let missingRoutes = 0;
  for (const route of card.routes || []) {
    const routeSpecs = specs.filter(s => s.route === route);
    if (skippedRoutes?.has(route)) {
      // A skipped route does not count as a missing request. Keep the
      // contract denominator even when no payload has been supplied.
      const supplied = payloadByRoute?.[route];
      for (const s of routeSpecs) {
        const diagnostic = supplied != null && !s.path.includes('[]')
          ? validateFieldValue(s, getPath(supplied, s.path), ctx).state : null;
        const state = supplied == null ? 'missing'
          : ['stale','future'].includes(diagnostic) ? diagnostic : 'skipped';
        fields.push({ ...s, state, valid: false, issues: [] });
      }
      continue;
    }
    const payload = payloadByRoute?.[route];
    if (payload === undefined || payload === null) {
      missingRoutes++;
      for (const s of routeSpecs) fields.push({ ...s, state: 'missing', issues: ['无回包'] });
      issues.push(`${route} 无回包（${routeSpecs.length} 字段 missing）`);
      continue;
    }
    if (businessRejection(payload) || observationSimulated(route, payload)) {
      for (const s of routeSpecs) fields.push({ ...s, state: 'rejected', issues: ['业务拒绝/ok=false'] });
      issues.push(`${route} 业务拒绝，不显正常`);
      continue;
    }
    const first = fields.length;
    const setCheck = validateFieldSet(payload, routeSpecs, ctx);
    for (const i of setCheck.issues) issues.push(`${route} ${i.rule}: ${i.detail}`);
    for (const s of routeSpecs) {
      const candidate = checkCandidateField(route, s.path, payload, ctx);
      if (candidate) {
        const state = candidate.state === 'consumed' ? 'ok'
          : candidate.state === 'blocked' ? 'rejected' : candidate.state;
        fields.push({ ...s, state, valid: state === 'ok' || state === 'ok-empty', issues: candidate.issues });
        continue;
      }
      // Only viewer grants expire on inactivity. No editor placeholder or
      // empty list counts as evidence for a viewer's remaining hours.
      if (route === '/api/lock/devices' && s.path === 'items[].idleLeftHours') {
        const {items, idleAsOf: at, viewIdleHours: limit} = payload;
        const rows = Array.isArray(items) ? Array.from(items) : [];
        const views = rows.filter(r => r?.role === 'view');
        const missing = !views.length || !at || limit == null || views.some(r => r.idleLeftHours == null);
        const now = ctx.now ?? Date.now();
        const ok = !missing && rows.every(r => deviceTiming(r,payload,now).valid);
        fields.push({...s, state: ok ? 'ok' : missing ? 'missing' : 'invalid', valid: ok,
          issues: ok ? [] : [missing ? '缺少只读授权或计时时点' : '设备身份、期限或剩余小时与活动时间不符']});
        continue;
      }
      if (s.path.includes('[]')) {
        const vals = getPathValues(payload, s.path);
        if (!vals.length) { fields.push({ ...s, state: 'missing', valid: false, issues: ['数组为空/缺失'] }); continue; }
        const vs = vals.map(val => s.path.endsWith('[]') && val && typeof val === 'object'
          ? { state: 'ok', valid: true, issues: [] }
          : validateFieldValue(s, val, ctx));
        const bad = vs.find(v => v.state !== 'ok');
        fields.push({ ...s, state: bad ? bad.state : 'ok', valid: !bad,
          issues: bad ? bad.issues : [] });
        continue;
      }
      const v = validateFieldValue(s, getPath(payload, s.path), ctx);
      fields.push({ ...s, state: v.state, valid: v.valid, issues: v.issues });
    }
    for (const issue of setCheck.issues) {
      const affected = formulaFields.get(issue.rule);
      if (!affected) continue;
      for (const f of fields.slice(first)) {
        if (f.state !== 'ok' || !affected.includes(f.path)) continue;
        f.state = 'conflict';
        f.valid = false;
        f.issues = [issue.rule];
      }
    }
  }
  const count = st => fields.filter(f => f.state === st).length;
  const summary = { total: fields.length, ok: count('ok'), missing: count('missing'),
    invalid: count('invalid'), rejected: count('rejected'),
    stale: count('stale'), future: count('future') };
  if (count('conflict')) summary.conflict = count('conflict');
  const state = summary.total === 0 ? 'no-field-bindings'
    : summary.rejected > 0 ? 'rejected'
    : summary.missing === summary.total ? 'missing'
    : summary.invalid > 0 || issues.length ? 'invalid'
    : summary.missing > 0 || missingRoutes > 0 ? 'partial-missing' : 'partial';
  return { cardId, name: card.name, state, summary, missingRoutes, fields, issues,
    level: 'partial', note: '契约形状/语义校验通过不等于后端数值真实，真实回包逐卡验收归主工程' };
}

/** 模拟契约核：mock 回包验形状，恒 simulated，禁止冒充真实回包。 */
export function simulateContract(cardId, mockByRoute = {}, ctx = {}) {
  const r = validateCardPayload(cardId, mockByRoute, ctx);
  return { ...r, simulated: true, countsAsReal: false,
    note: '模拟回包仅验契约形状，不计真实回包验收、不计签收' };
}

/** 写闭环隔离执行器：确认→planWrite→幂等→apply(隔离注入)→回读严格核对。
 * batch70 L10-09：可配置超时（timeoutMs，默认 10s，apply+readback
 * 合计）、canonical digest（键序无关，含嵌套）、records TTL
 * （recordTtlMs，默认 30 分钟）与上限（maxRecords，默认 1000，
 * 超限淘汰最旧）、异常/超时统一 unknown+禁止换键、结果恒机器标注
 * isolated:true / proof:'isolated' / countsAsReal:false。
 * 别名 applyTimeoutMs/ttlMs/maxEntries 亦可。now 可注入便于测试。 */
export function createIsolatedWriteLoop(input = {}) {
  // batch94: null 入参此前解构 TypeError,降空配置(apply/readback
  // 未注入时 execute 如实 missing,不假执行)。
  const { apply, readback, timeoutMs, applyTimeoutMs, recordTtlMs,
    ttlMs, maxRecords, maxEntries, now = () => Date.now() } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  const records = new Map();
  const inFlight = new Map();
  const clone = (v) => { try { return JSON.parse(JSON.stringify(v)); } catch { return v; } };
  // batch94: 配置天文值此前 timeout/ttl 钳到 24.8 天、records
  // 上限 1e15 使幂等记录近乎无限堆积;钳 timeout 120 秒、
  // ttl 24 小时、cap 十万(默认口径不变)。
  const clampMs = (v, dflt, ceil) => Number.isFinite(v) && v > 0
    ? Math.min(v, ceil) : dflt;
  const timeout = clampMs(timeoutMs ?? applyTimeoutMs, 10000, 120000);
  const recordTtl = clampMs(recordTtlMs ?? ttlMs, 30 * 60 * 1000,
    24 * 3600 * 1000);
  const cap = Number.isFinite(maxRecords ?? maxEntries) &&
      (maxRecords ?? maxEntries) >= 1
    ? Math.min(Math.floor(maxRecords ?? maxEntries), 100000) : 1000;
  const nowMs = () => { try { const t = now(); return Number.isFinite(t) ? t : Date.now(); }
    catch { return Date.now(); } };
  // canonical 序列化：对象键递归排序，数组保序；与服务端
  // canonicalJson 对 JSON 安全值同口径（plan.body 为 JSON 安全）。
  const canonical = (v) => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
    if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
    return `{${Object.keys(v).sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  };
  const digest = (route, body) => canonical({ route, body });
  const tag = (o) => ({ ...o, isolated: true, proof: 'isolated',
    countsAsReal: false });
  const prune = () => {
    const t = nowMs();
    for (const [k, rec] of records)
      if (t >= rec.expiresAt) records.delete(k);
  };
  const remember = (scope, d, outcome) => {
    prune();
    records.delete(scope);
    while (records.size >= cap)
      records.delete(records.keys().next().value); // 淘汰最旧
    records.set(scope, { digest: d, outcome: clone(outcome),
      expiresAt: nowMs() + recordTtl });
  };
  return {
    async execute(input = {}) {
      const { route, role, body, confirmed, idempotencyKey, subject } =
        input && typeof input === 'object' && !Array.isArray(input)
          ? input : {};
      if (confirmed !== true) return tag({ ok: false, state: 'needs-confirm' });
      if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._-]{8,128}$/.test(idempotencyKey))
        return tag({ ok: false, state: 'rejected', reason: '幂等键必填（8-128 字符）' });
      const plan = planWrite({ route, role, body });
      if (!plan.ok) return tag({ ok: false, state: 'rejected', reason: plan.reason });
      if (route === '/api/opportunity-radar/receiver' && plan.body.action === 'read')
        return tag({ ok: false, state: 'rejected', reason: 'receiver-read-not-a-write' });
      if (route === '/api/paper' && plan.body.accountId == null)
        return tag({ ok: false, state: 'rejected', reason: 'paper 动作缺少 accountId' });
      const frozenBody = clone(plan.body);
      if (typeof subject !== 'string' || !subject)
        return tag({ ok: false, state: 'rejected', reason: '主体必填，匿名不执行/不重放' });
      const scope = `${subject}\n${route}\n${idempotencyKey}`;
      const d = digest(route, frozenBody);
      prune();
      const prev = records.get(scope);
      if (prev) return prev.digest === d
        ? tag({ ...clone(prev.outcome), replayed: true })
        : tag({ ok: false, state: 'conflict', reason: '同幂等键异载荷，拒绝执行' });
      if (inFlight.has(scope)) {
        const pend = inFlight.get(scope);
        if (pend.digest !== d) return tag({ ok: false, state: 'conflict', reason: '同幂等键异载荷，拒绝执行' });
        return tag({ ...clone(await pend.promise), replayed: true });
      }
      if (typeof apply !== 'function' || typeof readback !== 'function')
        return tag({ ok: false, state: 'missing', reason: '隔离 apply/readback 未注入，不假执行' });
      const run = (async () => {
        let outcome;
        const ctrl = new AbortController();
        let timer = null;
        const work = (async () => {
          const applied = await apply(route, clone(frozenBody),
            { signal: ctrl.signal, idempotencyKey });
          ctrl.signal.throwIfAborted(); // A late acknowledgement must not start a read after timeout.
          const ackEnv = validateEnvelope(applied, { kind: 'ack' });
          if (!applied || typeof applied !== 'object' || businessRejection(applied) || !ackEnv.ok) {
            return { ok: false, state: 'rejected', reason: 'ack 无正向证据/业务拒绝，不报成功' };
          }
          const back = await readback(WRITE_READBACK_ROUTES[route] || route,
            clone(frozenBody),
            { signal: ctrl.signal, idempotencyKey, ack: clone(applied) });
          // H1 隔离写闭环与 executeWrite 共用 writeVerification overlay
          const post = writeVerification(route, frozenBody, back, applied);
          return businessRejection(back) || !post.ok ||
            !(strictReadbackMatch(frozenBody, back) || post.sufficient === true)
            ? { ok: false, state: 'readback-mismatch', reason: '回读不一致，不报成功',
                note: 'apply 已执行，禁止换键重写；同键重试查终态' }
            : { ok: true, state: 'verified-isolated', readback: stripSensitive(back),
                note: '隔离环境写回读闭环；真实后端写实调未验，不计签收' };
        })();
        work.catch(() => {}); // 超时后迟到拒绝不产生 unhandledRejection
        try {
          outcome = await Promise.race([work, new Promise((_, rej) => {
            timer = setTimeout(() => {
              ctrl.abort();
              rej(Object.assign(new Error('isolated-write-timeout'),
                { code: 'timeout' }));
            }, timeout);
          })]);
        } catch (e) {
          outcome = { ok: false, state: 'unknown',
            reason: e?.code === 'timeout'
              ? 'isolated-write-timeout' : 'apply/readback 异常结果未知',
            note: '结果未知，禁止换键重写；同键重试查终态，先核对是否已落库' };
        } finally { if (timer) clearTimeout(timer); }
        outcome = tag(outcome);
        remember(scope, d, outcome);
        return clone(outcome);
      })();
      inFlight.set(scope, { digest: d, promise: run });
      try { return clone(await run); } finally { inFlight.delete(scope); }
    },
    size: () => { prune(); return records.size; },
  };
}

/** 正式入口集成候选清单：市场→池→个股→K线 四步的路由/权限/字段数。 */
export function candidateEntryPlan(role = 'unknown', code = '600000') {
  // 05: 缺省/空/非法角色统一 unknown，不冒充 view 出请求计划。
  role = normalizeRole(role);
  const steps = [
    { step: 'market', label: '市场', cardId: 'C01' },
    { step: 'pools', label: '股票池', cardId: 'C03' },
    { step: 'stock', label: '个股', cardId: 'C06' },
    { step: 'kline', label: 'K线依据', cardId: 'C06' },
  ];
  return { role, code, productionSwitch: false,
    note: '候选集成清单供主工程集成到正式入口；本分支不切生产入口',
    steps: steps.map(s => {
      let plan; try { plan = planCardQuery(s.cardId, { code }, role); }
      catch { plan = { requests: [], skipped: [{ reason: '卡片不存在' }] }; }
      return { ...s, requests: plan.requests, skipped: plan.skipped,
        fdFields: fdSpecsForCard(s.cardId)?.length ?? 0 };
    }) };
}

/** RT095 口径如实：不放开、不冒充已解决。 */
export function rt095Status() {
  const view = permissionFor('view', 'GET', '/api/shortline');
  const edit = permissionFor('edit', 'GET', '/api/shortline');
  return { id: 'RT095', route: '/api/shortline', expectedRole: 'V',
    viewAllowed: view.allow, editAllowed: edit.allow,
    state: view.allow ? 'resolved-view-allowed' : 'conflict-pending-main',
    note: view.allow
      ? '查看角色可达，与期望 V 一致'
      : '期望 V 与主工程联检「查看者不查编辑池（短线信号）」冲突；安全优先维持 EDIT_ONLY，待主工程裁决，不擅自放开、不计已解决' };
}

export function closureBatch3Summary() {
  const cov = fdCardCoverage();
  return { cards: cov.cards, cardsWithFields: cov.cardsWithFields,
    fieldBindings: cov.totalFieldBindings, rt095: rt095Status().state,
    level: 'partial',
    note: 'partial715 可独立部分补闭环（FD逐卡/模拟契约/写隔离/入口候选）；真实回包/真机/盘中/正式签收未验' };
}
