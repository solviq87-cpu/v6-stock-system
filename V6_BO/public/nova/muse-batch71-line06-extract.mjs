// batch71 线6（2026-12-19）：C23 五期限 / FN098 / C21 已取字段未提取补接线。
// 独立纯函数提取模块：只读已取 payload（pick-review / learn-status 及可选
// agent-status、public-factors 回包），不取数、不改共享核心链、不推送。
// 口径：缺失=null 不填零；不由 rows.length 推导 sampleCount；modelVersion
// 只认显式字段不猜；同 days 冲突标 conflict 不取其一；未知期限单列不丢。
import { payloadRejection } from './muse-wiring-state.mjs';

export const C23_HORIZONS = Object.freeze([1, 3, 5, 10, 20]);

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonEmptyStr = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
const finiteNum = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const simSource = p => typeof p?.source === 'string' &&
  /mock|simulat|demo|fixture/i.test(p.source);

// days 只认正安全整数或 "T+n"（与 muse-core-chain 既有口径一致），其余不猜。
export function parseHorizonDays(raw) {
  if (Number.isSafeInteger(raw) && raw > 0) return raw;
  if (typeof raw === 'string' && /^T\+(\d+)$/i.test(raw.trim())) {
    const n = Number(raw.trim().slice(2));
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

// 单窗状态：与 reviewView 分列口径对齐，再映射到 windows5 语义枚举
// pending / unvaluable / observed；零变化是 observed 的子标记，不并入未到期。
function windowState(win) {
  if (!isObj(win)) return 'unvaluable';
  if (win.status === 'notDue' || win.status === 'pending' || Object.is(win.due, false))
    return 'pending';
  if (win.status === 'unvaluable' || Object.is(win.valuable, false) ||
      finiteNum(win.change) === null)
    return 'unvaluable';
  return 'observed';
}

// C23：pick-review 已取回包 → originDay + 每行五期限逐窗明细。
// opts.code 只取本股行；opts.day 与 result.day 不符时整组 dayMismatch 清空
// （与 reviewView 一致，旧日行不冒充目标日）。
export function extractC23(payload, opts = {}) {
  const base = { id: 'C23', route: '/api/decision-center/pick-review',
    originDay: null, status: null, asOf: null, rows: [], missing: [] };
  if (!isObj(payload)) return { ...base, state: 'missing', missing: ['payload'] };
  if (payloadRejection(payload)) return { ...base, state: 'error', missing: ['payloadRejected'] };
  const r = isObj(payload.result) ? payload.result : payload;
  const originDay = /^\d{4}-\d{2}-\d{2}$/.test(r.day ?? '') ? r.day : null;
  const out = { ...base, originDay, status: nonEmptyStr(r.status),
    asOf: nonEmptyStr(r.asOf), simulated: simSource(payload) };
  if (opts.day && originDay && opts.day !== originDay)
    return { ...out, state: 'dayMismatch', missing: ['originDayMismatch'] };
  if (!originDay) out.missing.push('originDay');
  if (!Array.isArray(r.rows)) {
    out.missing.push('rows');
    return { ...out, state: 'missing' };
  }
  const seenCodes = new Set();
  for (const row of r.rows) {
    if (!isObj(row) || !nonEmptyStr(String(row.code ?? ''))) continue;
    const code = String(row.code);
    if (opts.code && code !== String(opts.code)) continue;
    if (seenCodes.has(code)) continue;
    seenCodes.add(code);
    const byDays = new Map(); const extraWindows = []; const conflicts = [];
    for (const win of Array.isArray(row.windows) ? row.windows : []) {
      const days = parseHorizonDays(win?.days ?? win?.window ?? win?.horizon);
      const entry = { days, state: windowState(win),
        change: finiteNum(win?.change),
        zeroChange: windowState(win) === 'observed' && finiteNum(win?.change) === 0 };
      if (entry.state !== 'observed') entry.change = finiteNum(win?.change);
      if (days === null || !C23_HORIZONS.includes(days)) {
        extraWindows.push(entry); continue;
      }
      const prev = byDays.get(days);
      if (!prev) { byDays.set(days, entry); continue; }
      if (prev.state === entry.state && prev.change === entry.change) continue;
      conflicts.push(days);
      byDays.set(days, { days, state: 'conflict', change: null, zeroChange: false });
    }
    const windows = C23_HORIZONS.map(days =>
      byDays.get(days) ?? { days, state: 'missing', change: null, zeroChange: false });
    out.rows.push({ code, freezeHash: nonEmptyStr(row.freezeHash),
      price: finiteNum(row.price), windows, extraWindows,
      conflicts: [...new Set(conflicts)],
      counts: {
        pending: windows.filter(w => w.state === 'pending').length,
        unvaluable: windows.filter(w => w.state === 'unvaluable').length,
        observed: windows.filter(w => w.state === 'observed').length,
        zeroChange: windows.filter(w => w.zeroChange).length,
        missing: windows.filter(w => w.state === 'missing').length,
        conflict: windows.filter(w => w.state === 'conflict').length,
      },
      complete5: windows.every(w =>
        ['pending', 'unvaluable', 'observed'].includes(w.state)),
    });
  }
  if (opts.code && !out.rows.length) out.missing.push('ownRow');
  out.state = out.rows.length ? 'ready' : 'missing';
  return out;
}

// 显式字段候选路径（按序），记录命中路径供回查；不做模糊猜测。
function pickExplicit(payload, paths) {
  for (const path of paths) {
    let cur = payload;
    for (const seg of path.split('.')) cur = isObj(cur) ? cur[seg] : undefined;
    if (cur !== undefined && cur !== null) return { value: cur, path };
  }
  return { value: null, path: null };
}

// FN098：learn-status 已取回包 → learnState / updatedAt / sampleCount。
// sampleCount 只认显式非负整数（字符串数字拒绝），绝不由 rows.length 推导；
// updatedAt 只认可解析时间，非法值记 invalid 不透传冒充。
export function extractFN098(payload) {
  const base = { id: 'FN098', route: '/api/learn-status', learnState: null,
    learnStatePath: null, updatedAt: null, updatedAtRaw: null,
    sampleCount: null, success: null, missing: [], invalid: [] };
  if (!isObj(payload)) return { ...base, state: 'missing', missing: ['payload'] };
  if (payloadRejection(payload)) return { ...base, state: 'error', missing: ['payloadRejected'] };
  const out = { ...base, simulated: simSource(payload) };
  const ls = pickExplicit(payload, ['learnState', 'result.learnState', 'status', 'result.status']);
  out.learnState = nonEmptyStr(ls.value);
  out.learnStatePath = out.learnState ? ls.path : null;
  if (!out.learnState) out.missing.push('learnState');
  const ua = pickExplicit(payload, ['updatedAt', 'result.updatedAt']);
  if (ua.value === null) out.missing.push('updatedAt');
  else {
    const t = typeof ua.value === 'number' ? ua.value : Date.parse(ua.value);
    if (Number.isFinite(t)) {
      out.updatedAt = new Date(t).toISOString();
      out.updatedAtRaw = ua.value;
    } else out.invalid.push('updatedAt');
  }
  const sc = pickExplicit(payload, ['sampleCount', 'result.sampleCount']);
  if (sc.value === null) out.missing.push('sampleCount');
  else if (Number.isSafeInteger(sc.value) && sc.value >= 0) out.sampleCount = sc.value;
  else out.invalid.push('sampleCount');
  out.success = typeof payload.success === 'boolean' ? payload.success : null;
  out.state = out.missing.length || out.invalid.length ? 'partial' : 'ready';
  return out;
}

const rowLabel = r => nonEmptyStr(r?.feature) ?? nonEmptyStr(r?.name) ??
  nonEmptyStr(r?.id) ?? nonEmptyStr(r?.factor);

// C21：learn-status 行三类列示 + modelVersion 显式来源。
// extraPayloads 可传已取的 agent-status / public-factors 回包（本模块不取数）；
// 三类分列不混，missing∩disabled 重叠如实报 overlap（listsDistinct 会拒）。
export function extractC21(learnPayload, extraPayloads = {}) {
  const base = { id: 'C21', modelVersion: null, modelVersionSource: null,
    outOfSample: [], outOfSampleCount: null, missingFactors: [],
    disabledFeatures: [], disabledCount: null, unlabeledDisabled: 0,
    overlap: [], missing: [] };
  const sources = [['learn-status', learnPayload],
    ['agent-status', extraPayloads.agentStatus],
    ['public-factors', extraPayloads.publicFactors],
    ['learning-runtime', extraPayloads.learningRuntime]];
  for (const [name, p] of sources) {
    if (!isObj(p) || payloadRejection(p)) continue;
    const mv = pickExplicit(p, ['modelVersion', 'result.modelVersion',
      'model.version', 'result.model.version']);
    if (nonEmptyStr(mv.value)) {
      base.modelVersion = nonEmptyStr(mv.value);
      base.modelVersionSource = `${name}:${mv.path}`;
      break;
    }
  }
  if (!base.modelVersion) base.missing.push('modelVersion');
  if (!isObj(learnPayload) || payloadRejection(learnPayload)) {
    base.missing.push('learnPayload');
    return { ...base, state: 'missing' };
  }
  const rows = Array.isArray(learnPayload.rows) ? learnPayload.rows : null;
  if (!rows) { base.missing.push('rows'); return { ...base, state: 'partial' }; }
  const missingSet = new Set();
  for (const f of Array.isArray(learnPayload.missingFactors)
    ? learnPayload.missingFactors : [])
    if (nonEmptyStr(f)) missingSet.add(f.trim());
  let disabled = 0, oos = 0;
  for (const r of rows) {
    if (!isObj(r)) continue;
    for (const f of Array.isArray(r.missingFactors) ? r.missingFactors : [])
      if (nonEmptyStr(f)) missingSet.add(f.trim());
    if (Object.is(r.enabled, false)) {
      disabled++;
      const label = rowLabel(r);
      if (label) base.disabledFeatures.push(label);
      else base.unlabeledDisabled++;
    }
    if (r.outOfSample === true) {
      oos++;
      const label = rowLabel(r);
      if (label) base.outOfSample.push(label);
    }
  }
  base.missingFactors = [...missingSet];
  base.disabledCount = disabled;
  base.outOfSampleCount = oos;
  base.overlap = base.disabledFeatures.filter(x => missingSet.has(x));
  base.state = base.missing.length ? 'partial' : 'ready';
  return base;
}

// 汇总：逐编号报已提取/仍缺；readyForSemantics 仅表示必需字段齐备可喂
// dispatch423 复核，不等于真实回包接通、不计签收。
export function extractBatch71Line06({ pickReviewPayload, learnPayload,
  agentStatus, publicFactors, learningRuntime, code, day } = {}) {
  const c23 = extractC23(pickReviewPayload, { code, day });
  const fn098 = extractFN098(learnPayload);
  const c21 = extractC21(learnPayload, { agentStatus, publicFactors, learningRuntime });
  const own = code ? c23.rows[0] : null;
  return { c23, fn098, c21, gaps: {
    C23: { readyForSemantics: !!(c23.originDay && own?.complete5),
      missing: [...c23.missing,
        ...(own ? own.windows.filter(w => w.state === 'missing' || w.state === 'conflict')
          .map(w => `days${w.days}:${w.state}`) : ['ownRowWindows'])] },
    FN098: { readyForSemantics: fn098.state === 'ready',
      missing: [...fn098.missing, ...fn098.invalid.map(x => `${x}:invalid`)] },
    C21: { readyForSemantics: c21.state === 'ready' && !c21.overlap.length,
      missing: [...c21.missing,
        ...(c21.overlap.length ? ['missing∩disabledOverlap'] : [])] },
  } };
}
