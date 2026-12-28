// 同花顺扶摇 Financial-API 隔离适配器（2026-12-19 官方文档核查）。
// 官方契约: github.com/Hithink-Tech-Org/Financial-API docs/api（main），
// Base https://fuyao.aicubes.cn，GET + Header X-api-key，信封
// {code,message,request_id,data}，成功须 HTTP200 且 code==0，
// null=未披露/上游无值不得补零。Key 在 fuyao.aicubes.cn/admin/ 由
// 账号本人登录签发，本模块不注册、不索取、不落盘 Key。
// 边界: 分钟K/tick/L2/主力资金流为端内专用（code=2004），不在公开
// REST 范围，本模块白名单直接拒绝这些路径，不绕限制。涨跌幅、封单额、
// 连板计数、板块指数点位均为厂商计算，kind 标注 vendor-calculated，
// 不冒充原生逐笔。缺 Key/缺数据/时点不明一律 undetermined（未判定），
// 不填零、不拿旧值冒充实时。盘中延迟/新鲜度未经真实 Key 验收。
import { payloadRejection } from './muse-wiring-state.mjs';
export const FUYAO_BASE = 'https://fuyao.aicubes.cn';
export const FUYAO_SOURCE = 'ths-fuyao-financial-api';
// 官方明示上限；null=官方未公布（不得当无限额承诺）。
export const FUYAO_LIMITS = Object.freeze({
  snapshotExplicitBatchMax: null, // thscodes 批量上限未公布
  snapshotPageDefault: 100, snapshotPageMax: null, // limit 默认100,上限未公布
  historicalBatchMax: 10, // 日/周/月K批量,去重前计数,窗口<=10年
  indexHistoricalBatchMax: 10, // 仅日K,近5年
  limitUpPoolPageMax: 200, // size 1..200,默认50
  anomalyStockBatchMax: 50, // 去重前 token 数
  abnormalMonitorPageMax: 30,
  rateLimit: null, // 秒限/日限数值未公布,触发 HTTP429 code=4001
  dailyQuota: null, freeQuota: null, // 官方文档未公布免费额度/定价
});
// 本地护栏（非官方上限）：防误发超大请求，超限本地 invalid 不发请求。
const LOCAL_MAX_CODES = 1000, LOCAL_MAX_BODY = 2 * 1024 * 1024;
const STOCK = /^\d{6}\.(SH|SZ|BJ)$/, BOARD = /^\d{6}\.(TI|SH|SZ)$/;
const PATHS = new Set([
  '/api/a-share/prices/snapshot', '/api/a-share/prices/historical-batch',
  '/api/a-share/special-data/limit-up-pool',
  '/api/a-share/special-data/limit-down-pool',
  '/api/a-share/special-data/limit-break-pool',
  '/api/a-share/special-data/limit-up-ladder',
  '/api/a-share/special-data/anomaly-analysis-list',
  '/api/a-share/special-data/anomaly-analysis-stock',
  '/api/a-share/special-data/abnormal-monitor-list',
  '/api/a-share-index/catalog/ths-index-list',
  '/api/a-share-index/constituents/ths-stock-list',
  '/api/a-share-index/prices/snapshot',
]);
const und = (note, extra = {}) => ({ status: 'undetermined', note,
  source: FUYAO_SOURCE, ...extra });
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
const ts = v => (Number.isSafeInteger(v) && v > 0) ? v : null;

// 信封判定。注意: 官方错误表写 2001=未认证，但无 Key 公开端点实测
// 回 code=2003 "Missing X-api-key"，两者都按未认证未判定处理，
// 以 message 为准，不把任一码当数据可用证据。
export function parseFuyaoEnvelope(payload) {
  let p = payload;
  if (typeof p === 'string') { try { p = JSON.parse(p); } catch { return { status: 'invalid', note: 'json-parse-failed' }; } }
  if (!p || typeof p !== 'object' || Array.isArray(p) || !Number.isInteger(p.code))
    return { status: 'invalid', note: 'envelope-invalid' };
  const base = { code: p.code, message: typeof p.message === 'string' ? p.message : null,
    requestId: typeof p.request_id === 'string' ? p.request_id : null };
  if (p.code === 0 && payloadRejection(p))
    return { status: 'invalid', note: 'code0-but-payload-rejected', ...base };
  if (p.code === 0) {
    if (!p.data || typeof p.data !== 'object')
      return { status: 'invalid', note: 'code0-but-data-missing', ...base };
    return { status: 'ok', data: p.data, ...base };
  }
  if (p.code === 2001 || p.code === 2003)
    return und('unauthenticated-or-key-invalid-未判定', base);
  if (p.code === 2004) return und('client-only-not-authorized-端内专用未判定', base);
  if (p.code === 4001) return und(p.message === 'daily_limited'
    ? 'daily-limited-明日再试未判定' : 'rate-limited-降频退避未判定', base);
  if (p.code === 3002) return und('data-not-ready-未判定不补零', base);
  if (p.code >= 1001 && p.code <= 1004)
    return { status: 'invalid', note: 'param-error', ...base };
  return und('upstream-or-unknown-code-未判定', base);
}

function snapshotRows(payload, { expected = null, pattern = STOCK,
    now = Date.now(), maxAgeMs = null } = {}) {
  const env = parseFuyaoEnvelope(payload);
  if (env.status !== 'ok') return { ...env, rows: [], missingCodes: expected ?? [] };
  const { data } = env;
  if (!Array.isArray(data.item)) return { status: 'invalid', note: 'item-not-array', rows: [] };
  const at = ts(data.timestamp); // 快照中最新的上游有效时间,非逐股时点
  const rows = [], seen = new Set();
  for (const r of data.item) {
    if (!r || typeof r !== 'object' || !pattern.test(r.thscode ?? '') ||
        r.ticker !== r.thscode.slice(0, 6) || seen.has(r.thscode))
      return { status: 'invalid', note: 'row-code-mismatch-or-duplicate', rows: [] };
    seen.add(r.thscode);
    const row = { thscode: r.thscode, ticker: r.ticker,
      lastPrice: num(r.last_price), priceChange: num(r.price_change),
      changePct: num(r.price_change_ratio_pct), // 厂商计算,百分数原值
      open: num(r.open_price), high: num(r.high_price), low: num(r.low_price),
      prevClose: num(r.prev_price), volumeShares: num(r.volume),
      turnoverCny: num(r.turnover), at,
      kind: 'vendor-calculated', source: FUYAO_SOURCE };
    if ((row.lastPrice != null && row.lastPrice <= 0) ||
        (row.volumeShares != null && row.volumeShares < 0) ||
        (row.turnoverCny != null && row.turnoverCny < 0) ||
        (row.high != null && row.low != null && row.high < row.low))
      return { status: 'invalid', note: 'row-fields-inconsistent', rows: [] };
    row.missingFields = ['lastPrice', 'changePct', 'volumeShares', 'turnoverCny']
      .filter(k => row[k] == null); // 缺失保持 null,不填零
    row.usable = row.lastPrice != null && at != null;
    rows.push(row);
  }
  const missingCodes = expected ? expected.filter(c => !seen.has(c)) : [];
  const extraCodes = expected ? [...seen].filter(c => !expected.includes(c)) : [];
  if (extraCodes.length)
    return { status: 'invalid', note: 'unexpected-code-cross-stock', rows: [], extraCodes };
  if (at != null && at > now + 5 * 60000)
    return { status: 'invalid', note: 'timestamp-in-future', rows: [] };
  const ageMs = at == null ? null : now - at;
  const stale = maxAgeMs != null && ageMs != null && ageMs > maxAgeMs;
  // 无时点/缺期望代码/空结果: 未判定,不报 ok 冒充新鲜完整。
  const status = (at == null || missingCodes.length || !rows.length)
    ? 'undetermined' : stale ? 'stale' : 'ok';
  return { status, note: status === 'ok' ? 'snapshot-parsed-盘中延迟待验'
      : at == null ? 'timestamp-missing-未判定' : missingCodes.length
      ? 'expected-codes-missing-未判定' : stale ? 'stale' : 'empty-未判定',
    rows, at, ageMs, total: num(data.total), missingCodes,
    requestId: env.requestId, source: FUYAO_SOURCE };
}
export const parseFuyaoSnapshot = (payload, opts = {}) =>
  snapshotRows(payload, opts);
// 板块/指数快照: 必须传 thscodes(.TI 概念/行业板块),无板块异动专用
// 接口;异动须由调用方对连续快照自算并标注窗口,不得冒充厂商异动。
export const parseFuyaoBoardSnapshot = (payload, opts = {}) =>
  snapshotRows(payload, { ...opts, pattern: BOARD });

// 涨停池: seal_money/max_seal_money/continue_day_cnt/limit_up_time
// 均为厂商计算/判定;date_ms 为上海零点,省略回退服务端当前自然日。
export function parseFuyaoLimitUpPool(payload, { now = Date.now() } = {}) {
  const env = parseFuyaoEnvelope(payload);
  if (env.status !== 'ok') return { ...env, rows: [] };
  const { data } = env, pg = data.pagination;
  if (!Array.isArray(data.item) || !pg || typeof pg !== 'object' ||
      ![pg.total, pg.pages, pg.size, pg.page].every(v => Number.isInteger(v) && v >= 0) ||
      pg.size < 1 || pg.size > FUYAO_LIMITS.limitUpPoolPageMax || pg.page < 1)
    return { status: 'invalid', note: 'pool-shape-invalid', rows: [] };
  const at = ts(data.timestamp), rows = [], seen = new Set();
  for (const r of data.item) {
    if (!r || !STOCK.test(r.thscode ?? '') || r.ticker !== r.thscode.slice(0, 6) ||
        seen.has(r.thscode))
      return { status: 'invalid', note: 'row-code-mismatch-or-duplicate', rows: [] };
    seen.add(r.thscode);
    const row = { thscode: r.thscode, ticker: r.ticker,
      name: typeof r.name === 'string' && r.name ? r.name : null,
      isSt: typeof r.is_st === 'boolean' ? r.is_st : null,
      lastPrice: num(r.last_price), changePct: num(r.price_change_ratio_pct),
      limitUpTime: /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.limit_up_time ?? '')
        ? r.limit_up_time : null, // HH:MM,无秒,不得伪造精确时点
      reason: typeof r.limit_up_reason === 'string' && r.limit_up_reason
        ? r.limit_up_reason : null,
      continueDayText: typeof r.continue_day_text === 'string'
        ? r.continue_day_text : null,
      continueDayCnt: Number.isInteger(r.continue_day_cnt) && r.continue_day_cnt >= 0
        ? r.continue_day_cnt : null,
      sealMoneyCny: num(r.seal_money), maxSealMoneyCny: num(r.max_seal_money),
      at, kind: 'vendor-calculated', source: FUYAO_SOURCE };
    if ((row.sealMoneyCny != null && row.sealMoneyCny < 0) ||
        (row.maxSealMoneyCny != null && row.maxSealMoneyCny < 0) ||
        (row.sealMoneyCny != null && row.maxSealMoneyCny != null &&
         row.maxSealMoneyCny < row.sealMoneyCny))
      return { status: 'invalid', note: 'seal-money-inconsistent', rows: [] };
    row.missingFields = ['sealMoneyCny', 'continueDayCnt', 'limitUpTime']
      .filter(k => row[k] == null); // 封单缺失保持 null,不填零
    rows.push(row);
  }
  return { status: at == null ? 'undetermined' : 'ok',
    note: at == null ? 'timestamp-missing-未判定' : 'limit-up-pool-parsed-盘中待验',
    rows, at, ageMs: at == null ? null : now - at,
    pagination: { total: pg.total, pages: pg.pages, size: pg.size, page: pg.page },
    complete: pg.page >= pg.pages, requestId: env.requestId,
    source: FUYAO_SOURCE };
}

export async function fetchFuyao(path, params = {},
    { apiKey, fetchImpl, timeoutMs = 8000 } = {}) {
  if (!PATHS.has(path))
    return und('path-not-in-public-whitelist-端内或未知接口未判定');
  if (typeof apiKey !== 'string' || !apiKey.trim())
    return und('missing-api-key-未判定不发请求'); // 不注册/不索取凭据
  if (typeof fetchImpl !== 'function') return und('no-fetch-injected-未判定');
  const codes = params.thscodes;
  if (codes != null) {
    const list = String(codes).split(',').map(s => s.trim()).filter(Boolean);
    if (!list.length || list.length > LOCAL_MAX_CODES ||
        list.some(c => !STOCK.test(c) && !BOARD.test(c)))
      return { status: 'invalid', note: 'thscodes-invalid-or-local-cap' };
  }
  const qs = new URLSearchParams(Object.entries(params)
    .filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]));
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetchImpl(`${FUYAO_BASE}${path}?${qs}`, {
      method: 'GET', headers: { 'X-api-key': apiKey.trim() },
      ...(ctl ? { signal: ctl.signal } : {}) }); // Key 只进请求头,不进结果
    if (!r || typeof r.text !== 'function')
      return und(`http-${r?.status ?? 'unknown'}-未判定`);
    const text = await r.text();
    if (text.length > LOCAL_MAX_BODY) return { status: 'invalid', note: 'body-too-large' };
    const env = parseFuyaoEnvelope(text);
    if (r.status === 429 && env.status === 'ok')
      return und('http-429-rate-limited-未判定');
    if (r.ok !== true && env.status === 'ok')
      return und(`http-${r.status}-未判定`);
    return env; // 调用方再按端点 parse*,或直接用 env.data
  } catch (e) {
    return und(e?.name === 'AbortError' ? 'timeout-未判定' : 'fetch-failed-未判定');
  } finally { if (timer) clearTimeout(timer); }
}
