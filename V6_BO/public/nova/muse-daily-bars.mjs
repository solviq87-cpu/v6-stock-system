// 第二十八轮：腾讯免费未复权日线接核心链 bars。此前 bars 只来自
// 登录后 /api/kline，候选页未查 K 线时核心链无日线证据。骨架由
// API gpt-5.6-sol 产出后按判定真源修正（kind=native、code 去市场
// 前缀、payloadRejection、qt 代码核对、行数/体积上限）。
// 格式（2026-12-19 隔离实测 sh600000）：data.sh600000.day=
// [["2026-12-18","10.500","10.410","10.570","10.360","494765.000"]]
// 即 [日期,开,收,高,低,量(手)]，qt.sh600000[2]=代码。未复权口径
// 与现价可比；qfq 前复权不取，避免与现价错位。免费公开接口无
// 官方授权承诺，主工程集成前须确认使用条款（同主力资金口径）。
import {payloadRejection} from './muse-wiring-state.mjs';
const KEY_RE = /^(?:sh|sz|bj)(\d{6})$/;
const NUM = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const dateOk = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  s >= '2000-01-01' && s <= '2099-12-31' &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const base = (status, code, extra = {}) => ({status, code, bars: [], date: null,
  kind: 'native', source: 'tencent-daily', adjust: 'none', ...extra});

export function parseTencentDailyBars(payload, key, expectedDate) {
  const m = typeof key === 'string' ? KEY_RE.exec(key) : null;
  const code = m?.[1] ?? null;
  if (!m) return base('invalid', code);
  if (expectedDate !== undefined && !dateOk(expectedDate)) return base('invalid', code);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      payloadRejection(payload) || payload.code !== 0 ||
      !payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data))
    return base('invalid', code);
  const keys = Object.keys(payload.data);
  if (keys.length !== 1 || keys[0] !== key) return base('invalid', code);
  const entry = payload.data[key];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
      !Array.isArray(entry.day)) return base('invalid', code);
  if (entry.day.length === 0) return base('missing', code);
  if (entry.day.length > 400) return base('invalid', code);
  // qt 代码核对防串股；qt 缺失不单独判死（day 已按 key 取）
  const qt = entry.qt?.[key];
  if (qt !== undefined && (!Array.isArray(qt) || qt[2] !== code)) return base('invalid', code);
  const bars = [];
  let prev = null;
  for (const row of entry.day) {
    // 除权日行带第 7 字段分红标注对象（实测 2026-07-16 10派4.2元），
    // 只认字符串字段的标注对象，其余畸形整组 invalid。
    if (!Array.isArray(row) || (row.length !== 6 && row.length !== 7) ||
        !row.slice(0, 6).every(v => typeof v === 'string') ||
        (row.length === 7 && (!row[6] || typeof row[6] !== 'object' || Array.isArray(row[6]) ||
          // batch86: 空标注/巨型标注此前冒充除权证据进链。
          Object.keys(row[6]).length === 0 || Object.keys(row[6]).length > 8 ||
          !Object.entries(row[6]).every(([k, v]) =>
            k.length <= 32 && typeof v === 'string' && v.length > 0 &&
            v.length <= 200))))
      return base('invalid', code);
    const [date, o, c, h, l, v] = row;
    if (!dateOk(date) || ![o, c, h, l, v].every(x => NUM.test(x))) return base('invalid', code);
    if (prev !== null && date <= prev) return base('invalid', code);
    const [open, close, high, low, volume] = [o, c, h, l, v].map(Number);
    if (![open, close, high, low, volume].every(Number.isFinite) ||
        open <= 0 || close <= 0 || high <= 0 || low <= 0 || volume < 0 ||
        high > 1e6 || volume > 1e10 ||
        low > Math.min(open, close) || high < Math.max(open, close))
      return base('invalid', code);
    // 相邻收盘跳变>50%超出A股涨跌停+除权合理域,整组invalid防中段投毒
    // batch86: 开盘跳变/日内高低比/零量却有价格区间(停牌bar应
    // 四价一致)此前均可报 ok,与 review-prices/radar 同口径。
    if (bars.length && (Math.abs(close / bars[bars.length - 1].close - 1) > 0.5 ||
        Math.abs(open / bars[bars.length - 1].close - 1) > 0.5 ||
        high / low > 2))
      return base('invalid', code);
    if (volume === 0 && !(open === high && high === low && low === close))
      return base('invalid', code);
    const bar = {code, date, open, high, low, close, volume,
      source: 'tencent-daily', kind: 'native',
      ...(row.length === 7 ? {dividendNote: {...row[6]}} : {})}; // batch96:克隆防外部篡改已验bar
    if (payloadRejection(bar)) return base('invalid', code);
    bars.push(bar);
    prev = date;
  }
  const date = bars[bars.length - 1].date;
  // batch77: 末根晚于期望日=未来 bar 投毒,整组 invalid 且不
  // 暴露 bars;此前标 stale 仍返回未来日线供下游误用。
  if (expectedDate !== undefined && date > expectedDate)
    return base('invalid', code);
  const status = expectedDate === undefined || date === expectedDate ? 'ok' : 'stale';
  return base(status, code, {bars, date});
}

export async function fetchTencentDailyBars(key, opts = {}) {
  // batch96: opts=null 解构抛错;期望日非法此前先发请求后判 invalid。
  const {fetchImpl, expectedDate, count = 120} =
    opts && typeof opts === 'object' ? opts : {};
  const m = typeof key === 'string' ? KEY_RE.exec(key) : null;
  const code = m?.[1] ?? null;
  if (!m) return base('invalid', code);
  if (expectedDate !== undefined && !dateOk(expectedDate))
    return base('invalid', code);
  if (typeof fetchImpl !== 'function') return base('missing', code);
  const n = Number.isInteger(count) && count > 0 && count <= 320 ? count : 120;
  try {
    const r = await fetchImpl(
      `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${encodeURIComponent(key)},day,,,${n},`,
      {method: 'GET', signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined});
    if (!r || r.ok !== true || typeof r.text !== 'function') return base('missing', code);
    const text = await r.text();
    if (typeof text !== 'string' || text.length > 1048576) return base('invalid', code);
    return parseTencentDailyBars(JSON.parse(text), key, expectedDate);
  } catch { return base('missing', code); }
}
