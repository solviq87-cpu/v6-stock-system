// Wave9 source registry: field/scenario complement, pending never primary.
// Round 9 (2026-12-19): legal channels only, zero new fee, no registration,
// no bypass, no external code downloaded/run. See
// docs/validation/fayo-market-source-wave9-20261219.md
// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { payloadRejection } from './muse-wiring-state.mjs';
export const WAVE9_SOURCES = [
  // Verified live 2026-12-19 (Sat, data = 2026-12-18 close):
  // GET https://api.ashareapi.com/v1/changedist -> ok:true, structured
  // up 1631 / down 3726 / limitUp 57 / limitDown 22. Free, no key,
  // 5 req/min, 2000 items/IP/day, quote/kline refresh ~5min.
  // Terms (vendor doc): own app/research/commercial use allowed,
  // raw-data resale / scaled scraping redistribution forbidden.
  { id:'ashareapi-changedist', field:'market-breadth', scenario:'breadth-backup-5min', upstream:'ashareapi-multi', status:'verified', independent:true, refreshMin:5 },
  { id:'ashareapi-quote-kline-free', field:'quote-daily-kline', scenario:'focus-check-5min', upstream:'ashareapi-multi', status:'pending-verify', independent:true, refreshMin:5 },
  { id:'ashareapi-hot-sector', field:'hot-sector', scenario:'sector-heat-check', upstream:'ashareapi-multi', status:'pending-verify', independent:true },
  // Paid tiers exist (fund/orderbook/L2) but zero-fee rule: not adopted.
  { id:'ashareapi-fund-l2-paid', field:'mainflow-l2', scenario:'not-adopted-paid', upstream:'ashareapi-multi', status:'excluded-paid', independent:true },
  // Claims from a-stock-data V3.11 (2026-12-14 measured by author):
  // Tencent full-market snapshot incl. main net inflow, Tencent fund/sector
  // backup, THS kline incl. BSE. Same Tencent/THS upstream = channel only,
  // endpoint not yet independently verified here -> pending, never primary.
  { id:'tencent-snapshot-mainflow-claim', field:'batch-mainflow', scenario:'market-10min-check', upstream:'tencent', status:'pending-verify', independent:false },
  { id:'tencent-fund-sector-backup-claim', field:'mainflow-sector-daily', scenario:'post-market-check', upstream:'tencent', status:'pending-verify', independent:false },
  { id:'ths-kline-bse-claim', field:'kline-bse', scenario:'daily-backup', upstream:'ths', status:'pending-verify', independent:false },
  { id:'baidu-kline-ma', field:'kline-ma', scenario:'daily-check', upstream:'baidu', status:'pending-verify', independent:true },
  // Baidu PAE fundflow/fundsortlist offline since 2026-05: excluded.
  { id:'baidu-pae-fundflow', field:'mainflow', scenario:'none', upstream:'baidu', status:'excluded-dead', independent:true },
  // Daily research layers (not intraday): register, do not overclaim.
  { id:'cnequity-daily-lake', field:'daily-fundflow-sector', scenario:'post-market-research', upstream:'cnequity-aggregated', status:'pending-verify', independent:false },
  { id:'pipeworx-china-stocks-mcp', field:'mainflow-sector-daily', scenario:'post-market-check', upstream:'pipeworx-eastmoney', status:'pending-terms', independent:false },
  { id:'emshare-eastmoney-wrapper', field:'anomaly-mainflow-sector', scenario:'channel-backup', upstream:'eastmoney', status:'pending-license', independent:false },
];

export function wave9Primary(field){
  const c = WAVE9_SOURCES.filter(s=>s.field===field && s.status==='verified');
  return c.length ? c[0] : null; // pending/excluded never primary
}
export function wave9UsableAsPrimary(id){
  const s = WAVE9_SOURCES.find(x=>x.id===id);
  return !!s && s.status==='verified';
}
// Parse ashareapi /v1/changedist envelope. Breadth only, 5min-class
// refresh: never label realtime, never derive mainflow/speed from it.
export function parseAshareapiChangedist(payload){
  if(!payload || payload.ok !== true || payloadRejection(payload) || !Array.isArray(payload.structured) || !payload.structured[0])
    return { usable:false, reason:'bad-envelope' };
  const r = payload.structured[0];
  const num = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
  const up=num(r['上涨']), down=num(r['下跌']), flat=num(r['平盘']),
        suspended=num(r['停牌']), limitUp=num(r['涨停']), limitDown=num(r['跌停']);
  if([up,down,flat,suspended,limitUp,limitDown].some(v=>v===null))
    return { usable:false, reason:'bad-counts' };
  const total = up+down+flat+suspended;
  if(total <= 0 || limitUp > up || limitDown > down)
    return { usable:false, reason:'inconsistent-counts' };
  return { usable:true, up, down, flat, suspended, limitUp, limitDown, total,
           upRatio: up/total, kind:'vendor-calculated', freshness:'5min-class',
           asRealtime:false, label:'market-breadth-backup' };
}
// Free-tier guard: 5 req/min, 2000 items/IP/day; 429 -> back off, no tight retry.
export function wave9FreeQuotaGuard(usedToday, usedThisMinute){
  if(!Number.isFinite(usedToday) || !Number.isFinite(usedThisMinute) || usedToday<0 || usedThisMinute<0)
    return { usable:false, reason:'bad-usage' };
  if(usedToday >= 2000) return { usable:false, reason:'daily-items-exhausted', remaining:0 };
  if(usedThisMinute >= 5) return { usable:false, reason:'per-minute-limit', remaining:2000-usedToday };
  return { usable:true, remaining:2000-usedToday };
}
