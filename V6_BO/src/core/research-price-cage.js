'use strict';
// Date-scoped shadow calculations. None of these observations approve an
// order or bypass the original quote, risk, account or device gates.
const {createTradingCalendar}=require('./trading-calendar');
const {observedTime}=require('./research-calendar-source');
const {roundToTickCents}=require('./a-share-price-limit');
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const flags={researchOnly:true,canTrade:false,canNotify:false,ruleApprovalGranted:false};
const RULES={
 'sh-main':{pctBp:200,ticks:10,clause:'SSE-2026-3.3.14'},
 'sz-main':{pctBp:200,ticks:10,clause:'SZSE-2026-3.3.16'},
 chinext:{pctBp:200,ticks:10,clause:'SZSE-2026-3.3.16'},
 star:{pctBp:200,ticks:0,clause:'SSE-2026-6.8'}
};
function priceCage({side,reference,market,asOf,phase,securityType='A-share',rule}={}){
 const unknown=reason=>({status:'unknown',reason,...flags});
 if(!['buy','sell'].includes(side))return unknown('invalid-side');
 if(!day(asOf)||asOf<'2026-07-06'||!RULES[market]||securityType!=='A-share')return unknown('unverified-rule-scope');
 if(phase!=='continuous')return unknown('phase-not-applicable');
 if(rule!==undefined)return unknown('custom-rule-not-certified');
 if(!reference||typeof reference!=='object')return unknown('no-orderbook');
 const keys=side==='buy'?['bestAsk','bestBid','lastTrade','previousClose']:['bestBid','bestAsk','lastTrade','previousClose'];
 let ref,referenceField;
 for(const key of keys){
  const v=reference[key];
  if(v==null||v===0)continue;
  if(!Number.isSafeInteger(v)||v<1)return unknown('invalid-reference-price');
  ref=v;referenceField=key;break;
 }
 if(ref===undefined)return unknown('insufficient-orderbook');
 const policy=RULES[market],signed=side==='buy'?1:-1;
 // Integer half-up to one cent, no binary percentage rounding.
 const pct=roundToTickCents(ref,policy.pctBp,side==='buy'?'up':'down',{minimumChange:true});
 const tick=ref+signed*policy.ticks;
 const bound=Math.max(1,policy.ticks?(side==='buy'?Math.max(pct,tick):Math.min(pct,tick)):pct);
 if(!Number.isSafeInteger(bound)||bound<1)return unknown('bound-out-of-range');
 return {status:'ok',side,market,asOf,phase,referenceCents:ref,referenceField,
  [side==='buy'?'maxBidCents':'minAskCents']:bound,
  detail:{pctBoundCents:pct,tickBoundCents:policy.ticks?tick:null,minimumTickDisplacement:true,absoluteFloorCents:1},
  regime:policy.clause,effectiveFrom:'2026-07-06',evidenceStatus:'official-text-shadow-only',
  referenceFreshnessCertified:false,...flags,
  note:'价格笼子与涨跌停限幅分别核验；只读影子计算不证明盘口实时或获得申报权限'};
}
function checkDeclaredPrice({side,priceCents,cage}={}){
 if(!['buy','sell'].includes(side))return {status:'unknown',reason:'invalid-side',...flags};
 if(!cage||cage.status!=='ok'||cage.side!==side)return {status:'unknown',reason:'cage-unavailable-or-side-mismatch',...flags};
 const bound=side==='buy'?cage.maxBidCents:cage.minAskCents;
 if(!Number.isSafeInteger(priceCents)||priceCents<=0||!Number.isSafeInteger(bound)||bound<1)return {status:'unknown',reason:'invalid-price',...flags};
 return {status:'ok',withinCage:side==='buy'?priceCents<=bound:priceCents>=bound,side,priceCents,boundCents:bound,...flags};
}
function listingStageStatus({listDate,asOf,market,calendarData,listingKind='ipo',riskWarning=false,delistingArrangement=false,noLimitDays}={}){
 const base={asOf,riskWarning,delistingArrangement,...flags,note:'原高风险过滤不得放宽；研究分层与正式准入分开'};
 const unknown=reason=>({status:'unknown',reason,stage:delistingArrangement?'delisting-arrangement':riskWarning?'risk-warning':'unknown',noPriceLimit:null,...base});
 if(!day(listDate)||!day(asOf)||asOf<listDate)return unknown('invalid-dates');
 if(typeof riskWarning!=='boolean'||typeof delistingArrangement!=='boolean')return unknown('invalid-security-state');
 if(!RULES[market]||asOf<'2026-07-06'||listDate<'2026-07-06'||listingKind!=='ipo'||noLimitDays!==undefined&&noLimitDays!==5)return unknown('unverified-listing-regime');
 if(!calendarData)return unknown('trading-calendar-required');
 const expected=['sh-main','star'].includes(market)?'SSE':'SZSE';
 const known=observedTime(calendarData.firstObservedAt);
 if(calendarData.exchange!==expected||!Number.isFinite(known)||known>Date.parse(asOf+'T23:59:59.999+08:00'))return unknown('calendar-identity-or-knowledge-invalid');
 let calendar,sessions=0;
 try{
  calendar=createTradingCalendar(calendarData);
  if(!calendar.isOpen(listDate))return unknown('listing-date-not-a-session');
  for(let t=Date.parse(listDate);t<=Date.parse(asOf);t+=86400000)if(calendar.isOpen(new Date(t).toISOString().slice(0,10)))sessions++;
 }catch{return unknown('calendar-coverage-incomplete');}
 return {status:'ok',stage:delistingArrangement?'delisting-arrangement':riskWarning?'risk-warning':sessions<=5?'early-listing-no-limit':'normal',
  noPriceLimit:delistingArrangement||riskWarning?null:sessions<=5,tradingSessionsSinceListing:sessions,
  calendarFingerprint:calendar.metadata.sha256,calendarSource:calendar.metadata.source,...base};
}
module.exports={priceCage,checkDeclaredPrice,listingStageStatus};
