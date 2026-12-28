// 40卡证据缺口逐卡判定汇总层（2026-12-19）
// 在 muse-card-evidence 离线审计之上做逐卡判定与汇总派单：
// 每卡单选一个 verdict（互斥、合计=40），缺口逐项结构化
// {kind, owner, detail}，明确下一步归谁（主工程契约 / 登录真实
// 回包 / 前端语义字典 / 本机确认），供汇报与派单直接引用。
// 不重复载荷校验（tier-verify）与展示组装（evidence-display）。
// 铁律：绑定/note 字段名只是离线证据，真实回包逐卡未验，
// responseVerified 恒 false、正式签收恒 0，不因判定分级升级。
// 本地卡（无路由，如 C36 外观与本机偏好）不归主工程补契约：
// audit 原始 gaps 的「待主工程补契约」对本地卡不适用，本层纠正
// 为本机口径，不声称云端同步/跨端一致。
import { auditCard, auditAllCards } from './muse-card-evidence.mjs';
import { evidenceDisplayAll, formatEvidenceDisplay }
  from './muse-card-evidence-display.mjs';

export const GAP_VERDICTS = Object.freeze({
  'contract-full-routes': '契约覆盖全部路由，仅差真实回包',
  'contract-partial-routes': '有契约但部分路由无字段',
  'note-only': '仅 note 字段名，无字段契约',
  'no-evidence': '无字段证据',
  'local-no-route': '本地卡无后台路由',
  'unknown-card': '卡片不存在',
});

const SEVERITY = Object.freeze({
  'no-evidence': 'blocking',
  'note-only': 'blocking',
  'contract-partial-routes': 'major',
  'contract-full-routes': 'awaiting-response',
  'local-no-route': 'local',
  'unknown-card': 'unknown',
});

const NEXT_ACTION = Object.freeze({
  'no-evidence': '主工程补字段契约（路由/字段/类型/权限/时效）后，再登录逐卡真实回包',
  'note-only': '主工程把 note 字段名升级为字段契约（类型/权限/时效），再登录逐卡真实回包',
  'contract-partial-routes': '主工程补无字段路由的契约，已有契约部分可先登录真实回包核对',
  'contract-full-routes': '正式入口登录后逐卡真实回包核对（字段/时效/权限真值）',
  'local-no-route': '本机偏好不发后台请求；如需云端同步/跨端一致另行立项确认',
  'unknown-card': '核对卡号，不计入 40 卡汇总',
});

const normId = id => (typeof id === 'string' ? id.trim().toUpperCase() : id);

function verdictOf(audit) {
  if (audit.status === 'unknown-card') return 'unknown-card';
  if (!audit.routeCount) return 'local-no-route';
  if (audit.evidenceLevel === 'none') return 'no-evidence';
  if (audit.evidenceLevel === 'note') return 'note-only';
  return audit.routesWithoutFields.length
    ? 'contract-partial-routes' : 'contract-full-routes';
}

function gapsOf(audit, verdict) {
  const gaps = [];
  if (verdict === 'unknown-card')
    return [{ kind: 'unknown-card', owner: 'none', detail: '卡片不存在' }];
  if (verdict === 'local-no-route')
    return [{ kind: 'local-sync-unverified', owner: 'owner-confirm',
      detail: '本机偏好无后台路由，不声称云端同步/跨端一致' }];
  if (verdict === 'no-evidence')
    gaps.push({ kind: 'no-contract', owner: 'main-engine-contract',
      detail: `${audit.routeCount} 条路由无任何字段证据` });
  if (verdict === 'note-only')
    gaps.push({ kind: 'note-only-contract-missing',
      owner: 'main-engine-contract',
      detail: `${audit.noteFieldCount} 个 note 字段名无契约（类型/权限/时效未定）` });
  if (audit.routesWithoutFields.length && verdict !== 'no-evidence'
      && verdict !== 'note-only')
    gaps.push({ kind: 'routes-without-fields',
      owner: 'main-engine-contract',
      detail: `${audit.routesWithoutFields.length} 条路由无契约字段: `
        + audit.routesWithoutFields.join(',') });
  if (audit.semanticUnknown)
    gaps.push({ kind: 'semantic-unknown', owner: 'frontend-semantics',
      detail: `${audit.semanticUnknown} 个字段含义未收录，按原值展示不作判定` });
  gaps.push({ kind: 'response-unverified', owner: 'login-real-response',
    detail: '真实回包逐卡未验（须正式入口登录）' });
  return gaps;
}

export function judgeCardGap(cardId) {
  const audit = auditCard(normId(cardId));
  const verdict = verdictOf(audit);
  const gaps = gapsOf(audit, verdict);
  return {
    cardId: audit.cardId, name: audit.name ?? null,
    priority: audit.priority ?? null,
    verdict, verdictLabel: GAP_VERDICTS[verdict],
    severity: SEVERITY[verdict],
    evidenceLevel: audit.evidenceLevel,
    routeCount: audit.routeCount ?? 0,
    contractFieldCount: audit.contractFieldCount ?? 0,
    noteFieldCount: audit.noteFieldCount ?? 0,
    routesWithoutFields: [...(audit.routesWithoutFields ?? [])],
    semanticUnknown: audit.semanticUnknown ?? 0,
    gaps,
    primaryOwner: gaps[0].owner,
    nextAction: NEXT_ACTION[verdict],
    responseVerified: false,
    acceptance: 'not-accepted',
  };
}

const countBy = (rows, key) => rows.reduce((acc, r) => {
  acc[r[key]] = (acc[r[key]] ?? 0) + 1; return acc;
}, {});

export function judgeAllCardGaps() {
  const audit = auditAllCards();
  const perCard = audit.perCard.map(c => judgeCardGap(c.cardId));
  const byVerdict = countBy(perCard, 'verdict');
  const ownerQueue = {};
  for (const c of perCard)
    (ownerQueue[c.primaryOwner] ??= []).push(c.cardId);
  const gapKindCounts = {};
  for (const c of perCard) for (const g of c.gaps)
    gapKindCounts[g.kind] = (gapKindCounts[g.kind] ?? 0) + 1;
  const verdictSum = Object.values(byVerdict).reduce((a, b) => a + b, 0);
  return {
    cards: perCard.length,
    byVerdict,
    bySeverity: countBy(perCard, 'severity'),
    byPriority: countBy(perCard, 'priority'),
    gapKindCounts,
    ownerQueue,
    totals: {
      uniqueRoutes: audit.uniqueRoutes,
      routesWithContractFields: audit.routesWithContractFields,
      routesWithoutContractFields: audit.routesWithoutContractFields,
      uniqueContractBindings: audit.uniqueContractBindings,
      noteFieldTotal: audit.noteFieldTotal,
      semanticUnknownFields: audit.semanticUnknownFields.length,
      contractCards: audit.contractCards,
      noteCards: audit.noteCards,
      noEvidenceCards: [...audit.noEvidenceCards],
    },
    // 对账：verdict 单选合计须等于卡数，证据三档合计同理；
    // 任一不等说明上游口径漂移，汇报不得引用本汇总。
    reconciliation: {
      verdictSum, equalsCards: verdictSum === perCard.length,
      evidenceSum: audit.contractCards + audit.noteCards
        + audit.noEvidenceCards.length,
    },
    responseVerifiedCards: 0,
    formallyAcceptedNew: 0,
    perCard,
    note: '逐卡判定只分缺口与责任，不等于验收；真实回包 0/40，'
      + '正式签收新增 0',
  };
}

// 派单队列：先阻断、再主要、再等回包、本地最后；同级 P0 先行、
// 无字段路由多者先行、卡号兜底，保证顺序确定可复跑。
const SEVERITY_RANK = { blocking: 0, major: 1, 'awaiting-response': 2,
  local: 3, unknown: 4 };
const PRIORITY_RANK = { P0: 0, P1: 1, P2: 2 };

export function gapDispatchQueue() {
  return judgeAllCardGaps().perCard
    .map(c => ({ cardId: c.cardId, priority: c.priority,
      verdict: c.verdict, severity: c.severity,
      primaryOwner: c.primaryOwner, nextAction: c.nextAction,
      routesWithoutFields: c.routesWithoutFields.length,
      responseVerified: false }))
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
      || (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9)
      || b.routesWithoutFields - a.routesWithoutFields
      || a.cardId.localeCompare(b.cardId));
}

export function cardGapSummary() {
  const all = judgeAllCardGaps();
  const v = all.byVerdict;
  return {
    cards: all.cards,
    contractFullRoutes: v['contract-full-routes'] ?? 0,
    contractPartialRoutes: v['contract-partial-routes'] ?? 0,
    noteOnly: v['note-only'] ?? 0,
    noEvidence: v['no-evidence'] ?? 0,
    localNoRoute: v['local-no-route'] ?? 0,
    routesWithoutContractFields: all.totals.routesWithoutContractFields,
    responseVerifiedCards: 0,
    formallyAcceptedNew: 0,
  };
}

import { payloadRejection } from './muse-wiring-state.mjs';
// 判定真源自检：拒绝信封不报正常（架构门禁）
export const envelopeRejection = (payload) => payloadRejection(payload);

// ---- 中央集成路6：40卡 gap 孤儿收口单一出口 ----
// 此前 judgeAllCardGaps/gapDispatchQueue/evidenceDisplayAll/
// verifyAllCardsWithTier 均无非测试消费者，候选页手写循环复刻
// 汇总且看不到 gap verdict/owner/nextAction。本出口把 gap 判定 +
// evidence 展示 + tier 分级逐卡合并为一份可直接渲染/派单的模型，
// 供中央接 candidate 总览或 hub（本路不改共享 candidate/hub，
// 接线前仍如实登记为待中央消费，不冒充入口已接通）。
// payloadByCard: {C01:{route:payload}} 逐卡载荷（非同载荷喂全卡，
// 防 extra/skipped 噪声）；ctx 透传 role/now/tradeDay 给证据层。
export function cardGapEvidenceSummary(payloadByCard = {}, ctx = {}) {
  const gaps = judgeAllCardGaps();
  const display = evidenceDisplayAll(
    payloadByCard && typeof payloadByCard === 'object'
      && !Array.isArray(payloadByCard) ? payloadByCard : {}, ctx);
  const dispById = new Map(display.perCard.map(c => [c.cardId, c]));
  const perCard = gaps.perCard.map(g => {
    const d = dispById.get(g.cardId);
    return { cardId: g.cardId, name: g.name, priority: g.priority,
      gapVerdict: g.verdict, gapVerdictLabel: g.verdictLabel,
      severity: g.severity, primaryOwner: g.primaryOwner,
      nextAction: g.nextAction, evidenceLevel: g.evidenceLevel,
      tier: d?.tier ?? 'unknown',
      evidenceVerdict: d?.verdict ?? 'unknown-card',
      missingFieldCount: d?.missingFields.length ?? 0,
      invalidFieldCount: d?.invalidFields.length ?? 0,
      rejectedFieldCount: d?.rejectedFields.length ?? 0,
      noteAbsentCount: d?.noteFieldsAbsent.length ?? 0,
      routesWithoutFields: g.routesWithoutFields,
      semanticUnknown: g.semanticUnknown,
      sensitiveFieldCount: d?.sensitiveFieldCount ?? 0,
      skippedRouteCount: d?.skippedRoutes.length ?? 0,
      extraRouteCount: d?.extraRoutes.length ?? 0,
      payloadNotCountedCount: d?.payloadNotCountedRoutes.length ?? 0,
      fieldSummary: d?.fieldSummary ?? null,
      displayText: d ? formatEvidenceDisplay(d, { limit: 4 }) : '',
      responseVerified: false };
  });
  const byTier = countBy(perCard, 'tier');
  const reconciliationOk = gaps.reconciliation.equalsCards
    && perCard.length === 40 && display.cards === 40
    && perCard.every(c => dispById.has(c.cardId));
  return {
    cards: perCard.length, perCard,
    byGapVerdict: gaps.byVerdict, bySeverity: gaps.bySeverity,
    byTier, byEvidenceVerdict: display.byVerdict,
    ownerQueue: gaps.ownerQueue,
    dispatchQueue: gapDispatchQueue(),
    totals: { ...gaps.totals,
      perCardContractFieldSum: display.perCardContractFieldSum,
      uniqueReadBindings: display.uniqueReadBindings,
      sharedDuplicateCount: display.sharedDuplicateCount,
      archivedRetiredReadInstances: display.archivedRetiredReadInstances,
      missingFieldInstances: display.missingFieldInstances,
      retiredInstances: display.retiredInstances,
      retiredUniqueFields: display.retiredUniqueFields,
      invalidFieldInstances: display.invalidFieldInstances,
      rejectedFieldInstances: display.rejectedFieldInstances,
      noteFieldsAbsentTotal: display.noteFieldsAbsentTotal,
      skippedRouteInstances: display.skippedRouteInstances,
      extraRouteInstances: display.extraRouteInstances,
      payloadNotCountedInstances: display.payloadNotCountedInstances,
      semanticUnknownInstances: display.semanticUnknownInstances,
      semanticUnknownUniqueFields: display.semanticUnknownUniqueFields,
      cardsWithSemanticUnknown: display.cardsWithSemanticUnknown },
    reconciliation: { ...gaps.reconciliation, displayCards: display.cards,
      mergedCards: perCard.length, ok: reconciliationOk },
    responseVerifiedCards: 0, formallyAcceptedNew: 0,
    wiredToEntry: false,
    note: 'gap+evidence+tier 合并模型供中央接 candidate/hub；'
      + '接线前不冒充入口已展示，真实回包 0/40、签收新增 0',
  };
}

// 总览表头一行文本：verdict/owner/tier 分布 + 漏计四项，页面可直用。
export function formatCardGapSummary(summary) {
  if (!summary || summary.cards !== 40)
    return '40卡 gap 汇总不可用（对账未过，不展示假汇总）';
  const dist = obj => Object.entries(obj ?? {})
    .map(([k, v]) => `${k} ${Array.isArray(v) ? v.length : v}`).join('、');
  const t = summary.totals;
  return `40卡 gap：${dist(summary.byGapVerdict)}；`
    + `归属 ${dist(summary.ownerQueue)}；tier ${dist(summary.byTier)}；`
    + '现行只读字段共 ' + t.perCardContractFieldSum + ' 个逐卡实例，'
    + '含 ' + t.uniqueReadBindings + ' 个唯一绑定，共享重复 ' + t.sharedDuplicateCount + ' 次。'
    + '历史只读字段另有 ' + t.archivedRetiredReadInstances + ' 个实例已撤销。'
    + '缺契约字段实例 ' + t.missingFieldInstances + '、note未见 ' + t.noteFieldsAbsentTotal + '、'
    + `skipped ${t.skippedRouteInstances}、extra ${t.extraRouteInstances}、`
    + `贴载荷不计 ${t.payloadNotCountedInstances}、`
    + `语义未知实例 ${t.semanticUnknownInstances}`
    + `（唯一字段 ${t.semanticUnknownUniqueFields}）；`
    + 'responseVerified=0/40（离线判定，不计真实签收）';
}
