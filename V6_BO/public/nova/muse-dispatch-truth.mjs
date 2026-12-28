// 三派发唯一真源路由表：dispatch423 / dispatchBatch72 / dispatchIntegrated
// 编号归属去重判定（离线，未改三派发本身，不签收）。定版消费方：
// muse-live-entry 隔离挂载（候选页唯一派发入口），正式入口未接。
//
// 背景：候选页现对同一编号可三路并派（render423 + dispatchIntegrated +
// dispatchBatch72），重叠编号被重复判定、重复计数。本表从三派发各自的
// 名册真源（不手抄编号）汇总成员关系，每编号只定一个计数归属 owner，
// 其余成员关系记 shadowed（影子成员）如实保留，不删除、不冒充不存在。
//
// 归属优先级（precedence）：integrated > batch72 > dispatch423。
// 理由：integrated 是中央集成 hub（P2-B 权威守卫明示不落回 dispatch423、
// 对账/健康明示同编号只一个入口、P3-BC overlay、batch82 双核取严均在
// hub 内收口）；batch72 是逐编号适配层（wire07 内含 dispatch423 复核）；
// dispatch423 是基础语义判定层，被 overlay/适配内含调用。
// 实测后果如实登记：423 的 188 条规格全部已被 integrated 某分支认领，
// 故 dispatch423 的 primary 归属为 0——这不等于可删 dispatch423，它仍是
// 基础判定真源；凡 shadowed 含 dispatch423 且 integrated 分支为
// p1a/p3bc（候选页现双显基础语义+overlay/提取）者标 dualRunRecommended，
// 调用方若只跑 owner 须知基础语义判定未跑，不得报已判定。
// acceptance 恒 not-formally-accepted，signoffDelta 恒 0。
import { SEMANTICS_423_IDS, dispatch423 } from './muse-semantics-423.mjs';
import { batch72RouteFor, dispatchBatch72 } from './muse-batch72-dispatch.mjs';
import { WIRE01_IDS } from './muse-batch72-wire01.mjs';
import { WIRE02_IDS } from './muse-batch72-wire02.mjs';
import { WIRE03_ROUTES, WIRE03_ALIASES } from './muse-batch72-wire03.mjs';
import { WIRE05_IDS } from './muse-batch72-wire05.mjs';
import { WIRE07_IDS } from './muse-batch72-wire07.mjs';
import { WIRE10_IDS } from './muse-batch72-wire10.mjs';
import {
  P2B_IDS, P3BC_IDS, P3A_WRITE_IDS, P1B82_HUB_IDS,
  P1B_BACKEND10_IDS, dispatchIntegrated,
} from './muse-integration-hub.mjs';
import { P1B82_IDS } from './muse-p1b82-isolation.mjs';
import { P1B_SIMPLE56_IDS } from './muse-p1b-handler-complete.mjs';
import { P2A_FDGET158 } from './muse-p2a-fdget158.mjs';
import { BATCH82_IDS } from './muse-batch82-market-timeliness.mjs';
import { P1B_RECON_HEALTH_IDS } from './muse-p1b-recon-health-readback.mjs';
import { P1A_CLASSIFICATION } from './muse-p1a-closeout.mjs';

export const DISPATCH_TRUTH_PRECEDENCE = Object.freeze(
  ['integrated', 'batch72', 'dispatch423']);
export const DISPATCH_TRUTH_ACCEPTANCE = 'not-formally-accepted';

// integrated 内部分支：顺序与 dispatchIntegrated 实际判定顺序一致
// （先命中者为 hub 内 primary 分支；MD01 等 p1b+batch82 双核在
// integratedBranches 全列，不因 primary 掩盖双核）。
export const INTEGRATED_BRANCH_IDS = Object.freeze({
  p2b: Object.freeze([...P2B_IDS]),
  'p1b-handler169': Object.freeze([...P1B_SIMPLE56_IDS]),
  'p3bc-overlay49': Object.freeze([...P3BC_IDS]),
  'p2a-fdget158': Object.freeze(P2A_FDGET158.map((s) => s.id)),
  'batch82-market': Object.freeze([...BATCH82_IDS]),
  'p1b-recon-health-readback': Object.freeze([...P1B_RECON_HEALTH_IDS]),
  'p1a-dispatch': Object.freeze(
    Object.values(P1A_CLASSIFICATION).flat()),
  'p3a-write-isolated': Object.freeze([...P3A_WRITE_IDS]),
  // 中央共享接线：P1-B backend10 此前三派发无 owner（101 条中
  // 仅有 owner=null 的 10 条），现登记 integrated 唯一 owner，
  // 与 hub 同批同分支名，防两处真源漂移；宿主供给单实例+可信
  // ctx 时 hub 同步真执行隔离后台，无供给只贴契约明示缺供数。
  'p1b-backend10-isolation': Object.freeze([...P1B_BACKEND10_IDS]),
  // 中央集成7：p1b82 仅认领此前三派发无 owner 编号（hub 判定
  // 顺序末位），batch72/423 已有判定者不翻 owner、不降级。
  'p1b82-isolation': Object.freeze([...P1B82_HUB_IDS]),
});

// batch72 内部五路：顺序与 muse-batch72-dispatch ROUTES 一致
// （wire01→02→03→05→07 先命中者 primary，其余 wire 记影子；
// wire04/06/08/09 非逐编号派发、wire10 仅信封 prepare，均不认领编号）。
export const BATCH72_WIRE_IDS = Object.freeze({
  wire01: Object.freeze([...WIRE01_IDS]),
  wire02: Object.freeze([...WIRE02_IDS]),
  // wire03 别名键（paper.repairPositions 等）不另占一行：canonical 归一
  // 到目标编号 FN038/FN043/FN046 去重计数，见 canonicalDispatchId。
  wire03: Object.freeze(Object.keys(WIRE03_ROUTES)
    .filter((id) => !Object.hasOwn(WIRE03_ALIASES, id))),
  wire05: Object.freeze([...WIRE05_IDS]),
  wire07: Object.freeze([...WIRE07_IDS]),
});

const uniq = (ids) => [...new Set(ids)];
export const DISPATCH_MEMBERSHIP_IDS = Object.freeze({
  integrated: Object.freeze(uniq(Object.values(INTEGRATED_BRANCH_IDS).flat())),
  batch72: Object.freeze(uniq(Object.values(BATCH72_WIRE_IDS).flat())),
  dispatch423: Object.freeze(uniq(SEMANTICS_423_IDS)),
});

const memberSets = {
  integrated: new Set(DISPATCH_MEMBERSHIP_IDS.integrated),
  batch72: new Set(DISPATCH_MEMBERSHIP_IDS.batch72),
  dispatch423: new Set(DISPATCH_MEMBERSHIP_IDS.dispatch423),
};
const branchesOf = (table, id) =>
  Object.entries(table).filter(([, ids]) => ids.includes(id)).map(([k]) => k);

function buildRow(id) {
  const members = {
    integrated: memberSets.integrated.has(id),
    batch72: memberSets.batch72.has(id),
    dispatch423: memberSets.dispatch423.has(id),
  };
  const owner = DISPATCH_TRUTH_PRECEDENCE.find((d) => members[d]) ?? null;
  const integratedBranches = branchesOf(INTEGRATED_BRANCH_IDS, id);
  const batch72Wires = branchesOf(BATCH72_WIRE_IDS, id);
  const ownerRoute = owner === 'integrated' ? integratedBranches[0]
    : owner === 'batch72' ? (batch72RouteFor(id) ?? batch72Wires[0])
    : owner === 'dispatch423' ? 'semantics-423' : null;
  const shadowed = DISPATCH_TRUTH_PRECEDENCE.filter(
    (d) => d !== owner && members[d]);
  // 双跑建议：基础语义（423）被 p1a 提取/p3bc overlay 影子化时，
  // owner 结果不含逐项语义判定；batch72 wire07 被 integrated 影子化时，
  // owner 结果不含 wire07 信封复核。仅标注，不自动双跑、不重复计数。
  const dualRunRecommended = shadowed.length > 0 && (
    (shadowed.includes('dispatch423')
      && ['p1a-dispatch', 'p3bc-overlay49'].includes(integratedBranches[0]))
    || (shadowed.includes('batch72') && batch72Wires.includes('wire07')));
  return Object.freeze({
    id,
    owner,
    ownerRoute,
    members: Object.freeze(members),
    integratedBranches: Object.freeze(integratedBranches),
    batch72Wires: Object.freeze(batch72Wires),
    // wire10 仅信封 prepare 前置，不认领归属，单独标注防误读为第四派发
    wire10Prepare: WIRE10_IDS.includes(id),
    shadowed: Object.freeze(shadowed),
    dualRunRecommended,
    acceptance: DISPATCH_TRUTH_ACCEPTANCE,
  });
}

export const DISPATCH_TRUTH_ROWS = Object.freeze(uniq([
  ...DISPATCH_MEMBERSHIP_IDS.integrated,
  ...DISPATCH_MEMBERSHIP_IDS.batch72,
  ...DISPATCH_MEMBERSHIP_IDS.dispatch423,
]).sort().map(buildRow));

// 无原型对象防 __proto__/constructor 误命中；冻结防调用方改表。
export const DISPATCH_TRUTH_TABLE = Object.freeze(Object.assign(
  Object.create(null),
  Object.fromEntries(DISPATCH_TRUTH_ROWS.map((r) => [r.id, r]))));

// 中央共享接线防双判定登记：P1-B82 名册 ∩ batch72 owner 的 20 条
// （batch72-only20）唯一 owner=batch72，hub 不认领（dispatchIntegrated
// 恒 undecided）、p1b82 命名派发只作补充证据不抢计数判定、
// dualRunRecommended 恒 false 不补跑影子。名册全取真源派生不手抄；
// verify 逐条核 owner/成员/影子，任一被 hub 新分支误认领即报 issue。
export const BATCH72_ONLY_P1B20_IDS = Object.freeze(
  DISPATCH_TRUTH_ROWS
    .filter((r) => P1B82_IDS.includes(r.id) && r.owner === 'batch72')
    .map((r) => r.id));
export const P1B_BACKEND10_OWNER_IDS = Object.freeze(
  [...P1B_BACKEND10_IDS]);

// 大小写归一索引：三派发归一口径不一（423/batch72 多为精确匹配、
// integrated trim+大小写归一），本表统一给出 canonical 编号供调用方
// 传给 owner；归一不扩大成员集合，未知编号仍 fail-closed。
// 已核：并集内无仅大小写不同的编号对，归一无歧义（verify 亦查）。
const lowerIndex = new Map(
  DISPATCH_TRUTH_ROWS.map((r) => [r.id.toLowerCase(), r.id]));

export function canonicalDispatchId(id) {
  if (typeof id !== 'string') return null;
  const trimmed = id.trim();
  if (!trimmed) return null;
  if (Object.hasOwn(DISPATCH_TRUTH_TABLE, trimmed)) return trimmed;
  // wire03 别名（paper.repairPositions 等）归一到目标编号，不另占一行计数
  if (Object.hasOwn(WIRE03_ALIASES, trimmed)) return WIRE03_ALIASES[trimmed];
  return lowerIndex.get(trimmed.toLowerCase()) ?? null;
}

export function dispatchTruthFor(id) {
  const canonicalId = canonicalDispatchId(id);
  if (!canonicalId) {
    return Object.freeze({
      id: typeof id === 'string' ? id.trim() || null : null,
      canonicalId: null, owner: null, ownerRoute: null,
      state: 'unknown', wired: false,
      members: Object.freeze(
        { integrated: false, batch72: false, dispatch423: false }),
      shadowed: Object.freeze([]), dualRunRecommended: false,
      reason: '编号不在三派发任一名册内，未判定（fail-closed）',
      acceptance: DISPATCH_TRUTH_ACCEPTANCE,
    });
  }
  const row = DISPATCH_TRUTH_TABLE[canonicalId];
  const raw = typeof id === 'string' ? id.trim() : id;
  return Object.freeze({
    ...row,
    canonicalId,
    ...(canonicalId !== raw ? { normalizedFrom: raw } : {}),
    state: 'owned', wired: true,
  });
}

export function dispatchOwnerFor(id) {
  return dispatchTruthFor(id).owner;
}

// 只跑 owner 一路（去重执行入口）：不三路并派、不重复计数。
// dualRunRecommended 仅随结果标注，是否补跑基础语义由调用方决定，
// 本入口不擅自双跑；未知编号零调用 fail-closed；异常不抛。
export function dispatchByTruth(id, payload = {}, opts = {}) {
  const truth = dispatchTruthFor(id);
  if (!truth.owner) {
    return { id: truth.id, canonicalId: null, owner: null, ok: false,
      state: 'undecided', wired: false, truth,
      reason: truth.reason, acceptance: DISPATCH_TRUTH_ACCEPTANCE };
  }
  try {
    const cid = truth.canonicalId;
    const result = truth.owner === 'integrated'
      ? dispatchIntegrated(cid, payload, opts)
      : truth.owner === 'batch72'
        ? dispatchBatch72(cid, payload, opts)
        : dispatch423(cid, payload);
    return { id: cid, canonicalId: cid, owner: truth.owner,
      ownerRoute: truth.ownerRoute, truth, result,
      dualRunRecommended: truth.dualRunRecommended,
      acceptance: DISPATCH_TRUTH_ACCEPTANCE };
  } catch {
    return { id: truth.canonicalId, canonicalId: truth.canonicalId,
      owner: truth.owner, ok: false, state: 'rejected', truth,
      reason: 'owner 派发异常，fail-closed 不落回其它派发冒充',
      acceptance: DISPATCH_TRUTH_ACCEPTANCE };
  }
}

export function summarizeDispatchTruth() {
  const byOwner = { integrated: 0, batch72: 0, dispatch423: 0 };
  const overlaps = { 'integrated∩batch72': 0, 'integrated∩dispatch423': 0,
    'batch72∩dispatch423': 0, triple: 0, shadowed: 0, dualRunRecommended: 0 };
  for (const r of DISPATCH_TRUTH_ROWS) {
    byOwner[r.owner] += 1;
    const m = r.members;
    if (m.integrated && m.batch72) overlaps['integrated∩batch72'] += 1;
    if (m.integrated && m.dispatch423) overlaps['integrated∩dispatch423'] += 1;
    if (m.batch72 && m.dispatch423) overlaps['batch72∩dispatch423'] += 1;
    if (m.integrated && m.batch72 && m.dispatch423) overlaps.triple += 1;
    if (r.shadowed.length) overlaps.shadowed += 1;
    if (r.dualRunRecommended) overlaps.dualRunRecommended += 1;
  }
  // 各派发内部重复认领（原始名册条数 - 去重后），如实分列不掩盖：
  // integrated 内 MD 系 p1b+batch82 双核、batch72 内 study 编号多 wire。
  const internalDuplicates = {
    integrated: Object.values(INTEGRATED_BRANCH_IDS).flat().length
      - DISPATCH_MEMBERSHIP_IDS.integrated.length,
    batch72: Object.values(BATCH72_WIRE_IDS).flat().length
      - DISPATCH_MEMBERSHIP_IDS.batch72.length,
    dispatch423: SEMANTICS_423_IDS.length
      - DISPATCH_MEMBERSHIP_IDS.dispatch423.length,
  };
  return Object.freeze({
    union: DISPATCH_TRUTH_ROWS.length,
    memberships: Object.freeze({
      integrated: DISPATCH_MEMBERSHIP_IDS.integrated.length,
      batch72: DISPATCH_MEMBERSHIP_IDS.batch72.length,
      dispatch423: DISPATCH_MEMBERSHIP_IDS.dispatch423.length,
    }),
    byOwner: Object.freeze(byOwner),
    overlaps: Object.freeze(overlaps),
    internalDuplicates: Object.freeze(internalDuplicates),
    precedence: DISPATCH_TRUTH_PRECEDENCE,
    p1bBackend10Owner: P1B_BACKEND10_OWNER_IDS.length,
    batch72OnlyP1b20: BATCH72_ONLY_P1B20_IDS.length,
    acceptance: DISPATCH_TRUTH_ACCEPTANCE,
    signoffDelta: 0,
    note: 'byOwner 三项之和 = union（去重计数）；memberships 之和含重叠，'
      + '不得直接相加报覆盖。dispatch423 primary=0 系 188 条全被 '
      + 'integrated 认领的基础层定位，非可删除。',
  });
}

// 自洽校验：每行恰一 owner、owner 必为成员且合优先级、计数闭合、
// 大小写归一无歧义、batch72 成员必有实际路由。只查本表不跑业务判定。
export function verifyDispatchTruth() {
  const issues = [];
  const seen = new Set();
  const lowerSeen = new Map();
  for (const r of DISPATCH_TRUTH_ROWS) {
    if (seen.has(r.id)) issues.push(`重复行 ${r.id}`);
    seen.add(r.id);
    const lower = r.id.toLowerCase();
    if (lowerSeen.has(lower) && lowerSeen.get(lower) !== r.id)
      issues.push(`大小写归一歧义 ${lowerSeen.get(lower)} / ${r.id}`);
    lowerSeen.set(lower, r.id);
    if (!r.owner) issues.push(`${r.id} 无 owner`);
    else if (!r.members[r.owner]) issues.push(`${r.id} owner 非成员`);
    const expected = DISPATCH_TRUTH_PRECEDENCE.find((d) => r.members[d]);
    if (r.owner !== expected)
      issues.push(`${r.id} owner ${r.owner} 不合优先级（应 ${expected}）`);
    if (r.shadowed.includes(r.owner)) issues.push(`${r.id} owner 入影子`);
    if (r.members.batch72 && !batch72RouteFor(r.id))
      issues.push(`${r.id} batch72 成员无实际路由`);
    if (r.owner === 'batch72' && r.ownerRoute !== batch72RouteFor(r.id))
      issues.push(`${r.id} ownerRoute 与 batch72RouteFor 不符`);
    if (r.owner === 'integrated' && !r.integratedBranches.length)
      issues.push(`${r.id} integrated owner 无分支`);
  }
  const s = summarizeDispatchTruth();
  const ownerSum = Object.values(s.byOwner).reduce((a, b) => a + b, 0);
  if (ownerSum !== s.union)
    issues.push(`byOwner 之和 ${ownerSum} ≠ union ${s.union}`);
  for (const d of DISPATCH_TRUTH_PRECEDENCE)
    for (const id of DISPATCH_MEMBERSHIP_IDS[d])
      if (!seen.has(id)) issues.push(`${d} 成员 ${id} 缺行`);
  // 中央共享接线防双判定：backend10 恰一 integrated owner 且分支
  // 唯一；batch72-only20 恰 20 条、owner=batch72、非 integrated/
  // 423 成员、无影子不双跑（hub 误认领任一即在此暴露）。
  if (P1B_BACKEND10_OWNER_IDS.length !== 10)
    issues.push(`backend10 登记 ${P1B_BACKEND10_OWNER_IDS.length} ≠ 10`);
  for (const id of P1B_BACKEND10_OWNER_IDS) {
    const r = DISPATCH_TRUTH_TABLE[id];
    if (!r || r.owner !== 'integrated'
      || r.ownerRoute !== 'p1b-backend10-isolation'
      || r.integratedBranches.length !== 1
      || r.shadowed.length)
      issues.push(`${id} backend10 owner/分支不唯一`);
  }
  if (BATCH72_ONLY_P1B20_IDS.length !== 20)
    issues.push(`batch72-only 登记 ${BATCH72_ONLY_P1B20_IDS.length} ≠ 20`);
  for (const id of BATCH72_ONLY_P1B20_IDS) {
    const r = DISPATCH_TRUTH_TABLE[id];
    if (!r || r.owner !== 'batch72' || r.members.integrated
      || r.members.dispatch423 || r.shadowed.length
      || r.dualRunRecommended)
      issues.push(`${id} batch72-only20 双判定风险（owner/成员/影子）`);
  }
  return Object.freeze({ ok: issues.length === 0,
    issues: Object.freeze(issues), summary: s,
    acceptance: DISPATCH_TRUTH_ACCEPTANCE });
}

import { payloadRejection } from './muse-wiring-state.mjs';
// 判定真源自检：拒绝信封不报正常（架构门禁）
export const envelopeRejection = (payload) => payloadRejection(payload);
