// 并行线I: 雷达离线自算事件（分钟/日级研究证据）。
// 现状雷达仅接 /api/state opportunityRadar 本股事件；本模块用已接通的
// 腾讯分钟分时与日线离线自算事件，补零来源缺口。API sol 骨架要点:
// 3分钟涨速/量能放大/突破前20日高/距涨停，跨股跨日清窗，禁用未来数据。
// 严格分层: 分钟事件 tier=minute 不冒充15秒实时，日级 tier=daily
// 不冒充盘中；阈值仅研究证据 severity=research，不升级信号裁决，
// 正式权重归主工程。无事件不等于雷达正常。MoneyFlow 日级口径不变。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

export const RADAR_OFFLINE_THRESHOLDS = Object.freeze({
  speed3mPct: 1, intradaySwingPct: 2, volumeBurstRatio: 3,
  dailyVolumeRatio: 2, limitProximityPct: 0.5
});
const dateOk = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  s >= '2000-01-01' && s <= '2099-12-31' &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const shDate = at => new Date(at + 8 * 3600000).toISOString().slice(0, 10);
const base = (status, code) => ({status, code, kind: 'calculated',
  source: 'radar-offline', date: null, events: [],
  thresholds: RADAR_OFFLINE_THRESHOLDS,
  note: 'research-evidence-only:not-realtime-signal'});

function validBars(bars, code) {
  if (!Array.isArray(bars) || bars.length > 400 ||
      payloadRejection(bars) || simulatedMarker(bars)) return false;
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
        payloadRejection(b) || simulatedMarker(b)) return false;
    if (prev !== null && Math.abs(b.close / bars[i - 1].close - 1) > 0.5)
      return false;
    if (b.high / b.low > 2) return false; // batch88: 首根亦检
    if (prev !== null && Math.abs(b.open / bars[i - 1].close - 1) > 0.5)
      return false; // batch78: 同日线物理校验
    // batch79: amount 负/零量有额/均价股手双单位均出高低外此前 ok
    if(b.amount!=null&&(!(typeof b.amount==='number'&&Number.isFinite(b.amount))||
       b.amount<0||(b.amount>0&&b.volume===0)||
       (b.amount>0&&b.volume>0&&
        !((b.amount/b.volume>=b.low*0.99&&b.amount/b.volume<=b.high*1.01)||
          (b.amount/b.volume/100>=b.low*0.99&&b.amount/b.volume/100<=b.high*1.01)))))
      return false;
    prev = b.date;
  }
  return true;
}
function validSeries(series, code, now) {
  if (!Array.isArray(series) || series.length > 600 ||
      payloadRejection(series) || simulatedMarker(series)) return false;
  let prevAt = null, prevVol = null, day = null, prevPrice = null;
  for (const p of series) {
    if (!p || typeof p !== 'object' || Array.isArray(p) || p.code !== code ||
        typeof p.price !== 'number' || !Number.isFinite(p.price) ||
        p.price <= 0 || p.price > 1e6 ||
        typeof p.at !== 'number' || !Number.isFinite(p.at) || p.at < 1e12 ||
        (now !== undefined && p.at > now) ||
        (prevAt !== null && p.at <= prevAt) ||
        payloadRejection(p) || simulatedMarker(p)) return false;
    if (p.vol !== undefined && p.vol !== null &&
        (typeof p.vol !== 'number' || !Number.isFinite(p.vol) ||
         p.vol < 0 || p.vol > 1e12 ||
         (prevVol !== null && p.vol < prevVol))) return false;
    if (typeof p.vol === 'number') prevVol = p.vol;
    const d = shDate(p.at);
    if (day === null) day = d; else if (d !== day) return false; // 跨日清窗
    // batch78: 凌晨/午休/夜盘分钟点此前产出涨速事件(与分时
    // 解析同口径 09:30-11:30/13:00-15:00);2 分钟内价格翻倍级
    // 跳变(>50%)为字段错位,不作涨速证据。
    const mins = new Date(p.at + 8 * 3600000).getUTCHours() * 60 +
      new Date(p.at + 8 * 3600000).getUTCMinutes();
    if (!((mins >= 570 && mins <= 690) || (mins >= 780 && mins <= 900)))
      return false;
    // batch88: 间隔>2分钟的价格翻倍此前产出涨速/反弹事件;同日
    // 涨跌停带宽内相邻点跳变>50% 物理不可能,与间隔无关整组拒。
    if (prevAt !== null &&
        Math.abs(p.price / prevPrice - 1) > 0.5) return false;
    prevPrice = p.price;
    prevAt = p.at;
  }
  return true;
}

export function computeRadarOffline(input = {}) {
  // batch94: null/非对象入参此前解构 TypeError,降空如实 invalid。
  const {code, series, bars, expectedDate, now, limitUp, limitDown} =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) ||
      (expectedDate !== undefined && !dateOk(expectedDate)) ||
      (now !== undefined && !(typeof now === 'number' &&
        Number.isFinite(now) && now >= 1e12)) ||
      (limitUp != null && !(typeof limitUp === 'number' &&
        Number.isFinite(limitUp) && limitUp > 0)) ||
      (limitDown != null && !(typeof limitDown === 'number' &&
        Number.isFinite(limitDown) && limitDown > 0)) ||
      (limitUp != null && limitDown != null && limitDown >= limitUp))
    return base('invalid', code ?? null);
  const hasSeries = Array.isArray(series) && series.length > 0;
  const hasBars = Array.isArray(bars) && bars.length > 0;
  if (!hasSeries && !hasBars) return base('missing', code);
  if ((hasSeries && !validSeries(series, code, now)) ||
      (hasBars && !validBars(bars, code)) ||
      (series !== undefined && series !== null && !Array.isArray(series)) ||
      (bars !== undefined && bars !== null && !Array.isArray(bars)))
    return base('invalid', code);

  if (hasSeries && hasBars &&
      shDate(series[series.length - 1].at) !== bars[bars.length - 1].date)
    return base('invalid', code); // 分钟/日线异日混拼整组拒绝
  if (expectedDate !== undefined && hasBars &&
      bars[bars.length - 1].date > expectedDate)
    return base('invalid', code); // 未来日线不作证据
  // batch75: 无 expectedDate 时未来日线同样拒绝(以 now 上海日期为准);
  // 当日日线未收盘(15:00前)为未完成 bar,日级事件时点在未来,
  // 不产日级事件;仅日线输入时整体 stale,不冒充完整日级证据。
  const dailyComplete = !hasBars || now === undefined ||
    bars[bars.length - 1].date < shDate(now) ||
    now >= Date.parse(`${bars[bars.length - 1].date}T15:00:00+08:00`);
  if (hasBars && now !== undefined &&
      bars[bars.length - 1].date > shDate(now))
    return base('invalid', code);
  // batch75: 分钟末点年龄如实;超10分钟(全市场基础扫描周期)
  // 分钟事件不再称当前证据,整体 stale(研究证据保留,不进信号)。
  const minuteAgeMs = hasSeries && now !== undefined
    ? now - series[series.length - 1].at : null;
  const minuteStale = minuteAgeMs !== null && minuteAgeMs > 600000;
  const events = [];
  const T = RADAR_OFFLINE_THRESHOLDS;
  const ev = (type, tier, at, date, valuePct, evidence) => events.push({
    code, type, tier, at, date, valuePct, severity: 'research',
    kind: 'calculated', source: 'radar-offline', evidence});
  let date = null;

  if (hasSeries) {
    const last = series[series.length - 1];
    date = shDate(last.at);
    // 3分钟涨速: 末点与<=3分钟前最近点,窗口实际跨度>=2分钟才判
    const ref = [...series].reverse()
      .find(p => last.at - p.at >= 120000 && last.at - p.at <= 240000);
    if (ref) {
      const pct = (last.price / ref.price - 1) * 100;
      if (Math.abs(pct) >= T.speed3mPct)
        ev(pct > 0 ? 'speed-up-3m' : 'speed-down-3m', 'minute',
          last.at, date, pct,
          {fromPrice: ref.price, toPrice: last.price,
           windowMs: last.at - ref.at});
    }
    const prices = series.map(p => p.price);
    const hi = Math.max(...prices), lo = Math.min(...prices);
    const dd = (last.price / hi - 1) * 100;
    if (dd <= -T.intradaySwingPct)
      ev('intraday-drawdown-from-high', 'minute', last.at, date, dd,
        {intradayHigh: hi, price: last.price});
    const rb = (last.price / lo - 1) * 100;
    if (rb >= T.intradaySwingPct && dd > -T.intradaySwingPct)
      ev('intraday-rebound-from-low', 'minute', last.at, date, rb,
        {intradayLow: lo, price: last.price});
    // 量能放大: 近5分钟累计量增量/分钟 vs 此前20分钟均值/分钟
    const volPts = series.filter(p => typeof p.vol === 'number');
    // batch88: 量能末点远早于价格末点(旧量)此前以当前时点报
    // volume-burst;量末点须在末点 2 分钟内才判。
    if (volPts.length >= 10 &&
        last.at - volPts[volPts.length - 1].at <= 120000) {
      const tEnd = volPts[volPts.length - 1];
      const atOrBefore = ms => [...volPts].reverse()
        .find(p => p.at <= tEnd.at - ms);
      const p5 = atOrBefore(5 * 60000), p25 = atOrBefore(25 * 60000);
      if (p5 && p25 && tEnd.at - p5.at >= 240000 &&
          p5.at - p25.at >= 900000) {
        const recentPerMin = (tEnd.vol - p5.vol) / ((tEnd.at - p5.at) / 60000);
        const priorPerMin = (p5.vol - p25.vol) / ((p5.at - p25.at) / 60000);
        if (priorPerMin > 0 && recentPerMin / priorPerMin >= T.volumeBurstRatio)
          ev('volume-burst-5m', 'minute', last.at, date,
            recentPerMin / priorPerMin,
            {recentPerMin, priorPerMin, ratioUnit: 'x'});
      }
    }
    if (limitUp != null) {
      const dist = (limitUp / last.price - 1) * 100;
      if (dist >= 0 && dist <= T.limitProximityPct)
        ev('near-limit-up', 'minute', last.at, date, dist,
          {limitUp, price: last.price});
    }
    if (limitDown != null) {
      const dist = (last.price / limitDown - 1) * 100;
      if (dist >= 0 && dist <= T.limitProximityPct)
        ev('near-limit-down', 'minute', last.at, date, dist,
          {limitDown, price: last.price});
    }
  }

  if (hasBars && dailyComplete) {
    const last = bars[bars.length - 1];
    if (date === null) date = last.date;
    const at = Date.parse(`${last.date}T15:00:00+08:00`);
    if (bars.length >= 21) {
      const prior = bars.slice(-21, -1);
      const priorHigh = Math.max(...prior.map(b => b.high));
      const priorLow = Math.min(...prior.map(b => b.low));
      if (last.close > priorHigh)
        ev('breakout-20d-high', 'daily', at, last.date,
          (last.close / priorHigh - 1) * 100,
          {priorHigh20: priorHigh, close: last.close, adjust: 'none'});
      if (last.close < priorLow)
        ev('breakdown-20d-low', 'daily', at, last.date,
          (last.close / priorLow - 1) * 100,
          {priorLow20: priorLow, close: last.close, adjust: 'none'});
    }
    if (bars.length >= 6) {
      const priorAvg = bars.slice(-6, -1)
        .reduce((s, b) => s + b.volume, 0) / 5;
      if (priorAvg > 0 && last.volume / priorAvg >= T.dailyVolumeRatio)
        ev('daily-volume-surge', 'daily', at, last.date,
          last.volume / priorAvg,
          {volume: last.volume, prior5AvgVolume: priorAvg, ratioUnit: 'x'});
    }
  }

  if (date === null && hasBars) date = bars[bars.length - 1].date;
  const r = {...base('ok', code), date, events,
    minutePoints: hasSeries ? series.length : 0,
    bars: hasBars ? bars.length : 0,
    timeliness: {minuteAgeMs, minuteAged: minuteStale, dailyComplete}};
  if (payloadRejection(r)) return base('invalid', code);
  if (expectedDate !== undefined && date !== expectedDate) r.status = 'stale';
  if (minuteStale) r.status = 'stale';
  if (!dailyComplete && !hasSeries) r.status = 'stale';
  return r;
}
