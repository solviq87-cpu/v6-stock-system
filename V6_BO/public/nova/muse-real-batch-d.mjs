import { archiveSessionRole } from './muse-wiring-permissions.mjs';
// 11 闭环机制 batch-d（2026-12-19）：绑定 consumed15
// （FD138/140/141/160/161/116/178/182/196/200/225/229/243/
// 024/025）+ FD173，不换任务。补 FD173 科创/北交分母：新浪
// hs_a 全A名册（含科创板 sh688/689、北交所 bj920）逐页实扫，
// 去重与源 count 对账完整、池行全在名册内，才把 matches
// coverage 供为全市场分母（totalScanned=totalStocks=名册数、
// completeForScope=true 指 adapter 名册报价扫描 scope 完整，
// liveCertified 恒 false，items 仍东财池 adapter-mapped，
// 非后端信号扫描真值，边界明示）。逐号组装证据包（规格/入口
// 派发判定/真实来源时点/空供数反例/边界），供中央裁决登记；
// 本模块不自报转完整、不签收。只 #1149 本地源，未推送未部署。
import { createLiveEntryMount } from './muse-live-entry.mjs';
import { TRADE_DAY, cstMs, fetchSupply, buildRouteTable }
  from './muse-real-batch-a.mjs';
import { fetchRealSupplyB } from './muse-real-cards-b.mjs';
import { mergeRouteTable } from './muse-real-batch-b.mjs';
import { fetchTencentBoardScan, enrichRouteTableC,
  crossCheckPools } from './muse-real-batch-c.mjs';
import { P2A_FDGET158 } from './muse-p2a-fdget158.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

export const BOUND_IDS = Object.freeze(['FD138', 'FD140', 'FD141',
  'FD160', 'FD161', 'FD116', 'FD178', 'FD182', 'FD196', 'FD200',
  'FD225', 'FD229', 'FD243', 'FD024', 'FD025', 'FD173']);
export const ROSTER_SCOPE = 'sina hs_a 全A名册报价扫描'
  + '（含科创板/北交所）adapter-mapped，非后端信号扫描';
const HEADERS = { 'User-Agent': 'Mozilla/5.0' };
const num = (v) => { if (v == null || (typeof v === 'string'
  && !v.trim())) return null;
  const n = Number(v); return Number.isFinite(n) ? n : null; };
const SINA = 'https://vip.stock.finance.sina.com.cn/quotes_service'
  + '/api/json_v2.php/Market_Center.';

// 名册行解析：形状异常整页不收（判定真源同口径）。
export function parseRosterPage(json) {
  if (!Array.isArray(json) || payloadRejection(json)) return null;
  const rows = [];
  for (const r of json) {
    if (!r || typeof r.symbol !== 'string'
      || !/^(sh|sz|bj)\d{6}$/.test(r.symbol)
      || r.code !== r.symbol.slice(2)
      || typeof r.name !== 'string' || !r.name
      || num(r.trade) == null || num(r.changepercent) == null)
      return null;
    rows.push({ symbol: r.symbol, code: r.code, name: r.name,
      price: num(r.trade), changePct: num(r.changepercent) });
  }
  return rows;
}

export function segmentOf(symbol) {
  if (/^bj/.test(symbol)) return 'bse';
  if (/^sh68[89]/.test(symbol)) return 'star';
  if (/^sz30/.test(symbol)) return 'cyb';
  return 'main';
}

// 名册汇总：按 symbol 去重，与源 count 对账才 complete；
// 科创/北交任一为零即不完整（防范围冒充全市场）。
export function summarizeRoster(rows, count) {
  const bySymbol = new Map();
  for (const r of Array.isArray(rows) ? rows : [])
    if (r && typeof r.symbol === 'string' && !bySymbol.has(r.symbol))
      bySymbol.set(r.symbol, r);
  const uniq = [...bySymbol.values()];
  const segments = { main: 0, cyb: 0, star: 0, bse: 0 };
  for (const r of uniq) segments[segmentOf(r.symbol)]++;
  return { count: Number.isSafeInteger(count) ? count : null,
    scanned: uniq.length, segments,
    complete: Number.isSafeInteger(count) && count > 0
      && uniq.length === count && segments.star > 0
      && segments.bse > 0,
    rows: uniq };
}

export async function fetchSinaFullRoster({ pageSize = 100,
  fetchFn = fetch, concurrency = 8 } = {}) {
  const countRes = await fetchFn(
    `${SINA}getHQNodeStockCount?node=hs_a`,
    { headers: HEADERS, signal: AbortSignal.timeout(20000) });
  if (!countRes.ok) throw new Error(`sina count HTTP ${countRes.status}`);
  const count = num(await countRes.json());
  if (!Number.isSafeInteger(count) || count <= 0)
    throw new Error('sina hs_a count 形状异常');
  const pages = Math.ceil(count / pageSize);
  const rows = [];
  for (let start = 1; start <= pages; start += concurrency) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(concurrency, pages - start + 1) },
        async (_, i) => {
          const page = start + i;
          const res = await fetchFn(`${SINA}getHQNodeData?page=${page}`
            + `&num=${pageSize}&sort=symbol&asc=1&node=hs_a`
            + '&symbol=&_s_r_a=page',
            { headers: HEADERS, signal: AbortSignal.timeout(30000) });
          if (!res.ok) throw new Error(`sina roster p${page} HTTP ${res.status}`);
          const parsed = parseRosterPage(await res.json());
          if (!parsed) throw new Error(`sina roster p${page} 形状异常`);
          return parsed;
        }));
    for (const p of batch) rows.push(...p);
  }
  const roster = summarizeRoster(rows, count);
  if (!roster.complete)
    throw new Error(`sina 名册不完整 ${roster.scanned}/${count}`
      + ` star=${roster.segments.star} bse=${roster.segments.bse}`);
  return roster;
}

// 纯函数富集（不改入参）：名册完整且池行全在名册内才供全市场
// coverage；任一不满足保持 batch-c 口径（completeForScope=false
// 或不供），FD173 如实 undetermined，不虚升。
export function enrichCoverageD(table, { roster, poolCodes = [] } = {}) {
  const out = structuredClone(
    table && typeof table === 'object' && !Array.isArray(table)
      ? table : {});
  const m = out['/api/v6/matches'];
  if (!roster?.complete || !m || !Array.isArray(m.items)
    || m.totalSignals !== m.items.length) return out;
  const inRoster = new Set(roster.rows.map((r) => r.code));
  const outside = poolCodes.filter((c) => !inRoster.has(c));
  if (outside.length) return out;
  m.totalScanned = roster.scanned;
  m.totalStocks = roster.count;
  m.hasMore = false;
  m.nextCursor = null;
  m.completeForScope = true;
  m.liveCertified = false;
  m.coverageScope = ROSTER_SCOPE;
  m.coverageSegments = { ...roster.segments };
  return out;
}

// 逐号证据包：规格+入口判定+反例+边界齐备且 consumed 才
// ready-for-central-adjudication；本包不自报转完整（中央登记
// 后才计 326 减少），缺项逐号列 lastStep。
export function buildEvidencePackages({ results, counter, source,
  tradeDay }) {
  const counterById = new Map((counter ?? []).map((c) => [c.id, c]));
  return BOUND_IDS.map((id) => {
    const spec = P2A_FDGET158.find((s) => s.id === id) ?? null;
    const r = (results ?? []).find((x) => x.id === id) ?? null;
    const empty = counterById.get(id) ?? null;
    const consumed = r?.verdict === 'consumed';
    const counterOk = empty != null && empty.verdict !== 'consumed';
    const ready = Boolean(spec && consumed && counterOk);
    return { id,
      spec: spec ? { route: spec.route, path: spec.path,
        type: spec.type, permission: spec.permission } : null,
      entry: 'createLiveEntryMount→injectRealPayloads→dispatchLive',
      verdict: r?.verdict ?? null, ok: r?.ok === true,
      issues: r?.issues ?? [],
      source, tradeDay,
      boundary: 'adapter-mapped 真实历史收盘，非后端回包、'
        + '非盘中实时、responseVerified=false、不签收',
      counterExample: empty
        ? { emptySupplyVerdict: empty.verdict, holds: counterOk }
        : null,
      adjudication: ready ? 'ready-for-central-adjudication'
        : 'not-ready',
      lastStep: ready
        ? '中央/主工程裁决登记（登记后才计转完整）'
        : !spec ? '规格缺失'
        : !consumed ? `入口判定 ${r?.verdict ?? '无结果'}，补供数/接线`
        : '空供数反例未成立，查假 consumed' };
  });
}

export async function runBatchD({ session } = {}) {
  const fetchedAt = new Date().toISOString();
  const supply = await fetchSupply();
  const bSupply = await fetchRealSupplyB();
  if (bSupply.status !== 'ok')
    throw new Error(`cards-B supply ${bSupply.status}: ${bSupply.note}`);
  const [scan, roster] = await Promise.all(
    [fetchTencentBoardScan(), fetchSinaFullRoster()]);
  const focus = supply.quotes.find((q) => q.code === supply.klineCode);
  const rosterFocus = roster.rows.find((r) => r.code === supply.klineCode);
  if (!focus || !rosterFocus
    || Math.abs(rosterFocus.price - focus.price) > 0.005)
    throw new Error('roster/quote 焦点股价格不一致，停供数');
  const poolCodes = [...supply.ztPool, ...supply.zbPool,
    ...supply.dtPool].map((r) => r.c);
  const flow = supply.moneyFlows.find((x) => x.name?.includes(focus.name));
  const flowWhy = flow && num(flow.netamount) != null
    ? `主力净流入 ${(num(flow.netamount) / 10000).toFixed(2)} 万元`
      + '（新浪 MoneyFlow 日级厂商分档，非盘中实时，adapter 组文）'
    : null;
  const quoteAt = focus.date && focus.time
    ? Date.parse(`${focus.date}T${focus.time}+08:00`) : null;
  const base = mergeRouteTable(buildRouteTable(supply), bSupply, {
    fetchedAtMs: Date.parse(fetchedAt), focusAmount: focus?.amount });
  const tableC = enrichRouteTableC(base, { scan, flowWhy, quoteAt });
  const table = enrichCoverageD(tableC, { roster, poolCodes });
  const rosterNames = {};
  for (const q of supply.quotes)
    if (!supply.indexSymbols.includes(q.symbol)) rosterNames[q.code] = q.name;
  for (const r of [...supply.ztPool, ...supply.zbPool])
    rosterNames[r.c] = r.n;
  const mkMount = () => createLiveEntryMount({
    getSessionRole: () => archiveSessionRole(session),
    getCtx: () => ({ tradeDay: TRADE_DAY, now: Date.now(),
      roster: rosterNames }) });
  const mount = mkMount();
  const injected = mount.injectRealPayloads(table, {
    source: 'sina/tencent/eastmoney-free adapter-mapped (batch-d)',
    tradeDay: TRADE_DAY, at: cstMs(TRADE_DAY, '16:00:00') });
  const results = BOUND_IDS.map((id) => {
    const r = mount.dispatchLive(id);
    return { id, ok: r.ok === true, verdict: r.countingVerdict,
      ownerRoute: r.ownerRoute,
      issues: (r.ownerResult?.issues ?? []).slice(0, 3) };
  });
  const empty = mkMount();
  const counter = BOUND_IDS.map((id) => ({ id,
    verdict: empty.dispatchLive(id).countingVerdict }));
  const packages = buildEvidencePackages({ results, counter,
    source: 'sina/tencent/eastmoney-free adapter-mapped (batch-d)',
    tradeDay: TRADE_DAY });
  return { fetchedAt, tradeDay: TRADE_DAY, injected, results, counter,
    packages,
    roster: { count: roster.count, scanned: roster.scanned,
      segments: roster.segments, complete: roster.complete,
      scope: ROSTER_SCOPE },
    scan: { total: scan.total, scanned: scan.scanned },
    poolCross: crossCheckPools(roster.rows,
      { zt: supply.ztPool, zb: supply.zbPool, dt: supply.dtPool }),
    matchesCoverage: { totalScanned: table['/api/v6/matches']?.totalScanned,
      totalStocks: table['/api/v6/matches']?.totalStocks,
      completeForScope: table['/api/v6/matches']?.completeForScope,
      coverageScope: table['/api/v6/matches']?.coverageScope },
    ready: packages.filter((p) => p.adjudication
      === 'ready-for-central-adjudication').map((p) => p.id),
    notReady: packages.filter((p) => p.adjudication !== 'ready-for-central-adjudication')
      .map((p) => ({ id: p.id, verdict: p.verdict, lastStep: p.lastStep })) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(JSON.stringify(await runBatchD(), null, 1));
}
