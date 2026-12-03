'use strict';
// B04 撤单与阶段切换（离线模拟边界）：竞价不可撤时段、连续竞价、午休、
// 收盘集合竞价的提交/撤单许可表。撤单意图、请求受理与实际确认三步分离：
// 本模块只回答"该阶段是否允许"，"收到请求"绝不等于"取消成功"。
// 阶段表为基线口径（沪深两市 9:20–9:25 与 14:57–15:00 不可撤），
// 2026 修订版逐项核对属 B01，完成前 regime 标注 pending-2026-audit。
// G05 公司行为权利时点：公告日、登记日、除权除息日、派发日分离；
// 现金在派发日前不得计入，股份在上市日前不得可卖；除权日才调整价格基准，
// 防止双重计收益。
const PHASES=[
 {id:'pre-open-cancelable',from:'09:15',to:'09:20',submit:true,cancel:true},
 {id:'pre-open-no-cancel',from:'09:20',to:'09:25',submit:true,cancel:false},
 {id:'pre-open-hold',from:'09:25',to:'09:30',submit:true,cancel:false}, // 接受但暂存
 {id:'continuous-am',from:'09:30',to:'11:30',submit:true,cancel:true},
 {id:'lunch-break',from:'11:30',to:'13:00',submit:false,cancel:false},
 {id:'continuous-pm',from:'13:00',to:'14:57',submit:true,cancel:true},
 {id:'closing-auction',from:'14:57',to:'15:00',submit:true,cancel:false},
];
const minute=s=>{const m=/^(\d{2}):(\d{2})$/.exec(s);return m?+m[1]*60+ +m[2]:null;};
function sessionPhase(hhmm){
 const m=minute(hhmm);
 if(m===null)return {status:'unknown',reason:'invalid-time'};
 for(const p of PHASES)if(m>=minute(p.from)&&m<minute(p.to))return {status:'ok',phase:p};
 return {status:'ok',phase:{id:'closed',submit:false,cancel:false}};
}
function orderActionBoundary({hhmm,action}){
 if(!['submit','cancel'].includes(action))return {status:'unknown',reason:'invalid-action'};
 const p=sessionPhase(hhmm);
 if(p.status!=='ok')return p;
 const allowed=p.phase[action];
 return {status:'ok',phase:p.phase.id,action,allowed,
  note:!allowed&&action==='cancel'?'该阶段撤单不可达；撤单请求被受理不等于取消成功，须以实际确认为准':
   allowed&&action==='cancel'?'撤单许可仅指阶段允许；实际取消以成交回报确认为准':null,
  regime:'baseline-phase-table-pending-2026-audit'};
}
// ---- G05 ----
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function corporateActionRights(action,{heldOnRecordDate,asOf}){
 // action: {id, kind:'cash-dividend'|'share-dividend', amountPerShare?, sharesPerShare?,
 //   announceDate, recordDate, exDate, payDate(现金到账)/listDate(股份可卖)}
 if(!action||typeof action.id!=='string'||!['cash-dividend','share-dividend'].includes(action.kind))return {status:'unknown',reason:'invalid-action'};
 for(const k of ['announceDate','recordDate','exDate'])if(!day(action[k]))return {status:'unknown',reason:'invalid-dates'};
 const settleDay=action.kind==='cash-dividend'?action.payDate:action.listDate;
 if(!day(settleDay))return {status:'unknown',reason:'invalid-settle-date'};
 if(!(action.announceDate<=action.recordDate&&action.recordDate<action.exDate&&action.exDate<=settleDay))return {status:'unknown',reason:'date-order-invalid'};
 if(!day(asOf)||typeof heldOnRecordDate!=='number'||!Number.isFinite(heldOnRecordDate)||heldOnRecordDate<0)return {status:'unknown',reason:'invalid-position'};
 if(action.kind==='cash-dividend'&&!(Number.isFinite(action.amountPerShare)&&action.amountPerShare>=0))return {status:'unknown',reason:'invalid-amount'};
 if(action.kind==='share-dividend'&&!(Number.isFinite(action.sharesPerShare)&&action.sharesPerShare>=0))return {status:'unknown',reason:'invalid-ratio'};
 const entitled=heldOnRecordDate>0; // 登记日持有才有权利
 const settled=asOf>=settleDay;
 const exPassed=asOf>=action.exDate;
 return {status:'ok',kind:action.kind,entitled,
  // 三段分离：权利确认（登记日）、价格基准调整（除权日）、实际到账（派发/上市日）
  rightsRecognized:entitled&&asOf>action.recordDate,
  priceAdjusted:exPassed, // 除权日起价格基准已调整，此前不得复权
  settled,
  cashCredited:action.kind==='cash-dividend'?entitled&&settled:null,
  sharesTradable:action.kind==='share-dividend'?entitled&&settled:null,
  pendingRight:entitled&&!settled,
  note:'现金/股份在到账日前仅为未到账权利；除权日前不得按除权价复盘，防止双重计收益'
 };
}
module.exports={orderActionBoundary,sessionPhase,corporateActionRights};
