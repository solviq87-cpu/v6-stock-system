// Wave19 A-share only, any legal channel, six fields, resource-controlled
// 4 lines (niche APIs, GitHub/MCP, mainflow/speed, anomaly/auction/limit).
// Beyond wave1-18 (~240 checked). No new free+licensed+intraday+batch+
// independent source. Pending/excluded/channel never primary; missing
// never zero; self-calc labelled; code license != data license.
import { payloadRejection } from './muse-wiring-state.mjs';
const envRejected=(x)=>{const env={};if(x&&typeof x==='object')for(const k of ['ok','success','error'])if(k in x)env[k]=x[k];return !!payloadRejection(env);};
export const WAVE19_SOURCES=[
 // Niche APIs: registration-check only, free tier unverified
 {id:'jwquant',field:'orderbook-tick-batch-kline',scenario:'registration-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 {id:'tickdb',field:'orderbook-tick-batch-kline',scenario:'registration-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 {id:'infoway',field:'depth-batch-kline',scenario:'registration-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 {id:'quantdash',field:'orderbook-batch-kline',scenario:'registration-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 {id:'deeptick',field:'orderbook-tick-kline',scenario:'excluded',upstream:'undisclosed',status:'excluded-free-no-ashare',independent:false},
 {id:'metrichub-quant',field:'daily-sector-mainflow',scenario:'excluded',upstream:'undisclosed',status:'excluded-daily-only',independent:false},
 {id:'webull-hk-openapi',field:'stock-connect-quote',scenario:'excluded',upstream:'broker',status:'excluded-delayed-region',independent:false},
 // GitHub/MCP: same-upstream wrappers / design reference only
 {id:'astock-data-mcp',field:'batch-mainflow-limit-dragon',scenario:'channel-backup',upstream:'eastmoney-sina-tencent-ths-mootdx',status:'pending-verify',independent:false},
 {id:'stock-analysis-mcp',field:'batch-orderbook-auction-sector',scenario:'channel-backup',upstream:'eastmoney-tencent-ths-tdx',status:'pending-verify',independent:false},
 {id:'qinglong-stock-mcp',field:'snapshot-mainflow-limit',scenario:'channel-backup',upstream:'tencent-eastmoney-ths',status:'pending-verify',independent:false},
 {id:'stock-mcp-app-provenance',field:'quote-sector-mainflow',scenario:'design-reference',upstream:'eastmoney-tencent-sina',status:'pending-license',independent:false},
 {id:'stock-analyzer-skill',field:'quote-kline-sector-event',scenario:'design-reference',upstream:'undisclosed',status:'pending-verify',independent:false},
 {id:'yquoter',field:'snapshot-kline',scenario:'channel-backup',upstream:'spider-tushare-yfinance',status:'pending-license',independent:false},
 {id:'asia-market-mcp',field:'quote-daily-kline',scenario:'channel-backup',upstream:'tencent-yfinance',status:'pending-verify',independent:false},
 // Mainflow/speed: paid walls / locked endpoints / manual check only
 {id:'ashareapi-bigorder',field:'mainflow-bigorder-rank-split',scenario:'excluded',upstream:'undisclosed',status:'excluded-paid-mainflow',independent:false},
 {id:'hithink-financial-api',field:'anomaly-limit-auction',scenario:'registration-check',upstream:'ths',status:'pending-registration',independent:false},
 {id:'tushare-moneyflow',field:'mainflow-daily',scenario:'postclose-check',upstream:'tushare-dc-ths',status:'pending-points',independent:false},
 {id:'media-mainflow-rank',field:'mainflow-top20',scenario:'manual-check',upstream:'media',status:'pending-terms',independent:false},
 // Anomaly/auction/limit/dragon: public pages, no API license
 {id:'luwei-review',field:'auction-seal-limit-sector',scenario:'manual-check',upstream:'undisclosed-internet',status:'pending-terms',independent:false},
 {id:'agu-daily',field:'limit-anomaly-deviation',scenario:'postclose-check',upstream:'undisclosed',status:'pending-terms',independent:false},
 {id:'gschmtbz-review',field:'seal-sector-mainflow-dragon',scenario:'manual-check',upstream:'undisclosed',status:'pending-terms',independent:false},
 {id:'zz123-dragon-tiger',field:'dragon-tiger-seats',scenario:'postclose-check',upstream:'tencent-eastmoney',status:'pending-terms',independent:false},
 {id:'ths-data-rank',field:'batch-rank-mainflow',scenario:'manual-check',upstream:'ths',status:'pending-terms',independent:false},
 {id:'ashare-syq-review',field:'auction-anomaly-sector',scenario:'postclose-check',upstream:'ths-eastmoney-tencent',status:'pending-terms',independent:false},
];
export function wave19Primary(field){const c=WAVE19_SOURCES.filter(s=>s.field===field&&s.status.startsWith('verified'));return c.length?c[0]:null;}
export function wave19Usable(id){const s=WAVE19_SOURCES.find(x=>x.id===id);return !!s&&s.status.startsWith('verified');}
// Registration-check candidates: free tier scope unverified, never
// label zero-cost usable or realtime until owner-registered test.
export function registrationCheckGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.registeredByOwner!==true)return{usable:false,reason:'owner-registration-required'};
 if(row.labelledZeroCostUsable===true&&row.freeTierScopeVerified!==true)return{usable:false,reason:'free-tier-scope-unverified'};
 if(row.labelledRealtime===true&&row.delayVerified!==true)return{usable:false,reason:'delay-unverified'};
 return{usable:true,caliber:'focus-check',primary:false};
}
// Mainflow caliber: order-amount tiering (BigQuant) vs trade-amount
// tiering (tick self-calc) must never mix; tick self-calc is estimate.
export function mainflowCaliberGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.tieringBasis!=='order-amount'&&row.tieringBasis!=='trade-amount')return{usable:false,reason:'tiering-basis-required'};
 if(row.tieringBasis==='trade-amount'&&row.labelledRealMainAccount===true)return{usable:false,reason:'trade-tiering-is-estimate'};
 if(row.source==='orderbook-snapshot-diff'&&row.labelledBigOrder===true)return{usable:false,reason:'snapshot-diff-cannot-recover-order-size'};
 return{usable:true,caliber:row.tieringBasis==='trade-amount'?'big-order-trade-estimate':'vendor-calculated'};
}
// Speed self-calc: denominator is price N minutes ago, not prev close;
// 10-min sampling cannot yield true 5-min speed.
export function speedCaliberGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(![1,3,5].includes(row.windowMin))return{usable:false,reason:'window-1-3-5-required'};
 if(row.denominator!=='price-n-min-ago')return{usable:false,reason:'denominator-must-be-price-n-min-ago'};
 if(Number.isFinite(row.sampleIntervalSec)&&row.sampleIntervalSec>row.windowMin*60)return{usable:false,reason:'sampling-too-sparse-for-window'};
 return{usable:true,caliber:'calculated'};
}
// Public review pages: no API license, manual/postclose check only,
// never continuous intraday source.
export function publicPageGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.labelledContinuousIntraday===true&&row.intradayPublishVerified!==true)return{usable:false,reason:'intraday-publish-unverified'};
 if(row.programmaticUse===true&&row.licenseVerified!==true)return{usable:false,reason:'no-api-license'};
 return{usable:true,caliber:'manual-postclose-check',primary:false};
}
// Code license (MIT/Apache) never equals data license; same-upstream
// wrappers are channel backups, never independent.
export function wrapperGuard(row){
 if(!row||typeof row!=='object'||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.labelledIndependent===true&&row.upstreamIndependent!==true)return{usable:false,reason:'same-upstream-not-independent'};
 if(row.labelledDataLicensed===true&&row.dataLicenseVerified!==true)return{usable:false,reason:'code-license-not-data-license'};
 return{usable:true,caliber:'channel-backup',primary:false};
}
