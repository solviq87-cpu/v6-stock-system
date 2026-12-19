// hub 返回形状统一 / 空载荷不全绿判定层（红队假正常整改子集）。
//
// 根因（实测 dispatchIntegrated 各分支）：返回形状不一致——有的无 ok
// （MD01/FD003/未知编号）、有的无 state 只有 status（STR05/09.o 的
// incomplete-denominator）、FD 分支 route 是接口路径 /api/diag 而非
// hub 路由、level/acceptance 时有时无。消费方若用 !Object.is(ok, false)、
// state 缺失默认正常、或对空数组 every() 汇总，空载荷即假全绿
// （空载荷实测 272 条：missing 133/rejected 50/classified 89，
// classified 若按「非失败」计数就是 89 条假绿）。
//
// 本层只做判定收敛，不改 hub/共享文件：任何分支结果先经
// normalizeHubResult 统一为固定形状再消费/汇总。口径 fail-closed：
// - ok/green 只在「绿状态 + 有非元数据证据 + 无缺失/冲突/违规 +
//   ok/success 不自相矛盾 + 非隔离证明」全满足时为 true；
// - 缺数据/未知状态/形状残缺一律 undecided（未判定），不冒充正常；
// - success:false（如 FD 字段提取 state=ok 但未验回包）、
//   countsAsReal:false/proof=isolated、level=partial 最高 partial；
// - acceptance 恒封顶 not-formally-accepted、signoffDelta 恒 0，
//   本层绿仅表离线判定通过，永不等于正式签收/真实回包已验。
import { dispatchIntegrated } from './muse-integration-hub.mjs';
import { isRejectedOk, isMeaningfulValue, unboxPolicyPrimitive,
  normalizeConfusableText } from './muse-wiring-state.mjs';
import { stripSensitive } from './muse-wiring-sensitive.mjs';

export const HUB_SHAPE_VERDICTS = Object.freeze(
  ['ok', 'partial', 'undecided', 'rejected']);
// 绿候选状态：仅候选，仍须过证据/缺失/矛盾全套门（见下）。
export const HUB_GREEN_STATES = Object.freeze(['ok', 'ready', 'pass',
  'passed', 'success', 'succeeded', 'done', 'executed', 'complete',
  'completed', 'healthy', 'balanced-readback', 'consumed']);
const PARTIAL_STATES = new Set(['partial', 'partial-ok', 'consumed-offline',
  'isolated-query-ok', 'isolated-ok', 'dry-run-ok', 'preview']);
const REJECTED_STATES = new Set(['rejected', 'invalid', 'conflict',
  'blocked', 'failed', 'failure', 'error', 'denied', 'locked', 'stale',
  'expired', 'unauthorized', 'forbidden']);
const UNDECIDED_STATES = new Set(['undecided', 'unknown', 'missing',
  'classified', 'unsupported-scenario', 'no-complex-fields',
  'no-quote-fields', 'pending', 'incomplete', 'incomplete-denominator',
  'not-ready', 'needs-backend', 'external-blocked', 'awaiting',
  'insufficient-data', 'insufficient_data']);
// 元数据键不算证据：只有 {id,state:'ok',wired:true} 的裸绿不成立。
const META_KEYS = new Set(['id', 'ok', 'state', 'status', 'wired', 'route',
  'fieldroute', 'level', 'acceptance', 'signoffdelta', 'reason', 'reasons',
  'missing', 'issues', 'conflicts', 'violations', 'tier', 'p2bclass',
  'authoritative', 'clock', 'proof', 'countsAsReal', 'realpost', 'success',
  'responseverified', 'verdict', 'green', 'shapeissues', 'rawstate',
  'detail', 'remaining', 'note', 'extractor', 'dualcheck', 'evidence']);

const normState = (v) => {
  v = unboxPolicyPrimitive(v);
  if (typeof v !== 'string') return null;
  const s = normalizeConfusableText(v).trim().toLowerCase()
    .replace(/[\s_]+/g, '-');
  return s || null;
};
const strList = (v) => Array.isArray(v)
  ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, 50) : [];
const nonEmptyArr = (v) => Array.isArray(v) && v.length > 0;
// 证据：非元数据键上有实质值（false/空串/空容器不算，复用真源判定）。
function hasEvidence(raw) {
  for (const [k, v] of Object.entries(raw)) {
    if (META_KEYS.has(k.toLowerCase()) || Object.is(v, false)) continue;
    try { if (isMeaningfulValue(v)) return true; } catch { /* 忽略 */ }
  }
  return false;
}
const base = (id) => ({ id: id ?? null, ok: false, green: false,
  state: 'undecided', verdict: 'undecided', wired: false, route: null,
  fieldRoute: null, level: null, acceptance: 'not-formally-accepted',
  signoffDelta: 0, missing: [], reasons: [], shapeIssues: [],
  rawState: null, detail: null });

// 统一任意 hub 分支结果。expectedId 给定时与结果 id 不符按串项拒绝。
export function normalizeHubResult(result, { expectedId } = {}) {
  const want = typeof expectedId === 'string' && expectedId.trim()
    ? expectedId.trim() : null;
  let raw;
  try { raw = result && typeof result === 'object' && !Array.isArray(result)
    ? result : null; } catch { raw = null; }
  if (!raw) {
    const out = base(want);
    out.shapeIssues.push('result-not-object');
    out.reasons.push('hub 结果非对象，缺数据未判定');
    return out;
  }
  const out = base(null);
  const get = (k) => { try { return raw[k]; } catch {
    out.shapeIssues.push(`getter-threw:${k}`); return undefined; } };
  const rawId = get('id');
  out.id = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : want;
  if (!out.id) out.shapeIssues.push('id-missing');
  out.wired = get('wired') === true;
  const route = get('route');
  if (typeof route === 'string' && route.trim()) {
    // FD 分支 route=/api/... 是字段接口路径，不是 hub 路由，拆开防误读。
    if (route.trim().startsWith('/')) {
      out.fieldRoute = route.trim();
      out.shapeIssues.push('route-is-field-route');
    } else out.route = route.trim();
  }
  const level = get('level');
  out.level = typeof level === 'string' && level.trim() ? level.trim() : null;
  out.missing = strList(get('missing'));
  out.reasons = [...strList([get('reason')]), ...strList(get('reasons'))]
    .slice(0, 50);
  try { out.detail = stripSensitive(raw); } catch { out.detail = null; }

  let state = normState(get('state'));
  if (!state) {
    const status = normState(get('status'));
    if (status) { state = status; out.shapeIssues.push('state-missing-status-used'); }
  }
  out.rawState = state;
  if (!('ok' in raw)) out.shapeIssues.push('ok-missing');
  if (!state) out.shapeIssues.push('state-missing');

  const finish = (verdict, reason) => {
    out.verdict = verdict;
    out.state = verdict === 'ok' ? (state ?? 'ok') : verdict;
    out.ok = out.green = verdict === 'ok';
    if (reason) out.reasons.push(reason);
    return out;
  };

  // 串项：结果 id 与期望编号不符（大小写不敏感比对，canonical 保留原样）。
  if (want && typeof rawId === 'string' && rawId.trim()
      && rawId.trim().toLowerCase() !== want.toLowerCase()) {
    out.shapeIssues.push('id-mismatch');
    return finish('rejected', `结果 id ${rawId.trim()} 与期望 ${want} 不符，串项拒绝`);
  }
  if (state && REJECTED_STATES.has(state)) return finish('rejected');
  if (nonEmptyArr(get('conflicts')) || nonEmptyArr(get('violations'))) {
    out.shapeIssues.push('conflicts-or-violations-present');
    return finish('rejected', '存在 conflicts/violations，不报正常');
  }
  // ok 明确非真值（复用真源：0/'false'/null/装箱等）与绿状态并存即
  // 自相矛盾，fail-closed 拒绝；ok:false+partial 是 hub 正常语义
  // （如 C13），不误判为矛盾。
  if (isRejectedOk(raw) && state && HUB_GREEN_STATES.includes(state)) {
    out.shapeIssues.push('ok-state-conflict');
    return finish('rejected', `ok 非真值与 state=${state} 矛盾，拒绝判定`);
  }
  if (!state || UNDECIDED_STATES.has(state)) {
    return finish('undecided',
      state ? `state=${state} 属未判定/缺数据，不报正常` : 'state 缺失，未判定');
  }
  if (PARTIAL_STATES.has(state)) return finish('partial');
  if (!HUB_GREEN_STATES.includes(state)) {
    out.shapeIssues.push(`unknown-state:${state}`);
    return finish('undecided', `未知 state=${state}，未判定不冒充正常`);
  }
  // 以下为绿候选，逐门降级（取严不取松）：
  if (!out.wired) {
    out.shapeIssues.push('green-but-not-wired');
    return finish('undecided', '绿状态但 wired 非 true，未判定');
  }
  if (out.missing.length) {
    return finish('undecided', `仍有缺失 ${out.missing.join('、')}，未判定`);
  }
  if (nonEmptyArr(get('issues'))) {
    return finish('partial', '存在 issues，最高 partial 不全绿');
  }
  if (get('success') === false || get('responseVerified') === false) {
    // FD 提取 state=ok+success:false 是「离线提取到」非「回包已验」。
    return finish('partial', 'success/responseVerified=false，离线判定最高 partial');
  }
  if (get('countsAsReal') === false || get('proof') === 'isolated'
      || get('realPost') === false && state === 'done') {
    return finish('partial', '隔离证明/countsAsReal=false，不计真实全绿');
  }
  if (out.level === 'partial') return finish('partial', 'level=partial 不全绿');
  let evidence = false;
  try { evidence = hasEvidence(raw); } catch { evidence = false; }
  if (!evidence) {
    out.shapeIssues.push('green-without-evidence');
    return finish('undecided', '绿状态无非元数据证据，缺数据未判定');
  }
  return finish('ok');
}

export const isHubGreen = (result, opts) =>
  normalizeHubResult(result, opts).green === true;

// 经 hub 派发并统一形状。空/非对象/无实质值载荷：仍派发取 canonical
// id/wired/route，但结论强制不绿——拒绝保持拒绝，其余一律未判定，
// 杜绝空载荷 classified/missing 被消费方按「非失败」读成正常。
export function dispatchHubShape(id, payload, opts) {
  let meaningful = false;
  try {
    meaningful = !!payload && typeof payload === 'object'
      && !Array.isArray(payload) && isMeaningfulValue(payload);
  } catch { meaningful = false; }
  let raw;
  try { raw = dispatchIntegrated(id, meaningful ? payload : {}, opts); }
  catch (e) {
    const out = base(typeof id === 'string' ? id.trim() || null : null);
    out.shapeIssues.push('dispatch-threw');
    out.reasons.push(`hub 派发抛错，未判定：${e?.message ?? e}`);
    return out;
  }
  const out = normalizeHubResult(raw, { expectedId: id });
  if (!meaningful && out.verdict !== 'rejected') {
    out.verdict = 'undecided'; out.state = 'undecided';
    out.ok = out.green = false;
    out.shapeIssues.push('empty-payload');
    out.reasons.push('载荷为空/无实质值，缺数据未判定不全绿');
  }
  return out;
}

// 批量汇总：空清单不真空全绿；expectedIds 缺项/重复/多余均不全绿；
// 总判定取严 rejected > undecided > partial > ok。
export function summarizeHubShapes(results, { expectedIds } = {}) {
  const list = Array.isArray(results) ? results : [];
  const rows = list.map((r) => (r && typeof r === 'object'
    && HUB_SHAPE_VERDICTS.includes(r.verdict) && 'green' in r
    && 'shapeIssues' in r) ? r : normalizeHubResult(r));
  const counts = { ok: 0, partial: 0, undecided: 0, rejected: 0 };
  for (const r of rows) counts[r.verdict]++;
  const ids = rows.map((r) => r.id).filter(Boolean);
  const seen = new Set(), duplicateIds = [];
  for (const i of ids) {
    const k = i.toLowerCase();
    if (seen.has(k) && !duplicateIds.includes(i)) duplicateIds.push(i);
    seen.add(k);
  }
  const expected = Array.isArray(expectedIds)
    ? expectedIds.filter((x) => typeof x === 'string' && x.trim())
      .map((x) => x.trim()) : null;
  const missingIds = expected
    ? expected.filter((e) => !seen.has(e.toLowerCase())) : [];
  const extraIds = expected
    ? ids.filter((i) => !expected.some(
        (e) => e.toLowerCase() === i.toLowerCase())) : [];
  const verdict = !rows.length ? 'undecided'
    : counts.rejected ? 'rejected'
    : counts.undecided || missingIds.length ? 'undecided'
    : counts.partial || duplicateIds.length || extraIds.length ? 'partial'
    : 'ok';
  const allGreen = verdict === 'ok' && rows.length > 0
    && counts.ok === rows.length && !duplicateIds.length
    && !missingIds.length && !extraIds.length;
  return { total: rows.length, counts, greenCount: counts.ok,
    verdict, allGreen, ok: allGreen, duplicateIds, missingIds, extraIds,
    acceptance: 'not-formally-accepted', signoffDelta: 0, rows,
    reason: !rows.length ? '空清单未判定，不真空全绿'
      : allGreen ? '全部条目离线判定通过（不等于正式签收）'
      : `未全绿：ok ${counts.ok}/${rows.length}`
        + (missingIds.length ? `，缺项 ${missingIds.join('、')}` : '')
        + (duplicateIds.length ? `，重复 ${duplicateIds.join('、')}` : '') };
}
