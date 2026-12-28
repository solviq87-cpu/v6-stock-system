// 40卡缺字段证据展示接线（2026-12-19，离线归档核验）
// 缺口：候选页逐卡校验此前只报 missing 计数与分级摘要，不列缺哪些
// 契约字段、note 字段缺哪些、哪些路由无契约字段，核验者无法逐项
// 对照补契约/补回包；verifyAllCardsWithTier 也未接任何展示。
// 本模块把 verifyCardWithTier 的 fieldStates/note 存在性与
// auditCard 的路由证据缺口组装成展示模型：只输出路由名、字段名与
// 状态，绝不回显载荷值（敏感字段只记名）；拒绝载荷经判定真源
// payloadRejection 复核，拒绝字段单列、不计证据；离线核验封顶
// partial，responseVerified 恒 false，不计真实签收。
import { auditCard, auditAllCards } from './muse-card-evidence.mjs';
import { verifyCardWithTier } from './muse-card-tier-verify.mjs';
import { payloadRejection } from './muse-wiring-state.mjs'; // 判定真源

const byState = (fields, states) =>
  fields.filter(f => states.includes(f.state))
    .map(f => ({ route: f.route, field: f.field, state: f.state }));

export function evidenceDisplay(cardId, payloadByRoute = {}, ctx = {}) {
  // 中央集成路6：卡号归一与 judge/classify/verify 同口径（trim/大写），
  // 此前 'c01'/' C01 ' 在 display 层误报 unknown-card。
  cardId = typeof cardId === 'string' ? cardId.trim().toUpperCase() : cardId;
  const audit = auditCard(cardId);
  if (audit.status === 'unknown-card') {
    return { cardId, name: null, tier: 'unknown', evidenceLevel: 'none',
      verdict: 'unknown-card', level: 'partial', responseVerified: false,
      routeCount: 0, contractFieldCount: 0, noteFieldCount: 0,
      missingFields: [], invalidFields: [], rejectedFields: [], undeterminedFields: [], emptyFields: [],
      noteFieldsPresent: [], noteFieldsAbsent: [],
      routesWithoutFields: [], skippedRoutes: [],
      payloadNotCountedRoutes: [], extraRoutes: [],
      semanticUnknown: 0, sensitiveFieldCount: 0,
      fieldSummary: null, gaps: ['卡片不存在'] };
  }
  const payloads = payloadByRoute && typeof payloadByRoute === 'object'
    && !Array.isArray(payloadByRoute) ? payloadByRoute : {};
  const v = verifyCardWithTier(cardId, payloads, ctx);
  const fields = Array.isArray(v.fieldStates) ? v.fieldStates : [];
  // 判定真源复核：被拒绝路由的字段即使状态标 ok 也不计证据，
  // 统一归入 rejectedFields 展示（防上游口径漂移冒充已见字段）。
  const rejectedRoutes = new Set((v.routeOutcomes || [])
    .filter(o => o.outcome === 'payload-rejected'
      || payloadRejection(payloads[o.path]))
    .map(o => o.path));
  const counted = fields.filter(f => !rejectedRoutes.has(f.route));
  return {
    cardId, name: audit.name, tier: v.tier,
    evidenceLevel: audit.evidenceLevel, verdict: v.verdict,
    level: 'partial', responseVerified: false,
    routeCount: audit.routeCount,
    contractFieldCount: audit.contractFieldCount,
    noteFieldCount: audit.noteFieldCount,
    fieldSummary: v.fieldSummary ?? null,
    retiredFields: byState(fields, ['retired']),
    missingFields: byState(counted, ['missing']),
    emptyFields: byState(counted, ['ok-empty']),
    undeterminedFields: byState(counted, ['undetermined']),
    invalidFields: byState(counted,
      ['invalid', 'stale', 'future', 'conflict']),
    rejectedFields: [
      ...byState(fields.filter(f => rejectedRoutes.has(f.route)),
        ['ok', 'ok-null', 'missing', 'invalid', 'rejected', 'stale', 'future']),
      ...byState(counted, ['rejected']),
    ].map(f => ({ ...f, state: 'rejected' })),
    noteFieldsPresent: v.noteFieldsPresent || [],
    noteFieldsAbsent: v.noteFieldsAbsent || [],
    routesWithoutFields: audit.routesWithoutFields,
    skippedRoutes: (v.routeOutcomes || [])
      .filter(o => o.outcome.startsWith('skipped'))
      .map(o => ({ path: o.path, outcome: o.outcome })),
    payloadNotCountedRoutes: v.payloadNotCountedRoutes || [],
    extraRoutes: v.extraRoutes || [],
    retired: audit.retired,
    archivedRetiredReadInstances: audit.archivedRetiredReadInstances,
    semanticUnknown: audit.semanticUnknown,
    sensitiveFieldCount: audit.sensitiveFieldCount ?? 0,
    // 本地卡（C36）gaps 纠正：audit 原文「待主工程补契约」对无路由
    // 本地卡不适用，与 gap 层 owner-confirm 口径对齐，模型消费者
    // 不再读到错误归属。
    gaps: audit.routeCount === 0
      ? ['本地卡无后台路由，不归主工程补契约',
        '不声称云端同步/跨端一致（本机确认）']
      : audit.gaps,
  };
}

const listText = (items, limit, render) => {
  // batch88: limit 负/NaN/小数此前截断口径错乱(报等N项却不列名)。
  const lim = Number.isSafeInteger(limit) && limit >= 0 ? limit : 12;
  const shown = items.slice(0, lim).map(render).join('、');
  const rest = items.length - Math.min(items.length, lim);
  return rest > 0 ? `${shown}…等${items.length}项` : shown;
};
const asList = v => Array.isArray(v) ? v : [];

// 页面一行/多段展示文本：缺字段逐项列名（超限截断并报总数），
// note 缺失、无契约路由、skipped 不计、无证据卡均显式可见。
export function formatEvidenceDisplay(d, { limit = 12 } = {}) {
  if (!d || typeof d !== 'object' || Array.isArray(d) ||
      d.verdict === 'unknown-card') return '未知卡，无证据可展示';
  // batch88: 手造展示对象字段非数组此前直接抛错;归一为空列,
  // 不把畸形字段当证据列名。
  d = {...d, payloadNotCountedRoutes: asList(d.payloadNotCountedRoutes), missingFields: asList(d.missingFields),
    emptyFields: asList(d.emptyFields),
    undeterminedFields: asList(d.undeterminedFields),
    invalidFields: asList(d.invalidFields),
    rejectedFields: asList(d.rejectedFields),
    noteFieldsAbsent: asList(d.noteFieldsAbsent),
    routesWithoutFields: asList(d.routesWithoutFields),
    skippedRoutes: asList(d.skippedRoutes),
    extraRoutes: asList(d.extraRoutes)};
  const parts = [];
  if (d.tier === 'local') {
    parts.push('本地卡无后台路由，无字段证据需求（不声称云端同步）');
  } else if (d.evidenceLevel === 'none') {
    parts.push(`无字段证据：${d.routeCount}条路由均无契约字段` +
      `（${listText(d.routesWithoutFields, limit, r => r)}），待主工程补契约`);
  } else {
    if (d.missingFields.length) parts.push(
      `缺契约字段${d.missingFields.length}项：` +
      listText(d.missingFields, limit, f => `${f.route} ${f.field}`));
    if (d.invalidFields.length) parts.push(
      `字段异常${d.invalidFields.length}项：` +
      listText(d.invalidFields, limit,
        f => `${f.route} ${f.field}(${f.state})`));
    if (d.rejectedFields.length) parts.push(
      `拒绝载荷字段${d.rejectedFields.length}项不计证据：` +
      listText(d.rejectedFields, limit, f => `${f.route} ${f.field}`));
    if (d.emptyFields.length) parts.push(
      `返回空数组${d.emptyFields.length}项（不推断全市场零命中） ` +
      listText(d.emptyFields, limit, f => `${f.route} ${f.field}`));
    if (d.undeterminedFields.length) parts.push(
      `候选字段未判定${d.undeterminedFields.length}项（核对交易日、股票身份、计数和扫描范围） ` +
      listText(d.undeterminedFields, limit, f => `${f.route} ${f.field}`));
    const fs = d.fieldSummary;
    const validSummary = fs && Number.isSafeInteger(fs.total) && fs.total >= 0 &&
      Number.isSafeInteger(fs.ok) && fs.ok >= 0 && fs.ok <= fs.total &&
      fs.total === d.contractFieldCount;
    if (validSummary && !d.skippedRoutes.length && !d.missingFields.length && !d.invalidFields.length && !d.undeterminedFields.length
        && !d.rejectedFields.length && d.contractFieldCount && d.fieldSummary?.ok === d.contractFieldCount)
      parts.push(`契约字段${d.contractFieldCount}项离线全见` +
        '（仍非真实回包验收）');
    // 中央集成路6 G6：ok/total 对照（此前部分见时只有缺失计数）。
    if (fs && !validSummary) parts.push('汇总口径异常，未判定');
    if (validSummary && fs.total > 0)
      parts.push(`契约字段已见 ${fs.ok ?? 0}/${fs.total}（离线口径）`);
    if (d.noteFieldsAbsent.length) parts.push(
      `note证据字段未见${d.noteFieldsAbsent.length}项：` +
      listText(d.noteFieldsAbsent, limit, f => f) +
      '（仅字段名证据，无类型/权限契约）');
    if (d.routesWithoutFields.length && d.evidenceLevel !== 'none')
      parts.push(`无契约字段路由${d.routesWithoutFields.length}条：` +
        listText(d.routesWithoutFields, limit, r => r));
  }
  // 中央集成路6 G6：语义未知/贴载荷不计/敏感字段此前模型有、文本不显。
  if (Number.isSafeInteger(d.archivedRetiredReadInstances) && d.archivedRetiredReadInstances > 0)
    parts.push('历史只读字段中有' + d.archivedRetiredReadInstances + '项已撤销，不执行，不计通过');
  if (Number.isSafeInteger(d.retired) && d.retired > 0) parts.push(
    `原共享字段已取消${d.retired}项，不执行，不计通过`);
  if (Number.isSafeInteger(d.semanticUnknown) && d.semanticUnknown > 0) parts.push(
    `字段含义未收录${d.semanticUnknown}项（按原值展示不作判定，待前端语义字典）`);
  if (d.payloadNotCountedRoutes?.length) parts.push(
    `skipped路由贴载荷不计完成${d.payloadNotCountedRoutes.length}条：` +
    listText(d.payloadNotCountedRoutes, limit, r => r));
  if (Number.isSafeInteger(d.sensitiveFieldCount) && d.sensitiveFieldCount > 0) parts.push(
    `含敏感字段${d.sensitiveFieldCount}项（只记名不记值）`);
  if (d.skippedRoutes.length) parts.push(
    `skipped路由${d.skippedRoutes.length}条不计完成：` +
    listText(d.skippedRoutes, limit, s => `${s.path}(${s.outcome})`));
  if (d.extraRoutes.length) parts.push(
    `卡外路由载荷忽略${d.extraRoutes.length}条：` +
    listText(d.extraRoutes, limit, r => r));
  parts.push('responseVerified=false（离线证据展示，不计真实签收）');
  return parts.join('；');
}

// 40卡批量离线归档核验：逐卡展示模型 + 汇总，计数分开不混称。
export function evidenceDisplayAll(payloadByCard = {}, ctx = {}) {
  const all = auditAllCards();
  const perCard = all.perCard.map(c =>
    evidenceDisplay(c.cardId, payloadByCard?.[c.cardId] || {}, ctx));
  const byVerdict = {};
  for (const c of perCard) byVerdict[c.verdict] = (byVerdict[c.verdict] || 0) + 1;
  const sum = key => perCard.reduce((n, c) => n + c[key].length, 0);
  return {
    cards: all.cards,
    contractCards: all.contractCards, noteCards: all.noteCards,
    noEvidenceCards: all.noEvidenceCards,
    uniqueContractBindings: all.uniqueContractBindings,
    perCardContractFieldSum: all.perCardContractFieldSum,
    uniqueReadBindings: all.uniqueReadBindings,
    sharedDuplicateCount: all.sharedDuplicateCount,
    archivedRetiredReadInstances: all.archivedRetiredReadInstances,
    uniqueRoutes: all.uniqueRoutes,
    routesWithContractFields: all.routesWithContractFields,
    routesWithoutContractFields: all.routesWithoutContractFields,
    byVerdict,
    cardsWithMissingFields: perCard
      .filter(c => c.missingFields.length).map(c => c.cardId),
    missingFieldInstances: sum('missingFields'),
    emptyFieldInstances: sum('emptyFields'),
    undeterminedFieldInstances: sum('undeterminedFields'),
    invalidFieldInstances: sum('invalidFields'),
    rejectedFieldInstances: sum('rejectedFields'),
    noteFieldsAbsentTotal: sum('noteFieldsAbsent'),
    noteFieldsPresentTotal: sum('noteFieldsPresent'),
    // 中央集成路6 G4：批量汇总补计此前漏计四项，中央接总览时
    // 直接引用本真源，不再手写循环复刻（口径漂移根源）。
    skippedRouteInstances: sum('skippedRoutes'),
    extraRouteInstances: sum('extraRoutes'),
    payloadNotCountedInstances: sum('payloadNotCountedRoutes'),
    semanticUnknownInstances: perCard
      .reduce((n, c) => n + (c.semanticUnknown ?? 0), 0),
    sensitiveFieldInstances: perCard
      .reduce((n, c) => n + (c.sensitiveFieldCount ?? 0), 0),
    retiredUniqueFields: all.retiredFields.length,
    retiredInstances: perCard.reduce((n, c) => n + (c.retired ?? 0), 0),
    semanticUnknownUniqueFields: all.semanticUnknownFields.length,
    cardsWithSemanticUnknown: perCard
      .filter(c => c.semanticUnknown).map(c => c.cardId),
    responseVerifiedCards: 0,
    perCard,
    note: '40卡逐卡离线证据展示归档：缺字段逐项列名，绑定/样本≠真实回包验收',
  };
}
