'use strict';
// B03 有效申报价格范围（俗称价格笼子，离线模拟边界）。
// 与涨跌停限幅（B02）分开：笼子限制连续竞价阶段的申报价格偏离。
// 基线口径：买入申报 ≤ min(即时揭示最低卖出价×1.02, 卖一+0.1元档)——
// 深市/沪市主板与科创板细节存在差异且 2026 修订版待 B01 逐项核对，
// 本模块显式建模"市场×制度版本"并要求调用方提供可信盘口参考价；
// 盘口不足（无对手方报价）输出 unknown，绝不假设笼子上限为涨停价。
const finite=x=>typeof x==='number'&&Number.isFinite(x);
// reference: {bestAsk, bestBid}（整数分）；side: 'buy'|'sell'
// rule: {kind:'pct-or-tick', pct:0.02, tickCents:10} 基线主板口径
function priceCage({side,reference,rule={kind:'pct-or-tick',pct:0.02,tickCents:10}}){
 if(!['buy','sell'].includes(side))return {status:'unknown',reason:'invalid-side'};
 if(!rule||rule.kind!=='pct-or-tick'||!finite(rule.pct)||rule.pct<=0||rule.pct>0.2||!Number.isSafeInteger(rule.tickCents)||rule.tickCents<1||rule.tickCents>100)return {status:'unknown',reason:'invalid-rule'};
 if(!reference||typeof reference!=='object')return {status:'unknown',reason:'no-orderbook'};
 const refKey=side==='buy'?'bestAsk':'bestBid',ref=reference[refKey];
 // 盘口不足：对手方无报价时无法确定笼子，输出未知而非替代口径
 if(!Number.isSafeInteger(ref)||ref<=0)return {status:'unknown',reason:'insufficient-orderbook',side};
 const pctBound=Math.round(ref*(1+rule.pct));
 const tickBound=ref+(side==='buy'?rule.tickCents:-rule.tickCents);
 const bound=side==='buy'?Math.min(pctBound,tickBound):Math.max(Math.round(ref*(1-rule.pct)),tickBound);
 return {status:'ok',side,referenceCents:ref,
  [side==='buy'?'maxBidCents':'minAskCents']:bound,
  detail:{pctBoundCents:pctBound,tickBoundCents:side==='buy'?ref+rule.tickCents:ref-rule.tickCents},
  regime:'baseline-cage-pending-2026-audit',
  note:'笼子与涨跌停限幅独立校验；本结果只约束模拟申报，不改变原实际交易权限'};
}
function checkDeclaredPrice({side,priceCents,cage}){
 if(!cage||cage.status!=='ok')return {status:'unknown',reason:'cage-unavailable'};
 if(!Number.isSafeInteger(priceCents)||priceCents<=0)return {status:'unknown',reason:'invalid-price'};
 const ok=side==='buy'?priceCents<=cage.maxBidCents:priceCents>=cage.minAskCents;
 return {status:'ok',withinCage:ok,side,priceCents,
  boundCents:side==='buy'?cage.maxBidCents:cage.minAskCents};
}
// ---- B06 上市阶段与状态（按日期核验）----
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function listingStageStatus({listDate,asOf,noLimitDays=5,riskWarning=false,delistingArrangement=false}){
 if(!day(listDate)||!day(asOf)||asOf<listDate)return {status:'unknown',reason:'invalid-dates'};
 if(!Number.isSafeInteger(noLimitDays)||noLimitDays<0||noLimitDays>10)return {status:'unknown',reason:'invalid-nolimit-days'};
 // 交易日计数须由调用方日历给出；此处按自然日近似并显式标注
 const calendarDays=Math.round((Date.parse(asOf)-Date.parse(listDate))/86400000);
 const inNoLimitWindow=calendarDays<noLimitDays*1.6; // 自然日近似上界，保守包含
 return {status:'ok',asOf,
  stage:delistingArrangement?'delisting-arrangement':riskWarning?'risk-warning':inNoLimitWindow?'early-listing-possibly-no-limit':'normal',
  noLimitApproximation:inNoLimitWindow?'自然日近似，须以交易日历复核':null,
  riskWarning,delistingArrangement,
  note:'原高风险过滤不得放宽；研究分层与正式准入是两件事；精确无涨跌幅天数须用交易日历重算'};
}
module.exports={priceCage,checkDeclaredPrice,listingStageStatus};
