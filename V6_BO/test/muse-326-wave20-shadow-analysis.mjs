// 326 主任务 20 路之 20：206 遮蔽 / 144 双跑分歧裁决准备（只读分析）。
// 不改中央文件（muse-dispatch-truth / muse-live-entry / hub 仅 import 只读实跑），
// 不推送、不签收。空载荷 {} 实跑 owner 与全部影子，逐条分类分歧，
// 326 内 53 条重点。输出 JSON 到 stdout，供凭据
// docs/validation/fayo-326-wave20-shadow-20261219.md 引用复跑。
// 用法：node V6_BO/test/muse-326-wave20-shadow-analysis.mjs [--md]
import { readFileSync } from 'node:fs';
import {
  DISPATCH_TRUTH_ROWS, summarizeDispatchTruth, verifyDispatchTruth,
  dispatchByTruth,
} from '../public/nova/muse-dispatch-truth.mjs';
import { dispatch423 } from '../public/nova/muse-semantics-423.mjs';
import { dispatchBatch72 } from '../public/nova/muse-batch72-dispatch.mjs';
import { createLiveEntryMount } from '../public/nova/muse-live-entry.mjs';

// ---- 326 名册：解析中央台账 §3 逐编号表（分组标题 + 行首编号）----
const ledger = readFileSync(new URL(
  '../../docs/validation/fayo-326-central-ledger-20261219.md',
  import.meta.url), 'utf8');
const groupOf = new Map();
let group = null;
for (const line of ledger.split('\n')) {
  const h = line.match(/^### (\S+) /);
  if (h) { group = h[1]; continue; }
  if (/^## /.test(line)) { group = null; continue; }
  const row = line.match(/^\| ([^| ]+) \| (?:已接可达|隔离层|未接) \|/);
  if (group && row) {
    if (groupOf.has(row[1])) throw new Error(`326 重复 ${row[1]}`);
    groupOf.set(row[1], group);
  }
}
if (groupOf.size !== 326) throw new Error(`326 解析 ${groupOf.size} ≠ 326`);

const stateOf = (r) => r?.state ?? r?.status ?? 'rejected';
const HARD_REJECT = new Set(['rejected', 'invalid', 'conflict', 'error',
  'identity_mismatch']);
const SOFT_NONPASS = new Set(['missing', 'stale', 'undetermined',
  'undecided', 'incomplete-denominator', 'partial', 'unknown']);
const isPassLike = (s) => !HARD_REJECT.has(s) && !SOFT_NONPASS.has(s);

const mount = createLiveEntryMount({});
const shadowed = DISPATCH_TRUTH_ROWS.filter((r) => r.shadowed.length);
const rows = shadowed.map((r) => {
  const ownerRun = dispatchByTruth(r.id, {}, {});
  const ownerState = stateOf(ownerRun.result);
  const shadows = r.shadowed.map((d) => {
    let state;
    try {
      state = stateOf(d === 'dispatch423'
        ? dispatch423(r.id, {}) : dispatchBatch72(r.id, {}, {}));
    } catch { state = 'error(thrown)'; }
    return { dispatcher: d, state };
  });
  const live = mount.dispatchLive(r.id, {});
  // 分歧分类（空载荷口径；通过类=非拒绝非缺失的贴标/通过态）
  const shadowHard = shadows.some((s) => HARD_REJECT.has(s.state));
  const shadowSoft = shadows.some((s) => SOFT_NONPASS.has(s.state));
  const shadowPass = shadows.some((s) => isPassLike(s.state));
  let category;
  if (isPassLike(ownerState) && shadowHard) category = 'A-owner通过类/影子硬拒绝';
  else if (isPassLike(ownerState) && shadowSoft) category = 'B-owner通过类/影子缺失类';
  else if (isPassLike(ownerState) && shadowPass
    && shadows.every((s) => s.state === ownerState)) category = 'D-同态';
  else if (isPassLike(ownerState)) category = 'D2-owner通过类/影子异态通过类';
  else if (shadowPass && !shadowHard) category = 'E-owner非通过/影子通过类';
  else if (shadows.every((s) => s.state === ownerState)) category = 'D-同态';
  else category = 'C-双非通过异态';
  return {
    id: r.id, in326: groupOf.has(r.id), group: groupOf.get(r.id) ?? null,
    owner: r.owner, ownerRoute: r.ownerRoute,
    integratedBranches: [...r.integratedBranches],
    batch72Wires: [...r.batch72Wires], wire10Prepare: r.wire10Prepare,
    shadowed: [...r.shadowed], dualRunRecommended: r.dualRunRecommended,
    ownerState, shadows, category,
    liveOwnerVerdict: live.ownerVerdict,
    liveSupplementary: live.supplementary.map(
      (x) => ({ dispatcher: x.dispatcher, state: x.state })),
    countingVerdict: live.countingVerdict,
    supplementaryRejected: live.supplementaryRejected, liveOk: live.ok,
    // 影子取严降级只比 live 内 ownerVerdict；与 dispatchByTruth({}) 的
    // 差异是入口 role 注入效应，单列 entryDivergence 不混入影子降级。
    countingDowngraded: live.countingVerdict !== live.ownerVerdict,
    entryDivergence: live.ownerVerdict !== ownerState,
  };
});

const count = (list, key) => {
  const m = {};
  for (const x of list) { const k = key(x); m[k] = (m[k] ?? 0) + 1; }
  return Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1]));
};
const in326 = rows.filter((r) => r.in326);
const dual = rows.filter((r) => r.dualRunRecommended);
const nonDual = rows.filter((r) => !r.dualRunRecommended);
const summary = {
  dispatchTruth: summarizeDispatchTruth(),
  verifyOk: verifyDispatchTruth().ok,
  ledger326: groupOf.size,
  shadowed206: {
    total: rows.length,
    byOwnerRoute: count(rows, (r) => r.ownerRoute),
    byShadowCombo: count(rows, (r) => r.shadowed.join('+')),
    byCategory: count(rows, (r) => r.category),
    ownerStates: count(rows, (r) => r.ownerState),
    shadowStates: count(rows.flatMap((r) => r.shadows),
      (s) => `${s.dispatcher}:${s.state}`),
    countingDowngraded: rows.filter((r) => r.countingDowngraded).length,
    entryDivergence: rows.filter((r) => r.entryDivergence).map((r) => r.id),
    supplementaryRejected: rows.filter((r) => r.supplementaryRejected).length,
    liveOkTrue: rows.filter((r) => r.liveOk).length,
    triple: rows.filter((r) => r.shadowed.length === 2).map((r) => r.id),
  },
  dual144: {
    total: dual.length,
    byOwnerRoute: count(dual, (r) => r.ownerRoute),
    byShadowCombo: count(dual, (r) => r.shadowed.join('+')),
    byCategory: count(dual, (r) => r.category),
    in326: dual.filter((r) => r.in326).length,
  },
  nonDual62: {
    total: nonDual.length,
    byOwnerRoute: count(nonDual, (r) => r.ownerRoute),
    byShadowCombo: count(nonDual, (r) => r.shadowed.join('+')),
    byCategory: count(nonDual, (r) => r.category),
    in326: nonDual.filter((r) => r.in326).length,
    idsByRoute: Object.fromEntries([...new Set(nonDual.map((r) => r.ownerRoute))]
      .map((route) => [route,
        nonDual.filter((r) => r.ownerRoute === route).map((r) => r.id)])),
  },
  in326_53: {
    total: in326.length,
    dual: in326.filter((r) => r.dualRunRecommended).length,
    byGroup: count(in326, (r) => r.group),
    byOwnerRoute: count(in326, (r) => r.ownerRoute),
    byCategory: count(in326, (r) => r.category),
    countingDowngraded: in326.filter((r) => r.countingDowngraded).length,
  },
  // owner 内部多分支/多 wire（影子概念不覆盖的同层分歧面）
  internalMulti: {
    integratedMultiBranch: DISPATCH_TRUTH_ROWS
      .filter((r) => r.integratedBranches.length > 1)
      .map((r) => ({ id: r.id, branches: [...r.integratedBranches],
        in326: groupOf.has(r.id), shadowed: [...r.shadowed] })),
    batch72MultiWire: DISPATCH_TRUTH_ROWS
      .filter((r) => r.batch72Wires.length > 1)
      .map((r) => ({ id: r.id, wires: [...r.batch72Wires],
        owner: r.owner, in326: groupOf.has(r.id) })),
    wire10PrepareTotal: DISPATCH_TRUTH_ROWS.filter((r) => r.wire10Prepare).length,
    wire10PrepareShadowed: rows.filter((r) => r.wire10Prepare).length,
  },
};

if (process.argv.includes('--md')) {
  const line = (r) => `| ${r.id} | ${r.group ?? '—'} | ${r.ownerRoute} | `
    + `${r.shadowed.join('+')}${r.batch72Wires.length ? `(${r.batch72Wires.join('/')})` : ''} | `
    + `${r.dualRunRecommended ? '是' : '否'} | ${r.ownerState} | `
    + `${r.shadows.map((s) => `${s.dispatcher}:${s.state}`).join('；')} | `
    + `${r.category[0]} | ${r.countingVerdict}`
    + `${r.countingDowngraded ? '（降级）' : ''} |`;
  console.log('### 326 内 53 条逐条（空载荷）\n');
  console.log('| 编号 | 326组 | ownerRoute | 影子(wire) | dual | owner态 | 影子态 | 类 | counting |');
  console.log('|---|---|---|---|---|---|---|---|---|');
  for (const r of in326) console.log(line(r));
  console.log('\n### 206 全量逐条（空载荷，含 326 内 53）\n');
  console.log('| 编号 | 326组 | ownerRoute | 影子(wire) | dual | owner态 | 影子态 | 类 | counting |');
  console.log('|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) console.log(line(r));
} else {
  console.log(JSON.stringify({ summary, rows }, null, 1));
}
