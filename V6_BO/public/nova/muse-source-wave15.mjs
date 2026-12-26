// Wave15 A-share only, any legal channel, field/scenario complement.
// New channels beyond wave1-14 (~200 checked). Pending/excluded/channel
// backups never primary. Same-upstream wrappers are not independent sources.
// Missing never zero; vendor main-flow labelled vendor-calculated;
// intraday dragon-tiger is estimate only (official disclosure is post-close);
// seal承接 is calculated, never a vendor native field.
import { payloadRejection } from './muse-wiring-state.mjs';
const envRejected=(x)=>{const env={};if(x&&typeof x==='object')for(const k of ['ok','success','error'])if(k in x)env[k]=x[k];return !!payloadRejection(env);};
export const WAVE15_SOURCES=[
 // PandaStock: public test account, 22 free interfaces, quota undisclosed, upstream undisclosed
 {id:'pandastock-snapshot',field:'batch-snapshot-sector',scenario:'batch-check',upstream:'undisclosed',status:'pending-verify',independent:false},
 {id:'pandastock-ddx',field:'ddx-mainflow',scenario:'focus-flow-check',upstream:'undisclosed',status:'pending-verify',independent:false},
 {id:'pandastock-minute',field:'minute-kline',scenario:'kline-check',upstream:'undisclosed',status:'pending-verify',independent:false},
 // Pipeworx: keyless hosted MCP, sources labelled eastmoney/tencent/sina/sse/szse
 {id:'pipeworx-rankings',field:'batch-rankings',scenario:'channel-backup',upstream:'eastmoney-tencent-sina',status:'channel-backup',independent:false},
 {id:'pipeworx-minute',field:'minute-kline',scenario:'channel-backup',upstream:'sina',status:'channel-backup',independent:false},
 // Registration/trial gated: owner decision required, not zero-fee usable now
 {id:'itick-depth',field:'orderbook-batch-kline',scenario:'focus-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 {id:'infoway-l2',field:'l2-depth-batch-kline',scenario:'trial-only',upstream:'undisclosed',status:'excluded-trial-only',independent:false},
 {id:'jqdata-minute-tick',field:'minute-tick-snapshot',scenario:'trial-check',upstream:'joinquant',status:'pending-trial-terms',independent:true},
 {id:'databull-daily',field:'daily-finance',scenario:'daily-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 {id:'asharehub-daily-flow',field:'daily-moneyflow-concept',scenario:'daily-check',upstream:'undisclosed',status:'pending-registration',independent:false},
 // GitHub new TDX protocol implementations: same upstream, license differs
 {id:'eltdx-catalog',field:'quote-orderbook-batch-kline',scenario:'endpoint-catalog-only',upstream:'tdx',status:'excluded-license-production',independent:false},
 {id:'axdata-catalog',field:'multi-field',scenario:'endpoint-catalog-only',upstream:'mixed',status:'excluded-license-production',independent:false},
 {id:'tdxdata-newproto',field:'quote-orderbook-kline',scenario:'tdx-chain-verify',upstream:'tdx',status:'pending-verify',independent:false},
 {id:'pytdxdata-batch',field:'batch-kline-orderbook',scenario:'tdx-chain-verify',upstream:'tdx',status:'pending-license-delay',independent:false},
 {id:'finchx-jygs-anomaly',field:'anomaly-theme',scenario:'anomaly-evidence',upstream:'jiuyangongshe',status:'pending-login-terms',independent:true},
 // Vertical review: post-close only, upstream undisclosed
 {id:'kkcapital-review',field:'limit-review-promotion',scenario:'postclose-review',upstream:'undisclosed',status:'pending-verify',independent:false},
 {id:'eastmoney-miaoxiang',field:'sector-screen',scenario:'channel-backup',upstream:'eastmoney',status:'channel-backup',independent:false},
 // Broker/quant account gated
 {id:'longbridge-openapi',field:'focus-quote-flow-anomaly',scenario:'focus-check',upstream:'longbridge',status:'pending-account-eligibility',independent:true},
 {id:'xtp-level2',field:'fullmarket-l2-tickbytick',scenario:'broker-approval',upstream:'zts-xtp',status:'pending-broker-approval',independent:true},
 {id:'tiger-openapi',field:'focus-quote-kline',scenario:'focus-check',upstream:'tiger',status:'pending-account-eligibility',independent:true},
 // Post-close minute backfill, long-term free
 {id:'baostock-minute-postclose',field:'minute-kline-postclose',scenario:'postclose-backfill',upstream:'baostock',status:'pending-verify',independent:false},
 {id:'tickflow-daily',field:'daily-kline-roster',scenario:'daily-check',upstream:'undisclosed',status:'pending-verify',independent:false},
];
export function wave15Primary(field){const c=WAVE15_SOURCES.filter(s=>s.field===field&&s.status.startsWith('verified'));return c.length?c[0]:null;}
export function wave15Usable(id){const s=WAVE15_SOURCES.find(x=>x.id===id);return !!s&&s.status.startsWith('verified');}
// Snapshot-diff speed: two timestamped prices, window labelled calculated.
// Lunch break / pre-open gaps and stale anchors are missing, never zero.
export function snapshotSpeedGuard(a,b){
 for(const r of [a,b]){
  if(!r||typeof r!=='object'||envRejected(r))return{usable:false,reason:'bad-row'};
  if(typeof r.code!=='string'||!/^\d{6}$/.test(r.code))return{usable:false,reason:'code-required'};
  if(!(typeof r.price==='number'&&Number.isFinite(r.price)&&r.price>0))return{usable:false,reason:'missing-not-zero'};
  if(!(typeof r.sourceTime==='number'&&Number.isFinite(r.sourceTime)&&r.sourceTime>0))return{usable:false,reason:'source-time-required'};
 }
 if(a.code!==b.code)return{usable:false,reason:'code-mismatch'};
 const dtMin=(b.sourceTime-a.sourceTime)/60000;
 if(!(dtMin>=4&&dtMin<=6))return{usable:false,reason:'window-not-5m',dtMin};
 return{usable:true,code:b.code,speed5mPct:(b.price/a.price-1)*100,caliber:'calculated',windowMin:dtMin};
}
// Seal承接 calculated: seal amount / float shares or turnover; inputs explicit.
export function sealSupportGuard(row){
 if(!row||typeof row!=='object'||Array.isArray(row)||envRejected(row))return{usable:false,reason:'bad-row'};
 if(typeof row.code!=='string'||!/^\d{6}$/.test(row.code))return{usable:false,reason:'code-required'};
 if(row.bid1Price!==row.limitUpPrice)return{usable:false,reason:'not-sealed'};
 for(const k of ['sealVolumeShares','floatShares','turnoverYuan','limitUpPrice'])
  if(!(typeof row[k]==='number'&&Number.isFinite(row[k])&&row[k]>0))return{usable:false,reason:'missing-not-zero:'+k};
 const sealYuan=row.sealVolumeShares*row.limitUpPrice;
 return{usable:true,code:row.code,caliber:'calculated',sealYuan,
  sealFloatRatio:row.sealVolumeShares/row.floatShares,
  sealTurnoverRatio:sealYuan/row.turnoverYuan};
}
// Dragon-tiger: official seats are post-close disclosure; intraday = estimate.
export function dragonTigerGuard(row){
 if(!row||typeof row!=='object'||Array.isArray(row)||envRejected(row))return{usable:false,reason:'bad-row'};
 if(row.asIntradaySeats===true)return{usable:false,reason:'seats-are-postclose-disclosure'};
 if(row.kind==='estimate')return{usable:true,caliber:'calculated-estimate',seats:null};
 if(row.kind==='official-postclose'&&row.disclosed===true)return{usable:true,caliber:'official-postclose'};
 return{usable:false,reason:'kind-required'};
}
// Free-tier pause window (e.g. Wudao free 09:15-10:30 CST): plan must not
// depend on a source inside its pause; times are minutes since midnight CST.
export function pauseWindowGuard(plan){
 if(!plan||typeof plan!=='object')return{usable:false,reason:'bad-plan'};
 const {useMinute,pauseStart,pauseEnd}=plan;
 for(const v of [useMinute,pauseStart,pauseEnd])
  if(!Number.isSafeInteger(v)||v<0||v>1440)return{usable:false,reason:'bad-minute'};
 if(pauseStart>=pauseEnd)return{usable:false,reason:'bad-window'};
 if(useMinute>=pauseStart&&useMinute<pauseEnd)return{usable:false,reason:'inside-free-pause'};
 return{usable:true};
}
