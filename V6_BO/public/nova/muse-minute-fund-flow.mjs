// 盘中分钟主力资金候选解析器（batch44，隔离未启用）。
// 东财 push2 fflow kline klt=1 为公开网页接口，授权/额度无官方
// 承诺，且本环境此前 push2 连接失败；因此只提供纯解析与注入式
// 取数，默认不接核心链、不进信号。待授权确认+自然交易时段实测
// 延迟/覆盖后，由主工程决定是否启用。层级 minute，厂商计算
// （按单大小分档），与新浪 MoneyFlow 日级严格分离。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

const base = (status, code) => ({status,
  code: typeof code === 'string' ? code.slice(0, 16) : null, kind: 'vendor-calculated', // batch96:对象code不回显
  source: 'eastmoney-fflow-minute-candidate', granularity: 'minute',
  authorized: false, date: null, points: [], latest: null});

const dateOk = s => typeof s === 'string' &&
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const NUM = /^-?\d+(?:\.\d+)?$/;
// batch77: 分钟资金时刻须在交易时段内(09:30-11:30/13:00-15:00),
// 99:99/午休/夜盘时刻与空串数值此前被 Number() 强转后报 ok。
const inSession = t => (t >= '09:30' && t <= '11:30') ||
  (t >= '13:00' && t <= '15:00');

export function parseMinuteFundFlow(payload, code, expectedDate) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) ||
      !dateOk(expectedDate))
    return base('invalid', code ?? null);
  const data = payload?.data;
  if (!data || typeof data !== 'object' || payloadRejection(payload) ||
      simulatedMarker(payload) || String(data.code ?? '') !== code)
    return base('invalid', code);
  const lines = data.klines;
  if (!Array.isArray(lines) || !lines.length || lines.length > 300)
    return base(lines?.length ? 'invalid' : 'missing', code);
  const points = [];
  let prev = '';
  for (const line of lines) {
    if (typeof line !== 'string') return base('invalid', code);
    const p = line.split(',');
    // batch86: 第7字段后垃圾尾巴此前被忽略;只认6字段或
    // 6+主力占比数值字段,多余/畸形尾巴整组拒绝。
    if (p.length < 6 || p.length > 7 ||
        (p.length === 7 && !(NUM.test(p[6].trim()) &&
          Math.abs(Number(p[6])) <= 100)))
      return base('invalid', code);
    const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:[0-5]\d)$/.exec(p[0]);
    if (!p.slice(1, 6).every(v => NUM.test(v.trim())))
      return base('invalid', code);
    const nums = p.slice(1, 6).map(Number);
    if (!m || m[1] !== expectedDate || !inSession(m[2]) || p[0] <= prev ||
        nums.some(v => !Number.isFinite(v) || Math.abs(v) > 1e13))
      return base('invalid', code);
    prev = p[0];
    // 字段序：主力,小单,中单,大单,超大单（元）；五档净额应近似相抵
    const [main, small, medium, large, xlarge] = nums;
    points.push({date: m[1], time: m[2],
      at: Date.parse(`${m[1]}T${m[2]}:00+08:00`),
      mainNetYuan: main, smallNetYuan: small, mediumNetYuan: medium,
      largeNetYuan: large, xlargeNetYuan: xlarge,
      balanceResidualYuan: main + small + medium});
  }
  const latest = points[points.length - 1];
  // batch77: 逐点核对而非只核末点——中段字段错位此前可藏在
  // 末点正常之后。主力≈大单+超大单,五档净额合计≈0。
  for (const pt of points) {
    const tol = Math.max(10000, Math.abs(pt.mainNetYuan) * 0.02);
    if (!Number.isFinite(pt.at) ||
        Math.abs(pt.mainNetYuan - pt.largeNetYuan - pt.xlargeNetYuan) > tol ||
        Math.abs(pt.balanceResidualYuan) >
          Math.max(10000, (Math.abs(pt.mainNetYuan) +
            Math.abs(pt.smallNetYuan) + Math.abs(pt.mediumNetYuan)) * 0.02))
      return base('invalid', code);
  }
  return {...base('ok', code), date: expectedDate, points, latest};
}

export async function fetchMinuteFundFlowCandidate(key, opts = {}) {
  // batch96: opts=null 解构抛错;期望日非法先发请求;fetch 无
  // 超时信号可永久挂起。
  const {fetchImpl, expectedDate} =
    opts && typeof opts === 'object' ? opts : {};
  const m = /^(sh|sz|bj)(\d{6})$/.exec(typeof key === 'string' ? key : '');
  if (!m || typeof fetchImpl !== 'function' || !dateOk(expectedDate))
    return base('invalid', m?.[2] ?? null);
  const secid = `${m[1] === 'sh' ? 1 : 0}.${m[2]}`;
  const url = 'https://push2.eastmoney.com/api/qt/stock/fflow/kline/get' +
    `?secid=${secid}&klt=1&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56,f57`;
  try {
    const res = await fetchImpl(url, { method: 'GET',
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
        ? AbortSignal.timeout(8000) : undefined });
    const payload = typeof res?.json === 'function' ? await res.json() : res;
    return parseMinuteFundFlow(payload, m[2], expectedDate);
  } catch { return base('missing', m[2]); }
}
