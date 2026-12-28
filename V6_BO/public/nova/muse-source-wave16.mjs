// Wave16 A-share only, any legal channel, six fields only:
// quote/orderbook, intraday main/big flow, speed/volume, stock/sector anomaly,
// full-market batch/rankings, intraday + multi-period K.
// 8 parallel lines beyond wave1-15 (~200 checked). Pending/excluded/channel
// backups never primary; code license != upstream data license; media/broker
// display != programmatic authorization; missing never zero.
import { payloadRejection } from './muse-wiring-state.mjs';
const envRejected=(x)=>{const env={};if(x&&typeof x==='object')for(const k of ['ok','success','error'])if(k in x)env[k]=x[k];return !!payloadRejection(env);};
export const WAVE16_SOURCES=[
 // MCP market wrappers: same upstream (tencent/sina/eastmoney/akshare/baostock/tdx)
 {id:'tickhub-cn',field:'multi-field',scenario:'channel-backup',upstream:'tencent-sina-eastmoney',status:'channel-backup',independent:false},
 {id:'ashare-mcp-charmyue',field:'multi-field',scenario:'channel-backup',upstream:'akshare-baostock',status:'channel-backup',independent:false},
 {id:'stock-data-mcp',field:'multi-field',scenario:'channel-backup',upstream:'mixed-free',status:'channel-backup',independent:false},
 {id:'boy373-hosted-quote',field:'quote-index',scenario:'lowfreq-backup',upstream:'tencent-sina',status:'pending-verify',independent:false},
 {id:'jiangyj545-astock',field:'quote-kline-scan',scenario:'channel-backup',upstream:'baostock-sina',status:'channel-backup',independent:false},
 {id:'kinneyzhang-ashare',field:'quote-sector',scenario:'channel-backup',upstream:'eastmoney-akshare',status:'channel-backup',independent:false},
 {id:'niuheilong-stock',field:'quote-kline-search',scenario:'channel-backup',upstream:'tencent',status:'channel-backup',independent:false},
 {id:'xiaobinzhe-finance',field:'quote-kline',scenario:'channel-backup',upstream:'tdx',status:'channel-backup',independent:false},
 // GitHub new: same upstream wrappers / hosted SDKs
 {id:'stock-analysis-mcp',field:'batch-orderbook-kline',scenario:'channel-backup',upstream:'eastmoney-tdx',status:'channel-backup',independent:false},
 {id:'easy-tdx-mac',field:'quote-kline-tick',scenario:'tdx-chain-verify',upstream:'tdx',status:'pending-repo-verify',independent:false},
 {id:'gotdx-mac',field:'quote-kline',scenario:'protocol-reference',upstream:'tdx',status:'pending-verify',independent:false},
 {id:'cli-anything-tdx-tq',field:'quote-orderbook-kline',scenario:'windows-client-only',upstream:'tdx-client',status:'pending-owner-client',independent:false},
 {id:'free-stockdb',field:'daily-minute-history',scenario:'excluded',upstream:'undisclosed',status:'excluded-license',independent:false},
 // Data vendors: registration gated, owner decision
 {id:'databull-tick',field:'tick-daily-finance',scenario:'focus-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 {id:'quantsonar-daily',field:'daily-valuation',scenario:'daily-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 {id:'liangmai-all',field:'multi-field',scenario:'excluded-until-proof',upstream:'undisclosed',status:'excluded-unproven',independent:false},
 {id:'wind-aifin',field:'quote-kline-finance',scenario:'focus-check',upstream:'wind',status:'pending-registration-points',independent:true},
 {id:'datayes-uqer',field:'daily-minute-finance',scenario:'research-check',upstream:'datayes',status:'pending-registration',independent:true},
 // Quant platforms: daily/trial only
 {id:'bigquant-free-daily',field:'daily-finance-index',scenario:'daily-check',upstream:'bigquant',status:'pending-registration-sdk',independent:true},
 {id:'ricequant-cli',field:'tick-orderbook-kline',scenario:'trial-check',upstream:'ricequant',status:'pending-trial-license',independent:true},
 // Broker official: account/approval gated, never zero-fee public
 {id:'galaxy-mdga',field:'quote-orderbook-batch',scenario:'broker-approval',upstream:'chinastock',status:'pending-broker-approval',independent:true},
 {id:'citic-cats',field:'tick-orderbook-kline',scenario:'broker-approval',upstream:'citic',status:'pending-broker-approval',independent:true},
 {id:'ptrade-broker',field:'l2-tick-orderbook',scenario:'broker-approval',upstream:'hundsun-ptrade',status:'pending-broker-approval',independent:true},
 // Vertical review aggregates: open download / free snapshot only
 {id:'lianban-open',field:'limit-ladder-theme',scenario:'postclose-aggregate',upstream:'public-market',status:'pending-verify',independent:false},
 {id:'hhxg-snapshot',field:'sentiment-sector-aggregate',scenario:'aggregate-check',upstream:'tushare-claimed',status:'pending-terms',independent:false},
 {id:'wutongfupan',field:'limit-theme',scenario:'evidence-only',upstream:'undisclosed',status:'pending-terms',independent:false},
 // Media display / official licensed: no programmatic zero-fee right
 {id:'media-display',field:'quote-display',scenario:'excluded',upstream:'exchange-licensed-display',status:'excluded-no-api',independent:false},
 {id:'exchange-l1-l2',field:'quote-orderbook',scenario:'excluded',upstream:'sse-szse',status:'excluded-licensed',independent:true},
];
export function wave16Primary(field){const c=WAVE16_SOURCES.filter(s=>s.field===field&&s.status.startsWith('verified'));return c.length?c[0]:null;}
export function wave16Usable(id){const s=WAVE16_SOURCES.find(x=>x.id===id);return !!s&&s.status.startsWith('verified');}
// SZSE ETF realtime subscription/redemption 4 fields discontinued 2026-11-30
// (vendor notice; SSE not confirmed). Stale values must be missing, not zero.
export function etfRealtimeSubRedGuard(row){
 if(!row||typeof row!=='object'||Array.isArray(row)||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.exchange==='SZSE'&&typeof row.tradeDay==='string'&&row.tradeDay>='2026-11-30')
  return{usable:false,reason:'szse-etf-realtime-subred-discontinued',fields:['subQty','subCount','redQty','redCount']};
 if(row.exchange==='SSE')return{usable:false,reason:'sse-discontinuation-unconfirmed'};
 return{usable:false,reason:'exchange-required'};
}
// Active ETF PCF is pre-open, prior-day portfolio: never intraday holdings.
export function activeEtfPcfGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.asIntradayHoldings===true)return{usable:false,reason:'pcf-is-prior-day-preopen'};
 if(row.kind==='preopen-pcf'&&row.portfolioDay&&row.tradeDay&&row.portfolioDay<row.tradeDay)
  return{usable:true,caliber:'preopen-prior-day',iopvIntraday:true};
 return{usable:false,reason:'kind-required'};
}
// Wrapper code license (MIT/Apache) never grants upstream data rights.
export function wrapperLicenseGuard(row){
 if(!row||typeof row!=='object')return{usable:false,reason:'bad-row'};
 if(row.claimsDataLicenseFromCode===true)return{usable:false,reason:'code-license-not-data-license'};
 if(row.upstreamTermsConfirmed===true)return{usable:true};
 return{usable:false,reason:'upstream-terms-unconfirmed'};
}
// Daily-only sources (BigQuant free, QuantSonar free, margin, pledge) must
// never be labelled intraday realtime.
export function dailyNotIntradayGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.granularity==='daily'&&row.labelledIntraday===true)return{usable:false,reason:'daily-not-intraday'};
 if(row.granularity==='daily')return{usable:true,caliber:'daily'};
 if(row.granularity==='intraday'&&typeof row.sourceTime==='number'&&row.sourceTime>0)return{usable:true,caliber:'intraday'};
 return{usable:false,reason:'granularity-required'};
}
