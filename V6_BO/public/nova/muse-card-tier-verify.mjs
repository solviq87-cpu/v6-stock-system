// 40卡逐卡核验 × card tiers 集成（2026-12-19）
// 把 FD 逐卡契约校验（closure-batch3 validateCardPayload）与分级
// （muse-card-wiring-tiers classifyCard）接成单一入口，供候选页逐卡
// 校验与 40 卡批量核验共用。此前 tiers 只有专项测试引用、未接任何
// 页面，逐卡校验也不显示层级/阻断，两边口径互不可见。
// 铁律：离线载荷核验封顶 partial，responseVerified 恒 false；
// 复杂卡（note/无证据）载荷再全也 blocked-no-contract；角色/写/
// 缺参 skipped 路由即使给了载荷也不计接线完成；note 字段只记名
// 不记值；卡外路由载荷列 extraRoutes 忽略（防串卡拼凑）。
import { classifyCard, classifyAllCards } from './muse-card-wiring-tiers.mjs';
import { auditCard } from './muse-card-evidence.mjs';
import { validateCardPayload } from './muse-closure-batch3.mjs';
import { planCardQuery } from './muse-wiring-cards.mjs';
import { wire08Rows } from './muse-p2a-complex52.mjs';
import { payloadRejection, simulatedMarker, observationSimulated } from './muse-wiring-state.mjs'; // 判定真源

export const TIER_LABELS = Object.freeze({
  simple: '简单', medium: '中等', complex: '复杂', local: '本地',
  unknown: '未知',
});

const meaningful = v => v != null && v !== '' && !Object.is(v, false)
  && !(typeof v === 'object' && !Object.keys(v).length);
const readPath = (obj, path) => path.split('.')
  .reduce((a, k) => (a && typeof a === 'object'
    ? a[k.replace(/\[\]$/, '')] : undefined), obj);

function skippedKind(reason = '') {
  if (reason.startsWith('权限拒绝（')) return 'skipped-role';
  if (reason.includes('缺少参数') || reason.includes('代码须'))
    return 'skipped-param';
  return 'skipped-write-or-unconfirmed';
}

export function verifyCardWithTier(cardId, payloadByRoute = {}, ctxInput = {}) {
  // batch96: ctx=null 读 role 抛错;extraRoutes 天文量键整表回显。
  const ctx = ctxInput && typeof ctxInput === 'object' &&
    !Array.isArray(ctxInput) ? ctxInput : {};
  if (typeof cardId === 'string') cardId = cardId.trim().toUpperCase(); // batch84
  const cls = classifyCard(cardId);
  if (cls.tier === 'unknown') {
    return { cardId, tier: 'unknown', verdict: 'unknown-card',
      level: 'partial', responseVerified: false,
      blockers: ['卡片不存在'], routeOutcomes: [],
      fieldSummary: null, noteFieldsPresent: [], noteFieldsAbsent: [],
      extraRoutes: [], payloadNotCountedRoutes: [] };
  }
  const audit = auditCard(cardId);
  const payloads = payloadByRoute && typeof payloadByRoute === 'object'
    && !Array.isArray(payloadByRoute) ? payloadByRoute : {};
  const extraAll = Object.keys(payloads)
    .filter(r => !audit.routes.includes(r)).sort();
  const extraRoutes = extraAll.slice(0, 64);

  if (cls.tier === 'local') {
    return { cardId, name: cls.name, tier: 'local',
      evidenceLevel: cls.evidenceLevel, verdict: 'local-only',
      level: 'partial', responseVerified: false,
      blockers: ['本机偏好无后台请求，不声称云端同步'],
      routeOutcomes: [], fieldSummary: null,
      noteFieldsPresent: [], noteFieldsAbsent: [],
      extraRoutes, extraRoutesTotal: extraAll.length,
      payloadNotCountedRoutes: Object.keys(payloads).sort() };
  }

  const role = typeof ctx.role === 'string' && ctx.role.length <= 32
    ? ctx.role : 'unknown';
  const plan = planCardQuery(cardId,
    { code: ctx.code ?? '600000', keyword: ctx.keyword ?? 'x' }, role);
  const skippedByPath = new Map(plan.skipped.map(s => [s.path, s]));
  const routeOutcomes = audit.routes.map(path => {
    const skipped = skippedByPath.get(path);
    const hasPayload = payloads[path] != null;
    const rejected = hasPayload && !skipped && (payloadRejection(payloads[path]) || observationSimulated(path, payloads[path]));
    return {
      path,
      outcome: skipped ? skippedKind(skipped.reason)
        : rejected ? 'payload-rejected'
        : hasPayload ? 'payload-present' : 'payload-missing',
      hasContractFields: audit.routesWithFields.includes(path),
      // skipped/被真源拒绝的路由载荷只登记、不计接线
      payloadCounted: !skipped && hasPayload && !rejected,
    };
  });
  const payloadNotCountedRoutes = routeOutcomes
    .filter(o => o.outcome.startsWith('skipped')
      && payloads[o.path] != null).map(o => o.path);

  const validated = validateCardPayload(cardId, payloads, ctx, skippedByPath);
  const fieldSummary = validated.summary;
  // Only deepen readable observations which already passed the shape check.
  const marketFields = new Map();
  for (const f of validated.fields) {
    if (f.state !== 'ok' || !routeOutcomes.some(r => r.path === f.route && r.payloadCounted)) continue;
    const id = f.route === '/api/state' && f.path === 'dashboard.indices[]' ? 'FD138'
      : f.route === '/api/kline' && f.path === 'rows[].volume' ? 'FD024'
      : f.route === '/api/kline' && f.path === 'rows[].amount' ? 'FD025' : null;
    if (!id) continue;
    if (!marketFields.has(f.route))
      marketFields.set(f.route, wire08Rows({[f.route]:payloads[f.route]},ctx));
    const state = marketFields.get(f.route).get(id)?.state;
    if (state === 'consumed') continue;
    f.state = state || 'undetermined';
    fieldSummary.ok--;
    fieldSummary[f.state] = (fieldSummary[f.state] ?? 0) + 1;
  }
  const payloadValues = routeOutcomes.filter(r => r.payloadCounted)
    .map(r => payloads[r.path])
    .filter(p => p && typeof p === 'object' && !payloadRejection(p));
  // The authentication receipt can document the presence of sensitive
  // fields for editors. Never count this POST as a readable contract.
  const authReceipt = role === 'edit' && cardId === 'C14' && payloads['/api/lock/verify-code'];
  const authNames = authReceipt && !payloadRejection(authReceipt) && !simulatedMarker(authReceipt)
    ? Object.keys(authReceipt).filter(k => ['ticket','otpToken'].includes(k) && meaningful(authReceipt[k])) : [];
  const noteFieldsPresent = audit.noteFields
    .filter(f => authNames.includes(f) || payloadValues.some(p => meaningful(readPath(p, f))));
  const noteFieldsAbsent = audit.noteFields
    .filter(f => !noteFieldsPresent.includes(f));

  const hasSkipped = routeOutcomes.some(o => o.outcome.startsWith('skipped'));
  const rejectedRoutes = routeOutcomes
    .filter(o => o.outcome === 'payload-rejected').map(o => o.path);
  let verdict;
  if (rejectedRoutes.length) verdict = 'rejected';
  else if (cls.tier === 'complex') verdict = 'blocked-no-contract';
  else if (fieldSummary.invalid) verdict = 'invalid';
  else if (['rejected', 'invalid', 'missing'].includes(validated.state))
    verdict = validated.state;
  else if (cls.tier === 'simple' && !hasSkipped
      && !cls.routesWithoutFields.length && !validated.missingRoutes
      && fieldSummary.total > 0 && fieldSummary.ok === fieldSummary.total
      && !validated.issues.length)
    verdict = 'wiring-complete-offline'; // 离线齐全，仍非真实回包验收
  else verdict = 'partial-wiring';

  return {
    cardId, name: cls.name, tier: cls.tier,
    evidenceLevel: cls.evidenceLevel, verdict,
    level: 'partial', responseVerified: false,
    role, routeCount: cls.routeCount,
    contractFieldCount: cls.contractFieldCount,
    routesWithoutFields: cls.routesWithoutFields,
    writeOrUnconfirmed: cls.writeOrUnconfirmed,
    editOnly: cls.editOnly,
    blockers: cls.blockers,
    routeOutcomes, payloadNotCountedRoutes, extraRoutes,
    extraRoutesTotal: extraAll.length, rejectedRoutes,
    fieldSummary, missingRoutes: validated.missingRoutes,
    // 只留字段名+状态与 issue 计数，不回显载荷值/issue 细节
    fieldStates: validated.fields.map(f => ({
      route: f.route, field: f.path, state: f.state })),
    issueCount: validated.issues.length,
    noteFieldsPresent, noteFieldsAbsent,
  };
}

export function verifyAllCardsWithTier(payloadByCard = {}, ctx = {}) {
  const all = classifyAllCards();
  const perCard = all.perCard.map(c =>
    verifyCardWithTier(c.cardId, payloadByCard?.[c.cardId] || {}, ctx));
  const byVerdict = {};
  for (const c of perCard) byVerdict[c.verdict] = (byVerdict[c.verdict] || 0) + 1;
  return {
    cards: all.cards, uniqueRoutes: all.uniqueRoutes,
    uniqueContractBindings: all.uniqueContractBindings,
    tiers: { simple: all.simple, medium: all.medium,
      complex: all.complex, local: all.local },
    byVerdict,
    wiringCompleteOffline: perCard
      .filter(c => c.verdict === 'wiring-complete-offline')
      .map(c => c.cardId),
    responseVerifiedCards: 0,
    perCard,
    note: '40卡逐卡离线核验×分级：封顶 partial，真实回包逐卡未验，不计签收',
  };
}

export function summarizeTierVerify(r) {
  // batch96: 畸形 r 的 blockers/note 字段非数组 join 抛错。
  if (!r || typeof r !== 'object' || r.tier === 'unknown')
    return '未知卡，未核验';
  const strArr = x => Array.isArray(x)
    ? x.filter(s => typeof s === 'string').slice(0, 64) : [];
  r = { ...r, blockers: strArr(r.blockers),
    noteFieldsPresent: strArr(r.noteFieldsPresent),
    payloadNotCountedRoutes: strArr(r.payloadNotCountedRoutes) };
  const fields = r.fieldSummary?.total
    ? `字段 ok ${r.fieldSummary.ok}/${r.fieldSummary.total}` : '无契约字段';
  const note = r.noteFieldsPresent?.length
    ? `，note字段名已见 ${r.noteFieldsPresent.join('/')}` : '';
  const notCounted = r.payloadNotCountedRoutes?.length
    ? `，${r.payloadNotCountedRoutes.length}条skipped路由载荷不计` : '';
  return `${r.cardId} ${TIER_LABELS[r.tier] || r.tier}层` +
    `（${r.evidenceLevel}证据）核验 ${r.verdict}，${fields}${note}` +
    `${notCounted}；阻断：${(r.blockers || []).join('；')}` +
    '；responseVerified=false（离线核验，不计真实签收）';
}
