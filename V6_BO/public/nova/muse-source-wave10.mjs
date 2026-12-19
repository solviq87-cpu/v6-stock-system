// Wave10 source registry: legal channels only, field/scenario complement.
// Round 10 (2026-12-19): public-data / academic / futures-official /
// fund-index-direct / altdata-official / BSE-NEEQ-bond / overseas-official /
// new API-MCP players. Zero fee, no registration, no bypass, no external
// code run. Pending never primary; delayed never labelled realtime;
// evidence-layer fields never become trading signals by themselves.
// See docs/validation/fayo-market-source-wave10-20261219.md
// 中央集成判定真源：拒绝信封不标可用。
import { payloadRejection } from './muse-wiring-state.mjs';
export const WAVE10_SOURCES = [
  // Overseas official delayed / reference (usable, labelled delayed)
  { id:'hkex-securities-delayed', field:'hk-quote-breadth', scenario:'hk-linkage-evidence', upstream:'hkex', status:'verified-delayed', independent:true, delayMin:15 },
  { id:'hkex-index-futures-delayed', field:'hsi-futures-basis', scenario:'hk-linkage-evidence', upstream:'hkex', status:'verified-delayed', independent:true, delayMin:15 },
  { id:'hkex-stock-connect-daily', field:'southbound-turnover-quota', scenario:'post-market-evidence', upstream:'hkex', status:'verified-daily', independent:true },
  { id:'hsiahp-monthly-factsheet', field:'ah-premium-anchor', scenario:'monthly-valuation-anchor', upstream:'hsi', status:'verified-monthly', independent:true },
  { id:'cme-equity-futures-delayed', field:'overnight-risk-state', scenario:'premarket-evidence', upstream:'cme', status:'verified-delayed', independent:true, delayMin:60 },
  { id:'cboe-vix-delayed', field:'vix-term-structure', scenario:'risk-evidence', upstream:'cboe', status:'verified-delayed', independent:true, delayMin:20 },
  { id:'sec-edgar-filings', field:'adr-filings-xbrl', scenario:'event-evidence', upstream:'sec', status:'verified', independent:true },
  { id:'nasdaq-trader-directory', field:'adr-universe-directory', scenario:'pool-maintenance', upstream:'nasdaq', status:'verified-daily', independent:true },
  // Fund / index direct sources (evidence layer)
  { id:'ftse-russell-constituent-weights', field:'index-constituent-weights', scenario:'index-evidence', upstream:'ftse', status:'pending-verify', independent:true },
  { id:'fund-manager-nav-direct', field:'fund-nav-check', scenario:'nav-cross-check', upstream:'fund-managers', status:'pending-verify', independent:true },
  { id:'msci-hsi-monthly-factsheet', field:'index-factsheet', scenario:'monthly-evidence', upstream:'msci-hsi', status:'pending-verify', independent:true },
  // Futures/options official daily files -> local basis/PCR/IV calc
  { id:'cn-futures-exchanges-daily', field:'futures-daily-oi-settlement', scenario:'post-market-evidence', upstream:'cn-futures-exchanges', status:'pending-verify', independent:true },
  // Altdata official disclosures (evidence only, cite source)
  { id:'nppa-game-licences', field:'game-licence-events', scenario:'sector-evidence', upstream:'nppa', status:'pending-verify', independent:true },
  { id:'mara-agri-daily-prices', field:'agri-daily-prices', scenario:'sector-evidence', upstream:'mara', status:'pending-verify', independent:true },
  { id:'nbs-nea-mot-official-stats', field:'macro-sector-stats', scenario:'sector-evidence', upstream:'cn-official-stats', status:'pending-verify', independent:true },
  { id:'cnipa-patent-monthly', field:'patent-monthly', scenario:'sector-evidence', upstream:'cnipa', status:'pending-verify', independent:true },
  // BSE/NEEQ/bond official raw material (terms/rosters, not quote feed)
  { id:'bse-neeq-bond-official-terms', field:'cb-terms-roster', scenario:'cb-premium-raw-material', upstream:'cn-exchanges', status:'pending-verify', independent:true },
  // No-increment conclusions registered so they are not re-searched:
  { id:'cn-public-data-platforms', field:'enterprise-industry', scenario:'none-registration-or-agreement', upstream:'cn-gov-open-data', status:'excluded-registration', independent:true },
  { id:'academic-ashare-lakes', field:'daily-fundflow-sector', scenario:'none-license-unproven', upstream:'aggregated-upstream', status:'excluded-license', independent:false },
  { id:'stooq-bulk-history', field:'adr-hk-history', scenario:'manual-backtest-only', upstream:'stooq', status:'excluded-terms', independent:true },
  { id:'sgx-a50-night', field:'a50-night-futures', scenario:'none-no-free-official-delayed', upstream:'sgx', status:'excluded-unavailable', independent:true },
];

export function wave10Primary(field){
  const c = WAVE10_SOURCES.filter(s=>s.field===field && s.status.startsWith('verified'));
  return c.length ? c[0] : null; // pending/excluded never primary
}
export function wave10UsableAsPrimary(id){
  const s = WAVE10_SOURCES.find(x=>x.id===id);
  return !!s && s.status.startsWith('verified');
}
// Delayed official data must carry its delay; never realtime, never signal.
export function labelDelayed(id, payload){
  const s = WAVE10_SOURCES.find(x=>x.id===id);
  if(!s || !s.status.startsWith('verified')) return { usable:false, reason:'not-verified' };
  if(!payload || typeof payload!=='object') return { usable:false, reason:'bad-payload' };
  const env={}; for(const k of ['ok','success','error']) if(k in payload) env[k]=payload[k];
  if(payloadRejection(env)) return { usable:false, reason:'envelope-rejected' };
  const delayMin = s.delayMin ?? null;
  return { usable:true, id, delayMin, asRealtime:false,
           evidenceOnly:true, label: delayMin ? `delayed-${delayMin}min-evidence` : 'daily-evidence' };
}
// FTSE-style full constituent weights: must sum ~100%, no partial-as-full.
export function checkConstituentWeights(rows){
  if(!Array.isArray(rows) || rows.length===0) return { usable:false, reason:'empty' };
  let sum=0;
  for(const r of rows){
    const w=Number(r?.weightPct);
    if(!r?.code || !Number.isFinite(w) || w<0) return { usable:false, reason:'bad-row' };
    sum+=w;
  }
  if(Math.abs(sum-100)>1) return { usable:false, reason:'weights-not-full', sum };
  return { usable:true, count:rows.length, sum, kind:'official-disclosure', evidenceOnly:true };
}
// EDGAR fair-access guard: declared UA required, <=10 req/s.
export function edgarGuard(userAgent, reqThisSecond){
  if(!userAgent || typeof userAgent!=='string' || userAgent.trim().length<3)
    return { usable:false, reason:'ua-required' };
  if(!Number.isFinite(reqThisSecond) || reqThisSecond<0 || reqThisSecond>=10)
    return { usable:false, reason:'rate-limit' };
  return { usable:true };
}
