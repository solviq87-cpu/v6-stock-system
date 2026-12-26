// 116攻坚 A18：REPORT01/02/07/12 复算证据（候选，不签收）。
//
// 目的：四条的计数不采信归档自报，全部由原始行独立复算，
// 并与既有生产者（muse-p3bc21-producer transform）交叉对账；
// 两路不一致即登记 mismatch，不取任一冒充通过。
//   REPORT01 12 模块体检：本地 423 规格名册逐模块复算
//     （checked/issues=pending+结构问题），与生产者本地计算
//     逐模块对账；issues>0 如实未达标，不报 0 问题。
//   REPORT02 逐源质量：coverage/stale/conflict 率由
//     covered/stale/conflict/universe 原始计数复算（自报率
//     仅作对账，差 >0.01 登记）；缺原始计数或 asOf 的源
//     登记 missingFields，不用自报率冒充复算通过。
//   REPORT07 流程运行：steps/passedSteps 由 steps[] 原始
//     步行复算，ranAt 须正且不超未来容忍；自报步数对账。
//   REPORT12 问题闭环：verified 须带 evidenceRef/Hash，
//     重复 id 拒绝；逐项登记未验证/缺证据清单。
// 输入为原始记录（archive data 形态），provenance 真伪不在
// 本层认证：复算一致只证明计数可复现，不证明来源真实，
// 转完整/销账须中央裁决，signoffDelta 恒 0。
import { produceP3bc21Item } from './muse-p3bc21-producer.mjs';
import { P3BC_AUTHORITATIVE } from './muse-p3bc-closeout.mjs';
import { payloadRejection, simulatedMarker }
  from './muse-wiring-state.mjs';

export const A18_REPORT_IDS = Object.freeze(
  ['REPORT01', 'REPORT02', 'REPORT07', 'REPORT12']);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const nonEmpty = v => typeof v === 'string' && v.trim().length > 0;
const pct = (n, d) => fin(n) && fin(d) && d > 0 ? n / d * 100 : null;
const close = (a, b) => fin(a) && fin(b) && Math.abs(a - b) <= 0.01;

function recalc01(nowMs) {
  const produced = produceP3bc21Item('REPORT01', { nowMs });
  const modules = produced.payload?.modules ?? [];
  const names = modules.map(m => m.name);
  const issuesTotal = modules.reduce(
    (a, m) => a + (fin(m.issues) ? m.issues : 0), 0);
  const complete = names.length ===
      P3BC_AUTHORITATIVE.modules.length &&
    P3BC_AUTHORITATIVE.modules.every(n => names.includes(n)) &&
    modules.every(m => m.checked === true);
  return { id: 'REPORT01', source: produced.source,
    recomputed: { modules, moduleCount: names.length,
      expectedModules: P3BC_AUTHORITATIVE.modules.length,
      issuesTotal },
    producerPayload: produced.payload,
    consistent: produced.state === 'produced' && complete,
    ready: complete && issuesTotal === 0,
    lastStep: !complete ? '12 模块名册未全覆盖/未全 checked'
      : issuesTotal > 0
        ? `本地审计 issues=${issuesTotal}（pending 规格），` +
          '底层体检真实回包未到，不冒充通过'
        : '待中央裁决' };
}

function recalc02(data) {
  const sources = Array.isArray(data?.sources) ? data.sources : null;
  if (!sources) return { id: 'REPORT02', consistent: false,
    ready: false, recomputed: null,
    lastStep: '缺 sources 原始记录（逐源 covered/stale/conflict/universe/asOf）' };
  const rows = [], mismatches = [], missingFields = [];
  const seen = new Set();
  for (const s of sources) {
    if (!isObj(s) || !nonEmpty(s.id)) {
      missingFields.push('sources[].id'); continue;
    }
    if (seen.has(s.id)) mismatches.push(`源 id 重复：${s.id}`);
    seen.add(s.id);
    const row = { id: s.id,
      coveragePct: pct(s.covered, s.universe),
      staleRatePct: pct(s.stale, s.universe),
      conflictRatePct: pct(s.conflict, s.universe),
      asOf: nonEmpty(s.asOf) ? s.asOf : null };
    for (const [k, raw] of [['coveragePct', s.covered],
        ['staleRatePct', s.stale], ['conflictRatePct', s.conflict]])
      if (row[k] === null)
        missingFields.push(`${s.id}.${raw === undefined
          ? k.replace('Pct', '').replace('Rate', '') : 'universe'}`);
    if (!row.asOf) missingFields.push(`${s.id}.asOf`);
    for (const k of ['coveragePct', 'staleRatePct', 'conflictRatePct'])
      if (fin(s[k]) && row[k] !== null && !close(s[k], row[k]))
        mismatches.push(
          `${s.id}.${k} 自报 ${s[k]} ≠ 复算 ${row[k].toFixed(4)}`);
    rows.push(row);
  }
  const consistent = !mismatches.length && !missingFields.length &&
    rows.length > 0;
  const ready = consistent && rows.every(r =>
    r.coveragePct > 0 && r.staleRatePct < 100 &&
    r.conflictRatePct < 100);
  return { id: 'REPORT02', recomputed: { sources: rows },
    mismatches, missingFields, consistent, ready,
    lastStep: ready ? '待中央裁决（provenance 真伪另核）'
      : [...mismatches, ...missingFields.map(f => `缺 ${f}`)]
          .join('；') || '有源覆盖为零或过期/冲突率 100%' };
}

function recalc07(data, nowMs) {
  const flows = Array.isArray(data?.flows) ? data.flows : null;
  if (!flows) return { id: 'REPORT07', consistent: false,
    ready: false, recomputed: null,
    lastStep: '缺 flows 原始记录（逐流程 ranAt + steps[] 步行）' };
  const rows = [], mismatches = [], missingFields = [];
  const seen = new Set();
  for (const f of flows) {
    if (!isObj(f) || !nonEmpty(f.name)) {
      missingFields.push('flows[].name'); continue;
    }
    if (seen.has(f.name)) mismatches.push(`流程重名：${f.name}`);
    seen.add(f.name);
    const steps = Array.isArray(f.steps) ? f.steps : null;
    if (!steps) missingFields.push(`${f.name}.steps[]`);
    if (!(fin(f.ranAt) && f.ranAt > 0))
      missingFields.push(`${f.name}.ranAt`);
    else if (f.ranAt > nowMs + 300000)
      mismatches.push(`${f.name}.ranAt 在未来`);
    const row = { name: f.name, ranAt: fin(f.ranAt) ? f.ranAt : null,
      steps: steps ? steps.length : null,
      passedSteps: steps
        ? steps.filter(s => s?.passed === true).length : null };
    if (fin(f.steps) && row.steps !== null && f.steps !== row.steps)
      mismatches.push(`${f.name}.steps 自报 ${f.steps} ≠ 复算 ${row.steps}`);
    if (fin(f.passedSteps) && row.passedSteps !== null &&
        f.passedSteps !== row.passedSteps)
      mismatches.push(
        `${f.name}.passedSteps 自报 ${f.passedSteps} ≠ 复算 ${row.passedSteps}`);
    rows.push(row);
  }
  const consistent = !mismatches.length && !missingFields.length &&
    rows.length > 0;
  const ready = consistent && rows.every(r =>
    r.steps > 0 && r.passedSteps === r.steps);
  return { id: 'REPORT07', recomputed: { flows: rows },
    mismatches, missingFields, consistent, ready,
    lastStep: ready ? '待中央裁决（正式入口复跑 provenance 另核）'
      : [...mismatches, ...missingFields.map(f => `缺 ${f}`)]
          .join('；') || '有流程步数为空或未全过' };
}

function recalc12(data) {
  const issues = Array.isArray(data?.issues) ? data.issues : null;
  if (!issues) return { id: 'REPORT12', consistent: false,
    ready: false, recomputed: null,
    lastStep: '缺 issues 原始记录（逐问题 id/verified/evidenceRef）' };
  const seen = new Set(), dup = [], unverified = [], noEvidence = [];
  for (const x of issues) {
    if (!isObj(x) || !nonEmpty(x.id)) { unverified.push('?'); continue; }
    if (seen.has(x.id)) dup.push(x.id);
    seen.add(x.id);
    if (x.verified !== true) unverified.push(x.id);
    else if (!nonEmpty(x.evidenceRef) && !nonEmpty(x.evidenceHash))
      noEvidence.push(x.id);
  }
  const consistent = !dup.length && issues.length > 0;
  const ready = consistent && !unverified.length && !noEvidence.length;
  return { id: 'REPORT12',
    recomputed: { total: issues.length,
      verified: issues.length - unverified.length,
      unverified, noEvidence, duplicateIds: dup },
    mismatches: dup.map(id => `问题 id 重复：${id}`),
    consistent, ready,
    lastStep: ready ? '待中央裁决（证据原件另核）'
      : [dup.length && `重复 id：${dup.join(',')}`,
         unverified.length && `未验证：${unverified.join(',')}`,
         noEvidence.length && `已验证缺证据引用：${noEvidence.join(',')}`,
         !issues.length && 'issues 为空，闭环未证明']
          .filter(Boolean).join('；') };
}

/** 四条复算：archive={REPORT02:{data},...} 原始记录注入；
 * REPORT01 本地名册复算。ready 仅复算达标候选，不销账。 */
export function recalcA18Reports(input = {}) {
  const archive = isObj(input?.archive) ? input.archive : {};
  const nowMs = fin(input?.nowMs) ? input.nowMs : Date.now();
  const dataOf = id => {
    const r = archive[id];
    return isObj(r?.data) ? r.data : isObj(r) ? r : null;
  };
  const rows = [recalc01(nowMs), recalc02(dataOf('REPORT02')),
    recalc07(dataOf('REPORT07'), nowMs),
    recalc12(dataOf('REPORT12'))];
  // 判定真源门：归档信封/原始记录带拒绝、锁定、模拟等标记时，
  // 即使计数可复算也不得 consistent/ready（拒绝包不洗白）。
  // REPORT02 原始计数域 sources[].stale/conflict 是数值计数，
  // 不是信封 stale 标记；判定前剥除该两域防误杀合法归档，
  // 信封层 meta.ok/locked/simulated 等仍全量判定。
  const gateInput = id => {
    const rec = archive[id];
    if (id !== 'REPORT02' || !isObj(rec)) return rec;
    const data = isObj(rec.data) ? rec.data : rec;
    if (!Array.isArray(data.sources)) return rec;
    const sources = data.sources.map(s => {
      if (!isObj(s)) return s;
      const { stale, conflict, ...rest } = s;
      return rest;
    });
    return isObj(rec.data)
      ? { ...rec, data: { ...data, sources } }
      : { ...rec, sources };
  };
  for (const row of rows.slice(1)) {
    const rejection = payloadRejection(gateInput(row.id)) ??
      (simulatedMarker(archive[row.id]) ? 'simulated' : null);
    if (!rejection) continue;
    row.consistent = false; row.ready = false;
    row.mismatches = [...(row.mismatches ?? []),
      `判定真源拒绝归档记录：${rejection}`];
    row.lastStep = '归档记录被判定真源拒绝，须换真实未拒绝回包复算';
  }
  // 与生产者 transform 交叉对账（有归档时）：payload 计数须一致
  for (const row of rows.slice(1)) {
    const data = dataOf(row.id);
    if (payloadRejection(gateInput(row.id)) ||
        simulatedMarker(archive[row.id])) {
      row.producerCrossCheck = 'rejected-by-state'; continue;
    }
    if (!data) { row.producerCrossCheck = 'no-archive'; continue; }
    const produced = produceP3bc21Item(row.id, {
      nowMs, archiveRecord: { id: row.id,
        provenance: 'real-return', capturedAt: nowMs, data } });
    row.producerCrossCheck = produced.state;
    if (produced.state === 'produced' && row.recomputed) {
      const p = JSON.stringify(produced.payload);
      const mine = JSON.stringify(row.id === 'REPORT02'
        ? { sources: row.recomputed.sources }
        : row.id === 'REPORT07'
          ? { flows: row.recomputed.flows }
          : { issues: data.issues });
      if (p !== mine) {
        row.consistent = false; row.ready = false;
        row.mismatches = [...(row.mismatches ?? []),
          '与生产者 transform payload 不一致'];
        row.lastStep = '复算与生产者不一致，待排查';
      }
    }
  }
  return { ids: [...A18_REPORT_IDS], rows,
    readyIds: rows.filter(r => r.ready).map(r => r.id),
    consistentIds: rows.filter(r => r.consistent).map(r => r.id),
    acceptance: 'not-formally-accepted', signoffDelta: 0,
    note: '复算一致只证明计数可复现；provenance 真伪与' +
      '转完整须中央裁决，不自报销账' };
}
