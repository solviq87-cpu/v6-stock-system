// P3-BC 子集验收证据层（2026-12-19，新文件，不改共享层）。
// 背景：muse-p3bc-closeout 有全 49 条严格复核与 P3-C21 组装，
// muse-p3bc36-evidence 有剩余 36 条（中等28+复杂8）证据规格；但
// 简单13（代码完整等集成）无证据规格、全 49 无统一验收证据包，
// 调用方自选子集也无统一防冒充口径。本模块补齐：
//   1) 全 49 逐项证据规格：36 条直接复用 p3bc36 规格（单真源），
//      简单13 新增来源规格（正式入口复跑/真实回包/包产物/权威名册），
//      自报/fixture 来源永不构成证明；
//   2) 统一证据包组装：全 49 或自选子集同一口径——同 revision、
//      capturedAt 时效、证据引用/哈希跨项唯一（防串证）、逐项 payload
//      经 p3bcCheck 复核不看自报 status；子集齐备只算 subsetReady，
//      永不冒充全 49 就绪；STATE7+复杂8 外部阻断 15 条在原件核验前
//      恒不解除，故 readyForMainReview 恒 false；
//   3) 验收缺口清单：逐项 ready/missing/not-ready/blocked + 下一步
//      所需证据，供主工程中央汇总；
//   4) 跨包回归对比：同口径两包 ready 丢失即标 regression，防证据
//      悄悄退化被新包掩盖。
// 本层不提升任何条目状态：signoffAllowed 恒 false、正式签收新增恒 0，
// 是否签收由主工程核验原件后裁决。
import { isRejectedOk } from './muse-wiring-state.mjs'; // 判定真源(信封层)
import {
  p3bcCheck, P3B_IDS, P3C_IDS, P3BC_CLASSIFICATION,
} from './muse-p3bc-closeout.mjs';
import {
  P3BC36_EVIDENCE_SPEC, validateP3bc36Evidence,
} from './muse-p3bc36-evidence.mjs';
import { verifyEvidenceArtifact } from './muse-p3bc21-authority.mjs';

export const P3BC_EV_IDS = Object.freeze([...P3B_IDS, ...P3C_IDS]);
export const P3BC_EV_SIMPLE13_IDS = Object.freeze(
  P3BC_EV_IDS.filter(id => P3BC_CLASSIFICATION[id].tier === 'simple'));

// 简单13 证据规格：离线严判已闭环，验收证据须正式入口复跑/真实回包，
// 不接受自报载荷冒充集成实测。
const SIMPLE_SPEC = {
  ACT04: { provenance: ['formal-entry-replay', 'real-return'],
    needs: ['正式入口展开/收起实操回包', '原反例复跑'] },
  ACT05: { provenance: ['formal-entry-replay', 'real-return'],
    needs: ['正式入口分页真实回包', '原反例复跑'] },
  ACT16: { provenance: ['formal-entry-replay', 'real-return'],
    needs: ['375 宽失败重试正式入口复跑记录'] },
  UI02: { provenance: ['package-artifact', 'formal-entry-replay'],
    needs: ['原型/预览哈希与 revision 绑定', 'PR 最终检查全过记录'] },
  UI03: { provenance: ['formal-entry-replay'],
    needs: ['逐页比对正式入口复跑记录'] },
  UI04: { provenance: ['authoritative-roster', 'formal-entry-replay'],
    needs: ['12 模块权威名册逐模块退出演示回包'] },
  UI08: { provenance: ['formal-entry-replay', 'real-return'],
    needs: ['研究收据/任务取消真实回包'] },
  UI09: { provenance: ['formal-entry-replay', 'real-return'],
    needs: ['雷达归档/配置拒绝真实回包'] },
  UI10: { provenance: ['formal-entry-replay', 'real-return'],
    needs: ['模板读回/删除重放真实回包'] },
  UI11: { provenance: ['formal-entry-replay', 'real-return'],
    needs: ['归档分页/返回恢复正式入口复跑记录'] },
  REPORT13: { provenance: ['real-return', 'formal-entry-replay'],
    needs: ['阻塞项台账真实回包（复验窗口未过期）'] },
  REPORT14: { provenance: ['package-artifact', 'formal-entry-replay'],
    needs: ['测试证据指纹与 revision 绑定', '全量测试记录'] },
  OUT04: { provenance: ['real-return', 'formal-entry-replay'],
    needs: ['批次结果真实回包（复验窗口未过期）'] },
};

export const P3BC_EV_SPEC = Object.freeze(Object.fromEntries(
  P3BC_EV_IDS.map(id => {
    const cls = P3BC_CLASSIFICATION[id];
    const base = Object.hasOwn(P3BC36_EVIDENCE_SPEC, id)
      ? P3BC36_EVIDENCE_SPEC[id] : null;
    const spec = base ?? SIMPLE_SPEC[id];
    return [id, Object.freeze({
      bucket: cls.bucket, tier: cls.tier, remaining: cls.remaining,
      provenance: Object.freeze([...spec.provenance]),
      needs: Object.freeze([...spec.needs]),
      externalBlocker: base ? base.externalBlocker : null,
    })];
  })));

// 可交主工程复核候选 = 简单13 + 中等21 = 34；外部阻断 = STATE7+复杂8 = 15。
export const P3BC_EV_REVIEW_CANDIDATE_IDS = Object.freeze(
  P3BC_EV_IDS.filter(id => !P3BC_EV_SPEC[id].externalBlocker));
export const P3BC_EV_EXTERNAL_BLOCKED_IDS = Object.freeze(
  P3BC_EV_IDS.filter(id => P3BC_EV_SPEC[id].externalBlocker));

const GATE = Object.freeze({ signoffAllowed: false, formalSignoffDelta: 0,
  acceptance: 'not-formally-accepted' });
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const uniq = a => new Set(a).size === a.length;
const NEVER_SUFFICIENT = new Set(['self-reported', 'fixture']);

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

/** 单项证据校验：36 条委托 p3bc36（单真源），简单13 同口径校验。 */
export function validateP3bcEvidenceItem(item,
  { revision, nowMs, maxAgeMs, artifactResolver } = {}) {
  if (!isObj(item)) return ['证据项须为对象'];
  if (!(typeof item.id === 'string' && Object.hasOwn(P3BC_EV_SPEC, item.id)))
    return [`非 P3-BC 编号：${item.id}`];
  if (Object.hasOwn(P3BC36_EVIDENCE_SPEC, item.id))
    return validateP3bc36Evidence(item,
      { revision, nowMs, maxAgeMs, artifactResolver });
  const spec = P3BC_EV_SPEC[item.id];
  const issues = [];
  if (typeof revision !== 'string' || !revision.trim())
    issues.push('revision 必填（证据须绑定受测版本）');
  else if (item.revision !== revision)
    issues.push(`revision 串版：${item.revision}≠${revision}`);
  if (NEVER_SUFFICIENT.has(item.provenance))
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
  // P3-BC21：简单13 同样须原件校验闭环，标注 alone 不送审。
  issues.push(...verifyEvidenceArtifact(item, { revision, artifactResolver }));
  return issues;
}

/**
 * 全 49 / 子集统一验收证据包组装（不自签）。
 * items: [{id, revision, provenance, capturedAt, evidenceRef|evidenceHash, payload}]
 * subsetIds 省略=全 49；自选子集须为 49 名册的非空去重子集，
 * 子集齐备只算 subsetReady/scopeReady，永不冒充全量就绪。
 * options 透传 p3bcCheck（nowMs/today/denominators 权威名册/
 * isolatedEntries 入口注册表）、maxAgeMs 与 artifactResolver
 * 原件校验（P3-BC21，未注入逐项不合格）。
 * - reviewSubsetReady（全 49 口径）：34 条可复核候选全部到齐、来源
 *   合格、逐项 closeoutReady 且无重复/未知/串证——仅表示可交主工程
 *   复核子集；外部阻断 15 条未解除前 readyForMainReview 恒 false。
 */
export function assembleP3bcEvidence({ items, revision, subsetIds, options = {} } = {}) {
  const fail = (reason, extra = {}) => ({ ok: false, scope: 'invalid',
    scopeIds: [], isFull49: false, subsetReady: false, scopeReady: false,
    reviewSubsetReady: false, readyForMainReview: false, ...GATE,
    revision: revision ?? null, counts: null, readyIds: [], notReady: [],
    missing: [], duplicates: [], unknown: [], outOfScope: [],
    hashReuse: [], refReuse: [], blockedExternal: [], checks: [],
    bundleFingerprint: null, reason, ...extra });
  if (typeof revision !== 'string' || !revision.trim())
    return fail('revision 必填（证据包须绑定受测版本，fail-closed）');
  if (!Array.isArray(items)) return fail('items 须为数组');
  const scopeIds = subsetIds === undefined ? [...P3BC_EV_IDS] : subsetIds;
  if (!Array.isArray(scopeIds) || !scopeIds.length ||
      scopeIds.some(x => typeof x !== 'string' || !Object.hasOwn(P3BC_EV_SPEC, x)) ||
      !uniq(scopeIds))
    return fail('subsetIds 须为 P3-BC 49 名册的非空去重子集（fail-closed）',
      { unknown: Array.isArray(scopeIds)
        ? scopeIds.filter(x => !(typeof x === 'string' && Object.hasOwn(P3BC_EV_SPEC, x)))
        : [] });
  const isFull49 = scopeIds.length === P3BC_EV_IDS.length;
  const scopeSet = new Set(scopeIds);
  const nowMs = fin(options.nowMs) ? options.nowMs : Date.now();
  const ids = items.map(x => x?.id);
  const duplicates = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
  const unknown = [...new Set(ids.filter(id =>
    !(typeof id === 'string' && Object.hasOwn(P3BC_EV_SPEC, id))))];
  const outOfScope = [...new Set(ids.filter(id =>
    typeof id === 'string' && Object.hasOwn(P3BC_EV_SPEC, id) && !scopeSet.has(id)))];
  const missing = scopeIds.filter(id => !ids.includes(id));
  // 串证：同一证据引用/哈希被多条共用（全 items 口径，含范围外）。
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

  const seenOnce = new Set();
  const checks = [];
  for (const x of items) {
    if (!(typeof x?.id === 'string' && scopeSet.has(x.id)) || seenOnce.has(x.id))
      continue;
    seenOnce.add(x.id);
    const spec = P3BC_EV_SPEC[x.id];
    const evidenceIssues = validateP3bcEvidenceItem(x,
      { revision, nowMs, maxAgeMs: options.maxAgeMs,
        artifactResolver: options.artifactResolver });
    const r = isObj(x.payload) ? p3bcCheck(x.id, x.payload,
        { ...options, revision: options.revision ?? revision })
      : { state: 'missing', closeoutReady: false, reason: '缺 payload' };
    const ready = !spec.externalBlocker && evidenceIssues.length === 0 &&
      r.closeoutReady === true;
    checks.push({ id: x.id, bucket: spec.bucket, tier: spec.tier,
      externalBlocker: spec.externalBlocker, state: r.state,
      closeoutReady: r.closeoutReady === true,
      provenance: x.provenance ?? null, evidenceIssues, ready,
      reason: spec.externalBlocker
        ? `外部阻断未解除：${spec.externalBlocker}（来源标注只登记，不解除）`
        : evidenceIssues.length ? evidenceIssues.join('；') : r.reason });
  }
  const byId = new Map(checks.map(c => [c.id, c]));
  const candidatesInScope = scopeIds.filter(id => !P3BC_EV_SPEC[id].externalBlocker);
  const blockedInScope = scopeIds.filter(id => P3BC_EV_SPEC[id].externalBlocker);
  const readyIds = candidatesInScope.filter(id => byId.get(id)?.ready);
  const notReady = candidatesInScope.filter(id => byId.has(id) && !byId.get(id).ready);
  const blockedExternal = blockedInScope.map(id => ({
    id, blocker: P3BC_EV_SPEC[id].externalBlocker,
    submitted: byId.has(id),
    provenance: byId.get(id)?.provenance ?? null,
    provenanceRecorded: !!byId.get(id) && byId.get(id).evidenceIssues.length === 0,
  }));
  const clean = !duplicates.length && !unknown.length && !outOfScope.length &&
    !hashReuse.length && !refReuse.length;
  // 子集齐备：范围内全到齐、全候选 ready、无外部阻断、无污染。
  const subsetReady = !isFull49 && clean && !missing.length &&
    !blockedInScope.length && readyIds.length === scopeIds.length;
  // 全 49 可复核子集：34 候选全 ready（阻断条可缺席/只登记）。
  const reviewSubsetReady = isFull49 && clean &&
    readyIds.length === P3BC_EV_REVIEW_CANDIDATE_IDS.length;
  const scopeReady = isFull49 ? reviewSubsetReady : subsetReady;
  const countBy = (key, val) => scopeIds.filter(id => P3BC_EV_SPEC[id][key] === val).length;
  const readyBy = (key, val) => readyIds.filter(id => P3BC_EV_SPEC[id][key] === val).length;
  const counts = { total49: 49, scope: scopeIds.length,
    bucketB: countBy('bucket', 'P3-B'), bucketC: countBy('bucket', 'P3-C'),
    simple: countBy('tier', 'simple'), medium: countBy('tier', 'medium'),
    complex: countBy('tier', 'complex'),
    candidatesInScope: candidatesInScope.length,
    readyForReview: readyIds.length,
    readyBucketB: readyBy('bucket', 'P3-B'), readyBucketC: readyBy('bucket', 'P3-C'),
    notReady: notReady.length, missing: missing.length,
    externalBlocked: blockedInScope.length, submitted: items.length };
  return {
    ok: false, // 本层永不 ok 自签；就绪口径看下面标志
    scope: isFull49 ? 'full49' : 'subset', scopeIds: [...scopeIds], isFull49,
    subsetReady, scopeReady, reviewSubsetReady,
    readyForMainReview: false, // 子集非全量 / 全量含外部阻断，恒 false
    ...GATE, revision, counts,
    readyIds, notReady, missing, duplicates, unknown, outOfScope,
    hashReuse, refReuse, blockedExternal, checks,
    bundleFingerprint: fingerprint(stable({ revision, scopeIds: [...scopeIds].sort(),
      items: items.map(x => ({ id: x?.id, revision: x?.revision,
        provenance: x?.provenance, capturedAt: x?.capturedAt,
        evidenceRef: x?.evidenceRef ?? null,
        evidenceHash: x?.evidenceHash ?? null, payload: x?.payload ?? null }))
        .sort((a, b) => String(a.id).localeCompare(String(b.id))) })),
    reason: reviewSubsetReady
      ? `可复核候选 ${readyIds.length}/34 证据齐备可交主工程复核；外部阻断 ${blockedInScope.length} 条未解除，全49 不算就绪、不签收`
      : subsetReady
        ? `子集 ${scopeIds.length} 条证据齐备可交主工程复核（非全49，不算全量就绪、不签收）`
        : `证据包未齐：可复核 ${readyIds.length}/${candidatesInScope.length}，缺 ${missing.length}，未达标 ${notReady.length}，外部阻断 ${blockedInScope.length}，不送审签收`,
  };
}

/** 验收缺口清单：逐项状态 + 下一步所需证据（供中央汇总，不提升状态）。 */
export function p3bcEvidenceGaps(bundle) {
  if (!isObj(bundle) || !Array.isArray(bundle.scopeIds) ||
      !Array.isArray(bundle.checks) || !Array.isArray(bundle.missing))
    return { ok: false, ...GATE, rows: [], counts: null,
      reason: 'bundle 形状无效，缺口清单 fail-closed（不猜测状态）' };
  const byId = new Map(bundle.checks.map(c => [c.id, c]));
  const rows = bundle.scopeIds
    .filter(id => typeof id === 'string' && Object.hasOwn(P3BC_EV_SPEC, id))
    .map(id => {
      const spec = P3BC_EV_SPEC[id];
      const c = byId.get(id);
      const status = spec.externalBlocker ? 'blocked-external'
        : c?.ready ? 'ready-for-review'
        : c ? 'not-ready' : 'missing';
      return { id, bucket: spec.bucket, tier: spec.tier, status,
        provenance: c?.provenance ?? null,
        needs: [...spec.needs],
        nextAction: status === 'ready-for-review'
          ? '交主工程复核原件（本层不签收）'
          : spec.externalBlocker ?? spec.needs.join('；'),
        reason: c?.reason ?? '证据未提交' };
    });
  const n = s => rows.filter(r => r.status === s).length;
  return { ok: false, ...GATE, scope: bundle.scope ?? null,
    revision: bundle.revision ?? null, rows,
    counts: { scope: rows.length, readyForReview: n('ready-for-review'),
      notReady: n('not-ready'), missing: n('missing'),
      blockedExternal: n('blocked-external') },
    reason: `缺口清单：可复核 ${n('ready-for-review')}、未达标 ${n('not-ready')}、缺失 ${n('missing')}、外部阻断 ${n('blocked-external')}（不签收）` };
}

/** 跨包回归对比：ready 丢失即 regression，防新包掩盖证据退化。 */
export function compareP3bcEvidenceBundles(prev, next) {
  const valid = b => isObj(b) && Array.isArray(b.checks) &&
    Array.isArray(b.scopeIds);
  if (!valid(prev) || !valid(next))
    return { ok: false, regression: true, ...GATE,
      readyLost: [], readyGained: [], stillBlocked: [],
      reason: '对比包形状无效，按回归处理 fail-closed' };
  const readySet = b => new Set(b.checks.filter(c => c?.ready).map(c => c.id));
  const prevReady = readySet(prev), nextReady = readySet(next);
  const readyLost = [...prevReady].filter(id => !nextReady.has(id)).sort();
  const readyGained = [...nextReady].filter(id => !prevReady.has(id)).sort();
  const stillBlocked = P3BC_EV_EXTERNAL_BLOCKED_IDS.filter(id =>
    prev.scopeIds.includes(id) && next.scopeIds.includes(id));
  return { ok: false, regression: readyLost.length > 0, ...GATE,
    prevRevision: prev.revision ?? null, nextRevision: next.revision ?? null,
    revisionChanged: prev.revision !== next.revision,
    fingerprintChanged: prev.bundleFingerprint !== next.bundleFingerprint,
    readyLost, readyGained, stillBlocked,
    reason: readyLost.length
      ? `证据回归：${readyLost.join('、')} 由可复核变为未达标/缺失，须查因（不签收）`
      : `无 ready 丢失（新增可复核 ${readyGained.length}，外部阻断仍 ${stillBlocked.length}，不签收）` };
}

/** 全 49 验收证据口径汇总（分开统计，不混签收）。 */
export function p3bcEvidenceSummary(bundle) {
  return {
    total49: 49, bucketB: P3B_IDS.length, bucketC: P3C_IDS.length,
    simple: P3BC_EV_SIMPLE13_IDS.length,
    reviewCandidates: P3BC_EV_REVIEW_CANDIDATE_IDS.length,
    externalBlocked: P3BC_EV_EXTERNAL_BLOCKED_IDS.length,
    scope: bundle?.scope ?? null,
    scopeReady: bundle?.scopeReady === true,
    reviewSubsetReady: bundle?.reviewSubsetReady === true,
    readyForReview: bundle?.counts?.readyForReview ?? 0,
    ...GATE,
  };
}
