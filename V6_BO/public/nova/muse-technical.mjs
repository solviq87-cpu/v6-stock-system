// 第三十轮：日线技术指标自行计算接核心链（此前 bars 只作原始证据，
// MA/偏离/量比/连涨零计算，形态与十四无均线证据）。骨架由 API
// gpt-5.6-sol 产出后按判定真源修正（异股行整组 invalid 不静默过滤、
// payloadRejection/simulatedMarker、行数上限、相邻跳变>50% 整组
// invalid、量比=末量/前5日均量不含当日）。kind=calculated 与原生/
// 厂商计算严格区分；未复权 bars 除权日均线会有跳变，adjust 随证据
// 暴露不冒充前复权。样本不足指标 null 不填零。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const dateOk = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  s >= '2000-01-01' && s <= '2099-12-31' &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const base = (status, code) => ({status, code, kind: 'calculated',
  source: 'daily-bars-calculated', adjust: 'none', date: null, bars: 0,
  ma5: null, ma10: null, ma20: null, ma60: null, deviation20Pct: null,
  high20: null, low20: null, volRatio5: null, upStreak: null});

export function computeTechnical(bars, code, expectedDate) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) ||
      (expectedDate !== undefined && !dateOk(expectedDate)))
    return base('invalid', code ?? null);
  if (!Array.isArray(bars) || bars.length === 0) return base('missing', code);
  if (bars.length > 400 || payloadRejection(bars) || simulatedMarker(bars))
    return base('invalid', code);
  let prev = null;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (!b || typeof b !== 'object' || Array.isArray(b) || b.code !== code ||
        !dateOk(b.date) || (prev !== null && b.date <= prev) ||
        !['open', 'high', 'low', 'close', 'volume'].every(k =>
          typeof b[k] === 'number' && Number.isFinite(b[k])) ||
        b.open <= 0 || b.high <= 0 || b.low <= 0 || b.close <= 0 ||
        b.high > 1e6 || b.volume < 0 || b.volume > 1e10 ||
        b.low > Math.min(b.open, b.close) || b.high < Math.max(b.open, b.close) ||
        payloadRejection(b) || simulatedMarker(b))
      return base('invalid', code);
    // batch88: 首根高低比>2 此前因 prev=null 漏检报 ok。
    if (b.high / b.low > 2) return base('invalid', code);
    if (prev !== null) {
      const pc = bars[i - 1].close;
      if (Math.abs(b.close / pc - 1) > 0.5) return base('invalid', code);
      // batch78: 开盘跳变>50%/日内高低比>2 物理不可能,此前报 ok
      if (Math.abs(b.open / pc - 1) > 0.5)
        return base('invalid', code);
    }
    // batch79: amount 负/零量有额/均价股手双单位均出高低外此前 ok
    if(b.amount!=null&&(!(typeof b.amount==='number'&&Number.isFinite(b.amount))||
       b.amount<0||(b.amount>0&&b.volume===0)||
       (b.amount>0&&b.volume>0&&
        !((b.amount/b.volume>=b.low*0.99&&b.amount/b.volume<=b.high*1.01)||
          (b.amount/b.volume/100>=b.low*0.99&&b.amount/b.volume/100<=b.high*1.01)))))
      return base('invalid',code);
    prev = b.date;
  }
  const last = bars[bars.length - 1];
  if (expectedDate !== undefined && last.date > expectedDate)
    return base('invalid', code); // 未来日线不进链
  const avg = (rows, k) => rows.reduce((s, b) => s + b[k], 0) / rows.length;
  const ma = n => bars.length >= n ? avg(bars.slice(-n), 'close') : null;
  const ma20 = ma(20);
  const prev5 = bars.length >= 6 ? avg(bars.slice(-6, -1), 'volume') : null;
  let upStreak = null;
  if (bars.length >= 2) {
    upStreak = 0;
    for (let i = bars.length - 1; i > 0 && bars[i].close > bars[i - 1].close; i--)
      upStreak++;
  }
  // stale 是合法状态非拒绝词：先以 ok 构造过判定真源再改状态
  // （同第二十四轮 stale 误报 invalid 教训）
  const r = {...base('ok', code),
    date: last.date, bars: bars.length,
    ma5: ma(5), ma10: ma(10), ma20, ma60: ma(60),
    deviation20Pct: ma20 ? (last.close / ma20 - 1) * 100 : null,
    high20: bars.length >= 20 ? Math.max(...bars.slice(-20).map(b => b.high)) : null,
    low20: bars.length >= 20 ? Math.min(...bars.slice(-20).map(b => b.low)) : null,
    volRatio5: prev5 > 0 ? last.volume / prev5 : null,
    upStreak};
  if (payloadRejection(r)) return base('invalid', code);
  if (expectedDate !== undefined && last.date !== expectedDate) r.status = 'stale';
  return r;
}
