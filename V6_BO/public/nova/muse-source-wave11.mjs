// Wave11 source registry: legal channels only, field/scenario complement.
// Round 11 (2026-12-19): US official / intl orgs / CN ministries /
// power-carbon-commodity / HK-MO-SG official / weather-remote-sensing /
// global index-ETF issuers / shipping-logistics physical volumes.
// Zero fee, no registration, no bypass, no external code run.
// Pending/excluded never primary; evidence layer never becomes a
// trading signal by itself; missing never filled with zero.
// See docs/validation/fayo-market-source-wave11-20261219.md
// 中央集成判定真源：拒绝信封不标可用。
import { payloadRejection } from './muse-wiring-state.mjs';
const envRejected=(x)=>{const env={};if(x&&typeof x==='object')for(const k of ['ok','success','error'])if(k in x)env[k]=x[k];return !!payloadRejection(env);};
export const WAVE11_SOURCES = [
  // US official, no key (overnight risk evidence, daily/weekly)
  { id:'us-treasury-yield-xml', field:'us-treasury-yield-real-rate', scenario:'overnight-risk', upstream:'us-treasury', status:'verified-daily', independent:true },
  { id:'nyfed-markets-api', field:'sofr-effr-repo-liquidity', scenario:'overnight-risk', upstream:'ny-fed', status:'verified-daily', independent:true },
  { id:'us-fiscaldata-api', field:'treasury-auction-tga', scenario:'overnight-risk', upstream:'us-treasury', status:'verified-daily', independent:false },
  { id:'fed-h15-h10-xml', field:'us-credit-fx-reference-check', scenario:'overnight-risk-check', upstream:'us-treasury-fed', status:'verified-daily', independent:false },
  { id:'cftc-cot', field:'futures-spec-positioning', scenario:'weekly-crowding-evidence', upstream:'cftc', status:'verified-weekly', independent:true },
  { id:'finra-regsho-daily', field:'adr-short-volume-flow', scenario:'adr-sentiment-evidence', upstream:'finra', status:'verified-daily', independent:true },
  { id:'bls-public-api-nokey', field:'us-cpi-payroll-events', scenario:'macro-event-calendar', upstream:'bls', status:'verified-monthly', independent:true },
  { id:'eia-api-v2', field:'oil-gas-spot-inventory', scenario:'commodity-evidence', upstream:'eia', status:'pending-key', independent:true },
  { id:'occ-daily-volume-oi', field:'put-call-sentiment', scenario:'overnight-risk', upstream:'occ', status:'pending-terms', independent:true },
  { id:'finra-trace-ats', field:'bond-darkpool-realtime', scenario:'none-license-or-delay', upstream:'finra', status:'excluded-license', independent:true },
  // International organisations (macro/FX/trade evidence)
  { id:'ecb-exr-reference', field:'eur-cny-reference-fx', scenario:'post-close-fx-evidence', upstream:'ecb', status:'verified-daily', independent:true },
  { id:'bis-eer-cbpol', field:'cny-neer-reer-policy-rates', scenario:'macro-cycle-evidence', upstream:'bis', status:'verified-monthly', independent:false },
  { id:'oecd-china-cli', field:'china-leading-indicator', scenario:'macro-cycle-evidence', upstream:'oecd', status:'verified-monthly', independent:true },
  { id:'eurostat-comext', field:'eu-imports-from-china-by-product', scenario:'export-chain-evidence', upstream:'eurostat', status:'verified-monthly', independent:false },
  { id:'un-comtrade-preview', field:'bilateral-hs-trade-narrow', scenario:'trade-evidence', upstream:'un-comtrade', status:'verified-monthly', independent:false },
  { id:'world-bank-indicators', field:'fdi-annual-macro-history', scenario:'long-history-evidence', upstream:'world-bank-imf', status:'verified-annual', independent:false },
  { id:'imf-sdmx-weo-bop', field:'weo-bop-iip-cdis', scenario:'macro-external-evidence', upstream:'imf', status:'pending-auth', independent:true },
  // CN ministries/regulators (sector evidence + risk events, monthly/event)
  { id:'cn-customs-monthly', field:'export-volume-value-by-product', scenario:'export-chain-evidence', upstream:'cn-customs', status:'verified-monthly', independent:true },
  { id:'mofcom-weekly-prices', field:'consumer-agri-weekly-prices', scenario:'consumer-sector-evidence', upstream:'mofcom', status:'verified-weekly', independent:true },
  { id:'miit-auto-telecom-monthly', field:'auto-telecom-output', scenario:'sector-evidence', upstream:'miit-caam', status:'verified-monthly', independent:false },
  { id:'ndrc-fuel-price-adjust', field:'refined-oil-price-adjust', scenario:'energy-cost-evidence', upstream:'ndrc', status:'verified-event', independent:true },
  { id:'samr-recall-inspection', field:'recall-food-inspection-risk', scenario:'stock-risk-event', upstream:'samr', status:'verified-event', independent:true },
  { id:'nfra-bank-insurance-stats', field:'bank-insurance-sector-stats', scenario:'financial-sector-evidence', upstream:'nfra', status:'verified-quarterly', independent:true },
  { id:'csrc-penalties-ipo', field:'penalty-ipo-risk-events', scenario:'stock-risk-event', upstream:'csrc', status:'verified-event', independent:true },
  { id:'nhsa-centralized-procurement', field:'drug-procurement-price-volume', scenario:'pharma-event-evidence', upstream:'nhsa', status:'pending-verify', independent:true },
  { id:'caac-nra-spb-monthly', field:'aviation-rail-express-volumes', scenario:'transport-sector-evidence', upstream:'cn-transport-regulators', status:'verified-monthly', independent:true },
  { id:'mct-holiday-tourism', field:'holiday-tourism-spend', scenario:'tourism-sector-evidence', upstream:'mct', status:'verified-event', independent:true },
  // Power / carbon / green certs / spot commodities (daily-weekly evidence)
  { id:'cea-carbon-daily', field:'carbon-cea-price-volume', scenario:'green-power-evidence', upstream:'seeex', status:'verified-daily', independent:true },
  { id:'ccer-daily', field:'ccer-price-volume', scenario:'green-power-evidence', upstream:'cgreenex', status:'verified-daily', independent:true },
  { id:'green-cert-monthly', field:'green-cert-issuance-trade-price', scenario:'green-power-evidence', upstream:'nea', status:'verified-monthly', independent:true },
  { id:'sge-benchmark-daily', field:'shanghai-gold-silver-benchmark', scenario:'gold-sector-anchor', upstream:'sge', status:'verified-daily', independent:true },
  { id:'shpgx-lng-weekly', field:'lng-import-price-index', scenario:'gas-cost-evidence', upstream:'shpgx-customs', status:'verified-weekly', independent:false },
  { id:'coal-price-headlines', field:'coal-spot-bspi-ceci', scenario:'coal-power-evidence', upstream:'cctd-ceci', status:'verified-daily', independent:true },
  { id:'cspi-steel-weekly', field:'steel-price-index', scenario:'steel-sector-evidence', upstream:'cisa', status:'verified-weekly', independent:true },
  { id:'ccmn-nonferrous-spot', field:'nonferrous-spot-premium', scenario:'nonferrous-evidence', upstream:'ccmn', status:'verified-daily', independent:true },
  { id:'power-exchange-spot-curves', field:'spot-power-clearing-price', scenario:'none-members-only', upstream:'power-exchanges', status:'excluded-members', independent:true },
  // HK / MO / SG official
  { id:'hkma-open-api', field:'hkd-liquidity-hibor', scenario:'hk-linkage-gate', upstream:'hkma', status:'verified-daily', independent:true },
  { id:'sfc-short-position-weekly', field:'hk-short-position-stock', scenario:'hk-short-crowding', upstream:'sfc', status:'verified-weekly', independent:true },
  { id:'mas-fx-sora', field:'sgd-fx-sora', scenario:'asia-liquidity-evidence', upstream:'mas', status:'verified-daily', independent:true },
  { id:'hkex-short-turnover-page', field:'hk-short-turnover-daily', scenario:'none-terms-forbid-scraping', upstream:'hkex', status:'excluded-terms', independent:true },
  { id:'amcm-undocumented-api', field:'mop-fx-maibor', scenario:'none-no-license-no-increment', upstream:'amcm', status:'excluded-license', independent:true },
  // Weather / disaster / remote sensing (event evidence only)
  { id:'usgs-earthquake-feed', field:'earthquake-events', scenario:'disaster-event-evidence', upstream:'usgs', status:'verified', independent:true },
  { id:'gdacs-disaster-feed', field:'global-disaster-alerts', scenario:'disaster-event-evidence', upstream:'gdacs-jrc-ocha', status:'verified', independent:false },
  { id:'nasa-firms-static', field:'active-fire-detections', scenario:'disaster-event-evidence', upstream:'nasa-firms', status:'verified', independent:true },
  { id:'nasa-power-daily', field:'solar-weather-reanalysis', scenario:'agri-power-background', upstream:'nasa-power', status:'verified-daily', independent:true },
  { id:'ecmwf-open-data', field:'weather-forecast-grids', scenario:'forecast-evidence', upstream:'ecmwf', status:'verified', independent:true },
  { id:'open-meteo-free', field:'weather-flood-forecast', scenario:'forecast-evidence-noncommercial', upstream:'open-meteo-models', status:'pending-noncommercial', independent:false },
  { id:'cma-weather-api', field:'cn-weather-warnings', scenario:'official-warning-evidence', upstream:'cma', status:'pending-registration', independent:true },
  // Global index / ETF issuers (evidence snapshots, no auto-scrape)
  { id:'solactive-stoxx-factsheets', field:'index-top10-sector-weights', scenario:'index-evidence-snapshot', upstream:'solactive-stoxx', status:'pending-verify', independent:true },
  { id:'ishares-spdr-holdings', field:'china-etf-holdings-weights', scenario:'foreign-inclusion-evidence', upstream:'blackrock-ssga', status:'pending-license', independent:true },
  { id:'vanguard-vwo-holdings', field:'em-china-weight-monthly', scenario:'index-evidence-snapshot', upstream:'vanguard', status:'pending-license', independent:true },
  { id:'nikkei-index-data', field:'japan-market-environment', scenario:'external-environment', upstream:'nikkei', status:'verified-monthly', independent:true },
  // Shipping / logistics physical volumes (freight indices excluded)
  { id:'mot-weekly-logistics', field:'port-container-throughput-weekly', scenario:'shipping-volume-evidence', upstream:'mot', status:'verified-weekly', independent:true },
  { id:'spb-express-monthly', field:'express-volume-revenue', scenario:'logistics-sector-evidence', upstream:'spb', status:'verified-monthly', independent:true },
  { id:'listed-port-airport-express-monthly', field:'company-monthly-operations', scenario:'company-volume-evidence', upstream:'cninfo-disclosure', status:'verified-monthly', independent:true },
  { id:'cflp-logistics-pmi', field:'logistics-prosperity-index', scenario:'logistics-sector-evidence', upstream:'cflp', status:'verified-monthly', independent:true },
  { id:'eia-weekly-petroleum-files', field:'us-oil-inventory-refinery', scenario:'energy-physical-evidence', upstream:'eia', status:'verified-weekly', independent:true },
  { id:'freight-indices-licensed', field:'bdi-scfi-wci-fbx-freight-rates', scenario:'none-license-required', upstream:'baltic-sse-drewry-freightos', status:'excluded-license', independent:true },
];

export function wave11Primary(field){
  const c = WAVE11_SOURCES.filter(s=>s.field===field && s.status.startsWith('verified'));
  return c.length ? c[0] : null; // pending/excluded never primary
}
export function wave11UsableAsPrimary(id){
  const s = WAVE11_SOURCES.find(x=>x.id===id);
  return !!s && s.status.startsWith('verified');
}
// Evidence rows must carry period + publish date; never realtime/signal.
export function labelEvidence(id, row){
  const s = WAVE11_SOURCES.find(x=>x.id===id);
  if(!s || !s.status.startsWith('verified')) return { usable:false, reason:'not-verified' };
  if(!row || typeof row!=='object') return { usable:false, reason:'bad-row' };
  if(envRejected(row)) return { usable:false, reason:'envelope-rejected' };
  if(!row.period || !row.publishDate) return { usable:false, reason:'period-and-publish-date-required' };
  if(row.value===undefined || row.value===null) return { usable:false, reason:'missing-not-zero' };
  return { usable:true, id, field:s.field, asRealtime:false, evidenceOnly:true,
           label:`${s.status}-evidence`, period:row.period, publishDate:row.publishDate };
}
// SFC short positions: unlisted means below threshold, never zero.
export function shortPositionState(row){
  if(!row || typeof row!=='object' || !row.code) return { usable:false, reason:'bad-row' };
  if(row.listed===false) return { usable:true, code:row.code, state:'below_threshold_or_none', shares:null };
  const shares=Number(row.shares);
  if(!Number.isFinite(shares) || shares<0) return { usable:false, reason:'bad-shares' };
  return { usable:true, code:row.code, state:'reported', shares };
}
// Coal calibers must not mix: BSPI composite (spot:contract 1:9) != spot.
export function coalCaliberGuard(field, caliber){
  const ok = { coal_spot_5500:'cctd-spot', coal_bspi_composite:'bspi-composite',
               coal_lt_contract:'long-term-contract', ceci_sample:'ceci-sample' };
  if(!(field in ok)) return { usable:false, reason:'unknown-coal-field' };
  if(ok[field]!==caliber) return { usable:false, reason:'caliber-mismatch', expected:ok[field] };
  return { usable:true, field, caliber };
}
// Disaster events: data_kind is mandatory; forecast != observation.
const DATA_KINDS = new Set(['forecast','observation','reanalysis','satellite_detection','disaster_event']);
export function disasterEventGuard(ev){
  if(!ev || typeof ev!=='object') return { usable:false, reason:'bad-event' };
  if(envRejected(ev)) return { usable:false, reason:'envelope-rejected' };
  if(!DATA_KINDS.has(ev.dataKind)) return { usable:false, reason:'data-kind-required' };
  if(!ev.source || !ev.sourceEventId || !ev.fetchedAt) return { usable:false, reason:'provenance-required' };
  if(ev.dataKind==='forecast' && !ev.validFrom) return { usable:false, reason:'forecast-validity-required' };
  return { usable:true, evidenceOnly:true, asRealtime:false,
           dedupeKey:`${ev.dataKind}:${ev.sourceEventId}` };
}
// Access guards: OECD forbids VPN/anonymised access; Open-Meteo free
// tier is non-commercial only; IMF pending until auth confirmed.
export function accessGuard(id, ctx={}){
  if(id==='oecd-china-cli' && ctx.viaVpn) return { usable:false, reason:'oecd-vpn-forbidden' };
  if(id==='open-meteo-free' && ctx.commercial) return { usable:false, reason:'open-meteo-free-noncommercial-only' };
  const s = WAVE11_SOURCES.find(x=>x.id===id);
  if(!s) return { usable:false, reason:'unknown-source' };
  if(!s.status.startsWith('verified')) return { usable:false, reason:s.status };
  return { usable:true, id };
}
