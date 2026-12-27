import { archiveSessionRole } from './muse-wiring-permissions.mjs';
// 任务A：扩真实历史供数批量验证 326（2026-12-19 周六，交易日
// 2026-12-18 收盘）。真实取数（零费用免费接口）：新浪多股报价+
// 五档/指数/日K/5分钟K/周K/月K/行业板块/主力日级 MoneyFlow，
// 腾讯报价交叉核对，东财 push2ex 涨停/炸板/跌停池。经正式入口
// createLiveEntryMount→injectRealPayloads→dispatchLive 逐项跑 326。
// 字段映射按契约补齐 key/name/priceType/at/tradeDay/单位；来源
// 标注 adapter-mapped，不冒充后端回包；缺失不填零（K线成交额
// 仅末行真实 reported，其余 null 不估算）；池成员资格未经后端
// 候选真源核验，consumed≠转完整，签收新增 0。不合并、不部署。
import { createLiveEntryMount } from './muse-live-entry.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

export const TRADE_DAY = '2026-12-18';
const CST = 8 * 3600000;
export const cstMs = (day, hms = '15:00:00') =>
  Date.parse(`${day}T${hms}Z`) - CST;
// batch91: 空串/null 不得 Number() 强转成 0 冒充真实零值
const num = (v) => { if (v == null || (typeof v === 'string' &&
  !v.trim())) return null;
  const n = Number(v); return Number.isFinite(n) ? n : null; };
const SYM_OK = /^(sh|sz|bj)\d{6}$/;
const HEADERS = { Referer: 'https://finance.sina.com.cn/',
  'User-Agent': 'Mozilla/5.0' };

async function fetchText(url, encoding = 'utf-8') {
  const r = await fetch(url, { headers: HEADERS,
    signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${url} HTTP ${r.status}`);
  const buf = await r.arrayBuffer();
  return new TextDecoder(encoding).decode(buf);
}
const fetchJson = async (url) => JSON.parse(await fetchText(url));

// 新浪报价行：名称,今开,昨收,现价,高,低,买一,卖一,量(股),额(元),
// 买五档(量,价)×5,卖五档(量,价)×5,日期,时间,...
export function parseSinaQuoteLine(symbol, body) {
  if (!SYM_OK.test(symbol ?? '')) return null;
  const p = String(body ?? '').split(',');
  if (p.length < 32 || !p[0]) return null;
  const book = (start) => Array.from({ length: 5 }, (_, i) => ({
    volume: num(p[start + i * 2]), price: num(p[start + i * 2 + 1]) }));
  return { symbol, code: symbol.slice(2), name: p[0],
    open: num(p[1]), prevClose: num(p[2]), price: num(p[3]),
    high: num(p[4]), low: num(p[5]), volume: num(p[8]),
    amount: num(p[9]), bid5: book(10), ask5: book(20),
    date: p[30], time: p[31] };
}
export function parseSinaQuotes(text) {
  const out = [];
  for (const m of String(text).matchAll(/hq_str_(\w+)="([^"]*)"/g)) {
    const q = parseSinaQuoteLine(m[1], m[2]);
    if (q) out.push(q);
  }
  return out;
}
// 腾讯报价：~分隔，3现价 4昨收 5今开 6量(手) 30时间 33高 34低
// 37额(万)；五档 9-18 买(价,量手) 19-28 卖。
export function parseTencentQuotes(text) {
  const out = [];
  for (const m of String(text).matchAll(/v_(\w+)="([^"]*)"/g)) {
    const p = m[2].split('~');
    if (p.length < 38) continue;
    // batch91: 行内代码与 symbol 矛盾为串股,整行剔除
    if (!SYM_OK.test(m[1]) || p[2] !== m[1].slice(2)) continue;
    out.push({ symbol: m[1], code: p[2], name: p[1],
      price: num(p[3]), prevClose: num(p[4]), open: num(p[5]),
      volumeLots: num(p[6]), high: num(p[33]), low: num(p[34]),
      amountWan: num(p[37]), stamp: p[30] });
  }
  return out;
}

// 契约 observation：key/name/priceType/at/tradeDay/单位齐备。
export function quoteObservation(q, source = 'sina-free') {
  if (!q || typeof q !== 'object') return null;
  const pos = v => typeof v === 'number' && Number.isFinite(v) && v > 0;
  return { key: q.code, code: q.code, name: q.name,
    priceType: 'close', price: q.price, open: q.open,
    high: q.high, low: q.low, prevClose: q.prevClose,
    // batch91: 价格/昨收域外不算涨跌幅(此前 price=null 算出 -100%)
    changePct: pos(q.price) && pos(q.prevClose)
      ? +(((q.price - q.prevClose) / q.prevClose) * 100).toFixed(4)
      : null,
    volume: q.volume, volumeUnit: 'shares',
    amount: q.amount, amountUnit: 'CNY',
    bid5: q.bid5, ask5: q.ask5,
    at: cstMs(q.date, q.time), tradeDay: q.date, date: q.date,
    source };
}
const candidateRow = (q) => ({ code: q.code, name: q.name,
  price: q.price, changePct: quoteObservation(q).changePct,
  volume: q.volume, volumeUnit: 'shares',
  amount: q.amount, amountUnit: 'CNY', tradeDay: q.date,
  currentCardObservation: { quote: quoteObservation(q) } });
// 涨停/炸板/跌停池行（东财 push2ex）：p 为价格×1000。
const poolRow = (r) => ({ code: r.c, name: r.n,
  price: num(r.p) != null && num(r.p) > 0 ? r.p / 1000 : null,
  changePct: r.zdp, amount: r.amount, amountUnit: 'CNY',
  turnoverRate: r.hs, sector: r.hybk, tradeDay: TRADE_DAY,
  ...(r.lbc !== undefined ? { limitUpDays: r.lbc } : {}),
  ...(r.fbt !== undefined ? { firstSealTime: r.fbt } : {}),
  ...(r.zbc !== undefined ? { breakCount: r.zbc } : {}),
  source: 'eastmoney-push2ex-pool' });
const sealMs = (fbt) => {
  const s = String(fbt).padStart(6, '0');
  return cstMs(TRADE_DAY, `${s.slice(0, 2)}:${s.slice(2, 4)}:${s.slice(4, 6)}`);
};

export function buildRouteTable(s) {
  if (!s || typeof s !== 'object') s = {};
  for (const k of ['quotes', 'indexSymbols', 'ztPool', 'zbPool', 'dayK'])
    if (!Array.isArray(s[k])) s = { ...s, [k]: [] };
  // 判定真源：信封被拒绝/锁定的报价行不进路由表冒充真实供数。
  // batch91: 同 symbol 重复报价只留首行,不重复计入池/榜单
  const seenSym = new Set();
  const live = s.quotes.filter((q) => q && !payloadRejection(q) &&
    !seenSym.has(q.symbol) && seenSym.add(q.symbol));
  const stocks = live.filter((q) => !s.indexSymbols.includes(q.symbol));
  const indices = live.filter((q) => s.indexSymbols.includes(q.symbol));
  const zt = s.ztPool.map(poolRow);
  const zb = s.zbPool.map(poolRow);
  const src = { source: 'sina/tencent/eastmoney-free adapter-mapped',
    tradeDay: TRADE_DAY };
  // K线行：成交额仅 2026-12-18 末行有新浪报价真实额（reported），
  // 其余行 amount=null 如实缺失，不以 close×volume 估算冒充。
  const dayQuote = stocks.find((q) => q.code === s.klineCode);
  const klineRows = s.dayK.map((r) => ({ code: s.klineCode,
    date: r.day, open: num(r.open), high: num(r.high),
    low: num(r.low), close: num(r.close), volume: num(r.volume),
    volumeUnit: 'shares',
    // batch91: 成交额只挂同日报价,异日报价额不冒充当日 reported
    amount: r.day === TRADE_DAY && dayQuote?.date === TRADE_DAY
      ? dayQuote.amount : null,
    amountUnit: 'CNY',
    amountMethod: r.day === TRADE_DAY && dayQuote?.date === TRADE_DAY
      ? 'reported' : null }));
  return {
    '/api/state': { ...src,
      dashboard: { indices: indices.map((q) => quoteObservation(q)),
        rows: stocks.map(candidateRow) },
      opportunityRadar: { items: zt.slice(0, 20).map((r) => ({
        code: r.code, name: r.name, type: 'limit-up',
        at: sealMs(r.firstSealTime), tradeDay: TRADE_DAY,
        severity: (r.limitUpDays ?? 1) >= 2 ? 'high' : 'normal',
        price: r.price, changePct: r.changePct, sector: r.sector,
        source: r.source })) } },
    '/api/quant-picks': { ...src, items: stocks.map(candidateRow),
      count: stocks.length },
    '/api/auction-resonance': { ...src,
      items: stocks.slice(0, 8).map(candidateRow),
      count: Math.min(8, stocks.length) },
    '/api/intraday-strong': { ...src,
      items: [...stocks].sort((a, b) =>
        quoteObservation(b).changePct - quoteObservation(a).changePct)
        .slice(0, 8).map(candidateRow),
      count: Math.min(8, stocks.length) },
    '/api/shortline': { ...src, candidates: zt },
    // totalSignals 为真实行数派生；totalScanned/totalStocks 是后端
    // 全市场扫描真值，池数据无从得知，不臆造（FD173 如实 undetermined）。
    '/api/v6/matches': { ...src, items: [...zt, ...zb],
      totalSignals: zt.length + zb.length },
    '/api/wash-trend': { ...src, items: zb, count: zb.length },
    '/api/fast-stock-moves/watch': { ...src,
      items: [...zt].sort((a, b) => a.firstSealTime - b.firstSealTime)
        .slice(0, 10).map((r) => ({ code: r.code, name: r.name,
          price: r.price, changePct: r.changePct,
          firstSealTime: r.firstSealTime, tradeDay: TRADE_DAY })) },
    '/api/kline': { ...src, code: s.klineCode, rows: klineRows },
  };
}

const STOCK_SYMBOLS = ['sh600000', 'sz000001', 'sz300750', 'sh600519',
  'sh601318', 'sz002594', 'sh600036', 'sz000858', 'sh601899',
  'sz002415', 'sh688981', 'sz300059'];
const INDEX_SYMBOLS = ['sh000001', 'sz399001', 'sz399006', 'sh000300',
  'sh000688'];
const poolUrl = (kind, sort) =>
  `https://push2ex.eastmoney.com/getTopic${kind}Pool?ut=` +
  '7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0' +
  `&pagesize=200&sort=${sort}&date=20261218`;
const sinaK = (symbol, scale, len) =>
  'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/' +
  `CN_MarketData.getKLineData?symbol=${symbol}&scale=${scale}` +
  `&ma=no&datalen=${len}`;

export async function fetchSupply() {
  const all = [...STOCK_SYMBOLS, ...INDEX_SYMBOLS];
  const [sinaText, tencentText, dayK, minK, weekK, monthK,
    zt, zb, dt, sectorText, ...moneyFlows] = await Promise.all([
    fetchText(`https://hq.sinajs.cn/list=${all.join(',')}`, 'gbk'),
    fetchText(`https://qt.gtimg.cn/q=${all.join(',')}`, 'gbk'),
    fetchJson(sinaK('sh600000', 240, 30)),
    fetchJson(sinaK('sh600000', 5, 60)),
    fetchJson(sinaK('sh600000', 1680, 12)),
    fetchJson(sinaK('sh600000', 7200, 12)),
    fetchJson(poolUrl('ZT', 'fbt%3Aasc')),
    fetchJson(poolUrl('ZB', 'fbt%3Aasc')),
    fetchJson(poolUrl('DT', 'fund%3Aasc')),
    fetchText('https://vip.stock.finance.sina.com.cn/q/view/newSinaHy.php',
      'gbk'),
    ...['sh600000', 'sz300750', 'sh600519'].map((c) => fetchJson(
      'https://vip.stock.finance.sina.com.cn/quotes_service/api/' +
      `json_v2.php/MoneyFlow.ssi_ssfx_flzjtj?daima=${c}`)),
  ]);
  const sectors = [...sectorText.matchAll(/"([^"]+)":"([^"]+)"/g)]
    .map((m) => m[2].split(','))
    .filter((p) => p.length >= 9)
    .map((p) => ({ key: p[0], name: p[1], count: num(p[2]),
      changePct: num(p[5]), volume: num(p[6]), amount: num(p[7]),
      leader: p[12] ?? null }));
  return { quotes: parseSinaQuotes(sinaText),
    tencent: parseTencentQuotes(tencentText),
    indexSymbols: INDEX_SYMBOLS, klineCode: '600000',
    dayK, minK, weekK, monthK,
    ztPool: zt?.data?.pool ?? [], zbPool: zb?.data?.pool ?? [],
    dtPool: dt?.data?.pool ?? [], sectors, moneyFlows };
}

export function parseLedgerIds(md) {
  const ids = [];
  for (const line of String(md).split('\n')) {
    const m = line.match(/^\| ([A-Za-z0-9][A-Za-z0-9.]*) \| (?:已接可达|隔离层) \|/);
    if (m) ids.push(m[1]);
  }
  return [...new Set(ids)];
}

export async function runBatchA({ ledgerText, session } = {}) {
  const supply = await fetchSupply();
  const table = buildRouteTable(supply);
  const roster = {};
  // roster 以裸代码为键：上证指数 000001 与平安银行 000001 撞键，
  // 指数不得入 roster 覆盖个股（实测串股误判根因）。
  for (const q of supply.quotes)
    if (!supply.indexSymbols.includes(q.symbol)) roster[q.code] = q.name;
  for (const r of [...supply.ztPool, ...supply.zbPool]) roster[r.c] = r.n;
  const mount = createLiveEntryMount({
    getSessionRole: () => archiveSessionRole(session),
    getCtx: () => ({ tradeDay: TRADE_DAY,
      now: Date.now(), roster }) });
  const injected = mount.injectRealPayloads(table, {
    source: 'sina/tencent/eastmoney-free adapter-mapped',
    tradeDay: TRADE_DAY, at: cstMs(TRADE_DAY, '16:00:00') });
  // 中央集成:本模块经 hub 传递依赖进浏览器,不得静态/动态引用
  // Node 内置模块;台账文本由 Node 侧调用方读入传入,缺失如实抛错。
  if (typeof ledgerText !== 'string' || !ledgerText)
    throw new Error('runBatchA 须由调用方传入 ledgerText(326中央台账文本)');
  const md = ledgerText;
  const ids = parseLedgerIds(md);
  const t0 = Date.now();
  const rows = ids.map((id) => {
    const r = mount.dispatchLive(id);
    return { id, ok: r.ok === true, verdict: r.countingVerdict,
      owner: r.owner, ownerRoute: r.ownerRoute,
      issues: r.ownerResult?.issues ?? [] };
  });
  const byVerdict = {};
  for (const r of rows) byVerdict[r.verdict] = (byVerdict[r.verdict] ?? 0) + 1;
  // 双源交叉核对（新浪 vs 腾讯同股现价/量/额）
  const cross = supply.quotes
    .filter((q) => !supply.indexSymbols.includes(q.symbol))
    .map((q) => { const t = supply.tencent
      .find((x) => x.symbol === q.symbol);
      return { code: q.code, sinaPrice: q.price,
        tencentPrice: t?.price ?? null,
        priceDiff: t ? +(q.price - t.price).toFixed(4) : null,
        sinaVolume: q.volume,
        tencentVolumeShares: t ? (t.volumeLots === q.volume
          ? t.volumeLots : t.volumeLots * 100) : null,
        sinaAmount: q.amount,
        tencentAmount: t ? t.amountWan * 10000 : null }; });
  return { supply, injected, ids, rows, byVerdict,
    elapsedMs: Date.now() - t0, cross,
    consumed: rows.filter((r) => r.verdict === 'consumed'),
    okRows: rows.filter((r) => r.ok) };
}

if (typeof process !== 'undefined' && process.argv?.[1]
    && import.meta.url === `file://${process.argv[1]}`) {
  const fs = process.getBuiltinModule?.('fs');
  const ledgerText = fs?.readFileSync(new URL('../../../docs/validation/' +
    'fayo-326-central-ledger-20261219.md', import.meta.url), 'utf8');
  const out = await runBatchA({ ledgerText });
  const s = out.supply;
  console.log(JSON.stringify({
    injected: out.injected,
    supply: { quotes: s.quotes.length,
      stocks: s.quotes.length - s.indexSymbols.length,
      indices: s.indexSymbols.length,
      dayK: s.dayK.length, minK: s.minK.length,
      weekK: s.weekK.length, monthK: s.monthK.length,
      lastDayK: s.dayK.at(-1), lastMinK: s.minK.at(-1),
      lastWeekK: s.weekK.at(-1), lastMonthK: s.monthK.at(-1),
      zt: s.ztPool.length, zb: s.zbPool.length, dt: s.dtPool.length,
      sectors: s.sectors.length,
      sectorTop: [...s.sectors].sort((a, b) =>
        b.changePct - a.changePct).slice(0, 3),
      moneyFlows: s.moneyFlows.map((m) => ({ name: m.name,
        netamount: m.netamount, r0: m.r0, trade: m.trade })) },
    cross: out.cross,
    total: out.rows.length, byVerdict: out.byVerdict,
    ok: out.okRows.map((r) => r.id),
    consumed: out.consumed.map((r) => r.id),
    elapsedMs: out.elapsedMs,
    b4: out.rows.filter((r) => r.id.startsWith('FD'))
      .map((r) => `${r.id}=${r.verdict}`),
    nonMissing: out.rows.filter((r) =>
      !['missing', 'classified', 'classified-isolated-contract',
        'incomplete-denominator'].includes(r.verdict))
      .map((r) => `${r.id}=${r.verdict}`),
  }, null, 1));
}
