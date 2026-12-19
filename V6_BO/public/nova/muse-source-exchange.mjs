// 交易所及官方公开数据隔离适配器（2026-12-19 周末低频探活）。
// 定位: 备用校验/盘后核对, 不是盘中主链。五源均无面向个人的
// 免费实时行情授权: 沪深北交易信息归交易所所有, 未经许可不得
// 发布/使用/传播; 实时 Level-1/2 经上证所信息/深证信息/中投信
// 牌照收费; 中证指数实时/延时转发须授权; 巨潮仅非商业浏览下载。
// 本模块只解析官网网页自身公开 JSON（单只/单页/单指数）, 本地
// 护栏限频+限量, 不批量扫全市场, 不绕反爬/登录/付费墙, 不转发。
// 缺失保持 null 不填零; 时点不明/过期一律 undetermined/stale,
// 不拿旧值冒充实时。盘中延迟未经交易时段验收。
import { payloadRejection } from './muse-wiring-state.mjs';
export const EXCHANGE_SOURCE = 'exchange-official-web';
export const EXCHANGE_LIMITS = Object.freeze({
  // 官方均未公布个人程序化调用频率/批量上限: null=未公布,非无限额。
  officialRateLimit: null, officialBatchMax: null,
  localMinIntervalMs: 2000, // 本地护栏,非官方承诺
  localMaxPageSize: 30, localMaxBody: 2 * 1024 * 1024,
  intradayPrimary: false, // 授权+稳定性均不满足盘中主链
});
const und = (note, extra = {}) => ({ status: 'undetermined', note,
  source: EXCHANGE_SOURCE, ...extra });
const num = v => { const n = typeof v === 'string' && v.trim() !== ''
  ? Number(v) : v; return (typeof n === 'number' && Number.isFinite(n))
  ? n : null; };
const CODE6 = /^\d{6}$/;
function parseJson(p) {
  let v = p;
  if (typeof p === 'string') { try { v = JSON.parse(p); } catch { return null; } }
  // 判定真源：拒绝信封不进入各 parse*，统一按 shape-invalid 处理。
  return payloadRejection(v) ? null : v;
}

// 上交所官网行情页快照 yunhq snap: 位置数组(字段顺序为网页契约,
// fields 参数实测被忽略,不得依赖)。snap=[名称,前收,开,高,低,最新,
// 涨跌额,涨跌幅%,成交量,成交额,?, ?, ?,买五[[价,量]..],卖五[[价,量]..]]
// 量单位未在回包标注: 原样保留 rawVolume 不猜股/手。date/time 为
// 上游时点(YYYYMMDD/HHMMSS, Asia/Shanghai), 周末回上一交易日收盘。
export function parseSseSnap(payload, { expectedCode, now = Date.now(),
    maxAgeMs = null } = {}) {
  const p = parseJson(payload);
  if (!p || typeof p !== 'object' || !CODE6.test(p.code ?? '') ||
      !Array.isArray(p.snap) || p.snap.length < 15)
    return { status: 'invalid', note: 'sse-snap-shape-invalid', row: null };
  if (expectedCode && p.code !== expectedCode)
    return { status: 'invalid', note: 'sse-snap-code-mismatch-cross-stock',
      row: null };
  const s = p.snap;
  const levels = a => Array.isArray(a) ? a.slice(0, 5).map(x =>
    Array.isArray(x) ? { price: num(x[0]), qty: num(x[1]) }
      : { price: null, qty: null }) : [];
  const row = { code: p.code, name: typeof s[0] === 'string' ? s[0] : null,
    prevClose: num(s[1]), open: num(s[2]), high: num(s[3]), low: num(s[4]),
    last: num(s[5]), change: num(s[6]), changePct: num(s[7]),
    rawVolume: num(s[8]), amountCny: num(s[9]),
    bids: levels(s[13]), asks: levels(s[14]),
    tradeDate: /^\d{8}$/.test(String(p.date ?? '')) ? String(p.date) : null,
    tradeTime: /^\d{5,6}$/.test(String(p.time ?? ''))
      ? String(p.time).padStart(6, '0') : null,
    kind: 'exchange-webpage-snapshot', source: 'sse-yunhq-web' };
  if ((row.last != null && row.last < 0) ||
      (row.high != null && row.low != null && row.high < row.low) ||
      (row.amountCny != null && row.amountCny < 0))
    return { status: 'invalid', note: 'sse-snap-fields-inconsistent', row: null };
  row.missingFields = ['last', 'prevClose', 'amountCny']
    .filter(k => row[k] == null);
  // 无日期时点不得判新鲜; age 仅在调用方给 maxAgeMs 且能算时判定。
  let at = null;
  if (row.tradeDate && row.tradeTime) {
    const d = row.tradeDate, t = row.tradeTime;
    at = Date.parse(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}T` +
      `${t.slice(0,2)}:${t.slice(2,4)}:${t.slice(4,6)}+08:00`);
    if (!Number.isFinite(at)) at = null;
  }
  row.at = at;
  if (at == null || row.last == null)
    return { ...und('sse-snap-time-or-last-missing-未判定'), row };
  if (at > now + 5 * 60000)
    return { status: 'invalid', note: 'sse-snap-time-in-future', row: null };
  const ageMs = now - at;
  const stale = maxAgeMs != null && ageMs > maxAgeMs;
  return { status: stale ? 'stale' : 'ok',
    note: stale ? 'stale-不得冒充实时' : 'sse-snap-parsed-备用校验盘中延迟待验',
    row, ageMs, source: EXCHANGE_SOURCE };
}

// 深交所官网个股历史日K getHistoryData: picupdata 行 =
// [日期,开,收,低,高,涨跌额,涨跌幅%,成交量,成交额](顺序经高低校验)。
// 盘后/历史校验用; 单只一请求, 禁止逐只扫全市场重构批量。
export function parseSzseHistory(payload, { expectedCode } = {}) {
  const p = parseJson(payload);
  if (!p || p.code !== '0' || !p.data || !CODE6.test(p.data.code ?? '') ||
      !Array.isArray(p.data.picupdata))
    return { status: 'invalid', note: 'szse-history-shape-invalid', rows: [] };
  if (expectedCode && p.data.code !== expectedCode)
    return { status: 'invalid', note: 'szse-history-code-mismatch', rows: [] };
  const rows = [];
  for (const r of p.data.picupdata) {
    if (!Array.isArray(r) || r.length < 9 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(r[0] ?? ''))
      return { status: 'invalid', note: 'szse-history-row-invalid', rows: [] };
    const row = { code: p.data.code, date: r[0], open: num(r[1]),
      close: num(r[2]), low: num(r[3]), high: num(r[4]), change: num(r[5]),
      changePct: num(r[6]), rawVolume: num(r[7]), amountCny: num(r[8]),
      kind: 'exchange-webpage-history', source: 'szse-web' };
    if (row.high != null && row.low != null && row.high < row.low)
      return { status: 'invalid', note: 'szse-history-ohlc-inconsistent',
        rows: [] };
    rows.push(row);
  }
  return { status: rows.length ? 'ok' : 'undetermined',
    note: rows.length ? 'szse-history-parsed-盘后校验' : 'empty-未判定',
    rows, name: typeof p.data.name === 'string' ? p.data.name : null,
    source: EXCHANGE_SOURCE };
}

// 深交所 ShowReport A股列表(CATALOGID=1110)单页元数据:
// 仅取分页完整性与日期, 行字段以官网表头为准不在此猜列义。
export function parseSzseStockListMeta(payload) {
  const p = parseJson(payload);
  const m = Array.isArray(p) ? p[0]?.metadata : null;
  if (!m || m.catalogid !== '1110' || !Number.isInteger(m.recordcount))
    return { status: 'invalid', note: 'szse-list-meta-invalid' };
  return { status: 'ok', note: 'szse-list-meta-parsed-名册校验',
    asOf: typeof m.subname === 'string' ? m.subname.trim() || null : null,
    recordCount: m.recordcount, pageCount: num(m.pagecount),
    pageSize: num(m.pagesize), source: EXCHANGE_SOURCE };
}

// 巨潮公告检索 hisAnnouncement/query 单页: 标题含停牌/复牌仅作
// 线索标记, 不据此断言当前停牌状态(须读公告原文+交易所停复牌)。
export function parseCninfoAnnouncements(payload) {
  const p = parseJson(payload);
  if (!p || !Array.isArray(p.announcements))
    return { status: 'invalid', note: 'cninfo-shape-invalid', rows: [] };
  const rows = [];
  for (const a of p.announcements) {
    if (!a || !CODE6.test(a.secCode ?? '') ||
        typeof a.announcementTitle !== 'string')
      return { status: 'invalid', note: 'cninfo-row-invalid', rows: [] };
    const title = a.announcementTitle.replace(/<\/?em>/g, '');
    rows.push({ code: a.secCode,
      name: typeof a.secName === 'string' ? a.secName : null,
      title, announcementId: a.announcementId != null
        ? String(a.announcementId) : null,
      adjunctUrl: typeof a.adjunctUrl === 'string' ? a.adjunctUrl : null,
      at: num(a.announcementTime),
      suspensionClue: /停牌|复牌/.test(title),
      kind: 'disclosure-announcement-meta', source: 'cninfo-web' });
  }
  return { status: 'ok', note: 'cninfo-parsed-公告线索非停牌断言',
    rows, total: num(p.totalAnnouncement), source: EXCHANGE_SOURCE };
}

// 中证指数官网指数历史行情 index-perf: 日级 OHLC/成交/PE,
// tradingValue 单位以官网为准(实测亿元量级)原样保留不换算猜测。
export function parseCsindexPerf(payload, { expectedCode } = {}) {
  const p = parseJson(payload);
  if (!p || p.code !== '200' || !Array.isArray(p.data))
    return { status: 'invalid', note: 'csindex-perf-shape-invalid', rows: [] };
  const rows = [];
  for (const r of p.data) {
    if (!r || !CODE6.test(r.indexCode ?? '') ||
        !/^\d{8}$/.test(r.tradeDate ?? ''))
      return { status: 'invalid', note: 'csindex-perf-row-invalid', rows: [] };
    if (expectedCode && r.indexCode !== expectedCode)
      return { status: 'invalid', note: 'csindex-perf-code-mismatch',
        rows: [] };
    const row = { indexCode: r.indexCode, tradeDate: r.tradeDate,
      open: num(r.open), high: num(r.high), low: num(r.low),
      close: num(r.close), change: num(r.change),
      changePct: num(r.changePct), tradingVolRaw: num(r.tradingVol),
      tradingValueRaw: num(r.tradingValue), consNumber: num(r.consNumber),
      peg: num(r.peg), kind: 'index-official-daily', source: 'csindex-web' };
    if (row.high != null && row.low != null && row.high < row.low)
      return { status: 'invalid', note: 'csindex-perf-ohlc-inconsistent',
        rows: [] };
    rows.push(row);
  }
  return { status: rows.length ? 'ok' : 'undetermined',
    note: rows.length ? 'csindex-perf-parsed-指数日级校验' : 'empty-未判定',
    rows, source: EXCHANGE_SOURCE };
}

// 涨跌幅比例(常规竞价, 2026-07-06 新规后主板ST由5%改10%):
// 新股初期/退市整理/无涨跌幅等特殊情形返回 null 未判定, 不猜。
export function limitRatio({ board, tradeDate, special = null } = {}) {
  if (special) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate ?? '')) return null;
  switch (board) {
    case 'sse-main': case 'szse-main':
      return 0.10; // 含ST(新规后); 新规前ST历史回测须另行按日处理
    case 'star': case 'chinext': return 0.20;
    case 'bse': return 0.30;
    default: return null;
  }
}
export function calcLimitPrices(prevClose, ratio) {
  if (!(typeof prevClose === 'number' && prevClose > 0) ||
      !(typeof ratio === 'number' && ratio > 0 && ratio < 1))
    return { up: null, down: null, note: 'prevclose-or-ratio-unknown-未判定' };
  const r2 = v => Math.round(v * 100) / 100; // 沪深四舍五入到分
  return { up: r2(prevClose * (1 + ratio)),
    down: r2(prevClose * (1 - ratio)), kind: 'self-calculated' };
}

// 白名单单请求抓取: 注入 fetch, 本地限频(同主机最小间隔),
// 页大小封顶, 不提供批量循环。北交所官网有反爬脚本/302循环,
// 本模块不绕过, 故无 BSE 抓取器(仅公告人工/巨潮线索)。
const lastCall = new Map();
export async function fetchExchange(kind, params = {},
    { fetchImpl, now = Date.now() } = {}) {
  if (typeof fetchImpl !== 'function') return und('no-fetch-injected-未判定');
  let url, host, init = { method: 'GET', headers: {} };
  const code = params.code;
  if (kind === 'sse-snap' || kind === 'szse-history' ||
      kind === 'csindex-perf') {
    if (!CODE6.test(code ?? ''))
      return { status: 'invalid', note: 'code6-required' };
  }
  if (kind === 'sse-snap') {
    host = 'yunhq.sse.com.cn';
    url = `https://yunhq.sse.com.cn:32042/v1/sh1/snap/${code}`;
    init.headers.Referer = 'https://www.sse.com.cn/';
  } else if (kind === 'szse-history') {
    host = 'www.szse.cn';
    url = 'https://www.szse.cn/api/market/ssjjhq/getHistoryData' +
      `?cycleType=32&marketId=1&code=${code}`;
    init.headers.Referer = 'https://www.szse.cn/market/trend/index.html';
  } else if (kind === 'csindex-perf') {
    const { startDate, endDate } = params;
    if (!/^\d{8}$/.test(startDate ?? '') || !/^\d{8}$/.test(endDate ?? ''))
      return { status: 'invalid', note: 'yyyymmdd-range-required' };
    host = 'www.csindex.com.cn';
    url = 'https://www.csindex.com.cn/csindex-home/perf/index-perf' +
      `?indexCode=${code}&startDate=${startDate}&endDate=${endDate}`;
    init.headers.Referer = 'https://www.csindex.com.cn/';
  } else if (kind === 'cninfo-announcements') {
    const pageSize = params.pageSize ?? 10;
    if (!Number.isInteger(pageSize) || pageSize < 1 ||
        pageSize > EXCHANGE_LIMITS.localMaxPageSize)
      return { status: 'invalid', note: 'page-size-local-cap' };
    host = 'www.cninfo.com.cn';
    url = 'https://www.cninfo.com.cn/new/hisAnnouncement/query';
    init = { method: 'POST',
      headers: { Referer: 'https://www.cninfo.com.cn/new/index',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest' },
      body: new URLSearchParams({ pageNum: '1', pageSize: String(pageSize),
        column: 'szse', tabName: 'fulltext', plate: '', stock: '',
        searchkey: String(params.searchkey ?? ''), secid: '', category: '',
        trade: '', seDate: String(params.seDate ?? ''), sortName: '',
        sortType: '', isHLtitle: 'true' }).toString() };
  } else return und('kind-not-in-whitelist-未判定不发请求');
  const last = lastCall.get(host) ?? -Infinity;
  if (now - last < EXCHANGE_LIMITS.localMinIntervalMs)
    return und('local-rate-guard-降频未判定');
  lastCall.set(host, now);
  try {
    const r = await fetchImpl(url, init);
    if (!r || typeof r.text !== 'function' || r.ok !== true)
      return und(`http-${r?.status ?? 'unknown'}-未判定`);
    const text = await r.text();
    if (text.length > EXCHANGE_LIMITS.localMaxBody)
      return { status: 'invalid', note: 'body-too-large' };
    return { status: 'ok', note: 'fetched-single-request', text,
      source: EXCHANGE_SOURCE };
  } catch { return und('fetch-failed-未判定'); }
}
