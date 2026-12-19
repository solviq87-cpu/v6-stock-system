// P1-A 内部余项隔离闭环（2026-12-19，任务2）：
// 范围 C22/C31/C37/C39/REVIEW09/REVIEW11/REVIEW13/R20/REVIEW12/C26。
// 单项提取已由 muse-p1a43-extract 唯一真源覆盖，本层只补其不查的
// 内部余项：①多步生命周期（步序/身份恒定/确认-写入-回读摘要一致/
// 失败后不得沿用旧成功/取消≠停止/预览≠保存≠送达/只读≠采集）；
// ②跨项对账（仅在联结键明示相同时强制相等，同日不冒充同口径，
// 无联结键标 unjudged 不猜）；③步序通用门（时间单调、幂等键同键
// 异内容冲突、未知步种不静默忽略）。
// 隔离口径：只新增本文件，不执行任何写动作、不取数、不接正式入口；
// closed 只表示离线证据链自洽，extractor 非 ready 永不升级 closed；
// externalRemaining 原样保留，真实回包未验、正式签收新增恒 0。
// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { payloadRejection } from './muse-wiring-state.mjs';
import {
  P1A43_EXTRACTORS, P1A43_EXTERNAL_REMAINING,
} from './muse-p1a43-extract.mjs';

export const INTERNAL_CLOSURE_IDS = Object.freeze([
  'C22', 'C31', 'C37', 'C39', 'REVIEW09', 'REVIEW11',
  'REVIEW13', 'R20', 'REVIEW12', 'C26',
]);

const isObj = (v) => v !== null && typeof v === 'object'
  && !Array.isArray(v);
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const timeMs = (v) => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  const t = str(v);
  const ms = t ? Date.parse(t) : NaN;
  return Number.isFinite(ms) && ms > 0 ? ms : null;
};

// 各条允许的步种；出现表外步种 = 证据链混入异物，标冲突不忽略。
const STEP_KINDS = Object.freeze({
  C22: ['started', 'result', 'cancel-query', 'stopped-readback'],
  C31: ['scan', 'confirm', 'write', 'readback', 'failure'],
  C39: ['preview', 'save', 'save-readback', 'history', 'delivery',
    'pagination-change'],
  C26: ['read-archive', 'trigger', 'authorize', 'capture', 'import',
    'impact-check'],
  C37: ['snapshot'], REVIEW09: ['snapshot'], REVIEW11: ['snapshot'],
  REVIEW12: ['snapshot'], REVIEW13: ['snapshot'], R20: ['snapshot'],
});
// 有生命周期要求的 4 条；其余 6 条为快照型，闭环=提取 ready 且
// 快照步（若给）身份不串。C39 预览-only 不声称保存/送达时可闭环，
// 声称了才要求对应步（见 closeC39）。
const LIFECYCLE_IDS = Object.freeze(['C22', 'C31', 'C26']);

function genericStepGate(id, steps, conflicts) {
  const kinds = STEP_KINDS[id];
  let lastMs = null;
  const byKey = new Map();
  const kept = [];
  for (const [i, s] of steps.entries()) {
    if (!isObj(s) || !str(s.kind)) {
      conflicts.push(`steps[${i}]形态无效`); continue;
    }
    const kind = s.kind.trim();
    if (!kinds.includes(kind)) {
      conflicts.push(`未知步种:${kind}`); continue;
    }
    const ms = timeMs(s.at);
    if (s.at !== undefined && s.at !== null && ms === null)
      conflicts.push(`steps[${i}].at形态无效`);
    if (ms !== null && lastMs !== null && ms < lastMs)
      conflicts.push('步序时间倒退');
    if (ms !== null) lastMs = ms;
    const key = str(s.idempotencyKey);
    if (key) {
      const digest = JSON.stringify({ ...s, at: undefined });
      if (byKey.has(key)) {
        if (byKey.get(key) !== digest)
          conflicts.push(`幂等键同键异内容:${key}`);
        continue; // 同键同内容重放：去重，不算第二步
      }
      byKey.set(key, digest);
    }
    kept.push({ ...s, kind, _i: i });
  }
  return kept;
}
const idxOf = (steps, kind) => steps.findIndex((s) => s.kind === kind);
const lastIdxOf = (steps, kind) => {
  for (let i = steps.length - 1; i >= 0; i--)
    if (steps[i].kind === kind) return i;
  return -1;
};
// 顺序门：a 必须出现在 b 之前（两者都存在时）；缺失由 missingSteps 报。
function orderGate(steps, a, b, conflicts, label) {
  const ia = idxOf(steps, a); const ib = idxOf(steps, b);
  if (ia >= 0 && ib >= 0 && ia > ib)
    conflicts.push(label ?? `${a}须在${b}之前`);
}

function closeC22(ext, steps, conflicts, missing) {
  for (const k of ['started', 'result'])
    if (idxOf(steps, k) < 0) missing.push(k);
  orderGate(steps, 'started', 'result', conflicts);
  for (const s of steps) {
    const tid = str(s.taskId);
    if (tid && ext.taskId && tid !== ext.taskId)
      conflicts.push('步序taskId与任务身份不一致(串任务)');
    if (s.kind === 'result' && str(s.resultTaskId)
        && ext.taskId && str(s.resultTaskId) !== ext.taskId)
      conflicts.push('result步归属与任务身份不一致');
  }
  const stoppedAt = lastIdxOf(steps, 'stopped-readback');
  if (stoppedAt >= 0) {
    const s = steps[stoppedAt];
    if (str(s.status) !== 'stopped' || !timeMs(s.stoppedAt ?? s.at))
      conflicts.push('stopped-readback无status=stopped+时点证据');
    if (idxOf(steps, 'result') > stoppedAt)
      conflicts.push('后台已停止后仍出现result步');
  }
  // 声称已停止（载荷或任一步）必须有 stopped 回读步，取消查询不算。
  const claimed = ext.claimedStopped === true
    || steps.some((s) => s.claimedStopped === true);
  // 载荷自带 stopped 证据但缺回读步 = open 待佐证，不判冲突。
  if (claimed && stoppedAt < 0) missing.push('stopped-readback');
}

function closeC31(ext, steps, conflicts, missing) {
  if (ext.persisted === true) {
    for (const k of ['scan', 'confirm', 'write', 'readback'])
      if (idxOf(steps, k) < 0) missing.push(k);
    orderGate(steps, 'scan', 'confirm', conflicts);
    orderGate(steps, 'confirm', 'write', conflicts,
      '写入未经确认步(confirm须在write之前)');
    orderGate(steps, 'write', 'readback', conflicts);
    const w = steps[lastIdxOf(steps, 'write')];
    const r = steps[lastIdxOf(steps, 'readback')];
    if (w && r) {
      const wd = str(w.digest); const rd = str(r.digest);
      if (!wd || !rd) missing.push('write/readback.digest');
      else if (wd !== rd)
        conflicts.push('回读摘要与写入摘要不一致,不得称已持久化');
      if (r.readbackOk === false)
        conflicts.push('回读步失败却称已持久化');
    }
    // 失败步之后沿用失败前的确认/写入称持久化 = 旧成功冒充。
    const failAt = lastIdxOf(steps, 'failure');
    if (failAt >= 0 && lastIdxOf(steps, 'readback') < failAt)
      conflicts.push('失败后无新确认-写入-回读周期,旧成功不冒充持久化');
  } else if (ext.persisted === false) {
    // 未持久化闭环：须有失败/未写证据且原状态保留（提取层已查
    // priorStateKept，此处查步序不自相矛盾）。
    if (idxOf(steps, 'write') >= 0
        && lastIdxOf(steps, 'readback') > idxOf(steps, 'write')
        && steps[lastIdxOf(steps, 'readback')]?.readbackOk === true
        && idxOf(steps, 'failure') < 0)
      conflicts.push('步序显示写入回读成功,载荷却称未持久化');
    if (!steps.length) missing.push('failure-or-nowrite-evidence');
  }
}

function closeC39(ext, steps, conflicts, missing) {
  if (ext.configSaved === true) {
    for (const k of ['save', 'save-readback'])
      if (idxOf(steps, k) < 0) missing.push(k);
    orderGate(steps, 'preview', 'save', conflicts,
      '保存步须在预览之后(预览不冒充保存)');
    orderGate(steps, 'save', 'save-readback', conflicts);
    const sv = steps[lastIdxOf(steps, 'save')];
    const rb = steps[lastIdxOf(steps, 'save-readback')];
    if (sv && rb) {
      const a = str(sv.configHash); const b = str(rb.configHash);
      if (!a || !b) missing.push('save/save-readback.configHash');
      else if (a !== b) conflicts.push('保存回读configHash不一致');
    }
  }
  if (ext.deliveredClaimed === true) {
    const d = steps[lastIdxOf(steps, 'delivery')];
    if (!d) missing.push('delivery');
    else if (!str(d.receiptId)
        || (ext.deliveryReceiptId
          && str(d.receiptId) !== ext.deliveryReceiptId))
      conflicts.push('送达步回执与载荷回执身份不一致');
    const h = steps[lastIdxOf(steps, 'history')];
    if (!h) missing.push('history');
    else if (Array.isArray(h.receiptIds) && ext.deliveryReceiptId
        && !h.receiptIds.includes(ext.deliveryReceiptId))
      conflicts.push('历史步不含所称送达回执');
    // 分页变化后沿用变化前的空历史/送达结论 = 失效证据冒充。
    const pg = lastIdxOf(steps, 'pagination-change');
    if (pg >= 0 && lastIdxOf(steps, 'history') < pg)
      conflicts.push('分页变化后未重读历史,旧结论失效');
  }
  if (ext.historyShownEmpty === true
      && lastIdxOf(steps, 'pagination-change')
        > lastIdxOf(steps, 'history')
      && idxOf(steps, 'pagination-change') >= 0)
    conflicts.push('分页变化后仍显示变化前空历史结论');
}

function closeC26(ext, steps, conflicts, missing) {
  for (const s of steps) {
    if (str(s.code) && ext.code && str(s.code) !== ext.code)
      conflicts.push('步序code与目标股不一致(串股)');
    if (str(s.provider) && ext.provider
        && str(s.provider) !== ext.provider)
      conflicts.push('步序provider中途变更,证据不可比');
    if (s.kind === 'read-archive' && s.writeExecuted === true)
      conflicts.push('只读档案步声称已执行写动作');
  }
  if (ext.mode && ext.mode !== 'read-archive') {
    const execAt = idxOf(steps, ext.mode);
    if (execAt < 0) missing.push(ext.mode);
    // 触发+授权必须在执行步之前（步或执行步自带双标记且有
    // trigger 步在先，二者缺一不算显式触发闭环）。
    const trigAt = idxOf(steps, 'trigger');
    const authAt = idxOf(steps, 'authorize');
    if (execAt >= 0) {
      if (trigAt < 0 || trigAt > execAt) missing.push('trigger-before-execute');
      if (authAt < 0 || authAt > execAt) missing.push('authorize-before-execute');
      const impAt = lastIdxOf(steps, 'impact-check');
      if (impAt < execAt) missing.push('impact-check-after-execute');
    }
  } else if (ext.mode === 'read-archive') {
    if (idxOf(steps, 'capture') >= 0 || idxOf(steps, 'import') >= 0)
      conflicts.push('载荷称只读,步序却含采集/导入执行步');
    if (!steps.length) missing.push('read-archive');
  }
}

const SNAPSHOT_IDENTITY = {
  C37: ['decisionId', 'batchId', 'day'],
  REVIEW09: ['day'], REVIEW11: ['day', 'strategyId'],
  REVIEW12: ['day', 'planDay'], REVIEW13: ['day', 'archiveDay'],
  R20: ['rankedBy', 'sampleFrom', 'sampleTo'],
};
function closeSnapshot(id, ext, steps, conflicts) {
  for (const s of steps)
    for (const k of SNAPSHOT_IDENTITY[id] ?? [])
      if (str(s[k]) && ext[k] && str(s[k]) !== String(ext[k]))
        conflicts.push(`快照步${k}与载荷不一致(串批次/串日)`);
}

// 单条闭环判定。input: {payload, steps, opts}。
// closure: closed|open|conflict|unjudged。
// unjudged=提取 missing/blocked/error（无证据不判闭环）；
// open=提取 ready 但生命周期步缺失；conflict=任一层矛盾。
export function closeItem(id, input = {}) {
  const key = typeof id === 'string' ? id.trim().toUpperCase() : '';
  if (!INTERNAL_CLOSURE_IDS.includes(key)) return null;
  const payload = isObj(input?.payload) ? input.payload : {};
  // 只核 ok/success/error 信封键：rejected 等计数字段是业务
  // 数据不误杀（同写载荷口径）。
  const env = {};
  for (const k of ['ok', 'success', 'error'])
    if (k in payload) env[k] = payload[k];
  const envelopeConflict = payloadRejection(env)
    ? ['判定真源拒绝信封'] : [];
  const ext = P1A43_EXTRACTORS[key](payload, input?.opts ?? {});
  const conflicts = [...envelopeConflict, ...(ext.conflicts ?? [])];
  const missingSteps = [];
  let steps = [];
  if (input?.steps !== undefined && !Array.isArray(input.steps))
    conflicts.push('steps非数组');
  else steps = genericStepGate(key, input?.steps ?? [], conflicts);

  if (ext.state === 'ready' || steps.length) {
    if (key === 'C22') closeC22(ext, steps, conflicts, missingSteps);
    else if (key === 'C31') closeC31(ext, steps, conflicts, missingSteps);
    else if (key === 'C39') closeC39(ext, steps, conflicts, missingSteps);
    else if (key === 'C26') closeC26(ext, steps, conflicts, missingSteps);
    else closeSnapshot(key, ext, steps, conflicts);
  }
  const closure = conflicts.length ? 'conflict'
    : ext.state !== 'ready' ? 'unjudged'
    : missingSteps.length ? 'open' : 'closed';
  return {
    id: key, closure, extractorState: ext.state,
    missing: ext.missing ?? [], missingSteps: [...new Set(missingSteps)],
    conflicts: [...new Set(conflicts)],
    lifecycleRequired: LIFECYCLE_IDS.includes(key) || key === 'C39',
    externalRemaining: P1A43_EXTERNAL_REMAINING[key] ?? null,
    realPayloadVerified: false, formallyAcceptedNew: 0,
  };
}

// 跨项对账：只在联结键明示时强制；无联结键 unjudged 并说明原因，
// 同日/同策略名不自动视为同口径。raw 载荷用于取联结键（batchId）。
export function crossCheck(payloadById = {}) {
  const raw = isObj(payloadById) ? payloadById : {};
  const ext = {};
  for (const id of INTERNAL_CLOSURE_IDS)
    ext[id] = P1A43_EXTRACTORS[id](isObj(raw[id]) ? raw[id] : {});
  const checks = [];
  const push = (pair, status, reason) =>
    checks.push({ pair, status, reason });

  // C37 × REVIEW09：batchId 联结才对分母/入选。
  const b37 = ext.C37.batchId;
  const b09 = str(raw.REVIEW09?.batchId);
  if (!b37 || !b09) push('C37xREVIEW09', 'unjudged',
    '无共同batchId联结键,同日不冒充同分母口径');
  else if (b37 !== b09) push('C37xREVIEW09', 'unjudged',
    'batchId不同,属不同批次不对账');
  else if (ext.C37.denominator !== ext.REVIEW09.denominator
      || ext.C37.selected !== ext.REVIEW09.selected)
    push('C37xREVIEW09', 'conflict',
      '同批次决策与选股复盘分母/入选不一致');
  else if (ext.C37.day && ext.REVIEW09.day
      && ext.C37.day !== ext.REVIEW09.day)
    push('C37xREVIEW09', 'conflict', '同批次日期不一致(串日)');
  else push('C37xREVIEW09', 'consistent', '同批次分母/入选/日期一致');

  // REVIEW11 × R20：策略在榜且按胜率排名才复算数值。
  const row = Array.isArray(ext.R20.rows)
    ? ext.R20.rows.find((r) => r.strategyId === ext.REVIEW11.strategyId)
    : null;
  if (!ext.REVIEW11.strategyId || !row)
    push('REVIEW11xR20', 'unjudged', '策略不在排行内或无排行,不可对账');
  else if (ext.R20.rankedBy !== 'winRate')
    push('REVIEW11xR20', 'unjudged',
      `排行指标为${ext.R20.rankedBy ?? '未知'},非胜率不复算`);
  else if (ext.REVIEW11.recalculatedWinRate === null
      || row.value === null)
    push('REVIEW11xR20', 'unjudged', '胜率复算值或排行值缺失');
  else if (Math.abs(row.value - ext.REVIEW11.recalculatedWinRate) > 0.51)
    push('REVIEW11xR20', 'conflict', '排行胜率与样本复算胜率不一致');
  else push('REVIEW11xR20', 'consistent', '排行胜率与复算一致(容差0.51)');

  // REVIEW12 × REVIEW13：计划日必须晚于档案日，档案不得来自未来计划。
  if (!ext.REVIEW12.planDay || !ext.REVIEW13.archiveDay)
    push('REVIEW12xREVIEW13', 'unjudged', 'planDay/archiveDay缺失');
  else if (ext.REVIEW13.archiveDay >= ext.REVIEW12.planDay)
    push('REVIEW12xREVIEW13', 'conflict',
      '档案日不早于明日计划日,未来档案冒充历史');
  else push('REVIEW12xREVIEW13', 'consistent', '档案日早于计划日');

  // REVIEW13 × REVIEW09：batchId 联结才对分母。
  const b13 = str(raw.REVIEW13?.batchId);
  const d13 = raw.REVIEW13?.denominator;
  if (!b13 || !b09 || b13 !== b09)
    push('REVIEW13xREVIEW09', 'unjudged', '无共同batchId联结键不对账');
  else if (typeof d13 !== 'number' || ext.REVIEW09.denominator === null)
    push('REVIEW13xREVIEW09', 'unjudged', '档案分母缺失');
  else if (d13 !== ext.REVIEW09.denominator)
    push('REVIEW13xREVIEW09', 'conflict', '同批次档案分母与复盘分母不一致');
  else push('REVIEW13xREVIEW09', 'consistent', '同批次分母一致');

  return checks;
}

// 10 条汇总：分开统计 closed/open/conflict/unjudged 与跨项冲突；
// overallClosed 需 10 条全 closed 且跨项无 conflict（unjudged 跨项
// 不阻断单项闭环，但如实列出，不冒充已对账）。
export function summarizeInternalClosure(input = {}) {
  const payloadById = isObj(input?.payloadById) ? input.payloadById : {};
  const stepsById = isObj(input?.stepsById) ? input.stepsById : {};
  const items = INTERNAL_CLOSURE_IDS.map((id) => closeItem(id, {
    payload: payloadById[id] ?? {}, steps: stepsById[id],
    opts: input?.opts,
  }));
  const cross = crossCheck(payloadById);
  const idsIn = (c) => items.filter((i) => i.closure === c)
    .map((i) => i.id);
  const crossConflicts = cross.filter((c) => c.status === 'conflict');
  return {
    total: items.length, items, cross,
    closed: idsIn('closed'), open: idsIn('open'),
    conflict: idsIn('conflict'), unjudged: idsIn('unjudged'),
    crossConflicts: crossConflicts.map((c) => c.pair),
    crossUnjudged: cross.filter((c) => c.status === 'unjudged')
      .map((c) => c.pair),
    overallClosed: idsIn('closed').length === items.length
      && crossConflicts.length === 0,
    realPayloadVerified: 0, formallyAcceptedNew: 0,
  };
}
