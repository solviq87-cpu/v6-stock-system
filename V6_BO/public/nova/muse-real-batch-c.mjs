import { archiveSessionRole } from './muse-wiring-permissions.mjs';
// 11 下一波：326 真实历史批量验证推进（2026-12-19 周六，交易日
// 2026-12-18 收盘）。在批次 b（consumed 15 / undetermined 1 /
// missing 79 / rejected 84 / incomplete-denominator 30 /
// classified 117）基础上补真实可派生供数，不冒充后端真值：
// ①腾讯 aStock 榜单全分页真实扫描（沪深主板+创业板，实测不含
// 科创板/北交所，范围如实标注）→ dashboard.mood.upRatio 广度
// （涨/跌/平家数复算）+ matches coverage 分母（totalScanned/
// totalStocks 为适配器扫描真值，completeForScope=false：扫描
// 范围窄于全市场且信号池含科创板行，FD173 不因此冒充 consumed）；
// ②kline dataQuality.amountMethod/quoteAt/learningEligible
// （末行额 reported、其余 null，学习资格如实 false）；
// ③analyze.flowWhy 由新浪 MoneyFlow 日级净额真实值组文（厂商
// 分档、非盘中实时，明示）。池行与扫描行名称/价格交叉核验。
// consumed≠转完整；ok/签收如实报；未合并未部署零新增费用。
import { createLiveEntryMount } from './muse-live-entry.mjs';
import { TRADE_DAY, cstMs, fetchSupply, buildRouteTable,
  parseLedgerIds } from './muse-real-batch-a.mjs';
import { fetchRealSupplyB, verifyRealCardsB }
  from './muse-real-cards-b.mjs';
import { mergeRouteTable, cardPayload, summarize326,
  REAL_POOL_ROUTES } from './muse-real-batch-b.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

export const SCAN_SCOPE = 'tencent-aStock（沪深主板+创业板，'
  + '不含科创板/北交所）';
const HEADERS = { 'User-Agent': 'Mozilla/5.0' };
const num = (v) => { if (v == null || (typeof v === 'string'
  && !v.trim())) return null;
  const n = Number(v); return Number.isFinite(n) ? n : null; };

// 单页解析：信封拒绝/形状异常整页不收（判定真源）。
export function parseBoardRankPage(json) {
  if (!json || typeof json !== 'object' || payloadRejection(json)
    || json.code !== 0 || !json.data
    || !Array.isArray(json.data.rank_list)
    || !Number.isSafeInteger(json.data.total) || json.data.total < 0)
    return null;
  const rows = [];
  for (const r of json.data.rank_list) {
    if (!r || typeof r.code !== 'string'
      || !/^(sh|sz|bj)\d{6}$/.test(r.code)
      || typeof r.name !== 'string' || !r.name
      || num(r.zxj) == null || num(r.zdf) == null) return null;
    rows.push({ symbol: r.code, code: r.code.slice(2), name: r.name,
      price: num(r.zxj), changePct: num(r.zdf) });
  }
  return { total: json.data.total, rows };
}

// 扫描汇总：去重后须与源 total 对账才算完整扫描；广度只数
// changePct 非空行，upRatio=涨家数/有效样本×100（百分点）。
export function summarizeScan(rows, total) {
  const byCode = new Map();
  for (const r of Array.isArray(rows) ? rows : [])
    if (r && typeof r.code === 'string' && !byCode.has(r.code))
      byCode.set(r.code, r);
  const uniq = [...byCode.values()];
  const valid = uniq.filter((r) => num(r.changePct) != null);
  const up = valid.filter((r) => r.changePct > 0).length;
  const down = valid.filter((r) => r.changePct < 0).length;
  const flat = valid.length - up - down;
  return { total: Number.isSafeInteger(total) ? total : null,
    scanned: uniq.length,
    complete: Number.isSafeInteger(total) && total > 0
      && uniq.length === total,
    sampleSize: valid.length, upCount: up, downCount: down,
    flatCount: flat,
    upRatio: valid.length
      ? Math.round((up / valid.length) * 100 * 10000) / 10000 : null,
    prefixes: [...new Set(uniq.map((r) => r.code.slice(0, 3)))].sort(),
    rows: uniq };
}

export async function fetchTencentBoardScan({ pageSize = 200,
  fetchFn = fetch } = {}) {
  const rows = []; let total = null;
  for (let offset = 0; ; offset += pageSize) {
    const url = 'https://proxy.finance.qq.com/cgi/cgi-bin/rank/hs/'
      + `getBoardRankList?board_code=aStock&sort_type=price`
      + `&direct=down&offset=${offset}&count=${pageSize}`;
    const res = await fetchFn(url, { headers: HEADERS,
      signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`tencent rank HTTP ${res.status}`);
    const page = parseBoardRankPage(await res.json());
    if (!page) throw new Error(`tencent rank page offset=${offset} 形状异常`);
    if (total === null) total = page.total;
    else if (page.total !== total)
      throw new Error(`tencent rank total 漂移 ${total}->${page.total}`);
    rows.push(...page.rows);
    if (offset + page.rows.length >= total || !page.rows.length) break;
  }
  const scan = summarizeScan(rows, total);
  if (!scan.complete)
    throw new Error(`tencent rank 扫描不完整 ${scan.scanned}/${total}`);
  return scan;
}

// 池行（东财 push2ex 原始行）与扫描行交叉核：名称/价格一致才计。
export function crossCheckPools(scanRows, pools) {
  const byCode = new Map((scanRows ?? []).map((r) => [r.code, r]));
  const out = {};
  for (const [name, pool] of Object.entries(pools ?? {})) {
    const rows = Array.isArray(pool) ? pool : [];
    let inScan = 0, nameOk = 0, priceOk = 0; const outside = [];
    for (const r of rows) {
      const s = byCode.get(r?.c);
      if (!s) { outside.push(r?.c ?? null); continue; }
      inScan++;
      if (s.name === r.n) nameOk++;
      if (num(r.p) != null && Math.abs(s.price - r.p / 1000) < 0.005)
        priceOk++;
    }
    out[name] = { total: rows.length, inScan, nameOk, priceOk, outside };
  }
  return out;
}

// 纯函数富集（不改入参）：只在扫描完整对账时供广度/coverage；
// completeForScope 恒 false（范围窄于全市场，见文件头），
// hasMore=false/nextCursor=null 只声明本载荷 items 已全量供给。
export function enrichRouteTableC(table, { scan, flowWhy = null,
  quoteAt = null } = {}) {
  const out = structuredClone(
    table && typeof table === 'object' && !Array.isArray(table)
      ? table : {});
  for (const [route, v] of Object.entries(out))
    if (payloadRejection(v)) delete out[route];
  if (scan?.complete && scan.upRatio !== null && out['/api/state']) {
    out['/api/state'].dashboard = {
      ...(out['/api/state'].dashboard ?? {}),
      mood: { upRatio: scan.upRatio },
      breadth: { upCount: scan.upCount, downCount: scan.downCount,
        flatCount: scan.flatCount, sampleSize: scan.sampleSize,
        scope: SCAN_SCOPE, source: 'tencent-rank adapter-computed',
        tradeDay: TRADE_DAY } };
  }
  const m = out['/api/v6/matches'];
  if (scan?.complete && m && Array.isArray(m.items)
    && m.totalSignals === m.items.length) {
    m.totalScanned = scan.scanned;
    m.totalStocks = scan.total;
    m.hasMore = false;
    m.nextCursor = null;
    m.completeForScope = false;
    m.liveCertified = false;
    m.coverageScope = SCAN_SCOPE;
  }
  const k = out['/api/kline'];
  if (k && Array.isArray(k.rows) && k.rows.length) {
    const last = k.rows.at(-1);
    k.dataQuality = { ...(k.dataQuality ?? {}),
      ...(last?.amount != null && last?.amountMethod === 'reported'
        ? { amountMethod: 'reported' } : {}),
      ...(Number.isFinite(quoteAt) ? { quoteAt } : {}),
      // 59/60 行成交额 null + 未复权口径：不入学习样本，如实 false
      learningEligible: false };
  }
  if (out['/api/analyze'] && typeof flowWhy === 'string' && flowWhy)
    out['/api/analyze'].flowWhy = flowWhy;
  return out;
}

export async function runBatchC({ ledgerText, session } = {}) {
  const fetchedAt = new Date().toISOString();
  const supply = await fetchSupply();
  const bSupply = await fetchRealSupplyB();
  if (bSupply.status !== 'ok')
    throw new Error(`cards-B supply ${bSupply.status}: ${bSupply.note}`);
  const scan = await fetchTencentBoardScan();
  const focus = supply.quotes.find((q) => q.code === supply.klineCode);
  // 扫描行与新浪报价同股交叉：焦点股价格须一致，否则整批停
  const scanFocus = scan.rows.find((r) => r.code === supply.klineCode);
  if (!focus || !scanFocus || Math.abs(scanFocus.price - focus.price) > 0.005)
    throw new Error('scan/quote 焦点股价格不一致，停供数');
  const flow = supply.moneyFlows.find((x) => x.name?.includes(focus.name));
  const flowWhy = flow && num(flow.netamount) != null
    ? `主力净流入 ${(num(flow.netamount) / 10000).toFixed(2)} 万元`
      + '（新浪 MoneyFlow 日级厂商分档，非盘中实时，adapter 组文）'
    : null;
  const quoteAt = focus.date && focus.time
    ? Date.parse(`${focus.date}T${focus.time}+08:00`) : null;
  const base = mergeRouteTable(buildRouteTable(supply), bSupply, {
    fetchedAtMs: Date.parse(fetchedAt), focusAmount: focus?.amount });
  const table = enrichRouteTableC(base, { scan, flowWhy, quoteAt });
  const roster = {};
  for (const q of supply.quotes)
    if (!supply.indexSymbols.includes(q.symbol)) roster[q.code] = q.name;
  for (const r of [...supply.ztPool, ...supply.zbPool]) roster[r.c] = r.n;
  const mount = createLiveEntryMount({
    getSessionRole: () => archiveSessionRole(session),
    getCtx: () => ({ tradeDay: TRADE_DAY, now: Date.now(), roster }) });
  const injected = mount.injectRealPayloads(table, {
    source: 'sina/tencent/eastmoney-free adapter-mapped (batch-c)',
    tradeDay: TRADE_DAY, at: cstMs(TRADE_DAY, '16:00:00') });
  if (typeof ledgerText !== 'string' || !ledgerText)
    throw new Error('runBatchC 须由调用方传入 ledgerText(326中央台账文本)');
  const md = ledgerText;
  const ids = parseLedgerIds(md);
  const t0 = Date.now();
  const rows = ids.map((id) => {
    const r = mount.dispatchLive(id);
    return { id, ok: r.ok === true, verdict: r.countingVerdict,
      ownerRoute: r.ownerRoute,
      issues: (r.ownerResult?.issues ?? []).slice(0, 3) };
  });
  const summary = summarize326(rows);
  const empty = createLiveEntryMount({
    getSessionRole: () => archiveSessionRole(session),
    getCtx: () => ({ tradeDay: TRADE_DAY, now: Date.now(), roster }) });
  const counter = [...summary.consumed, ...summary.undetermined]
    .map((id) => ({ id,
      verdict: empty.dispatchLive(id).countingVerdict }));
  const payload = cardPayload(table);
  const provenance = Object.fromEntries(Object.keys(payload).map((r) =>
    [r, { source: REAL_POOL_ROUTES.includes(r)
      ? 'eastmoney-push2ex 真实池 adapter-mapped（非后端候选真源）'
      : 'sina/tencent-free adapter-mapped（含 aStock 扫描广度）',
      tradeDay: TRADE_DAY, quoteAt: cstMs(TRADE_DAY),
      kind: 'adapter-mapped', backendResponse: false }]));
  const cards = verifyRealCardsB({ tradeDay: TRADE_DAY,
    payloadByRoute: payload, provenance }, { session });
  return { fetchedAt, tradeDay: TRADE_DAY, injected, summary, counter,
    elapsedMs: Date.now() - t0, cards,
    scan: { total: scan.total, scanned: scan.scanned,
      sampleSize: scan.sampleSize, upCount: scan.upCount,
      downCount: scan.downCount, flatCount: scan.flatCount,
      upRatio: scan.upRatio, prefixes: scan.prefixes, scope: SCAN_SCOPE },
    poolCross: crossCheckPools(scan.rows,
      { zt: supply.ztPool, zb: supply.zbPool, dt: supply.dtPool }),
    flowWhy, fd173: rows.find((r) => r.id === 'FD173'),
    routesFed: Object.keys(table).sort() };
}

if (typeof process !== 'undefined' && process.argv?.[1]
    && import.meta.url === `file://${process.argv[1]}`) {
  const ledgerText = process.getBuiltinModule?.('fs')?.readFileSync(
    new URL('../../../docs/validation/' +
    'fayo-326-central-ledger-20261219.md', import.meta.url), 'utf8');
  const out = await runBatchC({ ledgerText });
  console.log(JSON.stringify({ ...out,
    cards: { ...out.cards, perCard: out.cards.perCard.map((c) => ({
      cardId: c.cardId, verdict: c.verdict,
      valued: c.indicators.valued, total: c.indicators.total,
      missing: c.indicators.missing, undecided: c.indicators.undecided,
      valuedFields: c.indicators.valuedFields })) } }, null, 1));
}
