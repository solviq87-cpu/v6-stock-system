// Wave17 A-share only, any legal channel, six fields only:
// quote/orderbook, intraday main/big flow, speed/volume, stock/sector anomaly,
// full-market batch/rankings, intraday + multi-period K.
// 8 parallel lines beyond wave1-16 (~200 checked): exchange subsidiaries,
// cloud/API marketplaces, GitHub/MCP 2025-26, broker/futures/fund platforms,
// niche vendors, auction/limit/dragon-tiger, main-flow, speed/anomaly.
// No new free+licensed+intraday+batch+independent source. Pending/excluded/
// channel backups never primary; missing never zero; self-calc labelled.
import { payloadRejection } from './muse-wiring-state.mjs';
const envRejected=(x)=>{const env={};if(x&&typeof x==='object')for(const k of ['ok','success','error'])if(k in x)env[k]=x[k];return !!payloadRejection(env);};
export const WAVE17_SOURCES=[
 // Main-flow new: owner-channel gated / same-upstream channel / field-level
 {id:'tencent-neodata',field:'main-flow-orderbook',scenario:'focus-history-check',upstream:'tencent-fit',status:'pending-owner-channel',independent:true},
 {id:'eastmoney-h5',field:'main-flow',scenario:'channel-backup',upstream:'eastmoney',status:'pending-verify',independent:false},
 {id:'ths-hot-ddejingliang',field:'big-order-net',scenario:'hot-subset-check',upstream:'ths',status:'pending-verify',independent:false},
 {id:'asharehub-moneyflow',field:'main-flow-daily',scenario:'daily-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 // Exchange subsidiaries / licensed vendors: no personal zero-fee programmatic
 {id:'sseinfo-l1-l2',field:'quote-orderbook-tick',scenario:'excluded',upstream:'sse',status:'excluded-licensed',independent:true},
 {id:'ssic-l1-l2',field:'quote-orderbook-tick',scenario:'excluded',upstream:'szse',status:'excluded-licensed',independent:true},
 {id:'ssic-data-platform',field:'quote-f10',scenario:'registration-check',upstream:'szse-ssic',status:'pending-registration',independent:true},
 {id:'sscc-infra',field:'none',scenario:'excluded',upstream:'szse',status:'excluded-no-data-product',independent:false},
 {id:'csi-cnindex-realtime',field:'index-quote',scenario:'excluded',upstream:'sse-szse',status:'excluded-licensed',independent:true},
 // Cloud/API marketplaces
 {id:'aliyun-cloudquotation',field:'quote-tick-order',scenario:'excluded',upstream:'licensed-vendors',status:'excluded-paid',independent:true},
 {id:'huawei-jisu-quote',field:'minute-price-volume',scenario:'focus-check',upstream:'undisclosed',status:'pending-owner',independent:false},
 {id:'huawei-annaqui-quote',field:'quote-kline-rank',scenario:'excluded',upstream:'undisclosed',status:'excluded-learning-only',independent:false},
 {id:'huawei-lianhua-quote',field:'quote-kline',scenario:'registration-check',upstream:'undisclosed',status:'pending-owner',independent:false},
 {id:'showapi-stock-history',field:'daily-kline',scenario:'excluded',upstream:'undisclosed',status:'excluded-no-display',independent:false},
 {id:'rapidapi-investing-ultimate',field:'quote-rank-daily',scenario:'excluded',upstream:'investing-unofficial',status:'excluded-unlicensed',independent:false},
 // GitHub/MCP 2025-26: same upstream wrappers / paid token / local client
 {id:'jingxuanc-astock-mcp',field:'batch-mainflow-limit',scenario:'channel-backup',upstream:'eastmoney-sina-tencent-ths',status:'pending-verify',independent:false},
 {id:'akshare-one-mcp',field:'batch-kline',scenario:'channel-backup',upstream:'eastmoney-xueqiu-ths',status:'pending-verify',independent:false},
 {id:'ashareport-mcp',field:'none',scenario:'excluded',upstream:'none',status:'excluded-empty-shell',independent:false},
 {id:'tdx-official-mcp-token',field:'quote-orderbook-kline',scenario:'excluded',upstream:'tdx-official',status:'excluded-paid-token',independent:true},
 {id:'tdx-tqcenter-local-mcp',field:'orderbook-kline',scenario:'windows-client-only',upstream:'tdx-client',status:'pending-license-local',independent:false},
 {id:'wanjige-mcp',field:'orderbook-mainflow-rank',scenario:'excluded',upstream:'sina-eastmoney',status:'excluded-points-paid',independent:false},
 {id:'xigpz-screener',field:'batch-volume-sector-mainflow',scenario:'caliber-reference',upstream:'eastmoney-tencent-sina',status:'pending-license',independent:false},
 {id:'marketvolume-sametime',field:'volume-sametime',scenario:'caliber-reference',upstream:'tencent-eastmoney',status:'pending-license',independent:false},
 // Broker extreme counters / AI platforms: account+approval gated
 {id:'huatai-matic',field:'l2-tick-orderbook',scenario:'broker-approval',upstream:'huatai',status:'pending-broker-approval',independent:true},
 {id:'huaxin-tora',field:'l1-l2-tick',scenario:'broker-approval',upstream:'huaxin',status:'pending-broker-approval',independent:true},
 {id:'orient-ost',field:'tick-orderbook',scenario:'broker-approval',upstream:'orient',status:'pending-broker-approval',independent:true},
 {id:'eastmoney-securities-emt',field:'tick-orderbook',scenario:'broker-approval',upstream:'eastmoney-securities',status:'pending-broker-approval',independent:true},
 {id:'guotai-haitong-daohe-junhong',field:'l2-anomaly-display',scenario:'excluded',upstream:'guotai-haitong',status:'excluded-app-only',independent:true},
 {id:'csc-xinditing',field:'research-backtest',scenario:'excluded',upstream:'csc',status:'excluded-no-quote-api',independent:false},
 {id:'openctp-tts-sim',field:'sim-quote',scenario:'excluded',upstream:'simulated',status:'excluded-simulation',independent:false},
 // Niche vendors
 {id:'mairui',field:'orderbook-minute-kline',scenario:'focus-check',upstream:'undisclosed',status:'pending-registration-terms',independent:false},
 {id:'lixinger-api',field:'kline-fundamental',scenario:'daily-check',upstream:'lixinger',status:'pending-low-value',independent:false},
 {id:'juhe-stock',field:'orderbook-5min',scenario:'excluded',upstream:'undisclosed',status:'excluded-no-display',independent:false},
 {id:'seed-finance-sector-flow',field:'sector-mainflow-display',scenario:'excluded',upstream:'tencent-eastmoney',status:'excluded-no-api-license',independent:false},
 {id:'youzi-ai-limit',field:'limit-anomaly-display',scenario:'excluded',upstream:'public-aggregated',status:'excluded-no-api-license',independent:false},
 // Auction/limit/dragon-tiger field increments on registered vendors
 {id:'zzshare-limit-lhb',field:'limit-reason-lhb',scenario:'postclose-check',upstream:'undisclosed',status:'pending-verify',independent:false},
 {id:'tushare-limit-board',field:'limit-reason-sector',scenario:'postclose-check',upstream:'ths-kpl',status:'pending-owner-points',independent:false},
 {id:'exchange-regulatory-anomaly',field:'deviation-halt-evidence',scenario:'evidence-only',upstream:'sse-szse-bse',status:'pending-terms',independent:true},
];
export function wave17Primary(field){const c=WAVE17_SOURCES.filter(s=>s.field===field&&s.status.startsWith('verified'));return c.length?c[0]:null;}
export function wave17Usable(id){const s=WAVE17_SOURCES.find(x=>x.id===id);return !!s&&s.status.startsWith('verified');}
// NeoData: only inside owner's legitimately entitled agent channel, <=10
// symbols per query, intraday timeliness unproven: never batch primary,
// never extract/reuse another party's token.
export function neodataGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.tokenSource&&row.tokenSource!=='owner-entitled-channel')return{usable:false,reason:'token-extraction-forbidden'};
 if(row.channelEntitled!==true)return{usable:false,reason:'owner-channel-entitlement-unconfirmed'};
 if(!Number.isInteger(row.symbolCount)||row.symbolCount<1||row.symbolCount>10)return{usable:false,reason:'symbol-count-over-10'};
 if(row.labelledIntradayRealtime===true&&row.intradayTimelinessVerified!==true)return{usable:false,reason:'intraday-timeliness-unproven'};
 return{usable:true,caliber:'focus-history-check',primary:false};
}
// Dragon-tiger seats/net-buy exist only post-close (~17:00-18:00+). Intraday
// may only self-calc expected-listing candidates from deviation/turnover/
// amplitude; main-flow or big orders never impersonate seats.
export function dragonTigerGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.phase==='intraday'&&(row.seats!=null||row.seatNetBuy!=null))return{usable:false,reason:'seats-do-not-exist-intraday'};
 if(row.phase==='intraday'&&row.kind==='expected-candidate')return{usable:true,caliber:'calculated-candidate'};
 if(row.phase==='postclose'&&row.kind==='official-disclosure')return{usable:true,caliber:'postclose-official'};
 return{usable:false,reason:'phase-kind-required'};
}
// Margin asof differs by market: SSE T-evening, SZSE/BSE T+1 morning.
// A merged view must carry per-market asof, never one date for all.
export function marginAsofGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 const m=row.asofByMarket;
 if(!m||typeof m!=='object'||!m.SSE||!m.SZSE||!m.BSE)return{usable:false,reason:'per-market-asof-required'};
 if(row.labelledComplete===true&&!(m.SSE===m.SZSE&&m.SZSE===m.BSE))return{usable:false,reason:'markets-not-same-day'};
 return{usable:true,caliber:'daily-per-market-asof'};
}
// Main-board ST limit band changed 5% -> 10% on 2026-07-06; historical
// consecutive-limit backtests must segment by date.
export function stLimitBandGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.board!=='main-st'||typeof row.tradeDay!=='string')return{usable:false,reason:'board-day-required'};
 return{usable:true,limitPct:row.tradeDay>='2026-07-06'?10:5};
}
// Tencent snapshot [49] volume-ratio is a cumulative vendor field, not a
// 1/3/5-minute short-window volume burst; it may coarse-screen only.
export function volumeRatioGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.kind==='tencent-vol-ratio'&&row.labelledShortWindowBurst===true)return{usable:false,reason:'cumulative-ratio-not-short-window'};
 if(row.kind==='tencent-vol-ratio')return{usable:true,caliber:'vendor-cumulative-coarse-screen'};
 if(row.kind==='self-calc-burst'&&Number.isFinite(row.windowMinutes)&&row.windowMinutes>0)return{usable:true,caliber:'calculated'};
 return{usable:false,reason:'kind-required'};
}
// Auction windows: 09:15-09:20 cancellable (observe only), 09:20-09:25
// non-cancellable decision window, 09:25 fixing; matched-amount estimate
// must be labelled estimated, never final traded amount.
export function auctionWindowGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.labelledFinalAmount===true&&row.kind==='virtual-matched-estimate')return{usable:false,reason:'virtual-estimate-not-final'};
 if(row.window==='0915-0920')return{usable:true,caliber:'observe-cancellable'};
 if(row.window==='0920-0925')return{usable:true,caliber:'decision-noncancellable'};
 if(row.window==='0925')return{usable:true,caliber:'fixing'};
 return{usable:false,reason:'window-required'};
}
