// 数据时效分层（batch44）：日级/分钟级/实时/无时点严格分离。
// 新浪 MoneyFlow 为日级厂商计算研究来源，永不作盘中实时主力资金；
// 新浪行业板块回包无日期，永不作当日板块异动信号；腾讯 1 分钟
// 分时只支撑分钟级涨速，不冒充 15 秒实时。已知来源层级由本模块
// 强制判定，调用方自报 granularity 不能升级层级。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

export const DATA_TIERS = Object.freeze(['realtime', 'minute', 'daily', 'undated']);
const FORCED = Object.freeze({
  fundFlow: 'daily', fundamentals: 'daily', technical: 'daily', oscillators: 'daily', bars: 'daily',
  volatility: 'daily', returns: 'daily', pricePosition: 'daily', volumeStructure: 'daily', gapStructure: 'daily', candleStructure: 'daily', costStructure: 'daily', trendStrength: 'daily', moneyFlowIndex: 'daily', accumulation: 'daily', cciWilliams: 'daily', ichimoku: 'daily', parabolicSar: 'daily', aroon: 'daily', vortex: 'daily', chaikin: 'daily', ultimateOscillator: 'daily', keltner: 'daily',
  patterns6: 'daily', fourteenRecheck: 'daily', paperEquity: 'daily',
  sector: 'undated', series: 'minute'
});
const dateOk = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

// batch77: 只有已知实时来源可自报 realtime;未知 id 自报
// realtime 此前可直接进盘中信号白名单。
const REALTIME_IDS = new Set(['quote', 'book', 'index']);

export function classifyDataTiers(evidence, now, targetDay) {
  const list = Array.isArray(evidence) ? evidence : [];
  const seen = new Set();
  const items = [];
  for (const e of list.slice(0, 64)) {
    const id = typeof e?.id === 'string' && e.id ? e.id : null;
    const reasons = [];
    if (!id || seen.has(id)) reasons.push('id-missing-or-duplicate');
    if (id) seen.add(id);
    if (!e || typeof e !== 'object' || Array.isArray(e) ||
        payloadRejection(e) || simulatedMarker(e)) reasons.push('evidence-rejected-or-simulated');
    let tier = FORCED[id] ?? (DATA_TIERS.includes(e?.granularity) ? e.granularity : 'undated');
    if (!FORCED[id] && tier === 'realtime' && !REALTIME_IDS.has(id)) {
      tier = 'undated';
      reasons.push('realtime-unknown-source-downgraded');
    }
    if (targetDay != null && !dateOk(targetDay))
      reasons.push('target-day-invalid');
    if (FORCED[id] && e?.granularity && e.granularity !== FORCED[id])
      reasons.push(`granularity-spoof:${id}自报${e.granularity}强制${FORCED[id]}`);
    const at = typeof e?.at === 'number' && Number.isFinite(e.at) ? e.at : null;
    const ageMs = at != null && Number.isFinite(now) ? now - at : null;
    if (tier === 'realtime' && (at == null || ageMs == null)) { tier = 'undated'; reasons.push('realtime-without-timestamp'); }
    if (ageMs != null && ageMs < 0) reasons.push('timestamp-in-future');
    if ((tier === 'daily' || tier === 'minute') && e?.date != null && !dateOk(e.date))
      reasons.push('date-invalid');
    if (tier === 'daily' && targetDay && e?.date && e.date !== targetDay)
      reasons.push('daily-date-mismatch');
    // batch77: 日级无日期/分钟级日期与目标日不符,不得进研究
    // 白名单冒充当日证据(此前仅日级错日被拦)。
    if (tier === 'daily' && e?.date == null)
      reasons.push('daily-date-missing');
    if (tier === 'minute' && targetDay && e?.date !== targetDay)
      reasons.push('minute-date-mismatch');
    const valid = reasons.every(r => r.startsWith('granularity-spoof'));
    const canUseForIntradaySignal = valid && tier === 'realtime' &&
      ageMs != null && ageMs >= 0 && ageMs <= 15000;
    if (tier === 'realtime' && valid && !canUseForIntradaySignal)
      reasons.push('realtime-age-over-15s');
    if (tier === 'daily') reasons.push('daily-research-only:not-intraday');
    if (tier === 'minute') reasons.push('minute-level:not-15s-realtime');
    if (tier === 'undated') reasons.push('undated:not-dated-signal');
    items.push({id, tier, source: e?.source ?? null, kind: e?.kind ?? null,
      date: e?.date ?? null, at, ageMs, canUseForIntradaySignal,
      canUseForResearch: valid && tier !== 'undated', reasons});
  }
  if (list.length > 64) items.push({id: null, tier: 'undated', source: null,
    kind: null, date: null, at: null, ageMs: null,
    canUseForIntradaySignal: false, canUseForResearch: false,
    reasons: ['evidence-overflow-over-64']});
  const counts = {realtime: 0, minute: 0, daily: 0, undated: 0};
  for (const i of items) counts[i.tier]++;
  return {items, counts,
    intradayReady: items.filter(i => i.canUseForIntradaySignal).map(i => i.id),
    researchReady: items.filter(i => i.canUseForResearch).map(i => i.id),
    summary: `实时${counts.realtime}/分钟${counts.minute}/日级${counts.daily}/无时点${counts.undated}`};
}
