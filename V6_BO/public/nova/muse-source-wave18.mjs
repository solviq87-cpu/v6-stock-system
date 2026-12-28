// Wave18 A-share only, any legal channel, six fields only, resource-controlled
// 4 lines (niche APIs, GitHub/MCP, broker/quant platforms, vertical
// auction/limit/dragon-tiger/sector). Beyond wave1-17 (~240 checked).
// No new free+licensed+intraday+batch+independent source. Pending/excluded/
// channel backups never primary; missing never zero; self-calc labelled.
import { payloadRejection } from './muse-wiring-state.mjs';
const envRejected=(x)=>{const env={};if(x&&typeof x==='object')for(const k of ['ok','success','error'])if(k in x)env[k]=x[k];return !!payloadRejection(env);};
export const WAVE18_SOURCES=[
 // Niche APIs: only iTick worth owner-registration check; rest excluded
 {id:'itick',field:'quote-orderbook-kline',scenario:'registration-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 {id:'alltick',field:'quote-orderbook-kline',scenario:'excluded',upstream:'undisclosed',status:'excluded-paid-ashare',independent:false},
 {id:'eodhd-ashare',field:'daily-delayed-quote',scenario:'excluded',upstream:'overseas-aggregator',status:'excluded-delayed',independent:false},
 {id:'finnhub-ashare',field:'quote',scenario:'excluded',upstream:'overseas-aggregator',status:'excluded-no-free-ashare',independent:false},
 {id:'marketstack-ashare',field:'daily-ohlcv',scenario:'excluded',upstream:'overseas-aggregator',status:'excluded-daily-only',independent:false},
 {id:'stockdata-api',field:'quote-kline',scenario:'excluded',upstream:'yahoo-compatible',status:'excluded-card-required',independent:false},
 {id:'dataflow-ashare-l2',field:'historical-l2-archive',scenario:'excluded',upstream:'undisclosed',status:'excluded-not-realtime',independent:false},
 {id:'cmes-db',field:'tick-orderbook',scenario:'excluded',upstream:'unverified',status:'excluded-unverified',independent:false},
 {id:'chstockdata',field:'batch-mainflow-limit',scenario:'channel-backup',upstream:'tencent-tdx-sina',status:'pending-verify',independent:false},
 // GitHub/MCP: same-upstream wrappers / caliber reference / paid walls
 {id:'emshare',field:'orderbook-mainflow-anomaly-batch',scenario:'channel-backup',upstream:'eastmoney',status:'pending-verify',independent:false},
 {id:'kevinke-a-share-mcp',field:'mainflow-anomaly',scenario:'focus-check',upstream:'mashang-radar-eastmoney-ths',status:'pending-verify',independent:false},
 {id:'wudao-mcp',field:'speed5m-mainflow-anomaly',scenario:'focus-check',upstream:'wudao',status:'pending-verify',independent:false},
 {id:'openfinlens',field:'mainflow-kline',scenario:'channel-backup',upstream:'tencent-eastmoney',status:'pending-verify',independent:false},
 {id:'ashare-volpulse',field:'volume-burst',scenario:'caliber-reference',upstream:'undisclosed-public',status:'pending-license',independent:false},
 {id:'a-share-turnover',field:'volume-anomaly-kline',scenario:'caliber-reference',upstream:'tencent-eastmoney-sina',status:'pending-license',independent:false},
 {id:'baostock-visual-screener',field:'orderbook-mainflow-anomaly',scenario:'excluded',upstream:'eastmoney-ths-tencent',status:'excluded-noncommercial',independent:false},
 {id:'cnequity',field:'historical-batch',scenario:'postclose-check',upstream:'public-aggregated',status:'pending-verify',independent:false},
 {id:'pulse-radar',field:'speed-volume-selfcalc',scenario:'caliber-reference',upstream:'tencent',status:'pending-license',independent:false},
 // Broker/quant/fund/futures remaining platforms: approval or no A-share API
 {id:'uqer',field:'minute-kline',scenario:'registration-check',upstream:'datayes',status:'pending-registration',independent:true},
 {id:'guoren',field:'daily-backtest',scenario:'excluded',upstream:'undisclosed',status:'excluded-no-intraday',independent:false},
 {id:'broker-extreme-counters-2',field:'l1-l2-tick',scenario:'broker-approval',upstream:'brokers',status:'pending-broker-approval',independent:true},
 {id:'counter-vendors',field:'l1-l2-tick',scenario:'excluded',upstream:'vendors',status:'excluded-institutional',independent:true},
 {id:'futures-terminals',field:'futures-quote',scenario:'excluded',upstream:'futures',status:'excluded-no-ashare-api',independent:false},
 {id:'ctp-simnow',field:'index-futures-quote',scenario:'excluded',upstream:'futures',status:'excluded-no-ashare',independent:false},
 {id:'fund-open-platforms',field:'fund-nav',scenario:'excluded',upstream:'funds-banks',status:'excluded-no-quote-api',independent:false},
 // Vertical: auction/limit/seal/dragon-tiger/sector field increments
 {id:'tdx-auction-fields',field:'auction-matched-unmatched',scenario:'focus-check',upstream:'tdx-thirdparty',status:'pending-verify',independent:false},
 {id:'duanxianxia-auction',field:'auction-anomaly',scenario:'excluded',upstream:'undisclosed',status:'excluded-paid',independent:false},
 {id:'stcn-databao-seal',field:'seal-amount-limit-list',scenario:'midday-postclose-check',upstream:'stcn',status:'pending-terms',independent:true},
 {id:'wencai-seal-history',field:'seal-history-screen',scenario:'manual-check',upstream:'ths',status:'pending-terms',independent:false},
 {id:'huixie-limit',field:'limit-ladder-stats',scenario:'postclose-check',upstream:'aggregated',status:'pending-terms',independent:false},
 {id:'bigquant-dragon-list',field:'dragon-tiger',scenario:'postclose-check',upstream:'bigquant',status:'pending-registration',independent:false},
 {id:'echopai-dragon-tiger',field:'dragon-tiger-seats',scenario:'postclose-check',upstream:'undisclosed',status:'pending-verify',independent:false},
 {id:'ths-sector-rotation',field:'sector-rotation-mainflow',scenario:'manual-check',upstream:'ths-client',status:'pending-terms',independent:false},
 {id:'findfin-heatmap',field:'sector-heatmap',scenario:'excluded',upstream:'undisclosed',status:'excluded-display-only',independent:false},
 {id:'cls-sector-review',field:'sector-anomaly-reason',scenario:'midday-postclose-check',upstream:'cls',status:'pending-terms',independent:true},
 {id:'ths-hot-tag-timing',field:'limit-theme-tag',scenario:'postclose-evidence',upstream:'ths-editorial',status:'pending-terms',independent:false},
];
export function wave18Primary(field){const c=WAVE18_SOURCES.filter(s=>s.field===field&&s.status.startsWith('verified'));return c.length?c[0]:null;}
export function wave18Usable(id){const s=WAVE18_SOURCES.find(x=>x.id===id);return !!s&&s.status.startsWith('verified');}
// iTick free tier: pricing page says close/history, blog says realtime;
// conflict unresolved -> never label realtime until owner-registered test.
export function itickGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.registeredByOwner!==true)return{usable:false,reason:'owner-registration-required'};
 if(row.labelledRealtime===true&&row.freeTierRealtimeVerified!==true)return{usable:false,reason:'free-tier-timeliness-conflict'};
 if(Number.isFinite(row.subscriptions)&&row.subscriptions>3)return{usable:false,reason:'free-subscription-cap-3'};
 return{usable:true,caliber:'focus-check',primary:false};
}
// Wudao speed_5m native field, but free tier paused 09:15-10:30:
// morning speed must fall back to self-calc, never stale native value.
export function wudaoSpeedGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.tier==='free'&&typeof row.time==='string'&&row.time>='09:15'&&row.time<'10:30')return{usable:false,reason:'free-paused-morning-use-selfcalc'};
 if(row.kind==='speed_5m')return{usable:true,caliber:'vendor-native-5m'};
 return{usable:false,reason:'kind-required'};
}
// THS limit theme tags are editorial post-close attribution (~99% coverage
// sample), never intraday anomaly reason.
export function thsHotTagGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.phase==='intraday'&&row.kind==='theme-tag')return{usable:false,reason:'tag-is-postclose-attribution'};
 if(row.phase==='postclose'&&row.kind==='theme-tag')return{usable:true,caliber:'postclose-editorial-evidence'};
 return{usable:false,reason:'phase-kind-required'};
}
// Seal-amount lists (STCN databao etc.) are midday ~12:45 + postclose
// snapshots, not continuous intraday; intraday seal stays orderbook self-calc.
export function sealSnapshotGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.kind==='vendor-seal-list'&&row.labelledContinuousIntraday===true)return{usable:false,reason:'snapshot-not-continuous'};
 if(row.kind==='vendor-seal-list'&&(row.phase==='midday'||row.phase==='postclose'))return{usable:true,caliber:'snapshot-check'};
 if(row.kind==='orderbook-selfcalc')return{usable:true,caliber:'calculated'};
 return{usable:false,reason:'kind-phase-required'};
}
// Dragon-tiger APIs return previous trading day intraday; asof must be
// carried and never labelled today.
export function dragonTigerAsofGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(!row.asofDay||!row.today)return{usable:false,reason:'asof-required'};
 if(row.phase==='intraday'&&row.asofDay===row.today)return{usable:false,reason:'intraday-cannot-be-today'};
 return{usable:true,caliber:'postclose-disclosure',asofDay:row.asofDay};
}
// Auction unmatched sign: positive = buy remainder, negative = sell
// remainder (third-party TDX field record, pending official verify).
export function auctionUnmatchedGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(!Number.isFinite(row.unmatched))return{usable:false,reason:'unmatched-required'};
 if(row.officialVerified!==true&&row.labelledOfficial===true)return{usable:false,reason:'thirdparty-record-not-official'};
 return{usable:true,side:row.unmatched>0?'buy-remainder':row.unmatched<0?'sell-remainder':'balanced',caliber:'pending-verify'};
}
