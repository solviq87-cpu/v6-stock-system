// 40卡组 MD18 缺口归因+真实缺失补采（剩余310批）。
// 双源交叉：新浪日K(审计源) × 同花顺公开日线(hs_代码,含北交所,
// last.js 给 start=首根日/total,年度文件给逐日 OHLCV+成交额)。
// 归因口径(逐缺口日):
//  - pre-listing: 缺口日 < 同花顺 start(首根日) => 上市前,非缺失;
//  - real-missing: 新浪缺、同花顺有该日 bar => 真实缺失,
//    补采同花顺 bar 落历史库(来源标注 ths-public);
//  - suspension: 已上市(start<=缺口日)且双源同缺 => 停牌
//    (双源独立同缺为证据;单源缺失不冒充停牌);
//  - undecided: 同花顺取数失败/形状畸形,不猜。
// 东财 push2/push2his 本机 502、腾讯 fqkline WAF 501、百度
// 403 风控(2026-12-19 实测),故第二源选同花顺公开日线;
// 授权未明示如实标注 countsAsReal=false,不冒充正式授权。
import { payloadRejection, simulatedMarker }
  from './muse-wiring-state.mjs';

const rejected = v => !!(payloadRejection(v) || simulatedMarker(v));
const DAY8 = /^\d{8}$/;
const toDay = d8 => {
  if (!DAY8.test(d8 ?? '')) return null;
  const day = `${d8.slice(0, 4)}-${d8.slice(4, 6)}-${d8.slice(6, 8)}`;
  // batch95: 20260230 等不存在日历日此前拼成日期串照收。
  return new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day
    ? day : null;
};
const dayOk = v => typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const num = v => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

// quotebridge JSONP 文本 -> 对象(形状畸形/拒绝信封整份不收)
export function parseThsJsonp(text) {
  if (typeof text !== 'string' || text.length > 4_000_000) return null;
  const m = /^[A-Za-z0-9_]+\((\{[\s\S]*\})\)\s*;?$/.exec(text.trim());
  if (!m) return null;
  let obj;
  try { obj = JSON.parse(m[1]); } catch { return null; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj))
    return null;
  // 同花顺 total 为数字字符串,判定真源按信封计数键误杀;
  // 先归一为数值再过真源(非数字字符串仍被拒,不洗白)。
  if (typeof obj.total === 'string' && /^\d+$/.test(obj.total))
    obj = { ...obj, total: Number(obj.total) };
  if (rejected(obj)) return null;
  return obj;
}

// last.js: start=首根日(上市证据),total=全历史根数
export function parseThsLast(text) {
  const o = parseThsJsonp(text);
  if (!o) return null;
  const start = toDay(String(o.start ?? ''));
  const total = num(o.total);
  if (!start || !Number.isSafeInteger(total) || total < 0) return null;
  const issuePrice = num(o.issuePrice);
  return { start, total, name: typeof o.name === 'string' ? o.name : null,
    issuePrice: issuePrice > 0 ? issuePrice : null };
}

// 年度文件 data: "YYYYMMDD,open,high,low,close,volume,amount,...;..."
// 量=股(与新浪 volume 股口径一致,600293 双源逐日核对)。
export function parseThsYearBars(text, code6) {
  const o = parseThsJsonp(text);
  if (!o || typeof o.data !== 'string' || !/^\d{6}$/.test(code6 ?? ''))
    return null;
  const bars = [];
  let prev = '';
  for (const row of o.data.split(';')) {
    if (!row) continue;
    const f = row.split(',');
    const date = toDay(f[0]);
    const [open, high, low, close, volume, amount] =
      f.slice(1, 7).map(num);
    if (!date || date <= prev ||
        ![open, high, low, close].every(v => v > 0) ||
        !Number.isSafeInteger(volume) || volume < 0 ||
        (amount !== null && amount < 0) ||
        low > Math.min(open, close) ||
        high < Math.max(open, close)) return null;
    bars.push({ code: code6, date, open, high, low, close, volume,
      amount: amount ?? null, source: 'ths-public' });
    prev = date;
  }
  return bars;
}

export const thsDailyUrls = (code6, year) =>
  /^\d{6}$/.test(code6 ?? '') &&
  Number.isSafeInteger(year) && year >= 2000 && year <= 2099
    ? { last: `https://d.10jqka.com.cn/v6/line/hs_${code6}/01/last.js`,
        year: `https://d.10jqka.com.cn/v6/line/hs_${code6}/01/${year}.js` }
    : { last: null, year: null };

const THS_HEADERS = { 'User-Agent': 'Mozilla/5.0',
  Referer: 'https://www.10jqka.com.cn/' };
export async function fetchThsDaily(code6, opts = {}) {
  const { fetchFn = fetch, year = 2026 } =
    opts && typeof opts === 'object' ? opts : {};
  const urls = thsDailyUrls(code6, year);
  // batch95: 畸形代码/年份/fetchFn 此前拼 URL 真发请求才 404。
  if (!urls.last || typeof fetchFn !== 'function')
    throw new Error(`ths-input-invalid ${code6}`);
  const get = async u => {
    const r = await fetchFn(u, { headers: THS_HEADERS,
      signal: AbortSignal.timeout(20000) });
    if (!r || r.ok !== true) throw new Error(`HTTP ${r?.status} ${u}`);
    return r.text();
  };
  const [lastText, yearText] = await Promise.all(
    [get(urls.last), get(urls.year)]);
  const last = parseThsLast(lastText);
  const bars = parseThsYearBars(yearText, code6);
  if (!last || !bars) throw new Error(`ths-shape-invalid ${code6}`);
  return { ...last, bars, authorization: 'ths-public-unverified' };
}

// 逐缺口日归因。sinaDays/thsBars 为窗口内日期集;thsStart 首根日。
export function attributeMd18Gaps(input = {}) {
  const { calendar, sinaDays, thsStart, thsBars } =
    input && typeof input === 'object' ? input : {};
  // batch95: null 入参/thsBars 非数组此前抛错;日历/日期集形状
  // 畸形一律 undecided,不把双源同缺误判停牌。
  if (calendar?.state !== 'ready' || !Array.isArray(sinaDays) ||
      !Array.isArray(calendar.tradingDays) ||
      calendar.tradingDays.length > 5000 ||
      !calendar.tradingDays.every(dayOk) ||
      !sinaDays.every(dayOk) ||
      (thsStart != null && !dayOk(thsStart)) ||
      (thsBars != null && (!Array.isArray(thsBars) ||
        thsBars.some(b => !b || typeof b !== 'object' || !dayOk(b.date)))))
    return { state: 'undecided', reason: 'calendar-or-sina-missing',
      gaps: [], backfillBars: [], countsAsReal: false };
  const sina = new Set(sinaDays);
  const thsByDate = new Map((thsBars ?? []).map(b => [b.date, b]));
  const gaps = [];
  const backfillBars = [];
  for (const date of calendar.tradingDays) {
    if (sina.has(date)) continue;
    let cause;
    if (!thsStart) cause = 'undecided';
    else if (date < thsStart) cause = 'pre-listing';
    else if (thsByDate.has(date)) {
      cause = 'real-missing';
      backfillBars.push(thsByDate.get(date));
    } else cause = 'suspension';
    gaps.push({ date, cause });
  }
  const byCause = {};
  for (const g of gaps) byCause[g.cause] = (byCause[g.cause] ?? 0) + 1;
  return { state: 'attributed', gaps, byCause, backfillBars,
    thsStart: thsStart ?? null,
    evidence: 'sina-daily-k x ths-public-daily dual-source',
    countsAsReal: false, signoffDelta: 0 };
}

export function aggregateMd18Attribution(rows = []) {
  const list = Array.isArray(rows) ? rows : [rows];
  const byCause = {}, stocksByCause = {};
  let gapDays = 0, backfill = 0, failed = 0;
  for (const r of list) {
    // batch95: null/畸形行此前抛错或把字符串计数照单累加。
    if (!r || typeof r !== 'object' || r.state !== 'attributed' ||
        !Array.isArray(r.gaps) || !Array.isArray(r.backfillBars) ||
        !r.byCause || typeof r.byCause !== 'object' ||
        Object.values(r.byCause).some(n =>
          !Number.isSafeInteger(n) || n < 0)) { failed++; continue; }
    gapDays += r.gaps.length;
    backfill += r.backfillBars.length;
    for (const [c, n] of Object.entries(r.byCause)) {
      byCause[c] = (byCause[c] ?? 0) + n;
      stocksByCause[c] = (stocksByCause[c] ?? 0) + 1;
    }
  }
  return { id: 'MD18', stocks: list.length, failed, gapDays,
    byCause, stocksByCause, backfillBars: backfill,
    countsAsReal: false, signoffDelta: 0,
    acceptance: 'not-formally-accepted' };
}
