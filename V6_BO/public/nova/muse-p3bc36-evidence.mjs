// P3-BC36（390 剩余：中等28+复杂8）证据/验收接线（2026-12-19，新文件）。
// 背景：muse-p3bc-closeout 已做逐项严格复核（自报分母/空证据/串项不送审、
// STATE7+复杂8 自报永不送审），assembleP3CEvidence 只组装 P3-C 21 条。
// 本模块补 36 条统一的证据包层，供主工程中央汇总与验收复核：
//   1) 逐项证据规格：每条须何种来源证明（真实回包/权威名册/故障注入/
//      真机/长周期/权威签收…），自报/fixture 来源永不构成证明；
//   2) 证据包组装：绑定同一 revision、capturedAt 时效、证据引用/哈希
//      跨项唯一（防串证）、逐项 payload 经 p3bcCheck 复核，不看自报 status；
//   3) 原反例复跑清单：文档登记的自报反例须同 revision 复跑通过；
//   4) 验收门汇总：中等21 可交主工程复核 / STATE7+复杂8 外部阻断 /
//      缺失未达标分开统计，signoffAllowed 恒 false、正式签收新增恒 0。
// 本层不提升任何条目状态：复杂8 即使带真机/权威来源标注也只登记来源，
// 是否解除外部阻断由主工程核验原件后裁决，不在此自签。
import { isRejectedOk } from './muse-wiring-state.mjs'; // 判定真源(信封层)
import {
  p3bcCheck, P3BC_CLASSIFICATION, P3BC_REMAINING36_IDS,
} from './muse-p3bc-closeout.mjs';
import { verifyEvidenceArtifact, P3BC21_IDS }
  from './muse-p3bc21-authority.mjs';
import { P3BC15_INTERNAL_IDS, P3BC15_EXTERNAL_IDS,
  runStateInjection, runUi05Isolated }
  from './muse-p3bc15-isolated.mjs';

// 来源证明种类。self-reported/fixture 仅作登记，永不满足规格。
export const P3BC36_PROVENANCE_KINDS = Object.freeze([
  'real-return', 'formal-entry-replay', 'authoritative-roster',
  'fault-injection', 'real-device', 'long-cycle-monitor',
  'authority-signoff', 'isolated-entry', 'package-artifact',
  'self-reported', 'fixture',
]);
const NEVER_SUFFICIENT = new Set(['self-reported', 'fixture']);

// 逐项规格覆盖：默认中等条须真实回包或正式入口复跑；特殊条收紧来源。
const SPEC_OVERRIDE = {
  REPORT01: { provenance: ['authoritative-roster', 'formal-entry-replay', 'real-return'],
    needs: ['12 模块权威名册逐项体检回包'] },
  REPORT03: { provenance: ['authoritative-roster', 'formal-entry-replay', 'real-return'],
    needs: ['40 卡注册表逐卡回包'] },
  REPORT04: { provenance: ['authoritative-roster'],
    needs: ['主工程权威指标名册真源（denominators.indicators）', '逐指标证据原件'] },
  REPORT11: { provenance: ['authoritative-roster'],
    needs: ['主工程权威功能名册真源（denominators.features）', '移除清单对账原件'] },
  SITE05: { provenance: ['isolated-entry'],
    needs: ['隔离入口注册表真源（isolatedEntries）登记的 entryRef', '关键路径实跑原件'] },
  OUT01: { provenance: ['package-artifact'],
    needs: ['受测包哈希与 revision 绑定', '回退方案实测记录'] },
  ACT11: { provenance: ['real-device'], needs: ['真机横屏 K 线实操记录（外部）'] },
  ACT17: { provenance: ['real-device'], needs: ['真机原生日期控件实操记录（外部）'] },
  UI05: { provenance: ['real-device', 'formal-entry-replay'],
    needs: ['正式入口真实回包', '真机市场→池→个股→K线复跑（外部）'] },
  REPORT08: { provenance: ['real-device'], needs: ['手机/电脑真机双端验收记录（外部）'] },
  '80.p': { provenance: ['authority-signoff'],
    needs: ['运行日志哈希与签名/权威账本绑定（外部）'] },
  REPORT06: { provenance: ['long-cycle-monitor'],
    needs: ['长周期真实样本外策略证据（外部）'] },
  REPORT10: { provenance: ['long-cycle-monitor'],
    needs: ['长周期真实运行/性能监控（外部）'] },
  OUT06: { provenance: ['authority-signoff'], needs: ['权威签收引用（外部）'] },
};
const isState = id => /^STATE0[1-6]$/.test(id) || id === 'STATE08';

export const P3BC36_EVIDENCE_SPEC = Object.freeze(Object.fromEntries(
  P3BC_REMAINING36_IDS.map(id => {
    const cls = P3BC_CLASSIFICATION[id];
    const o = SPEC_OVERRIDE[id];
    const spec = o ?? (isState(id)
      ? { provenance: ['fault-injection'],
          needs: ['真实故障注入记录（injectionVerified）', '全链 trace 规范阶段'] }
      : { provenance: ['real-return', 'formal-entry-replay'],
          needs: ['真实回包', '正式入口原反例复跑'] });
    return [id, Object.freeze({
      bucket: cls.bucket, tier: cls.tier, remaining: cls.remaining,
      provenance: Object.freeze([...spec.provenance]),
      needs: Object.freeze([...spec.needs]),
      // 外部阻断：STATE7 待真实注入、复杂8 待外部条件；中等其余 21 条
      // 证据齐备即可交主工程复核（仍封顶 partial、不签收）。
      externalBlocker: cls.tier === 'complex' ? cls.remaining
        : isState(id) ? '真实故障注入未验' : null,
    })];
  })));

// 可交主工程复核的中等 21 条（28 中等 − STATE7）。
export const P3BC36_REVIEW_CANDIDATE_IDS = Object.freeze(
  P3BC_REMAINING36_IDS.filter(id => !P3BC36_EVIDENCE_SPEC[id].externalBlocker));
export const P3BC36_EXTERNAL_BLOCKED_IDS = Object.freeze(
  P3BC_REMAINING36_IDS.filter(id => P3BC36_EVIDENCE_SPEC[id].externalBlocker));

// ---- 326 波01（A18+B3=21）逐编号判定 ----
// A18=提请中央复核候选组、B3=权威输入余3（REPORT04/11 权威分母、
// SITE05 隔离入口注册表），与中央台账分组一致。判定口径：
//   缺证据项/缺 payload/缺证据原件校验/缺权威分母或注册表 → missing
//   （如实缺失，不填零、不借自报分母）；结构矛盾 → rejected；
//   证据原件+overlay 全过 → candidate（只到候选，complete 恒
//   false、countsAsReal 恒 false，合成/归档齐备也不自报转完整，
//   转完整须中央/主工程裁决）；其余未达标 → unmet。
export const P3BC21_A18_IDS = Object.freeze([
  'ACT01', 'ACT02', 'ACT03', 'ACT06', 'ACT07', 'ACT08', 'ACT09',
  'ACT10', 'ACT12', 'ACT13', 'UI07', 'REPORT01', 'REPORT02',
  'REPORT03', 'REPORT07', 'REPORT12', '80.i', 'OUT01',
]);
export const P3BC21_B3_IDS = Object.freeze(
  ['REPORT04', 'REPORT11', 'SITE05']);
const AUTHORITY_MISSING_RE =
  /artifactResolver|证据原件缺失|缺 evidenceRef|缺 payload/;
function authorityInputMissing(id, options) {
  if (id === 'REPORT04')
    return !(options?.denominators?.indicators ?? options?.indicatorRoster);
  if (id === 'REPORT11')
    return !(options?.denominators?.features ?? options?.featureRoster);
  if (id === 'SITE05') return !options?.isolatedEntries;
  return false;
}
function buildP3bc21Verdicts({ checks = [], duplicates = [],
  hashReuse = [], refReuse = [], options = {}, failReason = null } = {}) {
  const byId = new Map(checks.map(c => [c.id, c]));
  const poisoned = new Set([...duplicates, ...hashReuse, ...refReuse]);
  const rows = [...P3BC21_A18_IDS, ...P3BC21_B3_IDS].map(id => {
    const group = P3BC21_B3_IDS.includes(id) ? 'B3' : 'A18';
    const c = byId.get(id);
    const base = { id, group, complete: false, countsAsReal: false,
      candidate: false, authorityMissing: authorityInputMissing(id, options) };
    if (!c) return { ...base, state: 'missing', verdict: 'missing',
      reason: failReason || '缺证据原件（未逐编号产出），如实 missing' };
    if (c.state === 'rejected') return { ...base, state: 'rejected',
      verdict: 'rejected', reason: c.reason,
      evidenceIssues: c.evidenceIssues };
    const missingEvidence = c.evidenceIssues?.some(x =>
      AUTHORITY_MISSING_RE.test(x));
    if (base.authorityMissing || missingEvidence)
      return { ...base, state: 'missing', verdict: 'missing',
        reason: c.reason, evidenceIssues: c.evidenceIssues };
    if (c.ready && !poisoned.has(id))
      return { ...base, state: 'partial', verdict: 'candidate',
        candidate: true,
        reason: '证据原件+overlay 判定齐备，只到可交中央复核候选，'
          + '不自报转完整', evidenceIssues: [] };
    return { ...base, state: 'partial', verdict: 'unmet',
      reason: poisoned.has(id)
        ? `重复/串证污染本条，不计候选：${c.reason}` : c.reason,
      evidenceIssues: c.evidenceIssues };
  });
  const count = v => rows.filter(r => r.verdict === v).length;
  const groupCount = (g, v) => rows.filter(r =>
    r.group === g && r.verdict === v).length;
  return {
    rows,
    counts: { total21: 21, a18: 18, b3: 3,
      candidate: count('candidate'), missing: count('missing'),
      rejected: count('rejected'), unmet: count('unmet'),
      a18Candidate: groupCount('A18', 'candidate'),
      b3Candidate: groupCount('B3', 'candidate'),
      b3Missing: groupCount('B3', 'missing'),
      // 候选≠转完整：21 条在 326 台账仍全部剩余，待中央裁决。
      complete: 0, remaining21: 21 },
    candidateOnly: true, countsAsReal: false,
    signoffAllowed: false, formalSignoffDelta: 0,
    acceptance: 'not-formally-accepted',
  };
}

// 原反例登记（源自 p3bc-remaining36 核查记录）：复跑须逐条覆盖、同 revision。
export const P3BC36_COUNTEREXAMPLES = Object.freeze({
  ACT01: '空查询/重复行自报搜索可用',
  ACT02: '空筛选自报筛选可用',
  ACT03: '行情时点倒流/未来自报已刷新',
  ACT06: '单级栈自报跳转路径',
  ACT07: '空状态自报返回恢复',
  ACT09: 'today 自报未来日冒充历史回看',
  ACT10: '单根/串股/未来 bars 自报周期切换',
  ACT12: '缺切换前模式自报模式切换',
  ACT13: '连切序列重复自报连切三股',
  ACT11: '自报宽高冒充真机横屏',
  ACT17: '自报 inputType 冒充真机原生控件',
  UI05: '自报同日同股冒充全链实测',
  UI07: '分页分母与行数不符',
  '80.i': 'kind 重复冒充四类样本',
  '80.p': '运行哈希未绑定权威账本',
  REPORT01: '单模块+自报 expectedModules=1',
  REPORT02: '重名源/率值域外/asOf 未来',
  REPORT03: 'cardsTotal=1 自报分母',
  REPORT04: 'indicatorsTotal=1 自报分母',
  REPORT06: '自报期望冒充策略有效性',
  REPORT07: '步数未全过自报流程通过',
  REPORT08: 'realDevice=true 自报冒充真机',
  REPORT10: '自报 uptime/预算冒充长稳',
  REPORT11: 'featuresBefore=1 自报分母、removed 非数组',
  REPORT12: '未验证/重复 id 自报闭环',
  SITE05: '无 entryRef 自报隔离入口',
  OUT01: '哈希格式错/受测步数不足',
  OUT06: "authorityRef='x' 自报冒充权威签收",
  STATE01: '两阶段自报 trace 冒充故障注入',
});

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const uniq = a => new Set(a).size === a.length;

// 确定性指纹（cyrb53，非安全哈希）：仅供证据包内容对账，防串版/悄改。
function fingerprint(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
const stable = v => Array.isArray(v) ? `[${v.map(stable).join(',')}]`
  : isObj(v) ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
  : JSON.stringify(v) ?? 'null';

/**
 * 单项证据校验：返回问题清单（空=来源/时效/版本/原件合格，
 * 不含 payload 复核）。P3-BC21：原件校验必经 artifactResolver
 * 取原件重算哈希，未注入即不合格（标注 alone 不构成原件证明）。
 */
export function validateP3bc36Evidence(item,
  { revision, nowMs, maxAgeMs, artifactResolver } = {}) {
  const issues = [];
  if (!isObj(item)) return ['证据项须为对象'];
  const spec = Object.hasOwn(P3BC36_EVIDENCE_SPEC, item.id)
    ? P3BC36_EVIDENCE_SPEC[item.id] : null;
  if (!spec) return [`非 P3-BC36 编号：${item.id}`];
  if (typeof revision !== 'string' || !revision.trim())
    issues.push('revision 必填（证据须绑定受测版本）');
  else if (item.revision !== revision)
    issues.push(`revision 串版：${item.revision}≠${revision}`);
  if (!P3BC36_PROVENANCE_KINDS.includes(item.provenance))
    issues.push(`provenance 枚举外：${item.provenance}`);
  else if (NEVER_SUFFICIENT.has(item.provenance))
    issues.push(`来源 ${item.provenance} 为自报/fixture，永不构成证明（须 ${spec.provenance.join('/')}）`);
  else if (!spec.provenance.includes(item.provenance))
    issues.push(`来源 ${item.provenance} 不满足本条规格（须 ${spec.provenance.join('/')}）`);
  const now = fin(nowMs) ? nowMs : Date.now();
  if (!fin(item.capturedAt) || item.capturedAt <= 0)
    issues.push('capturedAt 缺失，证据时点未证明');
  else {
    if (item.capturedAt > now + 300000) issues.push('capturedAt 在未来，证据时点无效');
    if (fin(maxAgeMs) && now - item.capturedAt > maxAgeMs)
      issues.push('capturedAt 超出时效窗，证据过期');
  }
  const hasRef = typeof item.evidenceRef === 'string' && item.evidenceRef.trim();
  const hasHash = typeof item.evidenceHash === 'string' && item.evidenceHash.trim();
  if (!hasRef && !hasHash) issues.push('缺 evidenceRef/evidenceHash，证据不可追溯');
  if (hasHash && !/^[a-f0-9]{64}$/i.test(item.evidenceHash.trim()))
    issues.push('evidenceHash 非 64 位十六进制');
  if (!isObj(item.payload)) issues.push('缺 payload，未逐项复核（自报 status 不算通过）');
  // 中央集成6：真接判定真源（此前仅 import 未调用）。只判信封层
  // isRejectedOk（与 closeout/hub 同口径）：业务字段本身是证据数据，
  // 全量 payloadRejection 会误杀 UI09 configRejected/UI10
  // replayRejected/REPORT02 staleRatePct 等合法正例（已实测）。
  else if (isRejectedOk(item) || isRejectedOk(item.payload))
    issues.push('证据项/payload 信封被判定真源拒绝（拒绝信封不构成证据）');
  issues.push(...verifyEvidenceArtifact(item, { revision, artifactResolver }));
  return issues;
}

/**
 * 36 条证据包组装 + 验收门汇总（不自签）。
 * items: [{id, revision, provenance, capturedAt, evidenceRef|evidenceHash, payload}]
 * options 透传 p3bcCheck（nowMs/today/denominators 权威名册/
 * isolatedEntries 入口注册表）、maxAgeMs 时效窗与
 * artifactResolver 原件校验（P3-BC21，未注入逐项不合格）。
 * - mediumSubsetReady：21 条可复核候选全部到齐、来源合格、逐项
 *   closeoutReady，且无重复/未知/串证——仅表示可交主工程复核子集。
 * - readyForMainReview（全 36）：STATE7/复杂8 外部阻断解除前恒 false，
 *   缺口逐条列在 blockedExternal/missing/notReady，不冒充全量就绪。
 */
export function assembleP3bc36Evidence({ items, revision, options = {} } = {}) {
  const gate = { signoffAllowed: false, formalSignoffDelta: 0,
    candidateOnly: true, completeCount: 0, countsAsReal: false,
    acceptance: 'not-formally-accepted' };
  const fail = (reason, extra = {}) => ({ ok: false, readyForMainReview: false,
    mediumSubsetReady: false, ...gate, reason,
    p3bc21: buildP3bc21Verdicts({ options, failReason: reason }),
    ...extra });
  if (typeof revision !== 'string' || !revision.trim())
    return fail('revision 必填（证据包须绑定受测版本，fail-closed）');
  if (!Array.isArray(items)) return fail('items 须为数组');
  const nowMs = fin(options.nowMs) ? options.nowMs : Date.now();
  const ids = items.map(x => x?.id);
  const duplicates = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
  const unknown = [...new Set(ids.filter(id =>
    !(typeof id === 'string' && Object.hasOwn(P3BC36_EVIDENCE_SPEC, id))))];
  const missing = P3BC_REMAINING36_IDS.filter(id => !ids.includes(id));
  // 串证：同一证据引用/哈希被多条共用。
  const shared = key => {
    const seen = new Map(), bad = [];
    for (const x of items) {
      const v = typeof x?.[key] === 'string' ? x[key].trim() : '';
      if (!v) continue;
      if (seen.has(v) && seen.get(v) !== x.id) bad.push(x.id);
      else seen.set(v, x.id);
    }
    return bad;
  };
  const hashReuse = shared('evidenceHash'), refReuse = shared('evidenceRef');

  const checks = items
    .filter(x => typeof x?.id === 'string' && Object.hasOwn(P3BC36_EVIDENCE_SPEC, x.id))
    .map(x => {
      const spec = P3BC36_EVIDENCE_SPEC[x.id];
      const evidenceIssues = validateP3bc36Evidence(x,
        { revision, nowMs, maxAgeMs: options.maxAgeMs,
          artifactResolver: options.artifactResolver });
      const r = isObj(x.payload) ? p3bcCheck(x.id, x.payload,
          { ...options, revision: options.revision ?? revision })
        : { state: 'missing', closeoutReady: false, reason: '缺 payload' };
      const ready = evidenceIssues.length === 0 && r.closeoutReady === true;
      return { id: x.id, tier: spec.tier, externalBlocker: spec.externalBlocker,
        state: r.state, closeoutReady: r.closeoutReady === true,
        authorityMissing: r.computed?.authorityMissing === true,
        // ready 只到候选：逐项 complete/countsAsReal 恒 false，
        // 防消费者把 closeoutReady/ready 读成转完整。
        candidateReady: ready && !duplicates.includes(x.id) &&
          !hashReuse.includes(x.id) && !refReuse.includes(x.id),
        complete: false, countsAsReal: false,
        provenance: x.provenance ?? null, evidenceIssues, ready,
        reason: evidenceIssues.length ? evidenceIssues.join('；') : r.reason };
    });
  const byId = new Map(checks.map(c => [c.id, c]));
  const readyIds = P3BC36_REVIEW_CANDIDATE_IDS.filter(id => byId.get(id)?.ready);
  const notReady = checks.filter(c => !c.ready && !c.externalBlocker).map(c => c.id);
  const blockedExternal = P3BC36_EXTERNAL_BLOCKED_IDS.map(id => ({
    id, blocker: P3BC36_EVIDENCE_SPEC[id].externalBlocker,
    submitted: byId.has(id),
    provenance: byId.get(id)?.provenance ?? null,
    // 来源标注合格也只登记，不解除阻断（原件核验归主工程）。
    provenanceRecorded: !!byId.get(id) && byId.get(id).evidenceIssues.length === 0,
  }));
  const clean = !duplicates.length && !unknown.length &&
    !hashReuse.length && !refReuse.length;
  const mediumSubsetReady = clean &&
    readyIds.length === P3BC36_REVIEW_CANDIDATE_IDS.length;
  const counts = { total36: 36, medium: 28, complex: 8,
    reviewCandidates: P3BC36_REVIEW_CANDIDATE_IDS.length,
    readyForReview: readyIds.length, notReady: notReady.length,
    externalBlocked: blockedExternal.length, missing: missing.length,
    submitted: items.length };
  return {
    ok: false, // 本层永不 ok 自签；就绪口径看下面两标志
    readyForMainReview: false, // 全36 含外部阻断，解除前恒 false
    mediumSubsetReady, ...gate, revision, counts,
    readyIds, notReady, missing, duplicates, unknown, hashReuse, refReuse,
    blockedExternal, checks,
    // 326 波01：A18+B3 逐编号判定随组装包带出（hub/producer
    // 现有 bundle 通道自动携带，中央无需改中央文件即可读）。
    p3bc21: buildP3bc21Verdicts(
      { checks, duplicates, hashReuse, refReuse, options }),
    bundleFingerprint: fingerprint(stable({ revision,
      items: items.map(x => ({ id: x?.id, revision: x?.revision,
        provenance: x?.provenance, capturedAt: x?.capturedAt,
        evidenceRef: x?.evidenceRef ?? null,
        evidenceHash: x?.evidenceHash ?? null, payload: x?.payload ?? null }))
        .sort((a, b) => String(a.id).localeCompare(String(b.id))) })),
    reason: mediumSubsetReady
      ? `中等21条证据齐备可交主工程复核；STATE7+复杂8 外部阻断 ${blockedExternal.length} 条未解除，全36 不算就绪、不签收`
      : `证据包未齐：可复核 ${readyIds.length}/${P3BC36_REVIEW_CANDIDATE_IDS.length}，缺 ${missing.length}，未达标 ${notReady.length}，外部阻断 ${blockedExternal.length}，不送审签收`,
  };
}

/**
 * 原反例复跑核对：results=[{id, passed, revision}] 须覆盖登记的全部
 * 反例、同 revision、逐条 passed=true；多报/重复/串版一律不通过。
 * 通过仅证明反例已被拦下，不等于条目正式验收。
 */
export function verifyP3bc36CounterexampleReplay({ results, revision } = {}) {
  const gate = { signoffAllowed: false, formalSignoffDelta: 0,
    acceptance: 'not-formally-accepted' };
  const required = Object.keys(P3BC36_COUNTEREXAMPLES);
  if (typeof revision !== 'string' || !revision.trim() || !Array.isArray(results))
    return { ok: false, replayComplete: false, ...gate,
      reason: 'revision 与 results 数组必填（fail-closed）',
      required: required.length, missing: required, failed: [], unknown: [] };
  const ids = results.map(x => x?.id);
  const duplicates = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
  const unknown = [...new Set(ids.filter(id =>
    !(typeof id === 'string' && Object.hasOwn(P3BC36_COUNTEREXAMPLES, id))))];
  const missing = required.filter(id => !ids.includes(id));
  const failed = results.filter(x => required.includes(x?.id) &&
    (x.passed !== true || x.revision !== revision)).map(x => x.id);
  const replayComplete = !missing.length && !failed.length &&
    !unknown.length && !duplicates.length;
  return { ok: false, replayComplete, ...gate, revision,
    required: required.length, covered: required.length - missing.length,
    missing, failed, unknown, duplicates,
    reason: replayComplete
      ? `原反例 ${required.length} 条同 revision 复跑全过（仅证明反例被拦，不签收）`
      : `原反例复跑未齐：缺 ${missing.length}、未过/串版 ${failed.length}、未知 ${unknown.length}、重复 ${duplicates.length}` };
}

/**
 * 326 波01 专用入口：证据原件逐编号（A18+B3=21）→ overlay 判定。
 * 复用 assembleP3bc36Evidence 单真源（来源/原件哈希/串证/逐项
 * p3bcCheck 不放松），只回 21 逐编号判定+计数；齐备只到候选。
 */
export function evaluateP3bc21Evidence({ items, revision, options = {} } = {}) {
  const bundle = assembleP3bc36Evidence({ items, revision, options });
  return { ...bundle.p3bc21, revision: revision ?? null,
    mediumSubsetReady: bundle.mediumSubsetReady === true,
    duplicates: bundle.duplicates ?? [], unknown: bundle.unknown ?? [],
    hashReuse: bundle.hashReuse ?? [], refReuse: bundle.refReuse ?? [],
    bundleFingerprint: bundle.bundleFingerprint ?? null,
    reason: bundle.reason };
}

/** 36 条剩余口径汇总（供中央 390 台账引用，分开统计不混签收）。 */
export function p3bc36Summary(bundle) {
  return {
    total36: 36, medium: 28, complex: 8,
    reviewCandidates: P3BC36_REVIEW_CANDIDATE_IDS.length,
    externalBlocked: P3BC36_EXTERNAL_BLOCKED_IDS.length,
    counterexamplesRegistered: Object.keys(P3BC36_COUNTEREXAMPLES).length,
    mediumSubsetReady: bundle?.mediumSubsetReady === true,
    readyForReview: bundle?.counts?.readyForReview ?? 0,
    p3bc21Candidate: bundle?.p3bc21?.counts?.candidate ?? 0,
    p3bc21Missing: bundle?.p3bc21?.counts?.missing ?? 21,
    candidateOnly: true, completeCount: 0, countsAsReal: false,
    signoffAllowed: false, formalSignoffDelta: 0,
    acceptance: 'not-formally-accepted',
  };
}

// ---- 中央集成路6：21 已接 + 8 内部证据组装（29）----
// 36 规格层把 STATE7+UI05（内部 8）与外部 7 同列 externalBlocked15，
// 页面/中央无法区分「隔离可自解」与「真外部」。本组装层按 369
// 重分拆开：21 已接走外部证据项校验（来源/原件/p3bcCheck，同 36
// 口径不放松）；8 内部不收自报项，由隔离运行当场产生证据
// （STATE 注入 trace + 独立复核、UI05 四场景会话收口），恒
// proof=isolated/countsAsReal=false；外部 7 恒 pending 单列。
// 29 齐备只表示可交中央接线复核，不解除外部 7、不签收、
// 不冒充生产注入/真机/真实回包。调用方把内部8/外部7 当证据项
// 提交（自报冒充）一律记 misplaced 并封死 29 就绪。
export const P3BC29_WIRED21_IDS = P3BC21_IDS;
export const P3BC29_INTERNAL8_IDS = P3BC15_INTERNAL_IDS;
export const P3BC29_EXTERNAL7_IDS = P3BC15_EXTERNAL_IDS;
export const P3BC29_IDS = Object.freeze(
  [...P3BC29_WIRED21_IDS, ...P3BC29_INTERNAL8_IDS]);

function runInternal8(nowMs) {
  const results = [];
  for (const id of P3BC29_INTERNAL8_IDS) {
    try {
      if (id === 'UI05') {
        const scenarios = ['ok', 'change-clears', 'late-response',
          'cross-day'].map(s => runUi05Isolated(s));
        results.push({ id, ok: scenarios.every(r => r.ok),
          proof: 'isolated', countsAsReal: false,
          state: scenarios.every(r => r.ok)
            ? 'isolated-session-ok' : 'isolated-session-failed',
          scenarios: scenarios.map(r => ({ scenario: r.scenario,
            ok: r.ok, state: r.state })) });
      } else {
        const r = runStateInjection(id, { nowMs });
        results.push({ id, ok: r.ok === true
            && r.crossCheck?.unmet === true
            && r.crossCheck?.closeoutReady === false,
          proof: 'isolated', countsAsReal: false,
          state: r.state, injectionVerified: r.injectionVerified,
          verifyIssues: r.verify?.issues ?? ['复核缺失'],
          crossCheck: r.crossCheck,
          payload: r.payload });
      }
    } catch (e) {
      results.push({ id, ok: false, proof: 'isolated',
        countsAsReal: false, state: 'isolated-run-error',
        verifyIssues: [String(e?.message ?? e)] });
    }
  }
  return results;
}

export function assembleP3bc29Evidence({ items, revision,
  options = {} } = {}) {
  const gate = { signoffAllowed: false, formalSignoffDelta: 0,
    acceptance: 'not-formally-accepted', countsAsReal: false };
  const fail = (reason, extra = {}) => ({ ok: false,
    ready29ForCentralReview: false, wired21Ready: false,
    internal8IsolatedReady: false, readyForMainReview: false,
    ...gate, reason, ...extra });
  if (typeof revision !== 'string' || !revision.trim())
    return fail('revision 必填（29 证据包须绑定受测版本，fail-closed）');
  if (!Array.isArray(items)) return fail('items 须为数组（21 已接证据项）');
  const nowMs = fin(options.nowMs) ? options.nowMs : Date.now();
  const wired = new Set(P3BC29_WIRED21_IDS);
  const internal = new Set(P3BC29_INTERNAL8_IDS);
  const external = new Set(P3BC29_EXTERNAL7_IDS);
  const misplacedInternal = items.filter(x => internal.has(x?.id))
    .map(x => x.id);
  const misplacedExternal = items.filter(x => external.has(x?.id))
    .map(x => x.id);
  const wiredItems = items.filter(x => wired.has(x?.id));
  const unknownItems = items.filter(x => !wired.has(x?.id)
    && !internal.has(x?.id) && !external.has(x?.id))
    .map(x => x?.id ?? null);
  // 21 已接：复用 36 组装真源（来源/原件/串证/逐项复核不放松）。
  const bundle36 = assembleP3bc36Evidence(
    { items: wiredItems, revision, options });
  const internalResults = runInternal8(nowMs);
  const internalOkIds = internalResults.filter(r => r.ok)
    .map(r => r.id);
  const internalFailedIds = internalResults.filter(r => !r.ok)
    .map(r => r.id);
  const wired21Ready = bundle36.mediumSubsetReady === true;
  const internal8IsolatedReady = internalOkIds.length === 8;
  const clean = !misplacedInternal.length && !misplacedExternal.length
    && !unknownItems.length;
  const ready29 = clean && wired21Ready && internal8IsolatedReady;
  return {
    ok: false, // 本层永不 ok 自签；就绪看 ready29ForCentralReview
    ready29ForCentralReview: ready29,
    wired21Ready, internal8IsolatedReady,
    readyForMainReview: false, // 外部7 未解除 + 真实证据另计，恒 false
    ...gate, revision,
    counts: { total36: 36, wired21: 21, internal8: 8, external7: 7,
      assembled29: 29,
      wiredReady: bundle36.counts?.readyForReview ?? 0,
      wiredMissing: P3BC29_WIRED21_IDS
        .filter(id => !wiredItems.some(x => x.id === id)).length,
      wiredNotReady: bundle36.notReady?.length ?? 0,
      internalIsolatedOk: internalOkIds.length,
      externalPending: 7,
      misplaced: misplacedInternal.length + misplacedExternal.length,
      unknownItems: unknownItems.length },
    wired21: { ids: [...P3BC29_WIRED21_IDS],
      readyIds: bundle36.readyIds ?? [],
      notReady: bundle36.notReady ?? [],
      missing: P3BC29_WIRED21_IDS
        .filter(id => !wiredItems.some(x => x.id === id)),
      duplicates: bundle36.duplicates ?? [],
      hashReuse: bundle36.hashReuse ?? [],
      refReuse: bundle36.refReuse ?? [],
      checks: bundle36.checks ?? [] },
    internal8: { ids: [...P3BC29_INTERNAL8_IDS],
      isolatedOkIds: internalOkIds, failedIds: internalFailedIds,
      results: internalResults,
      note: '隔离运行产生证据（STATE 注入+UI05 会话），'
        + '不计生产注入/正式入口/真机' },
    external7: { ids: [...P3BC29_EXTERNAL7_IDS],
      pendingIds: [...P3BC29_EXTERNAL7_IDS],
      note: '真机/长周期/权威签收外部阻断，自报项不解除' },
    misplacedInternal, misplacedExternal, unknownItems,
    bundleFingerprint: fingerprint(stable({ revision,
      wired: bundle36.bundleFingerprint,
      internal: internalResults.map(r => ({ id: r.id, ok: r.ok,
        state: r.state, payload: r.payload ?? null,
        scenarios: r.scenarios ?? null })) })),
    reason: ready29
      ? '21 已接证据齐备 + 8 内部隔离证据组装完成，可交中央接线'
        + '复核；外部7 仍 pending，不签收、不计真实回包'
      : `29 未齐：21 已接就绪 ${bundle36.counts?.readyForReview ?? 0}/21，`
        + `8 内部隔离 ok ${internalOkIds.length}/8，`
        + `错位自报 ${misplacedInternal.length + misplacedExternal.length}，`
        + `未知 ${unknownItems.length}，外部7 pending，不送审签收`,
  };
}
