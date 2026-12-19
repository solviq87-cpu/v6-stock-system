// 第二十一轮：腾讯免费行情第二源（备份交叉验证），与新浪主源独立。
// 只解析/取数，不下单；串股、字段错位、旧日期一律如实标状态，
// 不把备份源失败冒充已验证，也不以单源冒充双源。
// 格式（2026-12-19 隔离实测 sh600000）：
// v_sh600000="1~名称~600000~现价~昨收~今开~量(手)~...~~20261218161449~-0.10~-0.95~高~低~..."
import {payloadRejection} from './muse-wiring-state.mjs';
// 字段下标：2=代码 3=现价 4=昨收 5=今开 30=时间YYYYMMDDHHMMSS 33=高 34=低
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') &&
  new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

export function parseTencentQuote(text, expectedKey, expectedDate) {
  if (!/^(sh|sz|bj)\d{6}$/.test(expectedKey ?? '')) return { status: 'invalid', note: 'key-invalid' };
  const m = String(text ?? '').match(new RegExp(`v_${expectedKey}="([^"]*)"`));
  if (!m) return { status: 'missing', note: 'no-own-row-cross-stock-or-empty' };
  const p = m[1].split('~');
  if (p.length < 35) return { status: 'missing', note: 'fields-insufficient' };
  if (p[2] !== expectedKey.slice(2)) return { status: 'invalid', note: 'code-mismatch' };
  const num = i => { const v = Number(p[i]); return Number.isFinite(v) ? v : null; };
  const price = num(3), prevClose = num(4), open = num(5), high = num(33), low = num(34);
  const ts = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(p[30] ?? '');
  if (!ts) return { status: 'invalid', note: 'timestamp-format' };
  const date = `${ts[1]}-${ts[2]}-${ts[3]}`;
  const time = `${ts[4]}:${ts[5]}:${ts[6]}`;
  if (!isDate(date) || !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time))
    return { status: 'invalid', note: 'timestamp-invalid' };
  const at = Date.parse(`${date}T${time}+08:00`);
  // 第二十二轮：五档盘口（2026-12-19 隔离实测 sh600000 字段核对：
  // 9/11/13/15/17 买价、10/12/14/16/18 买量、19/21/23/25/27 卖价、
  // 20/22/24/26/28 卖量，量单位手）。任一档畸形整组 book=null，
  // 不静默过滤冒充完整盘口；交叉/零量由 pipeline orderBook 判定。
  const levels = (ps, vs) => ps.map((pi, i) => {
    const price = num(pi), vol = num(vs[i]);
    return price > 0 && vol != null && vol >= 0 ? { price, vol } : null;
  });
  const bids = levels([9, 11, 13, 15, 17], [10, 12, 14, 16, 18]);
  const asks = levels([19, 21, 23, 25, 27], [20, 22, 24, 26, 28]);
  const book = [...bids, ...asks].includes(null)
    ? null : { code: p[2], bids, asks, at, source: 'tencent-free' };
  // 第二十四轮：原生指标（2026-12-19 sh600000 实测核对：6量手 37额万
  // 38换手% 43振幅% 44流通市值亿 45总市值亿 47涨停 48跌停 49量比
  // 72流通股本；换手可由量/流通股本复算、振幅可由高低/昨收复算）。
  // 空串/畸形/越界逐字段 null 不填零；复算不一致 checks=false 如实，
  // 不静默改值。kind=native，估算/计算值不混入。
  const metric = (i, min, max, exclusiveMin=false) => {
    const raw = p[i];
    if (typeof raw !== 'string' || !/^-?\d+(\.\d+)?$/.test(raw.trim())) return null;
    const v = Number(raw);
    return Number.isFinite(v) && (exclusiveMin ? v > min : v >= min) && v <= max ? v : null;
  };
  const metrics = {
    volHands: metric(6, 0, 1e12), amountWan: metric(37, 0, 1e12),
    turnoverPct: metric(38, 0, 1000), amplitudePct: metric(43, 0, 100),
    floatMktCapYi: metric(44, 0, 1e9, true), totalMktCapYi: metric(45, 0, 1e9, true),
    limitUp: metric(47, 0, 1e6, true), limitDown: metric(48, 0, 1e6, true),
    volumeRatio: metric(49, 0, 1000), floatShares: metric(72, 0, 1e15, true),
    kind: 'native', source: 'tencent-free', at
  };
  if (metrics.limitUp != null && metrics.limitDown != null && metrics.limitUp <= metrics.limitDown) {
    metrics.limitUp = null; metrics.limitDown = null;
  }
  const turnoverCalc = metrics.volHands != null && metrics.floatShares
    ? metrics.volHands * 10000 / metrics.floatShares : null;
  const amplitudeCalc = high != null && low != null && prevClose > 0
    ? (high - low) / prevClose * 100 : null;
  metrics.checks = {
    turnoverOk: turnoverCalc != null && metrics.turnoverPct != null
      ? Math.abs(metrics.turnoverPct - turnoverCalc) <= 0.06 : null,
    amplitudeOk: amplitudeCalc != null && metrics.amplitudePct != null
      ? Math.abs(metrics.amplitudePct - amplitudeCalc) <= 0.06 : null
  };
  const inconsistent = !(price > 0) || !(prevClose > 0) || !(open > 0) ||
    (high != null && low != null && high < low) ||
    (price > 0 && high > 0 && low > 0 && (price > high || price < low)) ||
    at > Date.now() + 5 * 60000;
  if (inconsistent) return { status: 'invalid', note: 'fields-inconsistent', date, time };
  if (expectedDate && isDate(expectedDate) && date !== expectedDate)
    return { status: 'stale', kind: 'native', price, prevClose, open, high, low, date, time, at, book, metrics, source: 'tencent-free' };
  return { status: 'ok', kind: 'native', price, prevClose, open, high, low, date, time, at, book, metrics, source: 'tencent-free' };
}

export async function fetchTencentQuote(key, { fetchImpl, timeoutMs = 8000, expectedDate } = {}) {
  if (typeof fetchImpl !== 'function') return { status: 'missing', note: '未注入fetch，不假执行' };
  if (!/^(sh|sz|bj)\d{6}$/.test(key ?? '')) return { status: 'invalid', note: 'key-invalid' };
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetchImpl(`https://qt.gtimg.cn/q=${key}`, ctl ? { signal: ctl.signal } : undefined);
    if (!r || r.ok !== true) return { status: 'missing', note: `http-${r?.status ?? 'unknown'}` };
    let text;
    if (typeof r.arrayBuffer === 'function') {
      const buf = await r.arrayBuffer();
      if (buf.byteLength > 65536) return { status: 'invalid', note: 'body-too-large' };
      text = new TextDecoder('gb18030').decode(buf);
    } else if (typeof r.text === 'function') text = await r.text();
    else return { status: 'missing', note: 'no-body-reader' };
    const q = parseTencentQuote(text, key, expectedDate);
    // q 为本模块自有解析结果，status=stale 是合法状态而非载荷拒绝；
    // 判定真源会把 stale 当强拒绝词，须先放行 stale 再查其余字段。
    if (q.status === 'stale') return q;
    return payloadRejection(q) ? { status: 'invalid', note: 'payload-rejected' } : q;
  } catch (e) {
    return { status: 'missing', note: e?.name === 'AbortError' ? 'timeout' : 'fetch-failed' };
  } finally { if (timer) clearTimeout(timer); }
}

// 主备交叉验证：同代码、同日期、价差<=0.5% 才算一致；
// 任一缺失/旧日期如实降级，不冒充双源验证通过。
export function crossCheckQuotes(primary, backup) {
  if (!primary || primary.status !== 'ok') return { state: 'primary-not-ok', verified: false };
  if (!backup) return { state: 'backup-missing', verified: false };
  if (backup.status === 'stale') return { state: 'backup-stale', verified: false, backupDate: backup.date ?? null };
  if (backup.status !== 'ok') return { state: `backup-${backup.status}`, verified: false };
  if (backup.date !== primary.date) return { state: 'date-mismatch', verified: false };
  const devPct = Math.abs(backup.price / primary.price - 1) * 100;
  return devPct <= 0.5
    ? { state: 'agree', verified: true, devPct, sources: ['sina-free', 'tencent-free'] }
    : { state: 'price-conflict', verified: false, devPct };
}
