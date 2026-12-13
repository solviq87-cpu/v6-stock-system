'use strict';
/**
 * DTL 47.b/c 市场/板块相似场景实体 query 适配层（可审查实现，待 QS/DAT 裁定）。
 *
 * 现状：原相似入口只有 stock 实体（role!=='stock' 被守卫跳过），index/sector
 * 可导入上下文但未成为相似查询对象；把指数/板块代号改名成 stock 绕过守卫
 * 被明确禁止。本适配层提供类型化实体 query 合同与校验：
 * - entityType 只接受 'market' | 'sector'，stock 代号冒充直接拒绝；
 *   六位代码形态实体须显式声明 entityIdDeclaredAs 为对应 index 身份，
 *   自报 entityIdDeclaredAsStock:false 不构成声明、不放行；
 * - 特征集必须显式声明且每项带首知时间要求，成熟标签 horizon 显式；
 * - 成员序列必须带 membersKnownAt/membersEffectiveAt 与分类版本，
 *   缺失即 unknown，不用今日成员回填历史；
 * - 输出 normalized query 供原 matcher 消费，本身不产相似结论。
 * QS 特征/标签语义与 DAT 合法成员序列仍待裁定/供数，状态显式标注。
 */
const ENTITY_TYPES = ['market', 'sector'];
const day = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x;
const text = (x, max = 128) => typeof x === 'string' && x.trim().length > 0 && x.length <= max && !/[\x00-\x1f\x7f]/.test(x);

function validateSimilarEntityQuery(query = {}) {
  const errors = [];
  if (!ENTITY_TYPES.includes(query.entityType)) errors.push('entityType-must-be-market-or-sector');
  if (!text(query.entityId)) errors.push('entityId-required');
  // A six-digit code is stock-shaped: some market/sector indices legitimately
  // carry one, but the caller must positively declare that identity
  // (entityIdDeclaredAs: 'market-index' | 'sector-index', matching
  // entityType). Merely self-reporting entityIdDeclaredAsStock:false is not
  // a declaration and no longer admits a stock code as a sector/market.
  const codeShaped = typeof query.entityId === 'string' && /^\d{6}$/.test(query.entityId.trim());
  const declaredAs = typeof query.entityIdDeclaredAs === 'string' ? query.entityIdDeclaredAs.trim() : null;
  if (query.entityIdDeclaredAsStock === true || declaredAs === 'stock')
    errors.push('stock-code-cannot-substitute-entity');
  else if (codeShaped && declaredAs !== `${query.entityType}-index`)
    errors.push('code-shaped-entity-must-declare-index-identity');
  else if (declaredAs !== null && declaredAs !== `${query.entityType}-index`)
    errors.push('entity-declaration-mismatch');
  if (!day(query.asOf)) errors.push('asOf-must-be-valid-day');
  if (!Array.isArray(query.features) || !query.features.length || query.features.length > 32 ||
      query.features.some(f => !text(f?.name) || f.knownAtRequired !== true))
    errors.push('features-must-declare-name-and-knownAtRequired');
  if (!Array.isArray(query.labelHorizons) || !query.labelHorizons.length ||
      query.labelHorizons.some(h => !Number.isSafeInteger(h) || h < 1 || h > 60))
    errors.push('labelHorizons-must-be-positive-integers');
  if (query.entityType === 'sector') {
    if (!text(query.classificationVersion)) errors.push('sector-classificationVersion-required');
    if (!day(query.membersKnownAt) || !day(query.membersEffectiveAt)) errors.push('sector-member-timing-required');
    else if (day(query.asOf) && (query.membersKnownAt > query.asOf || query.membersEffectiveAt > query.asOf))
      errors.push('sector-members-not-known-at-asOf');
  }
  if (errors.length) return { status: 'rejected', errors, canTrade: false };
  return {
    status: 'accepted-pending-qs-dat',
    normalized: {
      entityType: query.entityType,
      entityId: query.entityId.trim(),
      entityIdDeclaredAs: declaredAs,
      asOf: query.asOf,
      features: query.features.map(f => ({ name: f.name.trim(), knownAtRequired: true })),
      labelHorizons: [...new Set(query.labelHorizons)].sort((a, b) => a - b),
      classificationVersion: query.classificationVersion || null,
      membersKnownAt: query.membersKnownAt || null,
      membersEffectiveAt: query.membersEffectiveAt || null,
    },
    pending: ['QS特征/成熟标签语义裁定', 'DAT合法成员/首知序列供数', 'C在原相似入口接实体query'],
    canTrade: false, autoPromotion: false,
  };
}

module.exports = { validateSimilarEntityQuery, ENTITY_TYPES };
