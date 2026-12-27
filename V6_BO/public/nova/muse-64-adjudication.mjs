// 64 条裁决口径汇总：P2-A45 + P3-A19（2026-12-19，#1149 独占新建文件，
// 未推送未合并未部署不签收）。
//
// 背景：wave20 台账（fayo-390-progress-wave20）把这 64 条记为「差中央
// import」——P2-A 复杂52 中离线深消费 consumed 45 条、P3-A77 中隔离闭环
// 19 条（lock 干跑 4 + query 只读 15）。其后中央集成3/5 已落盘：
// muse-integration-hub import muse-p2a52-card-candidate（→complex52）与
// muse-p3a77-write-loop/closeout，候选页 muse-candidate.html import
// dispatchIntegrated / p2a52CardView / dispatchP3aWriteIsolated。
// 本模块只汇总裁决口径并以 hub 派发探针复核，不改共享文件、不新判定：
//
// 裁决（四问）：
// 1. 保留原 64 条编号。旧审批 8 条及旧字段 3 条不再接入，余下 53 条核对派发及路由
//    （P2-A→p2a52-card-candidate/p2a-quote，P3-A→p3a-write-isolated，
//    P3-A 隔离证据另经 dispatchP3aWriteIsolated）。可达只到离线/隔离层。
// 2. 仍 partial：64 条 level 恒 partial、acceptance 恒
//    not-formally-accepted；P2-A success/responseVerified 恒 false，
//    P3-A proof=isolated/countsAsReal=false/realPost=false。同步派发
//    ok 恒 false（P2-A 无 ok 字段、P3-A 仅 classified 贴标），隔离环
//    ok=true 也只是隔离证据，不升级。
// 3. 不转完整条件：见 NOT_COMPLETE_CONDITIONS。接线成立 ≠ 转完整，
//    须真实回包/真实写证据 + 全量回归 + 原反例复跑 + 契约裁决后由
//    中央定分布、主工程签收；本模块 convertsToComplete 恒 false、
//    signoffDelta 恒 0，正式签收仍 453/1229。
// 4. 剩余外部：同桶未进 64 的 P2-A7（needs-backend5+missing1+
//    ok-null1）+ P3-A58（pool35+sensitive23）= 65 条，及 64 条自身
//    的外部证据（真实回包逐卡、真实身份/落库定性、正式入口、真机）。
//
// 防弱 ok：判定接真源 muse-wiring-state（isRejectedOk/payloadRejection/
// simulatedMarker）。ok 只认 Object.is(ok,true) 为证据，1/'true'/'ok'/
// 真值对象等弱 ok 一律不算；信封拒绝/模拟包即使自报 ok 也拒绝；
// level=full/complete、countsAsReal/responseVerified=true、
// signoffDelta>0 等越级自报一律驳回并封顶 partial。
import { retiredOwnerItem } from './muse-wiring-permissions.mjs';
import { dispatchIntegrated, dispatchP3aWriteIsolated }
  from './muse-integration-hub.mjs';
import { P2A_COMPLEX52_IDS } from './muse-p2a-complex52.mjs';
import { P3A77_GROUPS, p3a77Tier } from './muse-p3a-write-closeout.mjs';
import { isRejectedOk, payloadRejection, simulatedMarker }
  from './muse-wiring-state.mjs'; // 判定真源(信封层)

// P2-A 剩余外部 7 条（complex52 合成全路由回包口径，见
// docs/validation/p2a-complex52-20261219.md）：内键契约无现有代码
// 依据或样本形态未到，不进 45。
export const P2A_EXTERNAL7 = Object.freeze([
  { id: 'FD005', state: 'needs-backend', reason: 'dayGuard 内键契约无依据，待后端真回包样本' },
  { id: 'FD118', state: 'needs-backend', reason: 'timing 内键契约无依据，待后端真回包样本' },
  { id: 'FD119', state: 'needs-backend', reason: 'cycle 内键契约无依据，待后端真回包样本' },
  { id: 'FD091', state: 'needs-backend', reason: 'evidence-workbench result mode-specific 内键待样本' },
  { id: 'FD261', state: 'needs-backend', reason: 'investmentAssistant 内键契约无依据，待后端真回包样本' },
  { id: 'FD017', state: 'missing', reason: 'push-log result 仅单条计划通知详情有值，待详情回包样本' },
  { id: 'FD004', state: 'ok-null', reason: 'backoff=null 合契约，非 null 时内键仍待样本' },
].map(Object.freeze));
const P2A_EXTERNAL7_IDS = new Set(P2A_EXTERNAL7.map((r) => r.id));

// 编号全部机器派生自真源，不手抄：45 = 复杂52 − 外部7；
// 19 = lockDryRun4 + queryRead15；58 = pool35 + sensitive23。
export const P2A45_IDS = Object.freeze(
  P2A_COMPLEX52_IDS.filter((id) => !P2A_EXTERNAL7_IDS.has(id)));
export const P3A19_IDS = Object.freeze(
  [...P3A77_GROUPS.lockDryRun, ...P3A77_GROUPS.queryRead]);
export const P3A_EXTERNAL58_IDS = Object.freeze(
  [...P3A77_GROUPS.poolResponse, ...P3A77_GROUPS.sensitiveGate]);
export const ADJUDICATION64_IDS = Object.freeze(
  [...P2A45_IDS, ...P3A19_IDS]);

export const NOT_COMPLETE_CONDITIONS = Object.freeze({
  p2a45: Object.freeze([
    'consumed 仅离线子键消费，登录真实回包逐卡未验（responseVerified=false）',
    '正式入口未挂载取数，候选页仅联调预览',
    '守卫 coverage/count 口径待主工程裁决（部分数据/计数矛盾整包阻断）',
    '全量回归+原反例复跑后由中央定分布，主工程签收前不转完整',
  ]),
  p3a19: Object.freeze([
    '隔离闭环 proof=isolated/countsAsReal=false/realPost=false，非真实写',
    'lock4 真实身份+归属未核，ack 形态待契约（FD064/FD086 碰撞登记）',
    'query15 落库定性待主工程，真实回包未验',
    '真实写开启须授权+隔离账号实调，全量回归后由中央定分布、主工程签收',
  ]),
});
export const REMAINING_EXTERNAL = Object.freeze({
  p2a7: P2A_EXTERNAL7,
  p3a58: Object.freeze({
    pool35: Object.freeze([...P3A77_GROUPS.poolResponse]),
    sensitive23: Object.freeze([...P3A77_GROUPS.sensitiveGate]),
    reason: 'pool35 POST 定性/幂等/回读/冲突契约、sensitive23 认证/配置 '
      + 'revision/采集契约未定，现仅 fail-closed 闸门，不计可接线',
  }),
  total: P2A_EXTERNAL7.length + P3A_EXTERNAL58_IDS.length,
});

const bucketOf = (id) => P2A45_IDS.includes(id) ? 'P2-A45'
  : P3A19_IDS.includes(id) ? 'P3-A19' : null;
const EXPECTED_ROUTES = {
  'P2-A45': ['p2a52-card-candidate', 'p2a-quote'],
  'P3-A19': ['p3a-write-isolated'],
};
const normId = (id) => typeof id === 'string' ? id.trim().toUpperCase() : id;

// 静态名册：逐条裁决口径（不跑探针，不冒充已复核）。
export function adjudication64Roster() {
  return ADJUDICATION64_IDS.map((id) => {
    const bucket = bucketOf(id);
    if (retiredOwnerItem(id)) return { id, bucket, tier: p3a77Tier(id),
      entry: null, verdict: 'retired', level: 'retired', reachable: false,
      acceptance: 'not-formally-accepted', convertsToComplete: false,
      signoffDelta: 0, notCompleteConditions: ['原共享条件已撤销，不执行，不计通过'] };
    return { id, bucket,
      tier: bucket === 'P3-A19' ? p3a77Tier(id) : 'complex',
      entry: bucket === 'P3-A19'
        ? 'dispatchIntegrated+dispatchP3aWriteIsolated'
        : 'dispatchIntegrated+p2a52CardView',
      verdict: 'reachable-partial', level: 'partial',
      acceptance: 'not-formally-accepted',
      convertsToComplete: false, signoffDelta: 0,
      notCompleteConditions: bucket === 'P2-A45'
        ? [...NOT_COMPLETE_CONDITIONS.p2a45]
        : [...NOT_COMPLETE_CONDITIONS.p3a19] };
  });
}

// 单条探针：经 hub 入口复核可达与 partial 封顶。payload 为单路由回包
// 或以 /api/ 为键的回包表（P2-A）；P3-A 同步层不执行写，载荷只作
// 串项/角色/信封拒绝检查。ok 恒 false：可达与隔离证据都不升级。
export function adjudicate64Entry(id, payload = {}, opts = {}) {
  const u = normId(id);
  const bucket = typeof u === 'string' ? bucketOf(u) : null;
  const base = { id: u ?? null, bucket, ok: false, reachable: false,
    verdict: 'undecided', level: 'partial',
    acceptance: 'not-formally-accepted', convertsToComplete: false,
    signoffDelta: 0, route: null, state: null, reasons: [] };
  if (!bucket) {
    base.reasons.push('非 P2-A45/P3-A19 的 64 条，未判定');
    return base;
  }
  if (retiredOwnerItem(u)) return { ...base, verdict: 'retired', level: 'retired',
    state: 'retired', reasons: ['原共享条件已撤销，不执行，不计通过'] };
  // 判定真源先行：信封拒绝/模拟包不因自报 ok 放行（防弱 ok）。
  let rejected = false;
  try {
    rejected = isRejectedOk(payload) || !!payloadRejection(payload)
      || simulatedMarker(payload);
  } catch { rejected = true; }
  const r = dispatchIntegrated(u, payload, opts);
  const routeOk = EXPECTED_ROUTES[bucket].includes(r?.route);
  const capped = r?.level === 'partial'
    && r?.acceptance === 'not-formally-accepted'
    && !Object.is(r?.success, true)
    && !Object.is(r?.responseVerified, true)
    && !Object.is(r?.countsAsReal, true)
    && !Object.is(r?.realPost, true);
  base.route = r?.route ?? null;
  base.state = r?.state ?? null;
  base.reachable = Object.is(r?.wired, true) && routeOk;
  if (!base.reachable) base.reasons.push('hub 入口未接通或路由不符');
  if (!capped) base.reasons.push('派发结果越过 partial 封顶，裁决驳回升级');
  if (rejected) base.reasons.push('载荷被判定真源拒绝/模拟包，不消费不放行');
  base.verdict = rejected ? 'rejected'
    : base.reachable && capped ? 'reachable-partial' : 'undecided';
  base.notCompleteConditions = bucket === 'P2-A45'
    ? [...NOT_COMPLETE_CONDITIONS.p2a45]
    : [...NOT_COMPLETE_CONDITIONS.p3a19];
  return base;
}

// 外部自报核验：任何「已完整/已签收/真实已验」自报一律封顶 partial；
// 弱 ok（非 Object.is(ok,true) 的真值）不算证据，信封拒绝/模拟包驳回。
export function adjudicate64Claim(id, claim = {}) {
  const u = normId(id);
  const bucket = typeof u === 'string' ? bucketOf(u) : null;
  if (retiredOwnerItem(u)) return { id: u, bucket, ok: false, claimAccepted: false,
    evidenceOk: false, verdict: 'retired', level: 'retired',
    acceptance: 'not-formally-accepted', convertsToComplete: false, signoffDelta: 0,
    violations: ['原共享条件已撤销，拒绝历史回执和自报'] };
  const c = claim && typeof claim === 'object' && !Array.isArray(claim)
    ? claim : {};
  const violations = [];
  if (!bucket) violations.push('非 64 条编号');
  if ('ok' in c && !Object.is(c.ok, true) && !Object.is(c.ok, false))
    violations.push('弱 ok：ok 非严格布尔 true，不算证据');
  let rejected = false;
  try {
    rejected = isRejectedOk(c) || !!payloadRejection(c)
      || simulatedMarker(c);
  } catch { rejected = true; }
  if (rejected) violations.push('自报被判定真源拒绝/模拟包');
  if (['full', 'complete', 'completed'].includes(
    String(c.level ?? '').trim().toLowerCase()))
    violations.push('level 越级自报完整，封顶 partial');
  if (c.acceptance != null && c.acceptance !== 'not-formally-accepted')
    violations.push('acceptance 越级自报，封顶 not-formally-accepted');
  if (Object.is(c.countsAsReal, true) || Object.is(c.realPost, true)
    || Object.is(c.responseVerified, true))
    violations.push('真实写/真实回包自报无外部证据，不采信');
  if (typeof c.signoffDelta === 'number' && c.signoffDelta > 0)
    violations.push('signoffDelta>0 自报签收，恒 0');
  return { id: u ?? null, bucket, ok: false,
    claimAccepted: violations.length === 0,
    // 严格 ok 且无违规也只算离线/隔离证据，最高 partial。
    evidenceOk: Object.is(c.ok, true) && violations.length === 0,
    verdict: bucket ? 'still-partial' : 'undecided',
    level: 'partial', acceptance: 'not-formally-accepted',
    convertsToComplete: false, signoffDelta: 0, violations };
}

// 全量汇总：64 条逐条探针 + P3-A19 隔离环复跑，计数如实派生不凑数。
export async function summarizeAdjudication64(input = {}) {
  // batch94: null 入参此前读 .payloadByRoute TypeError;
  // payloadByRoute/ctx 非普通对象降空(字符串此前使可达数
  // 从 64 误降 19),恒 partial 不转完整口径不变。
  let { payloadByRoute = {}, ctx = {} } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  if (!payloadByRoute || typeof payloadByRoute !== 'object' ||
      Array.isArray(payloadByRoute)) payloadByRoute = {};
  if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx)) ctx = {};
  const entries = ADJUDICATION64_IDS.map(
    (id) => adjudicate64Entry(id, payloadByRoute, ctx));
  const isolated = [];
  const retiredIds = entries.filter(e => e.verdict === 'retired').map(e => e.id);
  for (const id of P3A19_IDS) {
    if (retiredOwnerItem(id)) continue;
    const r = await dispatchP3aWriteIsolated(id, 'ok', { role: 'edit' });
    isolated.push({ id, tier: p3a77Tier(id), state: r?.state ?? null,
      // 隔离证据只认严格 ok=true + 隔离标记齐全，弱 ok 不计数。
      evidenceOk: Object.is(r?.ok, true)
        && r?.proof === 'isolated'
        && Object.is(r?.countsAsReal, false)
        && Object.is(r?.realPost, false)
        && r?.level === 'partial'
        && r?.acceptance === 'not-formally-accepted' });
  }
  const reachable = entries.filter((e) => e.reachable);
  return {
    total: ADJUDICATION64_IDS.length,
    p2a45: P2A45_IDS.length, p3a19: P3A19_IDS.length,
    unique: new Set(ADJUDICATION64_IDS).size,
    retiredIds, retired: retiredIds.length,
    entryReachable: reachable.length,
    reachablePartial: entries.filter(
      (e) => e.verdict === 'reachable-partial').length,
    stillPartial: entries.filter((e) => e.level === 'partial').length,
    convertsToComplete: 0, signoffDelta: 0, formalSignoff: '453/1229',
    okCount: entries.filter((e) => Object.is(e.ok, true)).length,
    isolatedEvidenceOk: isolated.filter((r) => r.evidenceOk).length,
    entries, isolated,
    notCompleteConditions: NOT_COMPLETE_CONDITIONS,
    remainingExternal: REMAINING_EXTERNAL,
    acceptance: 'not-formally-accepted',
    note: `原 64 条中撤销 ${retiredIds.length} 条，可达 ${reachable.length} 条。可达不等于签收，外部 65 条仍按原口径保留。`,
  };
}
