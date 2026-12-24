// Wave13 A-share only: intraday main-flow / speed / anomaly / sector / batch.
// Stop global expansion. Legal channels only, field/scenario complement.
// Pending/excluded never primary; missing never zero; calculated labelled.
// See docs/validation/fayo-market-source-wave13-20261219.md
import { payloadRejection } from './muse-wiring-state.mjs';
const envRejected=(x)=>{const env={};if(x&&typeof x==='object')for(const k of ['ok','success','error'])if(k in x)env[k]=x[k];return !!payloadRejection(env);};
export const WAVE13_SOURCES=[
 {id:'tencent-batch-quote',field:'batch-quote',scenario:'full-market-10min',upstream:'tencent',status:'verified',independent:true},
 {id:'sina-batch-quote',field:'batch-quote-check',scenario:'full-market-check',upstream:'sina',status:'verified',independent:true},
 {id:'tencent-hsfundtab',field:'main-flow-estimate',scenario:'focus-stock-mainflow',upstream:'tencent',status:'pending-terms',independent:true},
 {id:'futu-capital-flow',field:'main-flow-minute',scenario:'focus-stock-mainflow-2nd',upstream:'futu',status:'pending-login',independent:true},
 {id:'tdx-zangsu-zjl',field:'native-speed-mainflow',scenario:'focus-check',upstream:'tdx',status:'pending-client',independent:true},
 {id:'ths-fuyao-anomaly',field:'anomaly-reason-monitor',scenario:'anomaly-evidence',upstream:'ths',status:'pending-key',independent:true},
 {id:'eastmoney-push2ex',field:'anomaly-sector-events',scenario:'manual-check',upstream:'eastmoney',status:'excluded-terms',independent:true},
 {id:'self-calc-speed',field:'speed-3m-5m',scenario:'intraday-speed',upstream:'self',status:'verified-calculated',independent:true},
 {id:'self-calc-sector-anomaly',field:'sector-anomaly-calculated',scenario:'sector-anomaly',upstream:'self',status:'verified-calculated',independent:true},
 {id:'easytick-basket-free',field:'batch-basket-check',scenario:'batch-check-10day',upstream:'easytick',status:'pending-terms',independent:true},
];
export function wave13Primary(field){const c=WAVE13_SOURCES.filter(s=>s.field===field&&s.status.startsWith('verified'));return c.length?c[0]:null;}
export function wave13Usable(id){const s=WAVE13_SOURCES.find(x=>x.id===id);return !!s&&s.status.startsWith('verified');}
// Tencent hsfundtab: cumulative estimate, unit yuan, caliber unknown, no source timestamp.
export function tencentMainflowGuard(row){
 if(!row||typeof row!=='object')return{usable:false,reason:'bad-row'};
 if(envRejected(row))return{usable:false,reason:'envelope-rejected'};
 if(row.asRealtime===true)return{usable:false,reason:'no-source-timestamp-not-realtime'};
 if(row.unit!=='yuan')return{usable:false,reason:'unit-must-be-yuan-ff-is-wan'};
 // batch88: 字符串/布尔强转数值此前 usable;须原生有限数,
 // fetchTime 给出时须为正有限时点,不回显垃圾时点。
 const m=row.mainNetIn,s=row.superFlow,b=row.bigFlow;
 if(![m,s,b].every(v=>typeof v==='number'&&Number.isFinite(v)))return{usable:false,reason:'missing-not-zero'};
 if(row.fetchTime!=null&&!(typeof row.fetchTime==='number'&&Number.isFinite(row.fetchTime)&&row.fetchTime>0))return{usable:false,reason:'fetch-time-invalid'};
 if(Math.abs(m-(s+b))>Math.max(1,Math.abs(m)*0.01))return{usable:false,reason:'identity-mismatch'};
 return{usable:true,mainNetIn:m,estimated:true,caliber:'unknown-third-party-mapped',cumulative:true,fetchTime:row.fetchTime||null};
}
// Futu: main = super+big, minute, focus only until rate limit measured.
export function futuMainflow(row){
 if(!row||typeof row!=='object'||Array.isArray(row))return{usable:false,reason:'bad-row'};
 if(envRejected(row))return{usable:false,reason:'envelope-rejected'};
 // batch88: 布尔/字符串强转、任意 truthy time、拒绝信封此前 usable。
 const s=row.super_in_flow,b=row.big_in_flow;
 if(![s,b].every(v=>typeof v==='number'&&Number.isFinite(v)))return{usable:false,reason:'missing-not-zero'};
 const tm=typeof row.time==='string'?/^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(row.time):null;
 if(!tm)return{usable:false,reason:'minute-time-required'};
 const mins=+tm[1]*60+ +tm[2];
 if(!((mins>=570&&mins<=690)||(mins>=780&&mins<=900))||(tm[3]&&+tm[3]>59))return{usable:false,reason:'minute-time-outside-trading'};
 return{usable:true,mainNetIn:s+b,superFlow:s,bigFlow:b,minute:true,focusOnly:true};
}
// Speed self-calc: dual 3m/5m, window sample required, never zero-fill.
export function calcSpeed(samples,nowMs,windowSec){
 // batch88: 负/NaN 窗口、末点负价、同刻冲突样本此前产出涨速。
 if(!Array.isArray(samples)||!samples.length||samples.length>10000||
    !(typeof nowMs==='number'&&Number.isFinite(nowMs)&&nowMs>0)||
    !(typeof windowSec==='number'&&Number.isFinite(windowSec)&&windowSec>0&&windowSec<=86400))
   return{usable:false,reason:'bad-window-or-now',value:null};
 const seenT=new Map();
 for(const s of samples){
   if(!s||typeof s!=='object'||!(typeof s.t==='number'&&Number.isFinite(s.t))||
      !(typeof s.price==='number'&&Number.isFinite(s.price)&&s.price>0&&s.price<=1e6))
     return{usable:false,reason:'bad-sample',value:null};
   if(seenT.has(s.t)&&seenT.get(s.t)!==s.price)
     return{usable:false,reason:'conflicting-sample-time',value:null};
   seenT.set(s.t,s.price);
 }
 const target=nowMs-windowSec*1000;
 let best=null;for(const s of samples){if(s&&Number.isFinite(s.t)&&Number.isFinite(s.price)&&s.price>0&&s.t<=nowMs){if(!best||Math.abs(s.t-target)<Math.abs(best.t-target))best=s;}}
 const cur=samples.filter(s=>s&&s.t<=nowMs).sort((a,b)=>b.t-a.t)[0];
 if(!best||!cur||Math.abs(best.t-target)>30000||cur.t-best.t<windowSec*1000-30000)return{usable:false,reason:'window-sample-insufficient',value:null};
 return{usable:true,value:(cur.price/best.price-1)*100,windowSec,calculated:true,label:`自算${windowSec/60}分钟涨速`};
}
// Sector anomaly self-calc: constituents required, conflict not merged.
export function sectorAnomalyGuard(row){
 if(!row||typeof row!=='object')return{usable:false,reason:'bad-row'};
 // batch88: 对象 sectorCode/小数成分股数此前 usable。
 if(typeof row.sectorCode!=='string'||!/^[A-Za-z0-9_-]{1,32}$/.test(row.sectorCode))return{usable:false,reason:'sector-code-required-name-match-risk'};
 if(!Number.isSafeInteger(row.constituentCount)||row.constituentCount<=0||row.constituentCount>10000)return{usable:false,reason:'constituents-required'};
 return{usable:true,calculated:true,sectorCode:row.sectorCode};
}
export function batchPlan(total,batchSize){
 // batch88: 小数总量/批大小、天文总量此前产出计划。
 const n=total,b=batchSize;
 if(!Number.isSafeInteger(n)||!Number.isSafeInteger(b)||n<=0||n>100000||b<=0||b>400)return{usable:false,reason:'batch-200-400-recommended'};
 return{usable:true,requests:Math.ceil(n/b),batchSize:b};
}
