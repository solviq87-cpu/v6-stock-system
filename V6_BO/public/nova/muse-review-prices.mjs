// reviewPrices 复盘价格生产者:日线 -> pipeline/core-chain 的
// reviewPrices+signalIndex。此前该输入只有测试夹具手填数组,无生产者,
// 调用方手组装易把信号日收盘当买入价(信号收盘后才成立,属未来函数)。
// 口径(防未来函数):
// - 信号日 T 的日线只作定位与跳空证据,不进 reviewPrices;
//   入场价 = T+1 第一根日线开盘(信号成立后首个可成交价),
//   reviewPrices[0]=入场价,signalIndex=0,对齐 takeover-05
//   reviewWindows「prices[t] 为买入价」契约;
// - reviewPrices[n] = T+n 日线收盘(n>=1),T+n 按信号日后第 n 根
//   日线计(交易日序,停牌日无 bar 不计数,horizons 暴露实际日期
//   供核对长停牌);期限未到/数据未到不填零不借旧价,数组截断,
//   下游 reviewWindows 对不足窗口自然报 missing;
// - asOfDate 必填为复盘截止日:任一 bar 晚于 asOfDate 整组 invalid
//   且不暴露价格(未来 bar 投毒不静默截断冒充当时可得);
// - 信号日必须在日线中精确存在,不吸附最近交易日(吸附可能落到
//   信号之后的日线或错位信号);信号日后尚无 bar = pending,
//   不造入场价。
// 未复权 adjust=none:窗口内除权(dividendNote)只标记不修正收益,
// 入场可成交性(一字涨停等)无盘口证据不下结论,只暴露跳空幅度。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

const dateOk = s => typeof s === 'string' &&
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  s >= '2000-01-01' && s <= '2099-12-31' &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const DAY_MS = 86400000;
const gapDays = (a, b) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);

const base = (status, code, signalDate, asOfDate, reason) => ({
  status, code: code ?? null, kind: 'native',
  source: 'daily-bars-review', adjust: 'none',
  signalDate: signalDate ?? null, asOfDate: asOfDate ?? null,
  dataDate: null, entryDate: null, entryPrice: null, entryGapPct: null,
  reviewPrices: [], signalIndex: null, horizons: {},
  completeWindows: [], dividendInWindow: false, longGap: false,
  reason: reason ?? null,
});

export function buildReviewPrices(bars, code, signalDate, asOfDate,
                                  windows = [1, 3, 5, 10, 20]) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) ||
      !dateOk(signalDate) || !dateOk(asOfDate) || asOfDate < signalDate ||
      !Array.isArray(windows) || windows.length === 0 ||
      windows.some(n => !Number.isSafeInteger(n) || n < 1 || n > 250) ||
      new Set(windows).size !== windows.length)
    return base('invalid', code, signalDate, asOfDate, 'input-invalid');
  if (!Array.isArray(bars) || bars.length === 0)
    return base('missing', code, signalDate, asOfDate, 'bars-missing');
  if (bars.length > 400 || payloadRejection(bars) || simulatedMarker(bars))
    return base('invalid', code, signalDate, asOfDate, 'bars-rejected');
  let prev = null;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (!b || typeof b !== 'object' || Array.isArray(b) || b.code !== code ||
        !dateOk(b.date) || (prev !== null && b.date <= prev) ||
        !['open', 'high', 'low', 'close', 'volume'].every(k =>
          typeof b[k] === 'number' && Number.isFinite(b[k])) ||
        b.open <= 0 || b.high <= 0 || b.low <= 0 || b.close <= 0 ||
        b.high > 1e6 || b.volume < 0 || b.volume > 1e10 ||
        b.low > Math.min(b.open, b.close) ||
        b.high < Math.max(b.open, b.close) ||
        payloadRejection(b) || simulatedMarker(b))
      return base('invalid', code, signalDate, asOfDate, 'bar-invalid');
    // 与 muse-returns 同口径:相邻收盘/开盘跳变>50% 或日内高低比>2
    // 为物理不可能/字段错位,整组 invalid 防中段投毒污染期限价。
    // batch88: 首根高低比>2 此前因 prev=null 漏检。
    if (b.high / b.low > 2)
      return base('invalid', code, signalDate, asOfDate, 'bar-jump-invalid');
    if (prev !== null &&
        (Math.abs(b.close / bars[i - 1].close - 1) > 0.5 ||
         Math.abs(b.open / bars[i - 1].close - 1) > 0.5))
      return base('invalid', code, signalDate, asOfDate, 'bar-jump-invalid');
    prev = b.date;
  }
  const last = bars[bars.length - 1];
  if (last.date > asOfDate)
    return base('invalid', code, signalDate, asOfDate, 'future-bar');
  const sIdx = bars.findIndex(b => b.date === signalDate);
  if (sIdx < 0) {
    const r = base('missing', code, signalDate, asOfDate, 'signal-bar-not-found');
    r.dataDate = last.date;
    return r;
  }
  const maxWindow = Math.max(...windows);
  const after = bars.slice(sIdx + 1, sIdx + 1 + maxWindow);
  const horizons = {};
  for (const n of windows) {
    const b = bars[sIdx + n];
    horizons[`T+${n}`] = b
      ? {n, date: b.date, price: b.close, available: true}
      : {n, date: null, price: null, available: false};
  }
  const completeWindows = windows.filter(n => horizons[`T+${n}`].available);
  if (after.length === 0) {
    // 信号日后尚无日线:截止日即信号日为 pending(期限未到);
    // 截止日已过信号日却无后续 bar 为 stale(数据未跟上/停牌未证)。
    const r = base(asOfDate === signalDate ? 'pending' : 'stale',
      code, signalDate, asOfDate, 'entry-bar-not-yet');
    r.dataDate = last.date;
    r.horizons = horizons;
    return r;
  }
  const entry = after[0];
  // 只组装到最长窗口为止,不多带窗口外未来价格进复盘输入。
  const reviewPrices = [entry.open, ...after.map(b => b.close)];
  let longGap = gapDays(signalDate, entry.date) > 15;
  for (let i = 1; i < after.length; i++)
    if (gapDays(after[i - 1].date, after[i].date) > 15) longGap = true;
  const maxComplete = horizons[`T+${maxWindow}`].available;
  const behind = !maxComplete && last.date !== asOfDate;
  const r = {
    ...base('ok', code, signalDate, asOfDate,
      behind ? 'data-behind-asof' : null),
    dataDate: last.date,
    entryDate: entry.date,
    entryPrice: entry.open,
    entryGapPct: (entry.open / bars[sIdx].close - 1) * 100,
    reviewPrices,
    signalIndex: 0,
    horizons,
    completeWindows,
    dividendInWindow: after.some(b => b.dividendNote != null),
    longGap,
  };
  if (payloadRejection(r))
    return base('invalid', code, signalDate, asOfDate, 'result-rejected');
  // stale 在自检后赋值(同 muse-returns):payloadRejection 会把
  // status:'stale' 本身判为过期信封,先赋值会误杀如实 stale 结果。
  if (behind) r.status = 'stale';
  return r;
}

// pipeline/core-chain 输入适配:无入场价时返回 null,不给空数组
// 冒充可复盘;调用方据此如实缺失,不自行补价。
export function toReviewInput(result) {
  // batch86: 只认 buildReviewPrices 的 ok/stale 产物形状;
  // 此前手造 {reviewPrices:[...]} 即可冒充复盘输入进下游。
  if (!result || typeof result !== 'object' || Array.isArray(result) ||
      (result.status !== 'ok' && result.status !== 'stale') ||
      typeof result.code !== 'string' || !/^\d{6}$/.test(result.code) ||
      !dateOk(result.signalDate) || !dateOk(result.asOfDate) ||
      !dateOk(result.entryDate) ||
      !(result.signalDate < result.entryDate) ||
      result.entryDate > result.asOfDate ||
      result.source !== 'daily-bars-review' ||
      !Array.isArray(result.reviewPrices) || result.reviewPrices.length === 0 ||
      result.reviewPrices.length > 251 ||
      result.signalIndex !== 0 ||
      result.entryPrice !== result.reviewPrices[0] ||
      result.reviewPrices.some((p, i) =>
        typeof p !== 'number' || !Number.isFinite(p) || p <= 0 || p > 1e6 ||
        (i > 0 && Math.abs(p / result.reviewPrices[i - 1] - 1) > 0.5)) ||
      payloadRejection(result) || simulatedMarker(result))
    return null;
  return {reviewPrices: [...result.reviewPrices], signalIndex: 0};
}
