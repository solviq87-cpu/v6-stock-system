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
//   countsAsReal 任意自报/proof=isolated/simulated、level=partial、
//   裁决A封顶 ready（externalRemaining/隔离账本/闭环 open）
//   最高 partial；stale 过期、ok 缺失未判定；嵌套层拒绝
//   （meta:{ok:false} 等）与顶层绿矛盾直接拒绝（17 红队 R1）；
// - acceptance 恒封顶 not-formally-accepted、signoffDelta 恒 0，
//   本层绿仅表离线判定通过，永不等于正式签收/真实回包已验。
import { dispatchIntegrated } from './muse-integration-hub.mjs';
import { isRejectedOk, isMeaningfulValue, isTruthyFlag,
  isExplicitFalseFlag, unboxPolicyPrimitive,
  normalizeConfusableText, normalizeEnvelopeKey }
  from './muse-wiring-state.mjs';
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
// 键名一律按真源 normalizeEnvelopeKey 归一存（大小写/全角/下划线/
// 同形字同口径）：R1 复验 CountsAsReal/SIMULATED/Stale 等变体曾绕过
// 精确键名降级门并被当证据刷绿。自报标记 simulated/stale/meta/来源
// 类同样只是元数据，永不作证据。
const META_KEYS = new Set(['id', 'ok', 'state', 'status', 'wired', 'route',
  'fieldroute', 'level', 'acceptance', 'signoffdelta', 'reason', 'reasons',
  'missing', 'issues', 'conflicts', 'violations', 'tier', 'p2bclass',
  'authoritative', 'clock', 'proof', 'countsasreal', 'realpost', 'success',
  'responseverified', 'verdict', 'green', 'shapeissues', 'rawstate',
  'detail', 'remaining', 'note', 'extractor', 'dualcheck', 'evidence',
  'simulated', 'issimulated', 'stale', 'isstale', 'meta', 'envelope',
  'evidenceissuer', 'payloadsource', 'sourceroute', 'source',
  'sourcetype', 'selfasserted', 'externalremaining', 'closure',
  'formallyacceptednew']);

const normState = (v) => {
  v = unboxPolicyPrimitive(v);
  if (typeof v !== 'string') return null;
  const s = normalizeConfusableText(v).trim().toLowerCase()
    .replace(/[\s_]+/g, '-');
  return s || null;
};
const strList = (v) => Array.isArray(v)
  ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, 50) : [];
// 键名归一单一真源：降级门/证据判定全部走 normalizeEnvelopeKey，
// 禁止精确键名匹配（CountsAsReal/counts_as_real/Ｃｏｕｎｔｓ…同口径）。
const normEntries = (obj) => Object.entries(obj)
  .map(([k, v]) => [normalizeEnvelopeKey(k), v]);
const valsOf = (entries, ...keys) => entries
  .filter(([k]) => keys.includes(k)).map(([, v]) => v);
const presentOf = (entries, ...keys) => valsOf(entries, ...keys).length > 0;
const flagOnEntries = (entries, ...keys) => valsOf(entries, ...keys)
  .some((v) => { try { return isTruthyFlag(v); } catch { return true; } });
// 明确真值（与真源 isRejectedOk 同口径）：success/responseVerified/ok
// 存在但非明确真值（'false'/0/'maybe'/装箱对象等）一律降级，不认自报。
const isExplicitTrue = (v) => {
  try { v = unboxPolicyPrimitive(v); } catch { return false; }
  return v === true || v === 1 || (typeof v === 'string' &&
    ['true', '1', 'yes', 'ok', 'success', 'succeeded']
      .includes(normalizeConfusableText(v).trim().toLowerCase()));
};
const meaningful = (v) => {
  try { return isMeaningfulValue(v); } catch { return true; }
};
// missing/issues/conflicts 等清单键：数组有实质条目或非数组有实质值
// 都算存在（'price'/'boom'/'x' 字符串不得忽略）；0/false/空不误伤。
const listPresent = (entries, ...keys) => valsOf(entries, ...keys)
  .some((v) => Array.isArray(v) ? v.some((x) => meaningful(x)
      || (typeof x === 'string' && x.trim() !== ''))
    : meaningful(v)
      || (typeof v === 'string' && v.trim() !== ''
        && !isExplicitFalseFlag(v)));
const listMalformed = (entries, ...keys) => valsOf(entries, ...keys)
  .some((v) => !Array.isArray(v) && (meaningful(v)
    || (typeof v === 'string' && v.trim() !== ''
      && !isExplicitFalseFlag(v))));
// 裁决A封顶信号：ready 只表提取完整，外部剩余/隔离账本/闭环
// open 时 ok 恒 false 且最高 partial，不按 ok-state 矛盾误报
// rejected；自报 ok:true 带任一封顶信号同样不得刷绿。键名走
// 真源归一，变体键同口径。acceptance/signoff 自报越封顶亦降级。
const hasExternalRemaining = (v) => {
  if (typeof v === 'string') return v.trim().length > 0;
  if (Array.isArray(v)) return v.some(hasExternalRemaining);
  return v !== null && v !== undefined && v !== false;
};
function capReasons(entries) {
  if (!entries) return [];
  const reasons = [];
  if (valsOf(entries, 'externalremaining')
      .some(hasExternalRemaining)) {
    reasons.push('external-remaining-cap');
  }
  if (valsOf(entries, 'payloadsource').some((v) => typeof v === 'string'
      && normalizeConfusableText(v).trim().toLowerCase()
        === 'p1a-ledger7-isolated')) {
    reasons.push('isolated-ledger7-cap');
  }
  for (const v of valsOf(entries, 'closure')) {
    const inner = v && typeof v === 'object' && !Array.isArray(v)
      ? normEntries(v) : null;
    const closureState = typeof v === 'string' ? normState(v)
      : inner ? normState(valsOf(inner, 'closure')[0])
        ?? normState(valsOf(inner, 'state')[0]) : null;
    if (closureState === 'open') reasons.push('closure-open-cap');
    else if (closureState === 'unjudged') {
      reasons.push('closure-unjudged-cap');
    } else if (closureState === 'conflict') {
      reasons.push('closure-conflict-cap');
    }
    if (inner && valsOf(inner, 'externalremaining')
        .some(hasExternalRemaining)) {
      reasons.push('external-remaining-cap');
    }
  }
  if (valsOf(entries, 'acceptance').some((v) => typeof v !== 'string'
      || normalizeConfusableText(v).trim().toLowerCase()
        !== 'not-formally-accepted')) {
    reasons.push('acceptance-cap-claim');
  }
  for (const k of ['signoffdelta', 'formallyacceptednew']) {
    if (valsOf(entries, k).some((v) => {
      try { return unboxPolicyPrimitive(v) !== 0; } catch { return true; }
    })) reasons.push('signoff-cap-claim');
  }
  return [...new Set(reasons)];
}
// 证据：非元数据键上有实质值（false/空串/空容器不算，复用真源判定）。
function hasEvidence(raw) {
  for (const [k, v] of Object.entries(raw)) {
    if (META_KEYS.has(normalizeEnvelopeKey(k)) || Object.is(v, false)) {
      continue;
    }
    try { if (isMeaningfulValue(v)) return true; } catch { /* 忽略 */ }
  }
  return false;
}

// 嵌套拒绝扫描（R1：meta:{ok:false} 此前被当证据刷绿；复验变体：
// 深埋 10 层/600 节点填充后置拒绝曾因封顶静默放行）。绿候选的任意
// 嵌套层出现 ok 非真值 / success 明确假 / 拒绝态 / simulated / stale /
// countsAsReal / proof=isolated / level=partial，与顶层绿矛盾降级，
// 键名全部走真源归一。深度/节点封顶防环与巨载荷，但超限 fail-closed
// 记 nested-scan-truncated 降未判定，绝不静默当无拒绝；读抛错同理。
function nestedRejection(raw) {
  const seen = new WeakSet([raw]);
  const hits = new Set();
  let nodes = 0;
  let truncated = false;
  const walk = (v, depth) => {
    if (truncated) return;
    if (++nodes > 500) { truncated = true; return; }
    if (!v || typeof v !== 'object') return;
    if (depth > 6) { truncated = true; return; }
    if (seen.has(v)) return;
    seen.add(v);
    let entries;
    try { entries = normEntries(v); } catch {
      hits.add('nested-unreadable'); return;
    }
    if (!Array.isArray(v)) {
      for (const ok of valsOf(entries, 'ok')) {
        if (isRejectedOk({ ok })) hits.add('nested-ok-not-true');
      }
      for (const k of ['success', 'responseverified']) {
        for (const x of valsOf(entries, k)) {
          if (isExplicitFalseFlag(x) || !isExplicitTrue(x)) {
            hits.add('nested-success-false');
          }
        }
      }
      const st = normState(valsOf(entries, 'state')[0])
        ?? normState(valsOf(entries, 'status')[0])
        ?? normState(valsOf(entries, 'verdict')[0]);
      if (st && REJECTED_STATES.has(st)) {
        hits.add(`nested-rejected-state:${st}`);
      }
      if (flagOnEntries(entries, 'simulated', 'issimulated')) {
        hits.add('nested-simulated');
      }
      if (flagOnEntries(entries, 'stale', 'isstale')) {
        hits.add('nested-stale');
      }
      if (presentOf(entries, 'countsasreal')) {
        hits.add('nested-counts-as-real');
      }
      for (const x of valsOf(entries, 'proof')) {
        const t = normState(x);
        if (t && (t.includes('isolated') || t.includes('simulated')
            || t.includes('mock') || t.includes('demo'))) {
          hits.add('nested-proof-isolated');
        }
      }
      for (const x of valsOf(entries, 'level')) {
        const t = normState(x);
        if (t && t.startsWith('partial')) hits.add('nested-level-partial');
      }
    }
    for (const [, x] of entries) {
      walk(x, depth + 1);
      if (truncated) return;
    }
  };
  let top;
  try { top = Object.values(raw); } catch { return 'nested-unreadable'; }
  for (const x of top) {
    walk(x, 1);
    if (truncated) break;
  }
  if (truncated) hits.add('nested-scan-truncated');
  // 取严排序：拒绝 > 不可读/截断未判定 > 过期未判定 > 隔离 partial。
  for (const code of ['nested-ok-not-true', 'nested-success-false']) {
    if (hits.has(code)) return code;
  }
  for (const h of hits) {
    if (h.startsWith('nested-rejected-state:')) return h;
  }
  if (hits.has('nested-unreadable')) return 'nested-unreadable';
  if (hits.has('nested-scan-truncated')) return 'nested-scan-truncated';
  if (hits.has('nested-stale')) return 'nested-stale';
  for (const code of ['nested-simulated', 'nested-counts-as-real',
    'nested-proof-isolated', 'nested-level-partial']) {
    if (hits.has(code)) return code;
  }
  return null;
}

const base = (id) => ({ id: id ?? null, ok: false, green: false,
  state: 'undecided', verdict: 'undecided', wired: false, route: null,
  fieldRoute: null, level: null, acceptance: 'not-formally-accepted',
  signoffDelta: 0, missing: [], reasons: [], shapeIssues: [],
  rawState: null, detail: null });

// 统一任意 hub 分支结果。expectedId 给定时与结果 id 不符按串项拒绝。
export function normalizeHubResult(result, opts = {}) {
  const expectedId = opts && typeof opts === 'object'
    ? opts.expectedId : undefined;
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
  const level = get('level'); // 变体键 Level 等在降级门按归一复核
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
  // 顶层降级门键名归一视图；读抛错 entries=null，绿候选 fail-closed。
  let entries = null;
  try { entries = normEntries(raw); } catch {
    out.shapeIssues.push('result-unreadable');
  }
  const okVals = entries ? valsOf(entries, 'ok') : [];
  let caps = [];
  try { caps = capReasons(entries); } catch { caps = ['cap-unreadable']; }
  if (!okVals.length) out.shapeIssues.push('ok-missing');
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
  if (entries && (listPresent(entries, 'conflicts')
      || listPresent(entries, 'violations'))) {
    if (listMalformed(entries, 'conflicts', 'violations')) {
      // conflicts:'x' 等非数组形状残缺：未判定，不忽略也不冒充正常。
      out.shapeIssues.push('conflicts-not-array');
      return finish('undecided', 'conflicts/violations 非数组形状残缺，未判定');
    }
    out.shapeIssues.push('conflicts-or-violations-present');
    return finish('rejected', '存在 conflicts/violations，不报正常');
  }
  // ok 明确非真值（复用真源：0/'false'/null/装箱等）与绿状态并存即
  // 自相矛盾，fail-closed 拒绝；ok:false+partial 是 hub 正常语义
  // （如 C13），不误判为矛盾。裁决A封顶 ready（外部剩余/隔离/
  // 闭环 open 等）ok:false 是封顶语义，下方降 partial 不拒绝。
  if (!caps.length && okVals.some((ok) => isRejectedOk({ ok }))
      && state && HUB_GREEN_STATES.includes(state)) {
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
  if (out.missing.length || (entries
      && listPresent(entries, 'missing'))) {
    if (entries && listMalformed(entries, 'missing')) {
      out.shapeIssues.push('missing-not-array');
    }
    return finish('undecided',
      `仍有缺失 ${out.missing.join('、') || '（非数组形状残缺）'}，未判定`);
  }
  if (!entries) {
    return finish('undecided', '结果含不可读字段，未判定不全绿');
  }
  // R1 降级门（取严，键名真源归一）：嵌套拒绝与顶层绿矛盾直接
  // 拒绝；扫描截断/不可读/过期未判定；模拟/自报真实/隔离最高
  // partial。自报标记永不作证据（META 归一）。
  const nested = nestedRejection(raw);
  if (nested === 'nested-scan-truncated'
      || nested === 'nested-unreadable') {
    out.shapeIssues.push(nested);
    return finish('undecided',
      `嵌套扫描${nested === 'nested-scan-truncated'
        ? '超深度/节点上限' : '不可读'}，fail-closed 未判定不全绿`);
  }
  if (nested && !['nested-simulated', 'nested-stale',
      'nested-counts-as-real', 'nested-proof-isolated',
      'nested-level-partial'].includes(nested)) {
    out.shapeIssues.push(nested);
    return finish('rejected', `嵌套层拒绝（${nested}）与绿状态矛盾，拒绝判定`);
  }
  if (flagOnEntries(entries, 'simulated', 'issimulated')
      || nested === 'nested-simulated') {
    out.shapeIssues.push('simulated-flag');
    return finish('partial', 'simulated 模拟结果，最高 partial 不全绿');
  }
  if (flagOnEntries(entries, 'stale', 'isstale')
      || nested === 'nested-stale') {
    out.shapeIssues.push('stale-flag');
    return finish('undecided', 'stale 过期证据，未判定不报正常');
  }
  if (presentOf(entries, 'countsasreal')
      || nested === 'nested-counts-as-real') {
    // 本层 countsAsReal 恒 false：自报 true 是未经核实的真实性声称，
    // false 是隔离证明，顶层/嵌套/变体键同口径，都不得全绿。
    out.shapeIssues.push('counts-as-real-claim');
    return finish('partial',
      'countsAsReal 自报标记不作真实证据，最高 partial 不全绿');
  }
  if (listPresent(entries, 'issues')) {
    if (listMalformed(entries, 'issues')) {
      out.shapeIssues.push('issues-not-array');
    }
    return finish('partial', '存在 issues，最高 partial 不全绿');
  }
  for (const k of ['success', 'responseverified']) {
    // success:'false'/responseVerified:0 等非明确真值不认自报绿。
    if (valsOf(entries, k).some((v) => !isExplicitTrue(v))) {
      out.shapeIssues.push(`${k}-not-true`);
      return finish('partial',
        'success/responseVerified 非明确真值，离线判定最高 partial');
    }
  }
  const proofIsolated = valsOf(entries, 'proof').some((x) => {
    const t = normState(x);
    return t && (t.includes('isolated') || t.includes('simulated')
      || t.includes('mock') || t.includes('demo'));
  }) || nested === 'nested-proof-isolated';
  const realPostFalse = valsOf(entries, 'realpost')
    .some((v) => isExplicitFalseFlag(v) || !isExplicitTrue(v));
  if (proofIsolated || (realPostFalse && state === 'done')) {
    return finish('partial', '隔离证明/realPost 非真值，不计真实全绿');
  }
  const levelPartial = valsOf(entries, 'level').some((x) => {
    const t = normState(x);
    return t && t.startsWith('partial');
  }) || nested === 'nested-level-partial';
  if (levelPartial) return finish('partial', 'level=partial 不全绿');
  if (caps.length) {
    out.shapeIssues.push(...caps);
    return finish('partial',
      `封顶信号（${caps.join('、')}）最高 partial，不全绿不签收`);
  }
  // R1：ok 缺失不得 green——owner 未明确报 ok 真值，本层不替它盖章
  // （ok 非真值+绿状态已在上方按矛盾拒绝；变体键 OK 同口径认）。
  if (!okVals.length || !okVals.every((v) => isExplicitTrue(v))) {
    return finish('undecided', 'ok 缺失/非明确真值，未判定不全绿');
  }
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

// 汇总逐行复核（红队 R2）：行自报 verdict/green/shapeIssues 不可信。
// 形似已归一行须过一致性校验（id/ok/green/state/wired/missing/
// shapeIssues/签收封顶），且用 detail 里的原始结果重跑
// normalizeHubResult 复核，结论取「自报与复核更严者」——伪造
// {verdict:'ok',green:true,shapeIssues:[]} 无 detail 证据降未判定，
// green:false/id-mismatch 与 verdict=ok 矛盾按更严者降级，
// 无 id 行不计绿。原始 hub 结果（无 verdict/green/shapeIssues
// 任一键）照旧先归一。复核只降不升：空载荷强制未判定等
// dispatch 层降级不会被 detail 复核洗回 partial/ok。
const VERDICT_RANK = { ok: 0, partial: 1, undecided: 2, rejected: 3 };
const REJECTING_ISSUES = new Set(['id-mismatch', 'ok-state-conflict',
  'conflicts-or-violations-present', 'nested-ok-not-true',
  'nested-success-false', 'nested-unreadable']);
const PARTIAL_ISSUES = new Set(['simulated-flag', 'counts-as-real-claim',
  'nested-simulated', 'nested-counts-as-real', 'nested-proof-isolated',
  'nested-level-partial', 'issues-not-array', 'success-not-true',
  'responseverified-not-true', 'external-remaining-cap',
  'isolated-ledger7-cap', 'closure-open-cap', 'closure-unjudged-cap',
  'closure-conflict-cap', 'acceptance-cap-claim', 'signoff-cap-claim',
  'cap-unreadable']);
const UNDECIDED_ISSUES = new Set(['id-missing', 'empty-payload',
  'green-without-evidence', 'green-but-not-wired', 'result-not-object',
  'dispatch-threw', 'ok-missing', 'stale-flag', 'nested-stale',
  'nested-scan-truncated', 'missing-not-array', 'conflicts-not-array',
  'result-unreadable']);
// 已知良性留痕不降级；其余未知 issue 与 verdict=ok 矛盾至少降 partial
// （R1 新增 issue 曾未同步汇总降级表，带降级 issue 的行仍 allGreen）。
const BENIGN_ISSUES = new Set(['route-is-field-route',
  'state-missing-status-used']);
function reverifySummaryRow(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)
      || !('verdict' in r || 'green' in r || 'shapeIssues' in r)) {
    return normalizeHubResult(r);
  }
  const row = { ...r,
    missing: Array.isArray(r.missing) ? [...r.missing] : r.missing,
    reasons: Array.isArray(r.reasons) ? [...r.reasons] : r.reasons,
    shapeIssues: Array.isArray(r.shapeIssues)
      ? [...r.shapeIssues] : r.shapeIssues };
  let floor = HUB_SHAPE_VERDICTS.includes(r.verdict) ? r.verdict : null;
  const downgrade = (verdict, issue) => {
    if (floor === null || VERDICT_RANK[verdict] > VERDICT_RANK[floor]) {
      floor = verdict;
    }
    if (Array.isArray(row.shapeIssues)
        && !row.shapeIssues.includes(issue)) row.shapeIssues.push(issue);
    if (Array.isArray(row.reasons)) {
      row.reasons.push(`汇总复核降级：${issue}`);
    }
  };
  if (floor === null) downgrade('undecided', 'summary-verdict-invalid');
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : null;
  if (!id) { row.id = null; downgrade('undecided', 'summary-id-missing'); }
  else row.id = id;
  if (typeof r.green !== 'boolean' || typeof r.ok !== 'boolean'
      || r.green !== (r.verdict === 'ok') || r.ok !== r.green) {
    downgrade('undecided', 'summary-ok-green-inconsistent');
  }
  if (!Array.isArray(r.shapeIssues)
      || r.shapeIssues.some((x) => typeof x !== 'string')) {
    row.shapeIssues = [];
    downgrade('undecided', 'summary-shape-issues-invalid');
  } else {
    for (const issue of r.shapeIssues) {
      if (REJECTING_ISSUES.has(issue)
          || issue.startsWith('nested-rejected-state:')) {
        downgrade('rejected', `summary-issue-${issue}`);
      } else if (r.verdict !== 'ok') {
        // 非 ok 行本就不全绿;ok-missing 等留痕是 partial 行的正常
        // 形状(normalize 先判 partial),不重复降级改语义。
        continue;
      } else if (UNDECIDED_ISSUES.has(issue)
          || issue.startsWith('unknown-state:')
          || issue.startsWith('getter-threw:')) {
        downgrade('undecided', `summary-issue-${issue}`);
      } else if (PARTIAL_ISSUES.has(issue)) {
        downgrade('partial', `summary-issue-${issue}`);
      } else if (!BENIGN_ISSUES.has(issue)
          && !issue.startsWith('summary-')) {
        downgrade('partial', `summary-unknown-issue-${issue}`);
      }
    }
  }
  if (!Array.isArray(r.missing)
      || r.missing.some((x) => typeof x !== 'string')) {
    row.missing = [];
    downgrade('undecided', 'summary-missing-invalid');
  } else if (r.verdict === 'ok' && r.missing.length) {
    downgrade('undecided', 'summary-ok-with-missing');
  }
  if (!Array.isArray(r.reasons)) {
    row.reasons = [];
    downgrade('undecided', 'summary-reasons-invalid');
  }
  if (typeof r.wired !== 'boolean') {
    downgrade('undecided', 'summary-wired-invalid');
  } else if (r.verdict === 'ok' && r.wired !== true) {
    downgrade('undecided', 'summary-ok-not-wired');
  }
  if (r.verdict === 'ok'
      && !HUB_GREEN_STATES.includes(normState(r.state) ?? '')) {
    downgrade('undecided', 'summary-ok-state-not-green');
  }
  if (r.acceptance !== 'not-formally-accepted' || r.signoffDelta !== 0) {
    downgrade('undecided', 'summary-signoff-cap-invalid');
    row.acceptance = 'not-formally-accepted';
    row.signoffDelta = 0;
  }
  // detail 原始结果重跑归一复核；自报 ok 无 detail 证据不成立。
  const detail = r.detail;
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const re = normalizeHubResult(detail, { expectedId: id ?? undefined });
    if (VERDICT_RANK[re.verdict] > VERDICT_RANK[floor]) {
      downgrade(re.verdict, `summary-detail-recheck-${re.verdict}`);
    }
  } else if (r.verdict === 'ok') {
    downgrade('undecided', 'summary-ok-without-detail-evidence');
  }
  row.verdict = floor;
  row.ok = row.green = floor === 'ok';
  if (floor !== 'ok') row.state = floor;
  return row;
}

// 批量汇总：空清单不真空全绿；expectedIds 缺项/重复/多余均不全绿，
// 非数组/含非法或重复条目 fail-closed 未判定不静默忽略；
// 总判定取严 rejected > undecided > partial > ok。
export function summarizeHubShapes(results, opts) {
  const list = Array.isArray(results) ? results : [];
  const rows = list.map((r) => {
    try { return reverifySummaryRow(r); } catch {
      const row = base(null);
      row.shapeIssues.push('summary-row-unreadable');
      row.reasons.push('汇总行不可读（getter 抛错等），未判定');
      return row;
    }
  });
  const optsInvalid = opts !== undefined
    && (!opts || typeof opts !== 'object' || Array.isArray(opts));
  const expectedIds = optsInvalid ? undefined : opts?.expectedIds;
  const expectedIdsInvalid = optsInvalid || (expectedIds !== undefined
    && (!Array.isArray(expectedIds)
      || expectedIds.some((x) => typeof x !== 'string' || !x.trim())
      || new Set(expectedIds.map((x) => String(x).trim().toLowerCase()))
        .size !== expectedIds.length));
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
    : counts.undecided || missingIds.length || expectedIdsInvalid
      ? 'undecided'
    : counts.partial || duplicateIds.length || extraIds.length ? 'partial'
    : 'ok';
  const allGreen = verdict === 'ok' && rows.length > 0
    && counts.ok === rows.length && !duplicateIds.length
    && !missingIds.length && !extraIds.length && !expectedIdsInvalid;
  return { total: rows.length, counts, greenCount: counts.ok,
    verdict, allGreen, ok: allGreen, duplicateIds, missingIds, extraIds,
    expectedIdsInvalid: !!expectedIdsInvalid,
    acceptance: 'not-formally-accepted', signoffDelta: 0, rows,
    reason: !rows.length ? '空清单未判定，不真空全绿'
      : allGreen ? '全部条目离线判定通过（不等于正式签收）'
      : `未全绿：ok ${counts.ok}/${rows.length}`
        + (expectedIdsInvalid ? '，expectedIds 非法未判定' : '')
        + (missingIds.length ? `，缺项 ${missingIds.join('、')}` : '')
        + (duplicateIds.length ? `，重复 ${duplicateIds.join('、')}` : '') };
}
