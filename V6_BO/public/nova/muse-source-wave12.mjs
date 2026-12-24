// Wave12 source registry: legal channels only, field/scenario complement.
// Round 12 (2026-12-19): APAC official / Europe official / global central
// banks / commodity-agri official / CN procurement-penalty-environment /
// global disclosure-patent / official RSS-open data / bond-FX-crypto.
// Zero fee, no bypass; registration-required sources stay pending until
// the owner registers. Pending/excluded/manual never primary; evidence
// layer never becomes a trading signal; missing never filled with zero.
// See docs/validation/fayo-market-source-wave12-20261219.md
// 中央集成判定真源：拒绝信封不标可用。
import { payloadRejection } from './muse-wiring-state.mjs';
const envRejected=(x)=>{const env={};if(x&&typeof x==='object')for(const k of ['ok','success','error'])if(k in x)env[k]=x[k];return !!payloadRejection(env);};
export const WAVE12_SOURCES = [
  // APAC official (daily linkage / sector evidence, no intraday A-share)
  { id:'twse-tpex-openapi', field:'tw-monthly-revenue-institutional-margin', scenario:'electronics-chain-evidence', upstream:'twse-tpex', status:'verified-daily', independent:true },
  { id:'taifex-openapi', field:'tw-futures-oi-night-settlement', scenario:'open-sentiment-evidence', upstream:'taifex', status:'verified-daily', independent:true },
  { id:'boj-timeseries-api', field:'jpy-rate-tankan', scenario:'overnight-risk', upstream:'boj', status:'verified-daily', independent:true },
  { id:'japan-stats-dashboard', field:'japan-macro-monthly', scenario:'macro-evidence', upstream:'japan-stats', status:'verified-monthly', independent:true },
  { id:'cbc-dgbas-tw', field:'twd-fx-tw-macro', scenario:'asia-fx-evidence', upstream:'cbc-dgbas', status:'verified-daily', independent:true },
  { id:'tw-mops-via-twse', field:'tw-listed-disclosure', scenario:'supply-chain-disclosure', upstream:'twse-mops', status:'verified-event', independent:false },
  { id:'india-mospi-esankhyiki', field:'india-macro-monthly', scenario:'macro-evidence', upstream:'mospi', status:'verified-monthly', independent:true },
  { id:'jpx-krx-nse-delayed-pages', field:'apac-delayed-quotes-manual', scenario:'manual-only-terms', upstream:'jpx-krx-nse', status:'excluded-terms', independent:true },
  { id:'korea-official-apis', field:'kr-market-disclosure', scenario:'pending-owner-registration', upstream:'krx-bok-dart', status:'pending-registration', independent:true },
  // Europe official (delayed native + macro + short disclosure)
  { id:'lse-delayed-dmd', field:'uk-delayed-trades-book', scenario:'europe-overnight-evidence', upstream:'lseg', status:'verified-delayed15', independent:true },
  { id:'deutsche-boerse-delayed', field:'de-delayed-trades-book', scenario:'europe-overnight-evidence', upstream:'deutsche-boerse', status:'verified-delayed15', independent:true },
  { id:'euronext-delayed', field:'fr-delayed-trades', scenario:'europe-overnight-evidence', upstream:'euronext', status:'verified-delayed15', independent:true },
  { id:'boe-database', field:'gbp-rate-gilt-yields', scenario:'overnight-risk', upstream:'boe', status:'verified-daily', independent:true },
  { id:'ons-beta-api', field:'uk-macro-monthly', scenario:'macro-evidence', upstream:'ons', status:'verified-monthly', independent:true },
  { id:'fca-ansp-short', field:'uk-aggregate-net-short', scenario:'short-crowding-evidence', upstream:'fca', status:'verified-daily', independent:true },
  { id:'amf-net-short', field:'fr-named-net-short', scenario:'short-crowding-evidence', upstream:'amf', status:'verified-event', independent:true },
  { id:'esma-firds-fitrs', field:'eu-instrument-master-liquidity', scenario:'reference-master', upstream:'esma', status:'verified-daily', independent:true },
  { id:'bundesbank-sdmx', field:'eur-fx-bund-yields', scenario:'overnight-risk', upstream:'bundesbank-ecb', status:'verified-daily', independent:false },
  { id:'insee-melodi', field:'fr-macro-monthly', scenario:'macro-evidence', upstream:'insee', status:'verified-monthly', independent:true },
  { id:'destatis-genesis-api', field:'de-macro-monthly', scenario:'pending-owner-registration', upstream:'destatis', status:'pending-registration', independent:true },
  // Global central banks (daily fixing, pre-open risk card)
  { id:'boc-valet-api', field:'cad-fx-policy-corra', scenario:'overnight-risk', upstream:'boc', status:'verified-daily', independent:true },
  { id:'rba-stat-tables-csv', field:'aud-fx-cash-rate-yields', scenario:'asia-risk-proxy', upstream:'rba', status:'verified-daily', independent:true },
  { id:'snb-cube-api', field:'chf-policy-saron', scenario:'overnight-risk', upstream:'snb', status:'verified-daily', independent:true },
  { id:'snb-devkum-monthly-fx', field:'chf-fx-monthly-average', scenario:'macro-monthly-only', upstream:'snb', status:'verified-monthly', independent:false },
  { id:'bok-ecos-api', field:'krw-rate-yields', scenario:'pending-owner-registration', upstream:'bok', status:'pending-registration', independent:true },
  { id:'rbi-dbie', field:'inr-policy-fx', scenario:'manual-only-no-api', upstream:'rbi', status:'excluded-no-api', independent:true },
  // Commodity / agriculture official
  { id:'usda-nass-wasde-psd', field:'agri-supply-demand-stocks', scenario:'agri-sector-evidence', upstream:'usda', status:'verified-monthly', independent:true },
  { id:'usda-ams-market-news', field:'us-spot-agri-livestock-prices', scenario:'agri-spot-evidence', upstream:'usda-ams', status:'verified-daily', independent:false },
  { id:'world-bank-pink-sheet', field:'commodity-monthly-prices', scenario:'commodity-cycle-anchor', upstream:'world-bank', status:'verified-monthly', independent:true },
  { id:'fao-ffpi-faostat', field:'food-price-index-agri-stats', scenario:'food-inflation-evidence', upstream:'fao', status:'verified-monthly', independent:true },
  { id:'iea-omr-highlights', field:'oil-balance-highlights', scenario:'energy-evidence-summary', upstream:'iea', status:'verified-monthly', independent:true },
  { id:'opec-momr', field:'oil-balance-appendix', scenario:'energy-evidence-summary', upstream:'opec', status:'verified-monthly', independent:true },
  { id:'lme-ice-delayed-eod', field:'metals-energy-settlement-manual', scenario:'manual-only-license', upstream:'lme-ice', status:'excluded-license', independent:true },
  // CN procurement / bankruptcy / penalty / environment (risk events)
  { id:'cn-bankruptcy-court-net', field:'bankruptcy-restructuring-events', scenario:'stock-risk-event', upstream:'supreme-court-pccz', status:'verified-event', independent:true },
  { id:'ccgp-procurement', field:'gov-procurement-awards-debarment', scenario:'order-clue-risk-event', upstream:'ccgp-mof', status:'verified-event', independent:true },
  { id:'ggzy-provincial-platforms', field:'public-resource-awards', scenario:'order-clue-evidence', upstream:'ggzy-provinces', status:'verified-event', independent:true },
  { id:'mee-discharge-permit', field:'discharge-permit-status-limits', scenario:'environment-risk-event', upstream:'mee-permit', status:'verified-event', independent:true },
  { id:'cn-env-disclosure-provincial', field:'env-penalty-temp-disclosure', scenario:'environment-risk-event', upstream:'provincial-ecology', status:'verified-event', independent:true },
  { id:'cn-carbon-entity-list', field:'carbon-regulated-entity-flag', scenario:'carbon-exposure-flag', upstream:'mee-carbon', status:'verified-annual', independent:true },
  { id:'creditchina-gsxt-zxgk', field:'credit-penalty-enforcement-manual', scenario:'manual-only-captcha', upstream:'cn-credit-systems', status:'excluded-captcha', independent:true },
  // Global disclosure / patent (event evidence, slow variables)
  { id:'korea-opendart', field:'kr-disclosure-financials', scenario:'supply-chain-disclosure', upstream:'fss-dart', status:'pending-registration', independent:true },
  { id:'japan-edinet-api', field:'jp-disclosure-xbrl', scenario:'supply-chain-disclosure', upstream:'fsa-edinet', status:'pending-registration', independent:true },
  { id:'epo-ops', field:'global-patent-legal-events', scenario:'patent-event-evidence', upstream:'epo', status:'pending-registration', independent:true },
  { id:'uspto-odp-tsdr', field:'us-patent-trademark-events', scenario:'patent-event-evidence', upstream:'uspto', status:'pending-registration', independent:true },
  { id:'wipo-patentscope-brand', field:'pct-madrid-manual', scenario:'manual-only-terms', upstream:'wipo', status:'excluded-terms', independent:true },
  { id:'hkexnews-disclosure', field:'hk-announcements-manual', scenario:'manual-only-terms', upstream:'hkexnews', status:'excluded-terms', independent:true },
  // Official RSS / open data (policy events, rights-tiered)
  { id:'cn-gov-policy-library', field:'cn-policy-documents', scenario:'policy-event', upstream:'gov-cn-ministries', status:'verified-event', independent:true },
  { id:'eu-ted-procurement-api', field:'eu-procurement-awards', scenario:'overseas-order-clue', upstream:'eu-ted', status:'verified-daily', independent:true },
  { id:'us-federal-register-api', field:'us-regulation-executive-events', scenario:'us-policy-event', upstream:'federal-register', status:'verified-daily', independent:true },
  { id:'us-govinfo-bulk-rss', field:'us-official-law-archive', scenario:'us-policy-archive', upstream:'gpo-govinfo', status:'verified-daily', independent:false },
  { id:'xinhua-cctv-headlines', field:'cn-media-headline-clues', scenario:'clue-only-metadata', upstream:'xinhua-cctv', status:'excluded-terms', independent:true },
  // Bond / FX / crypto official
  { id:'cfets-central-parity', field:'cny-central-parity-25', scenario:'fx-daily-anchor', upstream:'cfets-pbc', status:'verified-daily', independent:true },
  { id:'chinabond-curves-page', field:'cn-bond-yield-curves-manual', scenario:'manual-only-license', upstream:'chinabond', status:'excluded-license', independent:true },
  { id:'coingecko-keyless', field:'crypto-price-global-mcap', scenario:'risk-appetite-evidence', upstream:'coingecko', status:'verified', independent:true },
  { id:'stablecoin-reserve-disclosure', field:'stablecoin-reserves-supply', scenario:'crypto-liquidity-risk', upstream:'tether-circle-paxos', status:'verified-weekly', independent:true },
];

export function wave12Primary(field){
  const c = WAVE12_SOURCES.filter(s=>s.field===field && s.status.startsWith('verified'));
  return c.length ? c[0] : null; // pending/excluded/manual never primary
}
export function wave12UsableAsPrimary(id){
  const s = WAVE12_SOURCES.find(x=>x.id===id);
  return !!s && s.status.startsWith('verified');
}
// Evidence rows: period + publish date required; delayed never realtime.
export function labelEvidence12(id, row){
  const s = WAVE12_SOURCES.find(x=>x.id===id);
  if(!s || !s.status.startsWith('verified')) return { usable:false, reason:'not-verified' };
  if(!row || typeof row!=='object') return { usable:false, reason:'bad-row' };
  if(envRejected(row)) return { usable:false, reason:'envelope-rejected' };
  if(!row.period || !row.publishDate) return { usable:false, reason:'period-and-publish-date-required' };
  if(row.value===undefined || row.value===null) return { usable:false, reason:'missing-not-zero' };
  if(row.asRealtime===true) return { usable:false, reason:'evidence-never-realtime' };
  return { usable:true, id, field:s.field, asRealtime:false, evidenceOnly:true,
           delayed15:s.status==='verified-delayed15',
           label:`${s.status}-evidence`, period:row.period, publishDate:row.publishDate };
}
// Bankruptcy stage must stay distinct: application != acceptance != declared.
const BANKRUPTCY_STAGES = new Set(['application_review','pre_restructuring',
  'accepted','restructuring','liquidation','terminated']);
export function bankruptcyStageGuard(stage){
  if(!BANKRUPTCY_STAGES.has(stage)) return { usable:false, reason:'unknown-stage' };
  return { usable:true, stage,
           declaredBankrupt: stage==='liquidation',
           note:'application/pre-restructuring is not declared bankruptcy' };
}
// Procurement award amount is an order clue, never recognised revenue;
// consortium split and manufacturer vs bidder stay separate fields.
export function procurementAwardGuard(row){
  if(!row || typeof row!=='object') return { usable:false, reason:'bad-row' };
  if(row.amount===undefined || row.amount===null) return { usable:true, amount:null, state:'undisclosed-not-zero' };
  const amount=Number(row.amount);
  if(!Number.isFinite(amount) || amount<0) return { usable:false, reason:'bad-amount' };
  if(row.asRevenue===true) return { usable:false, reason:'award-amount-not-revenue' };
  return { usable:true, amount, orderClueOnly:true,
           consortiumSplitKnown: row.consortiumSplitKnown===true };
}
// Discharge permit limits are caps, not actual emissions.
export function permitLimitGuard(row){
  if(!row || typeof row!=='object') return { usable:false, reason:'bad-row' };
  if(row.asActualEmission===true) return { usable:false, reason:'permit-limit-not-actual-emission' };
  return { usable:true, capOnly:true, status:row.status||'unknown' };
}
// Short disclosure: unlisted means below threshold, never zero.
export function shortDisclosureState(row){
  if(!row || typeof row!=='object' || !row.code) return { usable:false, reason:'bad-row' };
  if(row.listed===false) return { usable:true, code:row.code, state:'below_threshold_or_none', pct:null };
  const pct=Number(row.pct);
  if(!Number.isFinite(pct) || pct<0) return { usable:false, reason:'bad-pct' };
  return { usable:true, code:row.code, state:'reported', pct };
}
// CFETS parity: first 10 foreign->CNY (JPY per 100), last 15 CNY->foreign.
// Raw direction must be preserved before any normalisation.
export function cfetsParityGuard(row){
  if(!row || typeof row!=='object' || !row.currency) return { usable:false, reason:'bad-row' };
  if(!['foreign_to_cny','cny_to_foreign'].includes(row.direction))
    return { usable:false, reason:'direction-required' };
  if(row.currency==='JPY' && row.direction==='foreign_to_cny' && row.unit!==100)
    return { usable:false, reason:'jpy-unit-must-be-100' };
  if(!row.rateDate) return { usable:false, reason:'rate-date-required-not-fetch-date' };
  return { usable:true, currency:row.currency, direction:row.direction, rateDate:row.rateDate };
}
// Monthly-average FX must never enter overnight-change calculations.
export function fxFrequencyGuard(id, use){
  const s = WAVE12_SOURCES.find(x=>x.id===id);
  if(!s) return { usable:false, reason:'unknown-source' };
  if(use==='overnight-change' && s.status==='verified-monthly')
    return { usable:false, reason:'monthly-average-not-overnight' };
  return { usable:true, id, status:s.status };
}
// Policy/media rights tiers: C = metadata only, never full text.
export function rightsTierGuard(row){
  if(!row || typeof row!=='object') return { usable:false, reason:'bad-row' };
  if(!['A_full_redistributable','B_official_document','C_metadata_only'].includes(row.rightsTier))
    return { usable:false, reason:'rights-tier-required' };
  if(row.rightsTier==='C_metadata_only' && row.fullText)
    return { usable:false, reason:'c-tier-metadata-only' };
  return { usable:true, rightsTier:row.rightsTier };
}
