import { archiveSessionRole } from './muse-wiring-permissions.mjs';
// 任务 b：326 真实历史批量业务验证 + 40 卡逐卡指标证据合并批
// （2026-12-19 周六，交易日 2026-12-18 收盘）。
// 合并 A 路扩供数（muse-real-batch-a：新浪/腾讯/东财池 9 路由）与
// B 路卡供数（muse-real-cards-b：state 时钟/search/analyze/kline），
// 同一份真实历史供数同时跑：①正式入口单链 dispatchLive 逐项 326；
// ②40 卡 verifyRealCardsB 逐卡逐指标。补齐真实可派生字段：
// state.marketClock/snapshotDay/dashboard.observedAt、各池
// snapshotDay、shortline.generatedAt（适配器生成时点，如实标注）、
// fast-watch limit（契约值 20）。不伪造：sessionRole/池资格真源/
// 账本/权限/内键/分母等后端真值一律未供；quant/auction/intraday
// 三路由 items 为样本股冒充池成员，卡层剔除并单列（326 层保留
// 仅证字段形状 consumed，不计池资格）；东财涨停/炸板池为真实
// 外部池数据，卡层计 valued 但单列 realPoolValued，不冒充后端
// 候选真源。consumed/valued ≠ 转完整；ok 与签收如实报。
import { createLiveEntryMount } from './muse-live-entry.mjs';
import { TRADE_DAY, cstMs, fetchSupply, buildRouteTable,
  parseLedgerIds } from './muse-real-batch-a.mjs';
import { fetchRealSupplyB, verifyRealCardsB }
  from './muse-real-cards-b.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

export const SAMPLE_POOL_ROUTES = Object.freeze([
  '/api/quant-picks', '/api/auction-resonance', '/api/intraday-strong']);
export const REAL_POOL_ROUTES = Object.freeze([
  '/api/shortline', '/api/wash-trend', '/api/v6/matches',
  '/api/fast-stock-moves/watch']);
// 惰性求值：batch-a→live-entry→internal22→public-supply→batch-c
// →本模块存在循环导入，顶层读 TRADE_DAY 会 TDZ 崩溃。
const snapshotDay = () => TRADE_DAY.replaceAll('-', '');

// 合并 A/B 路由表（纯函数）：B 的 state 时钟字段并入 A 的 state，
// B 的 kline 60 根腾讯日K 为行集、末行成交额补新浪报价 reported
// 额（其余行 amount=null 不估算），search/analyze 直接并入。
export function mergeRouteTable(aTable, bSupply, { fetchedAtMs,
  focusAmount = null } = {}) {
  const table = structuredClone(
    aTable && typeof aTable === 'object' && !Array.isArray(aTable)
      ? aTable : {});
  // 判定真源：B 路信封/路由载荷被拒绝则不合并，防拒绝回包洗成供数。
  const bEnv = {}; if (bSupply && typeof bSupply === 'object')
    for (const k of ['ok', 'success', 'error', 'locked', 'denied',
      'status']) if (k in bSupply) bEnv[k] = bSupply[k];
  const b = payloadRejection(bEnv) ? {}
    : Object.fromEntries(Object.entries(bSupply?.payloadByRoute ?? {})
      .filter(([, v]) => !payloadRejection(v)));
  if (b['/api/state']) {
    const st = table['/api/state'] ??= {};
    st.marketClock = b['/api/state'].marketClock;
    st.snapshotDay = b['/api/state'].snapshotDay;
    st.dashboard = { ...(st.dashboard ?? {}),
      observedAt: b['/api/state'].dashboard?.observedAt ?? null };
    // indices 以 A 的 observation 为准（字段更全），补 B 的 pct
    const pctByCode = Object.fromEntries(
      (b['/api/state'].dashboard?.indices ?? [])
        .map((i) => [i.code, i.pct]));
    for (const idx of st.dashboard.indices ?? [])
      if (pctByCode[idx.code] !== undefined) idx.pct = pctByCode[idx.code];
  }
  if (b['/api/search']) table['/api/search'] = b['/api/search'];
  if (b['/api/analyze']) table['/api/analyze'] = b['/api/analyze'];
  if (b['/api/kline'] && Array.isArray(b['/api/kline'].rows)) {
    const rows = b['/api/kline'].rows
      .filter(r => r && typeof r === 'object').map((r) => ({ ...r,
      code: b['/api/kline'].code, volumeUnit: 'shares',
      amount: r.date === TRADE_DAY &&
        Number.isFinite(focusAmount) && focusAmount >= 0
        ? focusAmount : null,
      amountUnit: 'CNY',
      amountMethod: r.date === TRADE_DAY &&
        Number.isFinite(focusAmount) && focusAmount >= 0
        ? 'reported' : null }));
    table['/api/kline'] = { ...table['/api/kline'],
      code: b['/api/kline'].code, rows, n: rows.length,
      dataQuality: b['/api/kline'].dataQuality };
  }
  for (const route of [...SAMPLE_POOL_ROUTES, ...REAL_POOL_ROUTES,
    '/api/shortline'])
    if (table[route]) table[route].snapshotDay = snapshotDay();
  if (table['/api/shortline'] && Number.isFinite(fetchedAtMs))
    table['/api/shortline'].generatedAt = fetchedAtMs;
  if (table['/api/fast-stock-moves/watch'])
    table['/api/fast-stock-moves/watch'].limit = 20;
  return table;
}

// 卡层载荷：剔除样本冒充池三路由（成员资格非真源），其余全喂。
export function cardPayload(table) {
  const out = { ...(table && typeof table === 'object' ? table : {}) };
  for (const r of SAMPLE_POOL_ROUTES) delete out[r];
  return out;
}

export function summarize326(rows) {
  const byVerdict = {};
  const byRouteVerdict = {};
  // batch91: 重复 id 只计一次,ok 须严格 true(真值字符串不冒充)
  const seen = new Set();
  rows = (Array.isArray(rows) ? rows : []).filter(r => r &&
    typeof r.id === 'string' && !seen.has(r.id) && seen.add(r.id));
  for (const r of rows) {
    byVerdict[r.verdict] = (byVerdict[r.verdict] ?? 0) + 1;
    const k = `${r.ownerRoute}|${r.verdict}`;
    byRouteVerdict[k] = (byRouteVerdict[k] ?? 0) + 1;
  }
  return { total: rows.length, byVerdict, byRouteVerdict,
    ok: rows.filter((r) => r.ok === true && !payloadRejection(r))
      .map((r) => r.id),
    consumed: rows.filter((r) => r.verdict === 'consumed')
      .map((r) => r.id),
    undetermined: rows.filter((r) => r.verdict === 'undetermined')
      .map((r) => r.id) };
}

export async function runBatchB({ ledgerText, session } = {}) {
  const fetchedAt = new Date().toISOString();
  // 串行取数：并行时免费源连接争抢触发 15s 超时（实测）
  const supply = await fetchSupply();
  const bSupply = await fetchRealSupplyB();
  if (bSupply.status !== 'ok')
    throw new Error(`cards-B supply ${bSupply.status}: ${bSupply.note}`);
  const focus = supply.quotes.find((q) => q.code === supply.klineCode);
  const table = mergeRouteTable(buildRouteTable(supply), bSupply, {
    fetchedAtMs: Date.parse(fetchedAt), focusAmount: focus?.amount });
  const roster = {};
  for (const q of supply.quotes)
    if (!supply.indexSymbols.includes(q.symbol)) roster[q.code] = q.name;
  for (const r of [...supply.ztPool, ...supply.zbPool]) roster[r.c] = r.n;
  const mount = createLiveEntryMount({
    getSessionRole: () => archiveSessionRole(session),
    getCtx: () => ({ tradeDay: TRADE_DAY, now: Date.now(), roster }) });
  const injected = mount.injectRealPayloads(table, {
    source: 'sina/tencent/eastmoney-free adapter-mapped (batch-b)',
    tradeDay: TRADE_DAY, at: cstMs(TRADE_DAY, '16:00:00') });
  if (typeof ledgerText !== 'string' || !ledgerText)
    throw new Error('runBatchB 须由调用方传入 ledgerText(326中央台账文本)');
  const md = ledgerText;
  const ids = parseLedgerIds(md);
  const t0 = Date.now();
  const rows = ids.map((id) => {
    const r = mount.dispatchLive(id);
    return { id, ok: r.ok === true, verdict: r.countingVerdict,
      owner: r.owner, ownerRoute: r.ownerRoute,
      issues: (r.ownerResult?.issues ?? []).slice(0, 3) };
  });
  const elapsedMs = Date.now() - t0;
  const summary = summarize326(rows);
  // 反例：空供数复跑 consumed/undetermined，须全部不再 consumed
  const empty = createLiveEntryMount({
    getSessionRole: () => archiveSessionRole(session),
    getCtx: () => ({ tradeDay: TRADE_DAY, now: Date.now(), roster }) });
  const counter = [...summary.consumed, ...summary.undetermined]
    .map((id) => ({ id,
      verdict: empty.dispatchLive(id).countingVerdict }));
  // 40 卡层（剔除样本池路由）
  const payload = cardPayload(table);
  const provenance = Object.fromEntries(Object.keys(payload).map((r) =>
    [r, { source: REAL_POOL_ROUTES.includes(r)
      ? 'eastmoney-push2ex 真实池 adapter-mapped（非后端候选真源）'
      : 'sina/tencent-free adapter-mapped',
      tradeDay: TRADE_DAY, quoteAt: cstMs(TRADE_DAY), kind: 'adapter-mapped',
      backendResponse: false }]));
  const cards = verifyRealCardsB({ tradeDay: TRADE_DAY,
    payloadByRoute: payload, provenance }, { session });
  const realPoolValued = cards.perCard.reduce((n, c) => n +
    c.indicators.valuedFields.filter((f) =>
      REAL_POOL_ROUTES.some((r) => f.startsWith(`${r} `))).length, 0);
  // 双源交叉 + 资金流与报价一致性（不一致如实登记不供数）
  const cross = supply.quotes
    .filter((q) => !supply.indexSymbols.includes(q.symbol))
    .map((q) => { const t = supply.tencent
      .find((x) => x.symbol === q.symbol);
      return { code: q.code, priceDiff: t ? +(q.price - t.price).toFixed(4)
        : null }; });
  const moneyFlowCheck = supply.moneyFlows.map((m) => {
    const q = supply.quotes.find((x) => x.name === m.name
      || m.name.includes(x.name) || x.name.includes(m.name));
    return { name: m.name, flowTrade: Number(m.trade),
      quotePrice: q?.price ?? null,
      diff: q ? +(Number(m.trade) - q.price).toFixed(4) : null,
      netamount: Number(m.netamount) };
  });
  return { fetchedAt, tradeDay: TRADE_DAY, injected, ids, rows,
    summary, counter, cards, realPoolValued, elapsedMs, cross,
    moneyFlowCheck,
    supplyFacts: { quotes: supply.quotes.length,
      stocks: supply.quotes.length - supply.indexSymbols.length,
      indices: supply.indexSymbols.length,
      zt: supply.ztPool.length, zb: supply.zbPool.length,
      dt: supply.dtPool.length, sectors: supply.sectors.length,
      sectorTop: [...supply.sectors].sort((a, b) =>
        b.changePct - a.changePct).slice(0, 3),
      dayK: supply.dayK.length, minK: supply.minK.length,
      weekK: supply.weekK.length, monthK: supply.monthK.length,
      lastDayK: supply.dayK.at(-1), bQuotes: bSupply.quotes,
      bDaily: bSupply.dailyBars, bGaps: bSupply.gaps },
    routesFed: Object.keys(table).sort(),
    cardRoutesFed: Object.keys(payload).sort() };
}

if (typeof process !== 'undefined' && process.argv?.[1]
    && import.meta.url === `file://${process.argv[1]}`) {
  const ledgerText = process.getBuiltinModule?.('fs')?.readFileSync(
    new URL('../../../docs/validation/' +
    'fayo-326-central-ledger-20261219.md', import.meta.url), 'utf8');
  const out = await runBatchB({ ledgerText });
  console.log(JSON.stringify({
    fetchedAt: out.fetchedAt, injected: out.injected,
    supplyFacts: out.supplyFacts, cross: out.cross,
    moneyFlowCheck: out.moneyFlowCheck,
    routesFed: out.routesFed, cardRoutesFed: out.cardRoutesFed,
    summary: out.summary, counter: out.counter,
    elapsedMs: out.elapsedMs,
    nearMiss: out.rows.filter((r) => r.id.startsWith('FD')
      && r.verdict === 'missing').map((r) =>
      `${r.id} issues=${JSON.stringify(r.issues)}`),
    cards: { ...out.cards, perCard: undefined,
      realPoolValued: out.realPoolValued,
      perCard: out.cards.perCard.map((c) => ({
        cardId: c.cardId, name: c.name, tier: c.tier,
        evidenceLevel: c.evidenceLevel, verdict: c.verdict,
        indicators: { total: c.indicators.total,
          valued: c.indicators.valued, missing: c.indicators.missing,
          undecided: c.indicators.undecided,
          valuedFields: c.indicators.valuedFields,
          undecidedFields: c.indicators.undecidedFields },
        note: { present: c.note.present.length,
          absent: c.note.absent.length },
        fed: c.routes.fed })) },
  }, null, 1));
}
