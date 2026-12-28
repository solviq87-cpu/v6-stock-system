// Wave14 A-share only, any legal channel, field/scenario complement.
// Not limited to Tencent/THS/TDX/Futu. Pending/excluded never primary.
// Same-upstream wrappers are channel backups, not independent sources.
// Missing never zero; vendor main-flow labelled vendor-calculated.
import { payloadRejection } from './muse-wiring-state.mjs';
const envRejected=(x)=>{const env={};if(x&&typeof x==='object')for(const k of ['ok','success','error'])if(k in x)env[k]=x[k];return !!payloadRejection(env);};
export const WAVE14_SOURCES=[
 // 马上雷达: anon 15/day 5 stocks, free key 300/day 20 stocks (vendor claim, pending intraday verify)
 {id:'mashang-radar-quotes',field:'quote-mainflow-focus',scenario:'focus-stock-check',upstream:'mashang-radar',status:'pending-key-verify',independent:true,quota:'anon15/day,free300/day'},
 {id:'mashang-radar-screen',field:'anomaly-screen',scenario:'intraday-screen',upstream:'mashang-radar',status:'pending-key-verify',independent:true},
 {id:'mashang-radar-sector-flow',field:'sector-mainflow',scenario:'sector-flow-check',upstream:'eastmoney-ths-mix',status:'pending-upstream',independent:false},
 // zzshare: anonymous low rate, token free; rt_k snapshot, stk_mins, plates
 {id:'zzshare-rtk',field:'batch-snapshot',scenario:'batch-check',upstream:'zzshare',status:'pending-verify',independent:true},
 {id:'zzshare-mins',field:'minute-kline',scenario:'kline-check',upstream:'zzshare',status:'pending-verify',independent:true},
 {id:'zzshare-plates',field:'sector-rank',scenario:'sector-rank-check',upstream:'zzshare',status:'pending-verify',independent:true},
 // 悟道 quicktiny: key required; anomalies by date/code, capital-flow, sector-analysis
 {id:'wudao-anomalies',field:'anomaly-deviation',scenario:'anomaly-evidence',upstream:'wudao',status:'pending-key',independent:true},
 {id:'wudao-capital-flow',field:'mainflow-sector',scenario:'flow-check',upstream:'wudao',status:'pending-key',independent:true},
 // ashareapi: free breadth verified wave9; abnormal/auction/moneyflow paid or pending
 {id:'ashareapi-abnormal',field:'anomaly-deviation',scenario:'anomaly-evidence',upstream:'ashareapi',status:'pending-terms',independent:true},
 {id:'ashareapi-auction',field:'auction-anomaly',scenario:'preopen-check',upstream:'ashareapi',status:'pending-terms',independent:true},
 // 智兔 zhitu: sector/stock fund flow, auction, limit performance; key/terms pending
 {id:'zhitu-fundflow',field:'mainflow-sector-stock',scenario:'flow-check',upstream:'zhitu',status:'pending-key-terms',independent:true},
 {id:'zhitu-auction-limit',field:'auction-limit-anomaly',scenario:'preopen-limit-check',upstream:'zhitu',status:'pending-key-terms',independent:true},
 // EasyTick: no-key basket/orderbook/kline, quota low, terms pending (wave13 basket, wave14 orderbook/kline fields)
 {id:'easytick-orderbook',field:'orderbook5',scenario:'focus-orderbook-check',upstream:'easytick',status:'pending-terms',independent:true},
 {id:'easytick-bars',field:'multi-kline',scenario:'kline-check',upstream:'easytick',status:'pending-terms',independent:true},
 // TickDB: unified contract, key pending, focus check
 {id:'tickdb-snapshot',field:'batch-snapshot',scenario:'batch-check',upstream:'tickdb',status:'pending-key',independent:true},
 // 今日投资 investoday: realtime-merge quote+sector, key pending
 {id:'investoday-realtime',field:'quote-sector-merge',scenario:'focus-quote-check',upstream:'investoday',status:'pending-key',independent:true},
 // Channel backups only (same upstream, not independent)
 {id:'emshare-eastmoney',field:'anomaly-sector-flow',scenario:'channel-backup',upstream:'eastmoney',status:'channel-backup',independent:false},
 {id:'openfinlens-tencent-eastmoney',field:'quote-kline-flow',scenario:'channel-backup',upstream:'tencent-eastmoney',status:'channel-backup',independent:false},
 {id:'marketingdashboard-proxy',field:'quote-sector-flow',scenario:'channel-backup',upstream:'tencent-eastmoney',status:'channel-backup',independent:false},
 {id:'a-stock-data-endpoints',field:'multi-field',scenario:'endpoint-catalog',upstream:'mixed',status:'channel-backup',independent:false},
 // Excluded: no official API / unofficial reverse engineering
 {id:'kaipanla-unofficial',field:'sector-limit',scenario:'none',upstream:'kaipanla',status:'excluded-unofficial',independent:true},
 {id:'xuangubao-unofficial',field:'anomaly-theme',scenario:'none',upstream:'xuangubao',status:'excluded-unofficial',independent:true},
 {id:'thsdk-embedded',field:'orderbook-bigflow',scenario:'none',upstream:'ths',status:'excluded-license',independent:false},
];
export function wave14Primary(field){const c=WAVE14_SOURCES.filter(s=>s.field===field&&s.status.startsWith('verified'));return c.length?c[0]:null;}
export function wave14Usable(id){const s=WAVE14_SOURCES.find(x=>x.id===id);return !!s&&s.status.startsWith('verified');}
export function wave14IndependentCount(field){return WAVE14_SOURCES.filter(s=>s.field===field&&s.independent&&!s.status.startsWith('excluded')).length;}
// Quota guard: anon/free tiers must not be planned as full-market high-frequency.
export function quotaPlan(tier,requestsPerDay,stocksPerRequest){
 const caps={anon:{req:15,stocks:5},free:{req:300,stocks:20},member:{req:2000,stocks:50}};
 const c=caps[tier];if(!c)return{usable:false,reason:'unknown-tier'};
 if(!Number.isSafeInteger(requestsPerDay)||!Number.isSafeInteger(stocksPerRequest)||requestsPerDay<=0||stocksPerRequest<=0)
  return{usable:false,reason:'bad-plan'};
 if(requestsPerDay>c.req||stocksPerRequest>c.stocks)return{usable:false,reason:'quota-exceeded',cap:c};
 return{usable:true,tier,cap:c,focusOnly:true};
}
// Vendor main-flow row: caliber + unit + timestamp required, never realtime without source time.
export function vendorMainflowGuard(row){
 if(!row||typeof row!=='object'||Array.isArray(row))return{usable:false,reason:'bad-row'};
 if(envRejected(row))return{usable:false,reason:'envelope-rejected'};
 if(typeof row.code!=='string'||!/^\d{6}$/.test(row.code))return{usable:false,reason:'code-required'};
 if(row.unit!=='yuan')return{usable:false,reason:'unit-must-be-yuan'};
 if(!['vendor-calculated','exchange-native'].includes(row.caliber))return{usable:false,reason:'caliber-required'};
 if(!(typeof row.mainNetIn==='number'&&Number.isFinite(row.mainNetIn)))return{usable:false,reason:'missing-not-zero'};
 if(row.asRealtime===true&&!(typeof row.sourceTime==='number'&&Number.isFinite(row.sourceTime)&&row.sourceTime>0))
  return{usable:false,reason:'realtime-needs-source-time'};
 return{usable:true,code:row.code,mainNetIn:row.mainNetIn,caliber:row.caliber,sourceTime:row.sourceTime||null};
}
// Anomaly row: date-only anomaly is evidence, not intraday event.
export function anomalyGuard(row){
 if(!row||typeof row!=='object'||Array.isArray(row))return{usable:false,reason:'bad-row'};
 if(envRejected(row))return{usable:false,reason:'envelope-rejected'};
 if(typeof row.code!=='string'||!/^\d{6}$/.test(row.code))return{usable:false,reason:'code-required'};
 const hasTime=typeof row.eventTime==='number'&&Number.isFinite(row.eventTime)&&row.eventTime>0;
 if(row.asIntraday===true&&!hasTime)return{usable:false,reason:'date-only-not-intraday'};
 if(typeof row.reason!=='string'||!row.reason.trim())return{usable:false,reason:'reason-required'};
 return{usable:true,code:row.code,intraday:hasTime,evidenceOnly:!hasTime};
}
// Orderbook5: prices positive, bid<ask, volumes non-negative finite, missing not zero-filled by caller.
export function orderbook5Guard(row){
 if(!row||typeof row!=='object'||Array.isArray(row))return{usable:false,reason:'bad-row'};
 if(envRejected(row))return{usable:false,reason:'envelope-rejected'};
 const bids=row.bids,asks=row.asks;
 if(!Array.isArray(bids)||!Array.isArray(asks)||bids.length!==5||asks.length!==5)return{usable:false,reason:'five-levels-required'};
 for(const lv of [...bids,...asks]){
  if(!lv||!(typeof lv.price==='number'&&Number.isFinite(lv.price)&&lv.price>0)||
     !(typeof lv.volume==='number'&&Number.isFinite(lv.volume)&&lv.volume>=0))
   return{usable:false,reason:'bad-level-missing-not-zero'};
 }
 if(!(bids[0].price<asks[0].price))return{usable:false,reason:'crossed-book'};
 return{usable:true,bid1:bids[0].price,ask1:asks[0].price};
}
