// 并行线D：40卡逐卡证据离线审计（2026-12-19 周六）
// 统一口径（实跑）：268唯一契约绑定(22卡) + note字段31(12卡) + 无证据6卡
// （C20/C21/C26/C34/C35 有路由无证据 + C36 本地无路由，gap 层拆 5+1）。
// 字段绑定只证明映射存在，不证明真实回包验收；responseVerified 恒 false，
// 须正式入口登录后逐卡真实回包核对才可升级。API sol 骨架、Muse 审查实测。
import { registry, FIELD_BINDINGS } from './muse-wiring-registry.mjs';
import { retiredOwnerField, retiredOwnerRoute } from './muse-wiring-permissions.mjs';
import { EVIDENCED_BINDINGS, NO_EVIDENCE_CARDS } from './muse-closure-batch4.mjs';
import { fieldSemantic } from './muse-wiring-field-semantics.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

// batch4 漏绑 C14：其 note 明示「验证码只认对应 ticket 和 otpToken」，
// 属字段名证据（敏感字段只记名不记值）；补绑后无证据卡回到 6 张。
const NOTE_SUPPLEMENT = Object.freeze({ C14: Object.freeze(['ticket', 'otpToken']) });
const noteFieldsFor = cardId => EVIDENCED_BINDINGS[cardId] || NOTE_SUPPLEMENT[cardId] || [];
const routePath = r => (typeof r === 'string' ? r : r?.path);
const bindingKey = b => `${b.method} ${b.path} ${b.field}`;
// fieldSemantic 的 spec 口径：route=路由、path=字段名；FIELD_BINDINGS 则
// path=路由、field=字段名。错位调用会把语义已知误报为 0，此处统一转换。
const semanticOf = b => fieldSemantic({ method: b.method, route: b.path, path: b.field });
// Count the original read bindings by name only. They must never re-enter
// registry.fieldsForCard, the query plan, or a current response verdict.
const retiredReads = FIELD_BINDINGS.filter(b =>
  b.method === 'GET' && retiredOwnerField(b.path, b.field));

export function auditCard(cardId) {
  // 10卡片证据：卡号归一与 display/judge/verify 同口径，
  // 此前 auditCard('c01') 直查误报 unknown-card。
  cardId = typeof cardId === 'string' ? cardId.trim().toUpperCase() : cardId;
  const card = registry.cards.find(c => c.id === cardId);
  if (!card) return { cardId, status: 'unknown-card', evidenceLevel: 'none', gaps: ['卡片不存在'] };
  const routes = [...new Set((card.routes || []).map(routePath).filter(Boolean))];
  const contract = registry.fieldsForCard(cardId);
  const noteFields = noteFieldsFor(cardId);
  const semantics = contract.map(semanticOf);
  const routesWithFields = routes.filter(r => contract.some(b => b.path === r));
  const retiredRoutes = routes.filter(retiredOwnerRoute);
  const routesWithoutFields = routes.filter(r => !retiredOwnerRoute(r) && !routesWithFields.includes(r));
  const evidenceLevel = contract.length ? 'contract' : noteFields.length ? 'note' : 'none';
  const gaps = [];
  // 本地卡（无路由，如 C36）不归主工程补契约（中央集成路6 与
  // gap/display 同口径，源头纠正防模型消费者误读归属）。
  if (evidenceLevel === 'none' && routes.length === 0)
    gaps.push('本地卡无后台路由，不归主工程补契约，不声称云端同步');
  else if (evidenceLevel === 'none') gaps.push('无字段证据，待主工程补契约');
  if (evidenceLevel === 'note') gaps.push('仅 note 字段名证据，无字段契约（类型/权限/时效未定）');
  if (routesWithoutFields.length) gaps.push(`${routesWithoutFields.length} 条路由无契约字段: ${routesWithoutFields.join(',')}`);
  const unknownMeaning = semantics.filter(s => s.meaningSource === 'inferred').length;
  if (unknownMeaning) gaps.push(`${unknownMeaning} 个字段含义未收录，按原值展示不作判定`);
  if (routes.length) gaps.push('真实回包逐卡未验（须正式入口登录）');
  return {
    cardId, name: card.name, priority: card.priority,
    routes, routeCount: routes.length,
    contractFieldCount: contract.length,
    noteFieldCount: noteFields.length, noteFields: [...noteFields],
    semanticKnown: semantics.filter(s => s.meaningSource === 'dictionary').length,
    retired: semantics.filter(s => s.meaningSource === 'retired').length,
    semanticUnknown: unknownMeaning,
    sensitiveFieldCount: semantics.filter(s => s.sensitive).length,
    routesWithFields, routesWithoutFields, retiredRoutes,
    archivedRetiredReadInstances: retiredReads.filter(b => routes.includes(b.path)).length,
    evidenceLevel,
    status: evidenceLevel === 'contract' ? 'binding-only'
      : evidenceLevel === 'note' ? 'note-only' : 'no-evidence',
    responseVerified: false,
    gaps,
  };
}

export function auditAllCards() {
  const cards = registry.cards.map(c => auditCard(c.id));
  const uniqueBindings = new Set(FIELD_BINDINGS.map(bindingKey));
  const reads = cards.flatMap(c => registry.fieldsForCard(c.cardId).map(bindingKey));
  const uniqueReadBindings = new Set(reads).size;
  const allRoutes = [...new Set(cards.flatMap(c => c.routes))];
  const fieldRoutes = new Set(FIELD_BINDINGS.map(b => b.path));
  const semantics = FIELD_BINDINGS.map(semanticOf);
  return {
    cards: cards.length,
    contractCards: cards.filter(c => c.evidenceLevel === 'contract').length,
    noteCards: cards.filter(c => c.evidenceLevel === 'note').length,
    noEvidenceCards: cards.filter(c => c.evidenceLevel === 'none').map(c => c.cardId),
    // 历史目录包含所有方法。共享次数仅在现行逐卡只读绑定之间去重。
    uniqueContractBindings: uniqueBindings.size,
    perCardContractFieldSum: reads.length,
    uniqueReadBindings,
    sharedDuplicateCount: reads.length - uniqueReadBindings,
    archivedRetiredReadInstances: cards.reduce((n,c) => n+c.archivedRetiredReadInstances,0),
    evidenceMutuallyExclusive: true, // contract>note>none 单选,22+12+6=40
    semanticKnownIsLabelRateOnly: true, // 标注率≠已验证,responseVerified 恒 false
    noteFieldTotal: cards.reduce((n, c) => n + c.noteFieldCount, 0),
    semanticKnown: semantics.filter(s => s.meaningSource === 'dictionary').length,
    retired: semantics.filter(s => s.meaningSource === 'retired').length,
    retiredFields: FIELD_BINDINGS
      .filter((b, i) => semantics[i].meaningSource === 'retired')
      .map(b => `${b.path} ${b.field}`),
    semanticUnknownFields: FIELD_BINDINGS
      .filter((b, i) => semantics[i].meaningSource === 'inferred')
      .map(b => `${b.path} ${b.field}`),
    sensitiveFieldCount: semantics.filter(s => s.sensitive).length,
    uniqueRoutes: allRoutes.length,
    routesWithContractFields: allRoutes.filter(r => fieldRoutes.has(r)).length,
    routesWithoutContractFields: allRoutes.filter(r => !fieldRoutes.has(r)).length,
    responseVerifiedCards: 0,
    perCard: cards,
    note: '离线证据审计：绑定≠真实回包验收；6卡无证据与73条无字段路由待主工程契约',
  };
}

// 离线样本核对入口：拒绝信封不进入证据计数，防止把失败回包当样本通过。
export function auditOfflineSample(cardId, payload, opts = {}) {
  // 10卡片证据：opts=null/畸形此前深处读 .code 抛错，降为空 opts。
  opts = opts && typeof opts === 'object' && !Array.isArray(opts) ? opts : {};
  const base = auditCard(cardId);
  if (base.status === 'unknown-card') return base;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    return { ...base, sampleState: 'missing', sampleNote: '无离线样本' };
  if (payloadRejection(payload))
    return { ...base, sampleState: 'rejected', sampleNote: '样本为拒绝信封，不计证据' };
  // batch77: 空对象/与卡片契约字段零交集的样本此前计
  // sample-present;带期望 code/date 时串股/旧样本不计。
  const meaningful = Object.values(payload).some(v =>
    v != null && v !== '' && !Object.is(v, false) &&
    !(typeof v === 'object' && !Object.keys(v).length));
  if (!meaningful)
    return { ...base, sampleState: 'missing', sampleNote: '样本为空对象，不计证据' };
  // batch86: 期望 code/date 已给而样本缺该字段此前跳过核对
  // 仍计 sample-present,串股/旧样本靠删字段绕过。
  if (opts.code != null &&
      (payload.code == null || String(payload.code) !== String(opts.code)))
    return { ...base, sampleState: 'rejected', sampleNote: '样本代码缺失或与期望不一致(串股)，不计证据' };
  const sampleDay = payload.date ?? payload.tradeDate ?? payload.snapshotDay;
  if (opts.date != null &&
      (sampleDay == null ||
       String(sampleDay).slice(0, 10) !== String(opts.date).slice(0, 10)))
    return { ...base, sampleState: 'rejected', sampleNote: '样本日期缺失或与期望不一致(旧样本)，不计证据' };
  const contract = registry.fieldsForCard(cardId);
  const knownFields = new Set([
    ...contract.map(b => b.field), ...noteFieldsFor(cardId)]);
  if (knownFields.size &&
      ![...knownFields].some(f => f.split('.')
        .reduce((a, k) => a?.[k], payload) != null))
    return { ...base, sampleState: 'unmatched',
      sampleNote: '样本与该卡契约/证据字段零交集，不计证据' };
  return { ...base, sampleState: 'sample-present',
    sampleNote: '离线样本存在仍不等于真实回包验收，responseVerified 保持 false' };
}

export { NO_EVIDENCE_CARDS };
