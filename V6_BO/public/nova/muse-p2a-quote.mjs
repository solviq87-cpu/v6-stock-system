// P2-A52 子集 quote 字段消费（2026-12-19，#1149 独占新建文件，未推送未合并未部署不签收）
// 红队P2-A高1-3整改：零行ok-empty、旧快照stale、roster核存在与名称、
// 无可信tradeDay undetermined、零可用报价gate不开。
// 范围：复杂52 中三条 quote 字段 FD182/FD200/FD229
// （items[].currentCardObservation.quote，observation | null）。
// 此前 muse-p2a-complex52 经 wire08 消费这三条时 evidence 只保留
// {unit, counts, notes}，逐代码的 price/priceType/at/source/tradeDay
// 与量额归一值被丢弃，卡片/候选层拿不到可用报价，也无人核三池同代码
// 价格是否一致。本模块只做子集深消费叠加：复用 adaptWire08 的定键/
// 串股/时效/单位归一判定（不重实现契约），在此之上提取逐代码白名单
// 报价证据、跨池一致性与新鲜度汇总。invalid/stale/missing 行的报价
// usable=false 且不进 byCode 可用表；缺回包/拒绝/模拟包如实记
// missing/blocked（未判定），不填零、不借旧价冒充实时。
// consumed 只表示离线子键消费成立，success/responseVerified 恒 false，
// 真实回包/盘中/正式入口/签收未验。
import { adaptWire08 } from './muse-batch72-wire08.mjs';
import { P2A_FDGET158 } from './muse-p2a-fdget158.mjs';
import { p2aSpecsForCard, p2aSnapshotIssue, p2aRosterIssue,
  p2aCountIssue, p2aNormDay, p2aTradeDay, p2aRefDay, p2aCstDay }
  from './muse-p2a-card-candidate.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';

export const P2A_QUOTE_IDS = Object.freeze(['FD182', 'FD200', 'FD229']);
// 双源价差容忍沿用 wire08 crossCheckDualSource 口径（0.005 元）
export const P2A_QUOTE_PRICE_TOLERANCE = 0.005;
const SPECS = P2A_QUOTE_IDS.map(id => P2A_FDGET158.find(s => s.id === id));
const UNDETERMINED = new Set(['missing', 'blocked', 'ok-empty',
  'undetermined']);
const OK = new Set(['consumed', 'ok-null']);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// 每条 quote 字段落到哪些卡（注册表路由∩P2-A，复用 p2aSpecsForCard）
function cardsById() {
  const map = {};
  for (let n = 1; n <= 40; n++) {
    const cardId = 'C' + String(n).padStart(2, '0');
    for (const s of p2aSpecsForCard(cardId) || [])
      if (P2A_QUOTE_IDS.includes(s.id)) (map[s.id] ??= []).push(cardId);
  }
  return map;
}

// wire08 明细行 -> 逐代码报价证据（白名单字段，不透传 raw 额外键）
function quoteEvidence(detail, now) {
  const q = isObj(detail.quote) ? detail.quote : null;
  const state = detail.state === 'ok' ? 'consumed' : detail.state;
  return {
    code: typeof detail.code === 'string' ? detail.code : null,
    state,
    // 只有 wire08 判 ok 的行报价可用；stale 旧价/invalid 行只留证据
    usable: detail.state === 'ok' && q !== null,
    price: q && fin(q.price) ? q.price : null,
    priceType: q && typeof q.priceType === 'string' ? q.priceType : null,
    at: q && fin(q.at) ? q.at : null,
    // ageMs 仅对 latest 计算；close 为日级绑定，不伪造秒级新鲜度
    ageMs: q && q.priceType === 'latest' && fin(q.at) ? now - q.at : null,
    source: q && typeof q.source === 'string' ? q.source : null,
    tradeDay: q && typeof q.tradeDay === 'string' ? q.tradeDay : null,
    volumeShares: detail.volume && fin(detail.volume.normalized)
      ? detail.volume.normalized : null,
    amountCny: detail.amount && fin(detail.amount.normalized)
      ? detail.amount.normalized : null,
    issues: detail.issues || [],
    notes: detail.notes || [],
  };
}

function fieldRow(spec, payload, wireRow, now, cards, ctx) {
  const base = { id: spec.id, route: spec.route, path: spec.path,
    type: spec.type, permission: spec.permission, cards,
    success: false, responseVerified: false };
  if (payload == null)
    return { ...base, state: 'missing', quotes: [], counts: null,
      issues: [`路由 ${spec.route} 无回包，记 missing 不填零`] };
  try {
    if (payloadRejection(payload) || simulatedMarker(payload))
      return { ...base, state: 'blocked', quotes: [], counts: null,
        issues: [`路由 ${spec.route} 为拒绝/模拟包，quote 不消费`] };
  } catch {
    return { ...base, state: 'invalid', quotes: [], counts: null,
      issues: ['回包守卫检查异常'] };
  }
  // 红队高1：零行单列 ok-empty，不 consumed、不开 gate；count 谎报
  // 大数（无分页证据）invalid。
  const items = Array.isArray(payload?.items) ? payload.items : null;
  if (items && items.length === 0) {
    const ci = p2aCountIssue(payload.count, 0, payload);
    return { ...base, state: ci ? 'invalid' : 'ok-empty', quotes: [],
      counts: null,
      issues: [ci || '零行（ok-empty）：零报价证据，gate 不开'] };
  }
  if (!wireRow)
    return { ...base, state: 'missing', quotes: [], counts: null,
      issues: ['wire08 无该字段结果'] };
  const quotes = (wireRow.evidence?.rows || []).map(d => quoteEvidence(d, now));
  const issues = [...(wireRow.issues || [])];
  // 同池同代码重复：候选整行已判 invalid，quote 层同样不得双份可用
  const seen = new Set(), dups = new Set();
  for (const q of quotes) {
    if (!q.code) continue;
    if (seen.has(q.code)) dups.add(q.code);
    seen.add(q.code);
  }
  let state = wireRow.state === 'ok' ? 'consumed' : wireRow.state;
  if (dups.size) {
    issues.push(`同池 code 重复: ${[...dups].sort().join(',')}`);
    if (state === 'consumed' || state === 'ok-null') state = 'invalid';
    for (const q of quotes) if (dups.has(q.code)) q.usable = false;
  }
  // 红队高2/3 叠加守卫：旧快照 stale、count 对账、roster 存在/名称、
  // 无可信 tradeDay 新鲜度未判定、latest at 与 tradeDay 不自洽 stale。
  const buckets = { invalid: [], stale: [], undetermined: [] };
  const pushHit = (hit) => { if (hit) buckets[hit.state].push(hit.issue); };
  pushHit(p2aSnapshotIssue(payload, ctx));
  const ci = items ? p2aCountIssue(payload.count, items.length, payload)
    : null;
  if (ci) buckets.invalid.push(ci);
  if (!p2aTradeDay(ctx) && items?.length)
    buckets.undetermined.push(
      'ctx 无可信 tradeDay，quote 新鲜度未判定，不 consumed');
  const badCodes = new Set();
  for (const it of items || []) {
    if (!isObj(it) || typeof it.code !== 'string') continue;
    const hit = p2aRosterIssue(it.code, it.name, ctx);
    if (hit) { pushHit(hit); badCodes.add(it.code); }
    const q = it.currentCardObservation?.quote;
    if (isObj(q)) {
      const qDay = p2aNormDay(q.tradeDay);
      if (qDay && qDay > p2aRefDay(ctx))
        buckets.invalid.push(`quote.tradeDay ${qDay} 晚于交易日`);
      if (q.priceType === 'latest' && fin(q.at) && qDay
        && p2aCstDay(q.at) !== qDay)
        buckets.stale.push(
          'latest quote.at 日期与 tradeDay 不一致（旧价拨新时点不自洽），记 stale');
    }
  }
  for (const q of quotes) if (badCodes.has(q.code)) q.usable = false;
  issues.push(...buckets.invalid, ...buckets.stale,
    ...buckets.undetermined);
  if (state === 'consumed' || state === 'ok-null') {
    if (buckets.invalid.length) state = 'invalid';
    else if (buckets.stale.length) state = 'stale';
    else if (buckets.undetermined.length) state = 'undetermined';
  } else if (state === 'stale' && buckets.invalid.length) {
    state = 'invalid';
  }
  if (state !== 'consumed')
    for (const q of quotes) q.usable = false;
  return { ...base, state, quotes, counts: wireRow.counts || null,
    unit: wireRow.unit || null, issues, notes: wireRow.notes || [] };
}

// 三池逐代码可用报价聚合：同代码多池出现时核价差，超容忍记分歧、
// 该代码 gate 不可用（不取平均、不挑一份冒充真值）。
function aggregateByCode(rows) {
  const byCode = new Map();
  for (const r of rows) for (const q of r.quotes) {
    if (!q.usable || !q.code) continue;
    if (!byCode.has(q.code)) byCode.set(q.code, { code: q.code, sources: [] });
    byCode.get(q.code).sources.push({ id: r.id, route: r.route,
      price: q.price, priceType: q.priceType, at: q.at, ageMs: q.ageMs,
      source: q.source, tradeDay: q.tradeDay });
  }
  return [...byCode.values()]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(c => {
      const prices = c.sources.map(s => s.price);
      const spread = prices.length > 1
        ? Math.max(...prices) - Math.min(...prices) : 0;
      const divergent = spread > P2A_QUOTE_PRICE_TOLERANCE;
      const ages = c.sources.map(s => s.ageMs).filter(fin);
      return { ...c, sourceCount: c.sources.length, priceSpread: spread,
        divergent, maxAgeMs: ages.length ? Math.max(...ages) : null,
        usable: !divergent,
        verdict: divergent ? 'divergent' : 'consumed-offline' };
    });
}

export function consumeP2AQuote(payloadByRoute = {}, ctxIn = {}) {
  const P = isObj(payloadByRoute) ? payloadByRoute : {};
  // batch95: ctx 非对象/now 天文未来值此前传进 adaptWire08
  // 使年龄判定失真;ctx 降空、now 须合理时点。
  const ctx = isObj(ctxIn) ? ctxIn : {};
  const now = fin(ctx.now) && ctx.now > 0 &&
    ctx.now <= Date.now() + 5 * 60000 ? ctx.now : Date.now();
  const payloadOf = {};
  for (const spec of SPECS) {
    try { payloadOf[spec.id] = P[spec.route]; }
    catch { payloadOf[spec.id] = undefined; }
  }
  // 一次 adaptWire08 只取三条 quote 结果（其余六条不在本子集范围）
  let wireById = new Map();
  try {
    const pools = {};
    for (const spec of SPECS) pools[spec.id] = payloadOf[spec.id];
    wireById = new Map(adaptWire08({ pools }, ctx)
      .filter(r => P2A_QUOTE_IDS.includes(r.id)).map(r => [r.id, r]));
  } catch { wireById = new Map(); }
  const cards = cardsById();
  const rows = SPECS.map(spec => {
    try {
      return fieldRow(spec, payloadOf[spec.id], wireById.get(spec.id),
        now, cards[spec.id] || [], ctx);
    } catch {
      return { id: spec.id, route: spec.route, path: spec.path,
        type: spec.type, permission: spec.permission,
        cards: cards[spec.id] || [], state: 'invalid', quotes: [],
        counts: null, issues: ['quote 消费异常（getter 等）'],
        success: false, responseVerified: false };
    }
  });
  const byState = {};
  for (const r of rows) byState[r.state] = (byState[r.state] || 0) + 1;
  const byCode = aggregateByCode(rows);
  const divergentCodes = byCode.filter(c => c.divergent).map(c => c.code);
  const undeterminedIds = rows.filter(r => UNDETERMINED.has(r.state))
    .map(r => r.id);
  const invalidIds = rows.filter(r => r.state === 'invalid'
    || r.state === 'stale').map(r => r.id);
  const usableQuotes = rows.flatMap(r => r.quotes).filter(q => q.usable);
  // 零可用报价不开 gate：全 ok-null/零行不报 consumed-offline
  let verdict = invalidIds.length || divergentCodes.length ? 'invalid'
    : undeterminedIds.length ? 'undetermined'
    : rows.every(r => OK.has(r.state)) ? 'consumed-offline' : 'undetermined';
  if (verdict === 'consumed-offline' && usableQuotes.length === 0)
    verdict = 'undetermined';
  const ages = usableQuotes.map(q => q.ageMs).filter(fin);
  return {
    total: rows.length, fieldIds: [...P2A_QUOTE_IDS], rows, byState,
    consumedIds: rows.filter(r => r.state === 'consumed').map(r => r.id),
    undeterminedIds, invalidIds, divergentCodes, byCode,
    codeCount: byCode.length,
    usableQuoteCount: usableQuotes.length,
    // 新鲜度只汇总可用 latest 报价；无可用 latest 时 null，不报 0 冒充新鲜
    maxAgeMs: ages.length ? Math.max(...ages) : null,
    verdict,
    gate: { usable: verdict === 'consumed-offline'
        && usableQuotes.length > 0,
      reasons: [
        ...(usableQuotes.length === 0
          ? ['可用报价为零（零行/全 null/证据未齐），gate 不开'] : []),
        ...(undeterminedIds.length
          ? [`quote 字段未判定(缺回包/阻断/零行/证据未齐): ${undeterminedIds.join(',')}`] : []),
        ...(invalidIds.length ? [`quote 字段无效/过期: ${invalidIds.join(',')}`] : []),
        ...(divergentCodes.length
          ? [`三池同代码价差超 ${P2A_QUOTE_PRICE_TOLERANCE} 元: ${divergentCodes.join(',')}`] : []),
      ] },
    success: false, responseVerified: false,
    acceptance: 'not-formally-accepted',
  };
}

export function consumeP2AQuoteField(id, payloadByRoute = {}, ctx = {}) {
  if (!P2A_QUOTE_IDS.includes(id))
    return { id, state: 'unknown-field', quotes: [], cards: [],
      blockers: [`非 P2-A52 quote 子集字段: ${String(id)}`],
      success: false, responseVerified: false,
      acceptance: 'not-formally-accepted' };
  return consumeP2AQuote(payloadByRoute, ctx).rows.find(r => r.id === id);
}

export function summarizeP2AQuote(payloadByRoute = {}, ctx = {}) {
  const r = consumeP2AQuote(payloadByRoute, ctx);
  return { total: r.total, byState: r.byState, consumed: r.consumedIds,
    undetermined: r.undeterminedIds, invalid: r.invalidIds,
    divergentCodes: r.divergentCodes, codeCount: r.codeCount,
    usableQuoteCount: r.usableQuoteCount, maxAgeMs: r.maxAgeMs,
    verdict: r.verdict, success: false, responseVerified: false,
    acceptance: 'not-formally-accepted', level: 'partial' };
}
