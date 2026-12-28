// Wave8 source registry: field/scenario complement, pending never primary.
// Round 8 (2026-12-19): 8 angles, ~90 more channels checked legally
// (no registration, no payment, no bypass). See
// docs/validation/fayo-market-source-wave8-20261219.md
// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { payloadRejection } from './muse-wiring-state.mjs';
export const WAVE8_SOURCES = [
  // Batch / intraday backup
  { id:'easytick-basket', field:'batch-quote', scenario:'market-10min-backup', upstream:'easytick-undisclosed', status:'pending-terms', independent:true, quotaPerDay:10 },
  { id:'quantdash-snapshot', field:'batch-quote', scenario:'market-backup', upstream:'quantdash-undisclosed', status:'pending-key', independent:true },
  { id:'tickflow-focus', field:'quote-depth', scenario:'focus-backup', upstream:'tickflow-undisclosed', status:'pending-key', independent:true },
  { id:'moomoo-focus-lv1', field:'quote-depth-tick', scenario:'focus-backup', upstream:'futu', status:'pending-login', independent:true },
  { id:'longbridge-capital-flow', field:'capital-flow', scenario:'focus-check', upstream:'longbridge', status:'pending-account', independent:true },
  // Anomaly / sector official channel
  { id:'ths-financial-api', field:'anomaly-limitpool-sector', scenario:'intraday-evidence', upstream:'ths', status:'pending-key', independent:true },
  { id:'eastmoney-miaoxiang-mcp', field:'mainflow-sector', scenario:'channel-backup', upstream:'eastmoney', status:'pending-key', independent:false },
  { id:'kk-capital-review', field:'limitup-review', scenario:'post-market-evidence', upstream:'kk-capital', status:'pending-terms', independent:true },
  // Daily moneyflow / daily check
  { id:'bigquant-moneyflow-288', field:'moneyflow-daily', scenario:'post-market-check', upstream:'bigquant', status:'pending-sdk', independent:true },
  { id:'joinquant-moneyflow-daily', field:'moneyflow-daily', scenario:'post-market-check', upstream:'joinquant', status:'pending-lag-verify', independent:true },
  { id:'tiingo-daily-check', field:'daily', scenario:'focus-check-nopersist', upstream:'tiingo', status:'pending-key', independent:true, persist:false },
  { id:'eodhd-delayed-check', field:'delayed-quote-daily', scenario:'focus-check', upstream:'eodhd', status:'pending-key', independent:true },
  { id:'alphavantage-daily-check', field:'daily', scenario:'focus-check', upstream:'alphavantage', status:'pending-key', independent:true },
  { id:'databull-daily-sector', field:'daily-sector', scenario:'post-market', upstream:'databull-undisclosed', status:'pending-key', independent:true },
  // Official daily evidence layer (zero fee, public)
  { id:'csindex-constituents', field:'index-constituents-weight', scenario:'pool-base', upstream:'csindex', status:'pending-verify', independent:true },
  { id:'cnindex-constituents', field:'index-constituents-weight', scenario:'pool-base', upstream:'cnindex', status:'pending-verify', independent:true },
  { id:'csindex-industry-class', field:'industry-class', scenario:'sector-base', upstream:'csindex', status:'pending-verify', independent:true },
  { id:'cffex-basis-netshort', field:'futures-basis-position', scenario:'daily-evidence', upstream:'cffex', status:'pending-verify', independent:true },
  { id:'gfex-warehouse', field:'commodity-warehouse', scenario:'sector-evidence', upstream:'gfex', status:'pending-verify', independent:true },
  { id:'etf-shares-pcf', field:'etf-flow-proxy', scenario:'daily-evidence', upstream:'exchange-fundco', status:'pending-verify', independent:true },
  { id:'chinabond-curve', field:'bond-yield-curve', scenario:'macro-evidence', upstream:'chinabond', status:'pending-verify', independent:true },
  { id:'cfets-midrate', field:'fx-midrate', scenario:'macro-evidence', upstream:'cfets', status:'pending-verify', independent:true },
  { id:'hkex-southbound-holding', field:'southbound-holding', scenario:'daily-evidence', upstream:'hkex', status:'pending-verify', independent:true },
  { id:'msci-ftse-rebalance', field:'index-rebalance-event', scenario:'event-evidence', upstream:'msci-ftse', status:'pending-verify', independent:true },
];

export function wave8Primary(field){
  const c = WAVE8_SOURCES.filter(s=>s.field===field && s.status==='verified');
  return c.length ? c[0] : null; // pending never primary
}
export function wave8UsableAsPrimary(id){
  const s = WAVE8_SOURCES.find(x=>x.id===id);
  return !!s && s.status==='verified';
}
// EasyTick free basket: hard quota guard, never burn beyond free tier.
export function wave8QuotaGuard(id, usedToday){
  const s = WAVE8_SOURCES.find(x=>x.id===id);
  if(!s || !Number.isFinite(s.quotaPerDay)) return { usable:false, reason:'no-quota-defined' };
  if(!Number.isFinite(usedToday) || usedToday < 0) return { usable:false, reason:'bad-usage' };
  return usedToday < s.quotaPerDay
    ? { usable:true, remaining: s.quotaPerDay - usedToday }
    : { usable:false, reason:'free-quota-exhausted', remaining:0 };
}
// Tiingo free tier forbids persistence: memory-only check, never store.
export function wave8PersistGuard(id){
  const s = WAVE8_SOURCES.find(x=>x.id===id);
  if(!s) return { persist:false, reason:'unknown-source' };
  return s.persist === false
    ? { persist:false, reason:'license-forbids-persistence' }
    : { persist:false, reason:'pending-terms-unverified' };
}
// Official daily evidence is evidence only, never a trading signal;
// northbound holding is quarterly since 2024-08-19, never label daily.
export function wave8EvidenceGuard(item){
  if(!item || typeof item.field !== 'string') return { usable:false, reason:'bad-item' };
  const env={}; for(const k of ['ok','success','error']) if(k in item) env[k]=item[k];
  if(payloadRejection(env)) return { usable:false, reason:'envelope-rejected' };
  if(item.field === 'northbound-holding' && item.frequency === 'daily')
    return { usable:false, reason:'northbound-is-quarterly-since-2024-08-19' };
  return { usable:true, asSignal:false, label:'daily-evidence-only' };
}
