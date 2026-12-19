// 并行线D：40卡逐卡证据离线审计（2026-12-19 周六）
// 统一三处口径：注册表268契约字段(23卡) + note证据29字段(11卡) + 无证据6卡。
// 字段绑定只证明映射存在，不证明真实回包验收；responseVerified 恒 false，
// 须正式入口登录后逐卡真实回包核对才可升级。API sol 骨架、Muse 审查实测。
import { registry, FIELD_BINDINGS } from './muse-wiring-registry.mjs';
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

export function auditCard(cardId) {
  const card = registry.cards.find(c => c.id === cardId);
  if (!card) return { cardId, status: 'unknown-card', evidenceLevel: 'none', gaps: ['卡片不存在'] };
  const routes = [...new Set((card.routes || []).map(routePath).filter(Boolean))];
  const contract = registry.fieldsForCard(cardId);
  const noteFields = noteFieldsFor(cardId);
  const semantics = contract.map(semanticOf);
  const routesWithFields = routes.filter(r => contract.some(b => b.path === r));
  const routesWithoutFields = routes.filter(r => !routesWithFields.includes(r));
  const evidenceLevel = contract.length ? 'contract' : noteFields.length ? 'note' : 'none';
  const gaps = [];
  if (evidenceLevel === 'none') gaps.push('无字段证据，待主工程补契约');
  if (evidenceLevel === 'note') gaps.push('仅 note 字段名证据，无字段契约（类型/权限/时效未定）');
  if (routesWithoutFields.length) gaps.push(`${routesWithoutFields.length} 条路由无契约字段: ${routesWithoutFields.join(',')}`);
  const unknownMeaning = semantics.filter(s => s.meaningSource !== 'dictionary').length;
  if (unknownMeaning) gaps.push(`${unknownMeaning} 个字段含义未收录，按原值展示不作判定`);
  gaps.push('真实回包逐卡未验（须正式入口登录）');
  return {
    cardId, name: card.name, priority: card.priority,
    routes, routeCount: routes.length,
    contractFieldCount: contract.length,
    noteFieldCount: noteFields.length, noteFields: [...noteFields],
    semanticKnown: semantics.filter(s => s.meaningSource === 'dictionary').length,
    semanticUnknown: unknownMeaning,
    sensitiveFieldCount: semantics.filter(s => s.sensitive).length,
    routesWithFields, routesWithoutFields,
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
  const allRoutes = [...new Set(cards.flatMap(c => c.routes))];
  const fieldRoutes = new Set(FIELD_BINDINGS.map(b => b.path));
  const semantics = FIELD_BINDINGS.map(semanticOf);
  return {
    cards: cards.length,
    contractCards: cards.filter(c => c.evidenceLevel === 'contract').length,
    noteCards: cards.filter(c => c.evidenceLevel === 'note').length,
    noEvidenceCards: cards.filter(c => c.evidenceLevel === 'none').map(c => c.cardId),
    // 唯一绑定与逐卡合计分开：共享路由字段在多卡重复出现，合计必然大于唯一数
    uniqueContractBindings: uniqueBindings.size,
    perCardContractFieldSum: cards.reduce((n, c) => n + c.contractFieldCount, 0),
    sharedDuplicateCount: cards.reduce((n, c) => n + c.contractFieldCount, 0) - uniqueBindings.size,
    evidenceMutuallyExclusive: true, // contract>note>none 单选,22+12+6=40
    semanticKnownIsLabelRateOnly: true, // 标注率≠已验证,responseVerified 恒 false
    noteFieldTotal: cards.reduce((n, c) => n + c.noteFieldCount, 0),
    semanticKnown: semantics.filter(s => s.meaningSource === 'dictionary').length,
    semanticUnknownFields: FIELD_BINDINGS
      .filter((b, i) => semantics[i].meaningSource !== 'dictionary')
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
export function auditOfflineSample(cardId, payload) {
  const base = auditCard(cardId);
  if (base.status === 'unknown-card') return base;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    return { ...base, sampleState: 'missing', sampleNote: '无离线样本' };
  if (payloadRejection(payload))
    return { ...base, sampleState: 'rejected', sampleNote: '样本为拒绝信封，不计证据' };
  return { ...base, sampleState: 'sample-present',
    sampleNote: '离线样本存在仍不等于真实回包验收，responseVerified 保持 false' };
}

export { NO_EVIDENCE_CARDS };
