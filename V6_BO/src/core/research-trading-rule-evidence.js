'use strict';
// Public-rule references, not an approval, market-identity source or a
// replacement for the original execution gates. No runtime network or secrets.
const FLAGS={researchOnly:true,ruleApprovalGranted:false,canTrade:false,canNotify:false};
const FROM='2026-07-06',THROUGH='2026-12-03';
const sources={
 sse:{exchange:'SSE',sourceUrl:'https://www.sse.com.cn/lawandrules/sselawsrules2025/stocks/exchange/c/10816482/files/e3a3b98e36894edca77841837936e006.docx',sourceSha256:'fc922c433438b2636cb631eab25cca405209712acbb6aaded768c45456ff8888',observedAt:'2026-12-03T10:47:37.894Z'},
 deferred:{exchange:'SSE',sourceUrl:'https://www.sse.com.cn/lawandrules/sselawsrules2025/stocks/exchange/c/10816482/files/c4510656662e48dc9d8d0deb8cc864b3.docx',sourceSha256:'f4a0d0976a01e3e95f82460170900993824b70d91183e42d09e13ba10a9958c5',observedAt:'2026-12-03T10:47:38.879Z'},
 szse:{exchange:'SZSE',sourceUrl:'https://docs.static.szse.cn/www/lawrules/rule/trade/current/W020260424690713155663.pdf',sourceSha256:'9b66f8b0db70f84a25ef1ccb4ee2351001724e408117552d75f6d8993483c586',observedAt:'2026-12-03T10:48:14.162Z'}
};
const definitions=[
 ['SSE-2026-session','sse',['2.4.2','3.3.1','3.2.10','4.2.5'],'A-share auction submission/cancellation; suspension exceptions',['research-order-session-rules.orderActionBoundary']],
 ['SZSE-2026-session','szse',['2.3.2','3.3.1','3.3.2','4.3.6'],'A-share auction submission/cancellation; suspension exceptions',['research-order-session-rules.orderActionBoundary']],
 ['SSE-2026-main-cage','sse',['3.3.14','3.3.17'],'ordinary A-share continuous limit declarations',['research-price-cage.priceCage']],
 ['SSE-2026-STAR-cage','sse',['6.1','6.8','3.3.17'],'STAR percentage-only cage; general rounding/minimum tick rules',['research-price-cage.priceCage']],
 ['SZSE-2026-cage','szse',['3.3.16','3.3.19'],'main/ChiNext continuous limit declarations',['research-price-cage.priceCage']],
 ['SSE-2026-IPO','sse',['3.3.13','6.6'],'first five actual IPO trading sessions; special states stay separate',['research-price-cage.listingStageStatus']],
 ['SZSE-2026-IPO','szse',['3.3.15'],'first five actual IPO trading sessions; other cases require independent status',['research-price-cage.listingStageStatus']],
 ['SSE-2026-after-hours','sse',['3.7.1','3.7.2','3.7.3','3.7.9','3.7.10'],'A shares/ETFs fixed close price; separate submission, matching and volume fields',['research-order-session-rules.afterHoursRule']],
 ['SZSE-2026-after-hours','szse',['3.6.1','3.6.3','3.6.9','3.6.10'],'A shares/ETFs fixed close price; separate submission, matching and volume fields',['research-order-session-rules.afterHoursRule']],
 ['SSE-2026-deferred-block-terms','deferred',['3.6.2 item3','3.6.3 item2 16:00-17:00 / item3 VWAP','3.6.4 paragraph2','3.6.9 paragraph1 VWAP','3.6.10 paragraph5'],'enumerated block-trade terms; does not defer the whole ordinary after-hours section',['paper-application-service.reconcile reference-only']],
 ['B02-original-risk-rounding','sse',['3.3.17'],'integer-cent limit rounding; original policy remains separately authoritative',['advanced-account-risk.selectAdvancedRiskQuotes','a-share-price-limit.roundToTickCents']]
];
function accountRuleExplanation({asOf,checkedAt}){
 const validDay=typeof asOf==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(asOf)&&Number.isFinite(Date.parse(asOf))&&new Date(asOf).toISOString().slice(0,10)===asOf;
 const validClock=Number.isSafeInteger(checkedAt)&&checkedAt>0&&checkedAt<8e15&&new Date(checkedAt+28800000).toISOString().slice(0,10)===asOf;
 const inRange=validDay&&asOf>=FROM&&asOf<=THROUGH;
 const evidence=definitions.map(([ruleId,key,clauses,scope,originalConsumers])=>{
  const source=sources[key];return {ruleId,...source,clauses:[...clauses],scope,effectiveFrom:FROM,reviewedThrough:THROUGH,
   status:!validClock?'invalid-observation-clock':!inRange?'outside-reviewed-date-range':checkedAt<Date.parse(source.observedAt)?'source-observed-after-asof':'bounded-official-text-inspected',originalConsumers:[...originalConsumers]};
 });
 return {version:1,asOf,checkedAt,scope:'exchange-rule-shadow-reference',...FLAGS,originalExecutionGatesUnchanged:true,
  evidence,availability:{priceCage:'input-not-certified',listingStage:'input-not-certified',afterHours:'channel-and-state-not-certified'},
  note:'仅为已冻结官方条文与现有消费者的只读说明；不按代码猜市场、上市日或盘口，不认证历史已知时点、逐证券准入或实际盘后通道。北交直接原件/后续暂缓启用未完整认证。原15秒、四连板及权限门禁继续独立生效。'};
}
module.exports={accountRuleExplanation,FLAGS};
