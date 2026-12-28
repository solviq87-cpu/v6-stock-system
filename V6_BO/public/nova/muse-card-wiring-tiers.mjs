// 40卡/105路由/268字段分级与接近完成卡接线汇总（2026-12-19）
// 独占新文件，不改注册表/卡片执行器/预览页，避并行冲突。
// 分级只看证据与路由覆盖，不等于验收：responseVerified 恒 false，
// skipped（角色/写路由/缺参）绝不计入完成，note 字段只记名不记值。
// API sol 骨架、Muse 审查实测（null 不算字段存在，与离线样本口径一致）。
import { auditCard, auditAllCards } from './muse-card-evidence.mjs';
import { planCardQuery, executeCardQuery, pendingRoutes } from './muse-wiring-cards.mjs';
import { payloadRejection } from './muse-wiring-state.mjs'; // 判定真源

const PROBE = Object.freeze({ code: '600000', keyword: 'x' }); // 仅计划探针，不发请求

export function tierOf(audit) {
  if (!audit || audit.status === 'unknown-card') return 'unknown';
  if (!audit.routeCount) return 'local';
  if (audit.evidenceLevel === 'contract')
    return audit.routesWithoutFields.length ? 'medium' : 'simple';
  return 'complex'; // note/none 且有路由：无字段契约，不能靠前端补齐
}

function skippedKind(reason = '') {
  if (reason.startsWith('权限拒绝（')) return 'skipped-role';
  if (reason.includes('缺少参数') || reason.includes('代码须')) return 'skipped-param';
  return 'skipped-write-or-unconfirmed';
}

export function classifyCard(cardId) {
  if (typeof cardId === 'string') cardId = cardId.trim().toUpperCase(); // batch84
  const audit = auditCard(cardId);
  const tier = tierOf(audit);
  if (tier === 'unknown') return { cardId, tier, audit, blockers: ['卡片不存在'] };
  // 通过本人和缺失身份的两个离线计划区分写操作和受保护读取。
  const editPlan = planCardQuery(cardId, { ...PROBE }, 'edit');
  const deniedPlan = planCardQuery(cardId, { ...PROBE }, null);
  const writeOrUnconfirmed = editPlan.skipped.map(s => s.path)
    .filter(path => !audit.retiredRoutes.includes(path));
  const editOnly = deniedPlan.skipped
    .filter(s => skippedKind(s.reason) === 'skipped-role').map(s => s.path);
  const blockers = [];
  if (audit.routesWithoutFields.length)
    blockers.push(`${audit.routesWithoutFields.length}条路由无契约字段`);
  if (writeOrUnconfirmed.length)
    blockers.push(`${writeOrUnconfirmed.length}条写/未确认路由不自动调用`);
  if (audit.evidenceLevel === 'note') blockers.push('仅note字段名证据');
  if (audit.evidenceLevel === 'none' && audit.routeCount) blockers.push('无字段证据');
  if (audit.semanticUnknown) blockers.push(`${audit.semanticUnknown}个字段含义未收录`);
  blockers.push('真实回包逐卡未验');
  return {
    cardId, name: audit.name, tier, evidenceLevel: audit.evidenceLevel,
    routeCount: audit.routeCount,
    contractFieldCount: audit.contractFieldCount,
    noteFieldCount: audit.noteFieldCount,
    routesWithoutFields: audit.routesWithoutFields,
    writeOrUnconfirmed, editOnly,
    semanticUnknown: audit.semanticUnknown,
    // 接近完成排序键：无字段路由+写路由越少越靠前
    blockerCount: audit.routesWithoutFields.length + writeOrUnconfirmed.length,
    blockers, responseVerified: false,
  };
}

export function classifyAllCards() {
  const all = auditAllCards();
  const cards = all.perCard.map(c => classifyCard(c.cardId));
  const byTier = t => cards.filter(c => c.tier === t).map(c => c.cardId);
  return {
    cards: all.cards, uniqueRoutes: all.uniqueRoutes,
    uniqueContractBindings: all.uniqueContractBindings,
    perCardContractFieldSum: all.perCardContractFieldSum,
    uniqueReadBindings: all.uniqueReadBindings,
    sharedDuplicateCount: all.sharedDuplicateCount,
    archivedRetiredReadInstances: all.archivedRetiredReadInstances,
    routesWithContractFields: all.routesWithContractFields,
    routesWithoutContractFields: all.routesWithoutContractFields,
    pendingNonReadonlyRoutes: pendingRoutes(),
    simple: byTier('simple'), medium: byTier('medium'),
    complex: byTier('complex'), local: byTier('local'),
    responseVerifiedCards: 0,
    perCard: cards,
  };
}

// 接近完成 = simple+medium（已有契约，前端可继续接线），按阻断数升序
export function nearCompleteCards() {
  return classifyAllCards().perCard
    .filter(c => c.tier === 'simple' || c.tier === 'medium')
    .sort((a, b) => a.blockerCount - b.blockerCount
      || a.semanticUnknown - b.semanticUnknown
      || b.contractFieldCount - a.contractFieldCount
      || a.cardId.localeCompare(b.cardId));
}

const meaningful = v => v != null && v !== '' && !Object.is(v, false)
  && !(typeof v === 'object' && !Object.keys(v).length);
const readPath = (obj, path) => path.split('.')
  .reduce((a, k) => (a && typeof a === 'object' ? a[k.replace(/\[\]$/, '')] : undefined), obj);

// 补齐 executeCardQuery 的汇总缺口：逐路由 outcome、字段 present/total、
// note 字段存在性（C04 等 note 卡在 viewModel 中 fields 为空、证据不可见）。
export async function executeTieredCard(client, cardId, params = {}) {
  if (typeof cardId === 'string') cardId = cardId.trim().toUpperCase(); // batch84
  const cls = classifyCard(cardId);
  if (cls.tier === 'unknown') throw new Error(`卡片不存在:${String(cardId)}`);
  if (cls.tier === 'local') {
    return { cardId, tier: 'local', wiringState: 'local-only',
      requests: 0, routeOutcomes: [], fieldPresent: 0, fieldTotal: 0,
      fieldRatio: null, noteFieldsPresent: [], noteFieldsAbsent: [],
      responseVerified: false,
      note: '本机偏好无后台请求，不声称云端同步' };
  }
  const r = await executeCardQuery(client, cardId, params);
  const audit = auditCard(cardId);
  const skippedByPath = new Map(r.plan.skipped.map(s => [s.path, s]));
  const vmByPath = new Map((r.viewModel?.routes || []).map(x => [x.path, x]));
  let fieldPresent = 0, fieldTotal = 0;
  const routeOutcomes = audit.routes.map(path => {
    const fields = vmByPath.get(path)?.fields || [];
    const present = fields.filter(f => !f.missing).length;
    fieldPresent += present; fieldTotal += fields.length;
    const skipped = skippedByPath.get(path);
    const rejected = !skipped && payloadRejection(r.payloadByRoute?.[path]);
    return {
      path,
      outcome: skipped ? skippedKind(skipped.reason)
        : rejected ? 'payload-rejected' : 'requested',
      state: skipped ? null : rejected ? 'rejected'
        : (r.routeStates[path]?.state ?? null),
      fieldPresent: present, fieldTotal: fields.length,
      hasContractFields: audit.routesWithFields.includes(path),
    };
  });
  const payloads = Object.values(r.payloadByRoute || {})
    .filter(p => p && typeof p === 'object' && !payloadRejection(p));
  const noteFieldsPresent = audit.noteFields
    .filter(f => payloads.some(p => meaningful(readPath(p, f))));
  const noteFieldsAbsent = audit.noteFields
    .filter(f => !noteFieldsPresent.includes(f));
  const allRequested = routeOutcomes.every(o => o.outcome === 'requested');
  const rejectedRoutes = routeOutcomes.filter(o => o.outcome === 'payload-rejected').map(o => o.path);
  const allStatesOk = routeOutcomes
    .every(o => ['ok', 'ready'].includes(o.state));
  const wiringState = cls.tier === 'complex' ? 'blocked-no-contract'
    : cls.tier === 'simple' && allRequested && allStatesOk
        && fieldTotal > 0 && fieldPresent === fieldTotal
      ? 'wiring-complete-offline' // 离线接线齐全，仍非真实回包验收
      : 'partial-wiring';
  return {
    cardId, tier: cls.tier, wiringState,
    requests: r.plan.requests.length,
    routeOutcomes, fieldPresent, fieldTotal,
    fieldRatio: fieldTotal ? fieldPresent / fieldTotal : null,
    noteFieldsPresent, noteFieldsAbsent, rejectedRoutes,
    blockers: cls.blockers, responseVerified: false,
    plan: r.plan, routeStates: r.routeStates, viewModel: r.viewModel,
  };
}
