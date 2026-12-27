import { retiredOwnerItem } from './muse-wiring-permissions.mjs';
// P3-A 入口异步展示适配（中央集成路5，2026-12-19，#1149 本地源）。
// 范围：已接 19（lockDryRun4+queryRead15，候选页已异步展示）
// + 内部 50（pool35+sensitive15，候选页此前只有同步贴标、
// p3a58 描述符，未跑异步隔离环展示）= 69 条。simple12 与
// external8 不在此列，不冒充已覆盖。
// 本文件只新增 P3-A 自有模块+专项测试，不改共享 candidate/hub：
// 派发函数由中央接线时注入（19→dispatchP3aWriteIsolated，
// 50→dispatchP3a58Isolated），本模块不 import hub/candidate、
// 无 fetch/XHR/beacon/WebSocket，零真实 POST、零真实通知/账户写。
// 唯一判定口径（防双判定）：sensitive15 经 write 路由状态为
// pending-backend-contract、经 p3a58 路由为 isolated-ok，两者
// writeState 均为 pending-backend-contract；入口展示只认
// p3a58 路由结果，write 路由结果喂入一律 route-mismatch 未判定，
// 禁止同页并列两套状态。pool35 经 p3a58 委托既有写环，不双跑。
// 展示只出白名单标量：fieldValue/ack/stats/note/reason/calls
// 明细（含 mock 路由与幂等键）一律不回显，calls 数组只折算次数。
// ok 仅表隔离环证据，proof:'isolated'、countsAsReal:false、
// realPost:false、signoffDelta:0，永不报真实写完成、不计签收。
// 现状如实：本模块就绪 ≠ 候选页已展示 50；候选页异步展示仍
// 19/69，50 条待中央改共享 candidate 接入本适配后才算入口覆盖。
import { P3A19_LOCK_IDS, P3A19_QUERY_IDS }
  from './muse-p3a19-write-contract.mjs';
import { P3A50_POOL35_IDS, P3A50_INTERNAL50_IDS,
  P3A50_POOL35_CASES }
  from './muse-p3a50-task11-pool35.mjs';
import { P3A58_SENSITIVE15_IDS }
  from './muse-p3a58-sensitive-isolated.mjs';
import { ownClaimValue } from './muse-p3a-role-gate.mjs';
// 中央集成判定真源：ack/回读拒绝信封不展示 ok。
import { payloadRejection } from './muse-wiring-state.mjs';

export const P3A69_WIRED19_IDS = Object.freeze(
  [...P3A19_LOCK_IDS, ...P3A19_QUERY_IDS]);
export const P3A69_INTERNAL50_IDS = Object.freeze(
  [...P3A50_INTERNAL50_IDS]);
export const P3A69_IDS = Object.freeze(
  [...P3A69_WIRED19_IDS, ...P3A69_INTERNAL50_IDS]);

const TIER = new Map([
  ...P3A19_LOCK_IDS.map((id) => [id, 'lockDryRun']),
  ...P3A19_QUERY_IDS.map((id) => [id, 'queryRead']),
  ...P3A50_POOL35_IDS.map((id) => [id, 'poolResponse']),
  ...P3A58_SENSITIVE15_IDS.map((id) => [id, 'sensitive15']),
]);
const TIER_LABEL = Object.freeze({
  lockDryRun: '锁干跑', queryRead: '查询只读',
  poolResponse: '股票池响应契约', sensitive15: '敏感配置隔离',
});
const GROUP = new Map([
  ...P3A69_WIRED19_IDS.map((id) => [id, 'wired19']),
  ...P3A69_INTERNAL50_IDS.map((id) => [id, 'internal50']),
]);
const EXPECTED_ROUTE = Object.freeze({
  wired19: 'p3a-write-isolated', internal50: 'p3a58-isolated',
});
const OK_STATES = new Set(['done', 'isolated-query-ok',
  'response-ok', 'isolated-ok']);
const KNOWN_STATES = new Set([...OK_STATES, 'rejected',
  'undecided', 'unsupported-scenario', 'pending-backend-contract',
  'conflict', 'stale', 'readback-failed', 'duplicate',
  'not-sensitive15']);
const SENSITIVE_FIELD = /token|password|secret|sharecode|api_?key/i;

export const P3A69_ENTRY_WIRING = Object.freeze({
  total: 69, wired19: 19, internal50: 50,
  pool35: P3A50_POOL35_IDS.length,
  sensitive15: P3A58_SENSITIVE15_IDS.length,
  dispatch: Object.freeze({
    wired19: 'dispatchP3aWriteIsolated',
    internal50: 'dispatchP3a58Isolated',
  }),
  candidateAsyncDisplay: 19, pendingCentralWiring: 50,
  proof: 'isolated', countsAsReal: false, realPost: false,
  acceptance: 'not-formally-accepted', signoffDelta: 0,
});

export function p3a69Reconcile() {
  const all = new Set(P3A69_IDS);
  return { total: P3A69_IDS.length, unique: all.size,
    wired19: P3A69_WIRED19_IDS.length,
    internal50: P3A69_INTERNAL50_IDS.length,
    pool35: P3A50_POOL35_IDS.length,
    sensitive15: P3A58_SENSITIVE15_IDS.length,
    overlap: P3A69_WIRED19_IDS
      .filter((id) => GROUP.get(id) === 'internal50'),
    disjoint: all.size === 69 };
}

const normId = (id) => (typeof id === 'string'
  ? id.trim().toUpperCase() : null);

export function p3a69Group(id) {
  const u = normId(id);
  if (!u || !GROUP.has(u)) return null;
  const group = GROUP.get(u);
  return Object.freeze({ id: u, group, tier: TIER.get(u),
    tierLabel: TIER_LABEL[TIER.get(u)],
    expectedRoute: EXPECTED_ROUTE[group] });
}

// 只经自有属性描述符读结果，访问器一律判串项/伪造，不触发 getter。
function readResult(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result))
    return null;
  const out = {};
  for (const k of ['id', 'route', 'state', 'ok', 'tier', 'proof',
    'countsAsReal', 'realPost', 'acceptance', 'signoffDelta',
    'wired', 'role', 'evidenceIssuer', 'level', 'writeState',
    'field', 'applyCount', 'calls', 'success', 'error', 'ack',
    'readback']) {
    const v = ownClaimValue(result, k);
    if (v.accessor) return null;
    if (v.present) out[k] = v.value;
  }
  return out;
}

function retired(meta) {
  return Object.freeze({...undecided(meta.id,meta.group,meta.tier,'retired'),
    state:'retired',applyCount:0,callCount:0,writeState:'not-executed',
    text:meta.id+' 旧共享条件已取消，不执行，不计通过。'});
}

function undecided(id, group, tier, reasonCode) {
  const label = group === 'internal50' ? 'P3-A内部50'
    : group === 'wired19' ? 'P3-A19' : 'P3-A';
  return Object.freeze({ id, group, tier,
    tierLabel: tier ? TIER_LABEL[tier] : null,
    state: 'undecided', ok: false, reasonCode,
    applyCount: null, callCount: null, field: null,
    writeState: group === 'internal50'
      ? 'pending-backend-contract' : 'isolated-only',
    proof: 'isolated', countsAsReal: false, realPost: false,
    acceptance: 'not-formally-accepted', signoffDelta: 0,
    text: `${label} 隔离状态 ${id ?? '未知编号'} 未判定（${reasonCode}）`
      + '，未执行真实写，验收 not-formally-accepted。' });
}

/**
 * 把隔离环结果折成入口展示模型。任一声明不符（串项 id、路由
 * 不符、realPost/countsAsReal 自称 true、ok 与 state 矛盾、
 * 内部50 缺 pending writeState 等）一律未判定，不降级展示
 * 原状态。note/reason/fieldValue/ack/stats 永不进入模型。
 */
export function p3a69DisplayModel(id, result) {
  const meta = p3a69Group(id);
  if (!meta) return undecided(normId(id), null, null, 'not-p3a69');
  if (retiredOwnerItem(meta.id)) return retired(meta);
  const r = readResult(result);
  if (!r) return undecided(meta.id, meta.group, meta.tier,
    'missing-or-accessor-result');
  if (r.id !== meta.id) return undecided(meta.id, meta.group,
    meta.tier, 'id-mismatch');
  if (r.route !== meta.expectedRoute)
    return undecided(meta.id, meta.group, meta.tier,
      'route-mismatch');
  if (typeof r.state !== 'string' || !KNOWN_STATES.has(r.state)
    || typeof r.ok !== 'boolean'
    || (r.ok && !OK_STATES.has(r.state))
    || (!r.ok && OK_STATES.has(r.state)))
    return undecided(meta.id, meta.group, meta.tier,
      'state-ok-inconsistent');
  if (r.proof !== 'isolated' || r.countsAsReal !== false
    || r.realPost !== false
    || r.acceptance !== 'not-formally-accepted'
    || (r.signoffDelta !== undefined && r.signoffDelta !== 0)
    || (r.level !== undefined && r.level !== 'partial')
    || (r.evidenceIssuer !== undefined
      && r.evidenceIssuer !== 'self-asserted'))
    return undecided(meta.id, meta.group, meta.tier,
      'claim-mismatch');
  const envOf = (x) => { const env = {};
    if (x && typeof x === 'object')
      for (const k of ['ok', 'success', 'error'])
        if (k in x) env[k] = x[k];
    return env; };
  if (r.ok && (payloadRejection(envOf(r))
      || payloadRejection(envOf(r.ack))
      || payloadRejection(envOf(r.readback))))
    return undecided(meta.id, meta.group, meta.tier,
      'envelope-rejected');
  if (r.ok && (r.wired !== true || r.role !== 'edit'))
    return undecided(meta.id, meta.group, meta.tier,
      'wired-role-mismatch');
  // 结果 tier 在场时须与名册一致；sensitive15 经 p3a58 无 tier，
  // 由名册派生，不接受 sensitiveGate 等另一套判定贴标。
  if (r.tier !== undefined && r.tier !== meta.tier)
    return undecided(meta.id, meta.group, meta.tier,
      'tier-mismatch');
  if (meta.group === 'internal50'
    && r.writeState !== 'pending-backend-contract')
    return undecided(meta.id, meta.group, meta.tier,
      'write-state-mismatch');
  if (meta.group === 'wired19' && r.writeState !== undefined
    && r.writeState !== 'pending-backend-contract')
    return undecided(meta.id, meta.group, meta.tier,
      'write-state-mismatch');
  const count = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
  let applyCount = null; let callCount = null;
  if (r.applyCount !== undefined) {
    applyCount = count(r.applyCount);
    if (applyCount === null) return undecided(meta.id, meta.group,
      meta.tier, 'count-invalid');
  }
  if (r.calls !== undefined) {
    callCount = Array.isArray(r.calls) ? r.calls.length
      : count(r.calls);
    if (callCount === null) return undecided(meta.id, meta.group,
      meta.tier, 'count-invalid');
  }
  // pool 面绑定（波16）：pool35 的 ok 只认 response-ok 终态、
  // 名册 field 逐编号一致、applyCount>=1（真跑过本地守卫仓）；
  // 串档状态/串字段/零 apply 的自称 ok 一律未判定。名册 field
  // 含 items[].currentCardObservation.quote，白名单精确匹配
  // 优先于通用正则（此前 3 条 quote 字段被误杀为 null）。
  const poolCase = meta.tier === 'poolResponse'
    ? P3A50_POOL35_CASES[meta.id] : null;
  if (poolCase && r.ok) {
    if (r.state !== 'response-ok')
      return undecided(meta.id, meta.group, meta.tier,
        'pool-state-mismatch');
    if (r.field !== poolCase.field)
      return undecided(meta.id, meta.group, meta.tier,
        'pool-field-mismatch');
    if (applyCount === null || applyCount < 1)
      return undecided(meta.id, meta.group, meta.tier,
        'pool-apply-missing');
  }
  const field = (poolCase && r.field === poolCase.field)
    ? r.field
    : (typeof r.field === 'string'
      && /^[A-Za-z][\w.]{0,40}$/.test(r.field)
      && !SENSITIVE_FIELD.test(r.field)) ? r.field : null;
  const writeState = meta.group === 'internal50'
    ? 'pending-backend-contract' : 'isolated-only';
  const label = meta.group === 'internal50' ? 'P3-A内部50' : 'P3-A19';
  const text = `${label} 隔离状态 ${meta.id} ${meta.tierLabel}`
    + `（${meta.tier}）状态 ${r.state} · ok ${r.ok}`
    + (field ? ` · 字段 ${field}` : '')
    + (applyCount !== null ? ` · 隔离应用次数 ${applyCount}` : '')
    + (callCount !== null ? ` · 隔离调用次数 ${callCount}` : '')
    + ` · writeState ${writeState} · proof isolated`
    + ' · countsAsReal false · realPost false'
    + '，不执行真实写，验收 not-formally-accepted。';
  return Object.freeze({ id: meta.id, group: meta.group,
    tier: meta.tier, tierLabel: meta.tierLabel, state: r.state,
    ok: r.ok, reasonCode: null, applyCount, callCount, field,
    writeState, proof: 'isolated', countsAsReal: false,
    realPost: false, acceptance: 'not-formally-accepted',
    signoffDelta: 0, text });
}

/**
 * 入口代际守卫：begin 新校验或 invalidate（刷新/身份变化）后，
 * 旧 token 一律失效，防在途隔离结果串项写回（补 wave20 低3：
 * 同身份刷新也须失效，中央接线时 refreshAll 调 invalidate）。
 */
export function createP3a69DisplayGuard() {
  let seq = 0;
  return Object.freeze({
    begin(id) { return Object.freeze({ seq: ++seq, id: normId(id) }); },
    invalidate() { seq++; },
    isCurrent(token) {
      return !!token && typeof token === 'object'
        && token.seq === seq && typeof token.id === 'string';
    },
  });
}

function optValue(opts, key) {
  if (!opts || typeof opts !== 'object' || Array.isArray(opts))
    return { present: false, accessor: true };
  return ownClaimValue(opts, key);
}

/**
 * 入口异步展示单条：role 须严格 'edit'（候选页 sessionRole，
 * 页面不自报）、场景只许 'ok'（展示不触发冲突/重放等场景）、
 * 派发函数由中央注入。任一不符零派发。guard/token 或 isStale
 * 在 await 后失效则丢弃结果（state:'stale'，不回显原结果）。
 * 派发异常不回显异常信息（可能夹带敏感值），只报 reasonCode。
 */
export async function runP3a69EntryDisplay(id, opts = {}) {
  const meta = p3a69Group(id);
  if (!meta) return undecided(normId(id), null, null, 'not-p3a69');
  if (retiredOwnerItem(meta.id)) return retired(meta);
  const role = optValue(opts, 'role');
  if (role.accessor || role.value !== 'edit')
    return Object.freeze({ ...undecided(meta.id, meta.group,
      meta.tier, 'role-rejected'), state: 'rejected' });
  const scenario = optValue(opts, 'scenario');
  if (scenario.accessor
    || (scenario.present && scenario.value !== 'ok'))
    return undecided(meta.id, meta.group, meta.tier,
      'unsupported-scenario');
  const dispatchKey = meta.group === 'wired19'
    ? 'dispatchWrite' : 'dispatch58';
  const dispatch = optValue(opts, dispatchKey);
  if (dispatch.accessor || typeof dispatch.value !== 'function')
    return undecided(meta.id, meta.group, meta.tier,
      'dispatch-missing');
  const guard = optValue(opts, 'guard');
  const token = optValue(opts, 'token');
  const isStaleFn = optValue(opts, 'isStale');
  if (guard.accessor || token.accessor || isStaleFn.accessor
    || (guard.present !== token.present)
    || (isStaleFn.present && typeof isStaleFn.value !== 'function'))
    return undecided(meta.id, meta.group, meta.tier, 'guard-invalid');
  const stale = () => {
    try {
      if (guard.present
        && (typeof guard.value?.isCurrent !== 'function'
          || !guard.value.isCurrent(token.value)
          || token.value.id !== meta.id)) return true;
      if (isStaleFn.present && isStaleFn.value() !== false)
        return true;
      return false;
    } catch { return true; }
  };
  if (stale()) return Object.freeze({
    ...undecided(meta.id, meta.group, meta.tier, 'stale-discarded'),
    state: 'stale' });
  let result;
  try {
    result = await dispatch.value(meta.id, 'ok', { role: 'edit' });
  } catch {
    return undecided(meta.id, meta.group, meta.tier,
      'dispatch-error');
  }
  if (stale()) return Object.freeze({
    ...undecided(meta.id, meta.group, meta.tier, 'stale-discarded'),
    state: 'stale' });
  return p3a69DisplayModel(meta.id, result);
}

/**
 * 69 条隔离展示汇总（中央核查用，勿在页面加载时全量跑）。
 * isolatedOkCount 只表隔离证据，不给总 ok 误读面；内部50
 * writeState pending 单独计数。signoffDelta 恒 0。
 */
export async function runP3a69EntrySummary(opts = {}) {
  const results = [];
  for (const id of P3A69_IDS)
    results.push(await runP3a69EntryDisplay(id, opts));
  const byGroup = {}; const byState = {};
  for (const r of results) {
    byGroup[r.group] = (byGroup[r.group] || 0) + 1;
    byState[r.state] = (byState[r.state] || 0) + 1;
  }
  return Object.freeze({ total: results.length, byGroup, byState,
    isolatedOkCount: results.filter((r) => r.ok).length,
    pendingWriteStateCount: results
      .filter((r) => r.writeState === 'pending-backend-contract')
      .length,
    proof: 'isolated', countsAsReal: false, realPost: false,
    acceptance: 'not-formally-accepted', signoffDelta: 0,
    results: Object.freeze(results) });
}
