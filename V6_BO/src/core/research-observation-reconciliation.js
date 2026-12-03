'use strict';
// G07 观察结果与执行结果对账（离线研究记录结构）。
// 每只已选股票分别保留：发现时价（含原时点）、可用价格、研究目标、
// 模拟成交、不可成交原因、最终可核对净收益。次日涨跌、最大有利变动与
// 实际账本收益分栏存放——三者回答不同问题，绝不相互替代。
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
function buildObservationExecutionRecord(r){
 const fail=reason=>({status:'unknown',reason});
 if(!r||typeof r!=='object'||!code(r.code))return fail('invalid-record');
 // 发现时价必须带原始时点（15秒门禁由上游执行，这里验证时点存在且因果）
 if(!finite(r.discoveredPrice)||r.discoveredPrice<=0||!time(r.discoveredAt))return fail('discovery-price-invalid');
 if(r.availablePrice!==null&&!(finite(r.availablePrice)&&r.availablePrice>0&&time(r.availableAt)))return fail('available-price-invalid');
 if(r.availablePrice!==null&&r.availableAt<r.discoveredAt)return fail('available-before-discovery');
 // 成交与不可成交原因互斥
 const filled=r.simulatedFill!==null&&r.simulatedFill!==undefined;
 const unfilled=typeof r.unfillableReason==='string'&&r.unfillableReason.length>0;
 if(filled===unfilled)return fail('fill-and-reason-must-be-exclusive');
 if(filled&&(!finite(r.simulatedFill.price)||r.simulatedFill.price<=0||!time(r.simulatedFill.at)||!Number.isSafeInteger(r.simulatedFill.quantity)||r.simulatedFill.quantity<=0))return fail('fill-invalid');
 if(filled&&r.simulatedFill.at<r.discoveredAt)return fail('fill-before-discovery');
 // 三栏独立：次日涨跌 / 观察区间最大有利变动 / 账本净收益
 const columns={};
 if(r.nextDayReturnPct!==undefined){if(!finite(r.nextDayReturnPct))return fail('nextday-invalid');columns.nextDayReturnPct=r.nextDayReturnPct;}
 if(r.maxFavorableExcursionPct!==undefined){if(!finite(r.maxFavorableExcursionPct)||r.maxFavorableExcursionWindow==null)return fail('mfe-invalid');columns.maxFavorableExcursionPct=r.maxFavorableExcursionPct;columns.mfeWindow=r.maxFavorableExcursionWindow;}
 if(r.ledgerNetReturnPct!==undefined){if(!finite(r.ledgerNetReturnPct))return fail('ledger-invalid');columns.ledgerNetReturnPct=r.ledgerNetReturnPct;}
 return {status:'ok',record:Object.freeze({
  code:r.code,discoveredPrice:r.discoveredPrice,discoveredAt:r.discoveredAt,
  availablePrice:r.availablePrice??null,availableAt:r.availableAt??null,
  researchTarget:r.researchTarget??null,
  simulatedFill:filled?Object.freeze({...r.simulatedFill}):null,
  unfillableReason:unfilled?r.unfillableReason:null,
  ...columns,
  separationNote:'nextDayReturnPct=信号次日表现；maxFavorableExcursionPct=观察区间理论上限；ledgerNetReturnPct=实际账本结果。三者来源与时点不同，禁止互相替代。'
 })};
}
module.exports={buildObservationExecutionRecord};
