import { archiveSessionRole } from './muse-wiring-permissions.mjs';
// 任务B：40卡逐卡逐指标逐证据真实历史核验（2026-12-19）
// 用真实 2026-12-18 收盘数据（新浪/腾讯免费源）喂 40 卡契约字段，
// 逐卡记录指标有值/缺失/未判定与证据来源时点。只补「行情可派生」
// 的供数映射：指数/报价/搜索样本/个股均线/日K；池成员资格、信号、
// 会话角色、持仓、推送、研究账本等后端真值一律不伪造、不填零，
// 如实记缺失/未判定并给出缺口归属。adapter-mapped 载荷标注来源，
// 不冒充后端回包；responseVerified 恒 false，正式签收新增 0。
import { auditAllCards, auditCard } from './muse-card-evidence.mjs';
import { payloadRejection, simulatedMarker, observationSimulated } from './muse-wiring-state.mjs';
import { evidenceDisplay } from './muse-card-evidence-display.mjs';
import { verifyCardWithTier } from './muse-card-tier-verify.mjs';
import { validateCardPayload } from './muse-closure-batch3.mjs';
import { parseSinaQuote } from './muse-closure-batch4.mjs';
import { parseTencentQuote, crossCheckQuotes }
  from './muse-quote-backup.mjs';
import { parseTencentDailyBars }
  from './muse-daily-bars.mjs';

export const REAL_CARDS_B_TRADE_DAY = '2026-12-18';
export const REAL_CARDS_B_KEYS = Object.freeze({
  indices: Object.freeze(['sh000001', 'sz399001', 'sz399006']),
  stocks: Object.freeze(['sh600000', 'sz000001', 'sz300750']),
  etf: Object.freeze(['sh510300']),
  focus: 'sh600000',
});

// 名称优先 parseSinaQuote 返回值；parseSinaNames 仅作同行 p[0]
// 兜底补取，不另编。指数行量额单位与个股不同，靠解析器 isIndex
// 口径判定，新浪主源 + 腾讯交叉（任一源异常时降级单源并标注）。
export function parseSinaNames(text) {
  const out = {};
  for (const m of String(text || '').matchAll(/hq_str_(\w+)="([^"]*)"/g)) {
    const name = m[2].split(',')[0]?.trim();
    if (/^(sh|sz|bj)\d{6}$/.test(m[1]) && name) out[m[1]] = name;
  }
  return out;
}

const pctOf = q => q?.price > 0 && q?.prevClose > 0
  ? Math.round((q.price / q.prevClose - 1) * 100 * 10000) / 10000 : null;
const atOf = q => q?.date && q?.time
  ? Date.parse(`${q.date}T${q.time}+08:00`) : null;

// 供数映射表：字段 -> 来源/种类。native=源原生，computed=真实输入
// 计算（标注），converted=单位换算。表外契约字段一律未供（见
// UNSUPPLIED_ROUTE_REASONS），不填零不估算冒充。
export const REAL_CARDS_B_SUPPLY_MAP = Object.freeze({
  '/api/state': Object.freeze({
    'marketClock.day': 'sina+tencent 报价日期（native）',
    'marketClock.trading': '取数日为周六且报价为 12-18 收盘（calendar 事实）',
    snapshotDay: '报价交易日 YYYYMMDD（native）',
    'dashboard.observedAt': '指数报价时点最大值（native）',
    'dashboard.indices[]': '指数市场键、名称、昨收、价格和原时点，涨跌幅由价格及昨收计算，来源逐行标注',
  }),
  '/api/search': Object.freeze({
    'items[]': '已取真实报价样本（范围仅本次取数代码，非全市场搜索）',
    'items[].code': 'sina 报价代码（native）',
    'items[].name': 'sina 行首名称（native，补 parseSinaQuote 缺口）',
    'items[].price': 'sina 收盘价（native）',
    'items[].pct': '收盘/昨收-1 计算（computed，百分点）',
  }),
  '/api/analyze': Object.freeze({
    code: '焦点股代码（native）', name: 'sina 名称（native）',
    price: 'sina 收盘价（native）',
    pct: '收盘/昨收-1 计算（computed，百分点）',
    asOf: '腾讯日K末根日期（native）',
    'ma.ma5': '腾讯未复权日K收盘 5 日均值（computed）',
    'ma.ma10': '腾讯未复权日K收盘 10 日均值（computed）',
    'ma.ma20': '腾讯未复权日K收盘 20 日均值（computed）',
  }),
  '/api/kline': Object.freeze({
    code: '焦点股代码（native）',
    'rows[].date': '腾讯日K日期（native）',
    'rows[].open': '腾讯日K开盘（native）',
    'rows[].close': '腾讯日K收盘（native）',
    'rows[].high': '腾讯日K最高（native）',
    'rows[].low': '腾讯日K最低（native）',
    'rows[].volume': '腾讯日K量手×100 转股（converted）',
    n: '实际返回行数（computed 计数）',
    'dataQuality.priceBasis': 'unadjusted（腾讯未复权口径标注）',
  }),
});

// 未供路由缺口归属：行情源无此真值，须后端回包/正式入口。
export const UNSUPPLIED_ROUTE_REASONS = Object.freeze([
  [/^\/api\/(quant-picks|auction-resonance|intraday-strong|wash-trend|preseal|shortline|v6\/matches|opportunity-radar|fast-stock-moves)/,
    '池成员资格/信号/雷达判定为后端真源，真实报价不能冒充入选'],
  [/^\/api\/(state|mobile-digest|decision-sector-context|reference-indexes)$/,
    'state 其余字段（会话角色/情绪广度/候选行/两融/收盘会话/配置版本）须后端快照，3 股样本不冒充全市场广度'],
  [/^\/api\/(diag|system\/readiness)$/, '后端诊断/就绪真值，行情源无'],
  [/^\/api\/(lock|auth)/, '身份/会话/设备真值须服务端，禁止本地伪造'],
  [/^\/api\/(config|settings|investment-assistant)/,
    '配置/偏好/助手运行态须后端回包'],
  [/^\/api\/(holdings|risk-workbench|paper)/,
    '持仓/风控/模拟盘账本须后端（不操作真实账户）'],
  [/^\/api\/(push-log|test-push)/, '推送记录/实发回执须真实通道，未实发不冒充'],
  [/^\/api\/(analyze|kline|kline-marks|stock-news-risk|search)$/,
    '该路由其余字段（资金流解释/分页/成交额/新闻风险等）新浪腾讯免费源无真值：日K无成交额不估算'],
  [/^\/api\/(decision-center|learn)/, '复盘/学习账本须后端供数'],
  [/^\/api\/research/, '研究/回测/证据账本须后端样本全集与执行供数'],
  [/^\/api\/(strategy|reference-strategy|backtest|auction|review|signals|close-review|source|release)/,
    '策略/回测/竞价/源码/发布真值须主工程契约与后端回包'],
]);
export const unsuppliedReason = route =>
  UNSUPPLIED_ROUTE_REASONS.find(([re]) => re.test(route))?.[1]
  ?? '无契约字段或后端真值未供，待主工程契约/真实回包';

// 由真实原始回包文本组装 adapter-mapped 载荷（纯函数，可离线复跑）。
// sinaText: hq.sinajs.cn 原文；tencentTexts: {key: qt.gtimg.cn 原文}；
// dailyPayload: 腾讯 fqkline JSON 对象（焦点股）。
export function buildRealSupplyB({ sinaText, tencentTexts = {},
  dailyPayload, fetchedAt = null, tradeDay = REAL_CARDS_B_TRADE_DAY } = {}) {
  if (!tencentTexts || typeof tencentTexts !== 'object' ||
      Array.isArray(tencentTexts)) tencentTexts = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tradeDay ?? '') ||
      new Date(Date.parse(tradeDay + 'T00:00:00Z')).toISOString()
        .slice(0, 10) !== tradeDay) tradeDay = REAL_CARDS_B_TRADE_DAY;
  const sina = parseSinaQuote(sinaText || '', tradeDay);
  const names = parseSinaNames(sinaText || '');
  const tencent = {};
  for (const [k, t] of Object.entries(tencentTexts))
    tencent[k] = parseTencentQuote(t, k, tradeDay);
  const daily = parseTencentDailyBars(dailyPayload,
    REAL_CARDS_B_KEYS.focus, tradeDay);
  const gaps = [];
  const quoteOf = key => {
    const s = sina[key], t = tencent[key];
    // 新浪 ok 为主、腾讯交叉；新浪异常时腾讯 ok 降级单源。
    // 任一源日期不等于交易日即不供（防旧冒充）。
    const primary = s?.status === 'ok' && !payloadRejection(s)
      ? { ...s, source: 'sina-free' }
      : t?.status === 'ok' && !payloadRejection(t)
        ? { ...t, source: 'tencent-free' } : null;
    if (!primary || primary.date !== tradeDay) {
      gaps.push(`${key} 无 ${tradeDay} 真实报价（sina=${s?.status ?? 'missing'} tencent=${t?.status ?? 'missing'}），不供数`);
      return null;
    }
    const cross = s?.status === 'ok' && t
      ? crossCheckQuotes(s, t) : { state: 'single-source', verified: false };
    // batch91: 双源价差冲突时不供数(不挑赢家冒充已核)
    if (cross.state === 'conflict' || cross.verified === false &&
        cross.state !== 'single-source' && s?.status === 'ok' && t?.status === 'ok') {
      gaps.push(`${key} 双源交叉冲突,不供数`);
      return null;
    }
    return { ...primary, key, code: key.slice(2),
      name: primary.name ?? names[key] ?? null, pct: pctOf(primary),
      cross };
  };
  const indices = REAL_CARDS_B_KEYS.indices.map(quoteOf).filter(Boolean);
  const stocks = [...REAL_CARDS_B_KEYS.stocks, ...REAL_CARDS_B_KEYS.etf]
    .map(quoteOf).filter(Boolean);
  const focus = stocks.find(q => q.key === REAL_CARDS_B_KEYS.focus) || null;
  // batch91: 日K末根非交易日(陈旧/未来)不喂 analyze/kline
  const bars = daily.status === 'ok' &&
    daily.bars?.at(-1)?.date === tradeDay ? daily.bars : [];
  if (!bars.length) gaps.push(`焦点股日K无 ${tradeDay} 末根（status=${daily.status}），analyze 均线/kline 不供`);
  const ma = n => bars.length >= n
    ? Math.round(bars.slice(-n).reduce((a, b) => a + b.close, 0) / n * 10000) / 10000
    : null;
  const observedAt = Math.max(...indices.map(atOf).filter(Number.isFinite),
    -Infinity);
  const payloadByRoute = {};
  const provenance = {};
  const priceSources = rows => [...new Set(rows.map(q => q.source))].join('+');
  const feed = (route, payload, source, at) => {
    payloadByRoute[route] = payload;
    provenance[route] = { source, tradeDay, quoteAt: at ?? null,
      kind: 'adapter-mapped', backendResponse: false };
  };
  if (indices.length) feed('/api/state', {
    marketClock: { day: tradeDay, trading: false },
    snapshotDay: tradeDay.replaceAll('-', ''),
    dashboard: { observedAt: Number.isFinite(observedAt) ? observedAt : null,
      indices: indices.map(q => ({ key: q.key, code: q.code, name: q.name,
        price: q.price, prevClose: q.prevClose, pct: q.pct, changePct: q.pct,
        date: q.date, time: q.time, at: atOf(q),
        source: q.source, nameSource: q.name ? 'sina-free' : null,
        crossVerified: q.cross.verified === true })) },
  }, priceSources(indices), Number.isFinite(observedAt) ? observedAt : null);
  if (stocks.length) feed('/api/search', {
    items: stocks.map(q => ({ code: q.code, name: q.name,
      price: q.price, pct: q.pct })),
  }, priceSources(stocks) + '（样本范围=本次取数代码）',
  (() => { const ats = stocks.map(atOf).filter(Number.isFinite);
    return ats.length ? Math.max(...ats) : null; })());
  if (focus && bars.length) {
    feed('/api/analyze', { code: focus.code, name: focus.name,
      price: focus.price, pct: focus.pct, asOf: bars.at(-1).date,
      ma: { ma5: ma(5), ma10: ma(10), ma20: ma(20) } },
    focus.source + '+tencent-daily', atOf(focus));
    feed('/api/kline', { code: focus.code, n: bars.length,
      rows: bars.map(b => ({ date: b.date, open: b.open, close: b.close,
        high: b.high, low: b.low, volume: b.volume * 100, volumeUnit: 'shares' })),
      dataQuality: { priceBasis: 'unadjusted' } },
    'tencent-daily（量手转股）', atOf(focus));
    // 日线只带交易日期。原 quoteAt 只对应关联个股的报价，不能作日线接收时间。
    provenance['/api/kline'].quoteAtSource = focus.source;
    provenance['/api/kline'].quoteAtScope = 'focus-quote';
  }
  return { tradeDay, fetchedAt, payloadByRoute, provenance,
    supplyMap: REAL_CARDS_B_SUPPLY_MAP, gaps,
    quotes: [...indices, ...stocks].map(q => ({ key: q.key, code: q.code,
      name: q.name, price: q.price, prevClose: q.prevClose, pct: q.pct,
      date: q.date, time: q.time, source: q.source,
      crossVerified: q.cross.verified === true })),
    dailyBars: { status: daily.status, rows: bars.length,
      lastDate: bars.at(-1)?.date ?? null,
      ma5: ma(5), ma10: ma(10), ma20: ma(20) },
    responseVerified: false,
    note: '真实行情 adapter-mapped 供数，不冒充后端回包/正式签收' };
}

// 逐卡核验：契约指标按 fieldStates 分有值(ok)/缺失(missing)/
// 未判定(invalid/stale/future/rejected 及无契约卡的全部路由)；
// note 字段 present=有值、absent=缺失。reached=至少一契约指标
// 由真实数据有值；fullyValued=契约指标全有值（仍非签收）。
// Only the already acquired market observations used by batches A–D may
// contribute. In particular a pasted settings, session or ledger payload
// cannot become archived quote evidence, even during an owner review.
const archiveRoutes = new Set([...Object.keys(REAL_CARDS_B_SUPPLY_MAP),
  '/api/shortline', '/api/v6/matches', '/api/wash-trend', '/api/fast-stock-moves/watch']);
export function verifyRealCardsB(supply, ctx = {}) {
  const role = archiveSessionRole(ctx && typeof ctx === 'object'
    ? Object.getOwnPropertyDescriptor(ctx, 'session')?.value : null);
  // 判定真源：supply 信封被拒绝/锁定则不喂任何路由，不报有值。
  // Keep every envelope flag, including non-enumerable rejection markers.
  // A bad route is handled separately and must not hide independent routes.
  let payloadByRoute = {};
  if (role === 'edit' && supply && typeof supply === 'object') {
    const fields = Object.getOwnPropertyDescriptors(supply);
    const routes = fields.payloadByRoute?.value;
    const proof = fields.provenance;
    for (const key of ['payloadByRoute','provenance','supplyMap','quotes','dailyBars','gaps'])
      delete fields[key];
    const env = Object.create(Object.getPrototypeOf(supply),fields);
    if (!payloadRejection(env) && !simulatedMarker(env) &&
        !simulatedMarker({source:env.status,kind:env.state,isReplay:env.replay}) &&
        routes && typeof routes === 'object' && !Array.isArray(routes)) {
      // Preserve independent routes. Never read an accessor just to learn
      // whether an archived observation claims to be a replay.
      const origins = proof?.value;
      if (!proof || (origins && typeof origins === 'object' && !Array.isArray(origins))) {
        for (const path of Object.keys(routes)) {
          if (!archiveRoutes.has(path)) continue;
          const entry = Object.getOwnPropertyDescriptor(routes, path);
          const source = origins && Object.getOwnPropertyDescriptor(origins, path);
          if (!entry || !('value' in entry)) continue;
          if (source && (!source.value || typeof source.value !== 'object' ||
              Array.isArray(source.value) || observationSimulated(path, source.value) ||
              payloadRejection(source.value))) continue;
          payloadByRoute[path] = entry.value;
        }
      }
    }
  }
  const all = auditAllCards();
  const perCard = all.perCard.map(a => {
    // Never accept a role, identity or alternate day from the supplied observation.
    const view = { role, tradeDay: supply?.tradeDay, now: ctx?.now,
      code: ctx?.code, keyword: ctx?.keyword };
    const v = verifyCardWithTier(a.cardId, payloadByRoute, view);
    const d = evidenceDisplay(a.cardId, payloadByRoute, view);
    // 仅用于追踪历史绑定覆盖。沿用当前身份、拒绝及模拟数据过滤，
    // 绝不将基础字段校验结果写回逐证据判定或整卡结果。
    const counted = v.routeOutcomes.filter(r => r.payloadCounted);
    const rawFields = counted.length ? validateCardPayload(a.cardId,
      Object.fromEntries(counted.map(r => [r.path, payloadByRoute[r.path]])), { ...view, now: null })
      .fields.filter(f => f.state === 'ok').map(f => f.route + ' ' + f.path) : [];
    const fields = v.fieldStates || [];
    const valued = fields.filter(f => f.state === 'ok');
    const missing = fields.filter(f => f.state === 'missing');
    const retired = fields.filter(f => f.state === 'retired');
    const undecided = fields.filter(f =>
      !['ok', 'missing', 'retired'].includes(f.state));
    const fedRoutes = counted.map(r => r.path);
    return {
      cardId: a.cardId, name: a.name, tier: v.tier,
      evidenceLevel: a.evidenceLevel, verdict: v.verdict,
      indicators: {
        total: fields.length, valued: valued.length,
        rawValued: rawFields.length, rawValuedFields: rawFields,
        missing: missing.length, undecided: undecided.length, retired: retired.length,
        retiredFields: retired.map(f => `${f.route} ${f.field}`),
        valuedFields: valued.map(f => `${f.route} ${f.field}`),
        missingFields: missing.map(f => `${f.route} ${f.field}`),
        undecidedFields: undecided.map(f =>
          `${f.route} ${f.field}(${f.state})`),
      },
      note: { present: d.noteFieldsPresent, absent: d.noteFieldsAbsent },
      routes: { total: a.routeCount, fed: fedRoutes,
        unfed: a.routes.filter(r => !fedRoutes.includes(r)),
        withoutContractFields: a.routesWithoutFields,
        skipped: d.skippedRoutes },
      evidence: fedRoutes.length ? {
        tradeDay: supply.tradeDay,
        sources: fedRoutes.map(r =>
          `${r}=${supply.provenance?.[r]?.source ?? 'provenance-missing'}`),
        quoteAt: fedRoutes.map(r => supply.provenance?.[r]?.quoteAt ?? null),
      } : { tradeDay: supply?.tradeDay ?? null, sources: [], quoteAt: [] },
      reached: valued.length > 0,
      fullyValued: fields.length > 0 && valued.length === fields.length,
      gapReasons: [...new Set(a.routes.filter(r => !fedRoutes.includes(r))
        .map(unsuppliedReason))],
      responseVerified: false,
    };
  });
  const sum = k => perCard.reduce((n, c) => n + c.indicators[k], 0);
  const byVerdict = {};
  for (const c of perCard) byVerdict[c.verdict] = (byVerdict[c.verdict] || 0) + 1;
  return {
    tradeDay: supply?.tradeDay ?? null, cards: perCard.length,
    contractCards: all.contractCards, noteCards: all.noteCards,
    noEvidenceCards: all.noEvidenceCards,
    // The registry also includes POST. This read pass only inspects GET bindings.
    uniqueContractBindings: all.uniqueContractBindings,
    uniqueReadBindings: new Set(perCard.flatMap(c => [...c.indicators.valuedFields,
      ...c.indicators.retiredFields, ...c.indicators.missingFields, ...c.indicators.undecidedFields.map(s => s.replace(/\([^()]+\)$/, ''))])).size,
    verificationScope: Number.isFinite(ctx?.now) ? 'dated-offline-review' : 'historical-coverage-only',
    checkedAt: Number.isFinite(ctx?.now) ? ctx.now : null,
    canNotify: false, canTrade: false,
    perCardIndicatorSum: sum('total'), valued: sum('valued'),
    rawValued: sum('rawValued'),
    uniqueRawValuedBindings: new Set(perCard.flatMap(c =>
      c.indicators.rawValuedFields)).size,
    // 唯一有值绑定与逐卡合计分开（/api/state 5 字段被 4 卡共享）
    uniqueValuedBindings: new Set(perCard.flatMap(c =>
      c.indicators.valuedFields)).size,
    cardsWithNoIndicators: perCard.filter(c =>
      c.indicators.total === 0).map(c => c.cardId),
    missing: sum('missing'), undecided: sum('undecided'), retired: sum('retired'),
    notePresent: perCard.reduce((n, c) => n + c.note.present.length, 0),
    noteAbsent: perCard.reduce((n, c) => n + c.note.absent.length, 0),
    reachedCards: perCard.filter(c => c.reached).map(c => c.cardId),
    fullyValuedCards: perCard.filter(c => c.fullyValued).map(c => c.cardId),
    byVerdict, fedRoutes: [...new Set(perCard.flatMap(c => c.routes.fed))].sort(),
    responseVerifiedCards: 0, signoffDelta: 0, perCard,
    note: 'rawValued 仅表示契约字段有值，valued 为通过分层证据校验的字段数。'
      + '缺失、未判定、已撤销分列，adapter-mapped 不计真实回包签收',
  };
}

// 真实取数（零费用免费源）：新浪批量报价 + 腾讯逐码交叉 + 腾讯日K。
export async function fetchRealSupplyB({ fetchImpl = globalThis.fetch,
  tradeDay = REAL_CARDS_B_TRADE_DAY } = {}) {
  if (typeof fetchImpl !== 'function')
    return { status: 'missing', note: '未注入 fetch，不假执行' };
  const keys = [...REAL_CARDS_B_KEYS.indices, ...REAL_CARDS_B_KEYS.stocks,
    ...REAL_CARDS_B_KEYS.etf];
  const sinaRes = await fetchImpl(
    `https://hq.sinajs.cn/list=${keys.join(',')}`,
    { headers: { Referer: 'https://finance.sina.com.cn' } });
  if (!sinaRes?.ok) return { status: 'error', note: `sina http-${sinaRes?.status}` };
  const sinaText = new TextDecoder('gbk')
    .decode(await sinaRes.arrayBuffer());
  const tencentTexts = {};
  for (const k of keys) {
    const r = await fetchImpl(`https://qt.gtimg.cn/q=${k}`);
    if (r?.ok) tencentTexts[k] = new TextDecoder('gb18030')
      .decode(await r.arrayBuffer());
  }
  const dailyRes = await fetchImpl(
    'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='
    + `${REAL_CARDS_B_KEYS.focus},day,,,60,`);
  const dailyPayload = dailyRes?.ok ? await dailyRes.json() : null;
  // build 内以既有 parseTencentDailyBars 解析校验（防串股/未来bar）
  return { status: 'ok', ...buildRealSupplyB({ sinaText, tencentTexts,
    dailyPayload, fetchedAt: new Date().toISOString(), tradeDay }) };
}

export { auditCard };
