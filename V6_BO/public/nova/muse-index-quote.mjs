// 第二十七轮：大盘指数环境接核心链（API sol 骨架，判定真源修正）。
// 此前核心链无大盘指数证据（C02 市场脉冲只有语义判定无真实来源）。
// 2026-12-19 隔离实测 hq.sinajs.cn/list=sh000001,sz399001,sz399006：
// 33 字段（上证尾随逗号 34），名称/开/昨收/现价/高/低/量/额/日期/时刻。
// 三指数同日才 ok；expectedDate 不符 stale 如实暴露不进信号；
// changePct 由现价/昨收复算（calculated 标注），原始字段保留。
// GBK 编码须 arrayBuffer 解码。免费公开接口无官方授权承诺，
// 主工程集成前须确认使用条款（同主力资金口径）。
import {payloadRejection} from './muse-wiring-state.mjs';
const EXPECTED = {sh000001:'上证指数', sz399001:'深证成指', sz399006:'创业板指'};
const NUM = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const num = v => (typeof v === 'string' && NUM.test(v) && Number.isFinite(Number(v))) ? Number(v) : null;
const base = (status, extra = {}) => ({status, indexes: [], kind: 'native',
  source: 'sina-index', date: null, ...extra});
const dateOk = s => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0,10) === s;
const timeOk = s => /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(s);

export function parseSinaIndexes(text, expectedDate) {
  // batch77: 非法期望日此前被当 stale 放行,现整组 invalid。
  if (expectedDate !== undefined && expectedDate !== null &&
      (typeof expectedDate !== 'string' || !dateOk(expectedDate)))
    return base('invalid');
  if (typeof text !== 'string' || !text.trim()) return base('missing');
  if (text.length > 65536) return base('invalid');
  const found = {};
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = line.match(/^var hq_str_(sh000001|sz399001|sz399006)="([^"\r\n]*)";?$/);
    if (!m) return base('invalid');
    const [, key, body] = m;
    if (found[key]) return base('invalid'); // 重复行整组 invalid
    const f = body.split(',');
    if (f.length !== 33 && !(f.length === 34 && f[33] === '')) return base('invalid');
    if (f[0] !== EXPECTED[key]) return base('invalid');
    const [open, prevClose, price, high, low, volume, amount] =
      [f[1], f[2], f[3], f[4], f[5], f[8], f[9]].map(num);
    if ([open, prevClose, price, high, low, volume, amount].some(v => v === null) ||
        open <= 0 || prevClose <= 0 || price <= 0 || high <= 0 || low <= 0 ||
        volume < 0 || amount < 0 || low > high ||
        (volume > 0) !== (amount > 0) ||
        price / prevClose < 0.8 || price / prevClose > 1.25 ||
        open < low || open > high || price < low || price > high)
      return base('invalid');
    // 中间 20 个盘口占位字段须为数值（指数无盘口应为 0），畸形整组 invalid
    if (f.slice(6, 8).concat(f.slice(10, 30)).some(v => num(v) === null))
      return base('invalid');
    if (!dateOk(f[30]) || !timeOk(f[31])) return base('invalid');
    // batch86: 夜盘/凌晨时刻与量额均价天文数字此前报 ok;
    // 指数时刻只认盘前至收盘后半小时,量额设物理上限且
    // 额/量均价须在指数点位千倍域内(单位差异容忍)。
    if (f[31] < '09:00:00' || f[31] > '15:30:00' ||
        volume > 1e13 || amount > 1e14 ||
        (volume > 0 && amount > 0 &&
          (amount / volume < price / 10000 ||
           amount / volume > price * 10000)))
      return base('invalid');
    const rec = {key, name: f[0], open, prevClose, price, high, low, volume, amount,
      date: f[30], time: f[31],
      changePct: (price - prevClose) / prevClose * 100,
      changePctKind: 'calculated'};
    if (payloadRejection(rec)) return base('invalid');
    found[key] = rec;
  }
  const indexes = Object.keys(EXPECTED).map(k => found[k]).filter(Boolean);
  if (indexes.length === 0) return base('missing');
  if (indexes.length !== 3) return base('invalid');
  const dates = new Set(indexes.map(i => i.date));
  if (dates.size !== 1) return base('invalid', {indexes});
  // batch77: 三指数同日但时刻相差数小时=拼包,不得报 ok。
  const secs = indexes.map(i => i.time.split(':')
    .reduce((a, v) => a * 60 + Number(v), 0));
  if (Math.max(...secs) - Math.min(...secs) > 120)
    return base('invalid', {indexes});
  const date = indexes[0].date;
  if (expectedDate && date !== expectedDate) return base('stale', {indexes, date});
  return base('ok', {indexes, date});
}

export async function fetchSinaIndexes(input = {}) {
  const {fetchImpl, expectedDate} =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  if (typeof fetchImpl !== 'function') return base('missing');
  try {
    const r = await fetchImpl('https://hq.sinajs.cn/list=sh000001,sz399001,sz399006',
      {method: 'GET', signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined});
    if (!r || r.ok !== true || typeof r.arrayBuffer !== 'function') return base('missing');
    const buf = await r.arrayBuffer();
    if (buf.byteLength > 65536) return base('invalid');
    return parseSinaIndexes(new TextDecoder('gbk').decode(buf), expectedDate);
  } catch { return base('missing'); }
}
