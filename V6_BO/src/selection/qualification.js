'use strict';
// Scan-time diagnostics only. Never issue a grant, change a producer row,
// or copy a source receipt, news text, owner binding or private packet to UI.
const {quoteUseEligibility,mainFlowAtTick,QUOTE_NOTIFY_MAX_AGE_MS}=require('../core/quote-evidence');
const {reviewRecommendationEvidence}=require('../core/recommendation-evidence-review');
const {liveRules,riskBlock,sourceBlock}=require('./admission-live');
const {nominatedIds}=require('./admission');

const time=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const increment=(totals,reason)=>{totals[reason]=(totals[reason]||0)+1;};
const maxDetails=512;

function inspectQuote(q,now){
 const reasons=new Set();
 // Most incoming public pages explicitly lack permissions. Reuse the
 // original clock checks without running strategy or board evaluation
 // across thousands of rows already barred at intake.
 const denied=sourceBlock(q);
 if(denied)reasons.add(denied);
 const review=!denied&&(q.canNotify===true||q.canTrade===true)?
  reviewRecommendationEvidence(q,{purpose:'intraday-recommendation',now}):null;
 const evidence=review?.quote??quoteUseEligibility(q,now);
 if(evidence.missingReason)reasons.add(evidence.missingReason);
 if(q.canNotify===false||q.canTrade===false)reasons.add('QUOTE_USE_DISABLED');
 else if(q.canNotify!==true&&q.canTrade!==true)reasons.add('MISSING_NOTIFICATION_PERMISSION');
 if(review)for(const issue of [...review.contra,...review.missing])reasons.add(issue.code);
 // Treat only the core receipt as authoritative, never q.verifiedLive.
 // A valid public observation can still lack formal source certification.
 if(evidence.verifiedLive!==true)reasons.add('source-unverified');
 if(q.priceBasis!=='unadjusted')reasons.add('price-basis-missing-or-adjusted');
 const fresh=evidence.quoteStatus==='recent-unverified'&&time(evidence.receivedAt);
 const fundsEligible=mainFlowAtTick(q,now);
 if(!fundsEligible)reasons.add(q.fundsSourceTimestamp==null?'funds-source-time-missing':
  q.fundsSourceTimestamp!==q.quoteAt?'funds-clock-mismatch':'funds-proof-invalid');
 return {fresh,fundsEligible,sourceEligible:evidence.verifiedLive===true&&review?.canRecommend===true&&
  q.priceBasis==='unadjusted',reasons:[...reasons]};
}
function inspectStocks(state,now){
 const stocks=state.stocks??[],byCode=new Map(),duplicates=new Set();
 const quotes={received:stocks.length,fresh:0,sourceEligible:0,fundsEligible:0,blocked:{}};
 for(const q of stocks){
  if(byCode.has(q.code))duplicates.add(q.code);
  byCode.set(q.code,{q});
 }
 for(const current of byCode.values()){
  const {q}=current;
  if(duplicates.has(q.code)){current.reasons=['duplicate-quote'];}
  else{
   const result=inspectQuote(q,now);
   if(result.fresh)quotes.fresh++;
   if(result.sourceEligible)quotes.sourceEligible++;
   if(result.fundsEligible)quotes.fundsEligible++;
   current.reasons=result.reasons;
  }
  for(const reason of current.reasons)increment(quotes.blocked,reason);
 }
 return {quotes,byCode};
}
function signalReasons(pool,item,current,live,original,declined,now){
 const reasons=new Set();
 if(pool.status!=='complete')reasons.add('pool-'+pool.status);
 if(pool.status==='retained')return [...reasons];
 if(pool.validUntil!=null&&pool.validUntil<=now||item.validUntil!=null&&item.validUntil<=now)reasons.add('expired');
 const risk=riskBlock(item);
 if(risk)reasons.add(risk);
 if(item.newsStatus!=='available')reasons.add(item.newsStatus==='blocked'?'news-blocked':'news-unavailable');
 else if(!time(item.riskReviewedAt)||item.riskReviewedAt<item.receivedAt||item.riskReviewedAt>now)reasons.add('news-clock-invalid');
 if(live){
  if(!current)reasons.add('missing-original-quote');
  else{
   const {q}=current;
   if(q.name!==item.name||q.price!==item.entry?.price||q.quoteAt!==item.sourceAt||q.receivedAt!==item.receivedAt)
    reasons.add('quote-record-mismatch');
   for(const reason of current.reasons)reasons.add(reason);
  }
 }
 if(!original)reasons.add(declined||'not-nominated');
 return [...reasons];
}

// "admitted" counts original observation nominations only. A packet must
// still pass the independent post-completion news and delivery checks.
function qualification(state,view,packets,now,trace){
 const {quotes,byCode}=inspectStocks(state,now);
 const nominated=new Map(),pools=[],priority=[],other=[];
 const market=riskBlock(view)||riskBlock(state);
 const lists=[...view.pools];
 if(view.plans)lists.push({id:'plan',status:view.plans.missing?.length?'partial':'complete',
  items:[...view.plans.main,...view.plans.relay]});
 for(const packet of packets??[])nominated.set(packet.id,new Set(nominatedIds(view,packet,now)));
 let total=0;
 for(const p of lists){
  const {id,status,items}=p,live=Object.hasOwn(liveRules,id);
  const selected=nominated.get(id);
  const blocked={};
  let admitted=0;
  for(const item of items){
   const {signalId,code}=item;
   const original=!market&&selected?.has(signalId)===true;
   const declined=market||trace?.get(id+'/'+signalId)||trace?.get(id)||
    (selected?.size?'outside-original-selection':id==='steady'?'separate-daily-review':!live&&!trace?.has(id)?'no-independent-trigger':null);
   const current=live&&status!=='retained'?byCode.get(code):null;
   const reasons=signalReasons(p,item,current,live,original,declined,now);
   if(live&&status!=='retained'&&!state.sectors?.length&&!reasons.includes('sector-missing'))reasons.push('sector-missing');
   const newsOK=!reasons.some(r=>r.startsWith('news-'));
   const stage=original?newsOK?'observation-review':'news-review-blocked':'not-nominated';
   if(original)admitted++;
   for(const reason of reasons)increment(blocked,reason);
   total++;
   const list=original?priority:other;
   if(list.length<maxDetails)list.push({id,signalId,code,stage,reasons,
    quoteAt:live&&current&&!reasons.includes('quote-record-mismatch')&&
     !reasons.includes('duplicate-quote')?current.q.quoteAt??null:null,
    sourceAt:item.sourceAt??null,receivedAt:item.receivedAt??null,riskReviewedAt:item.riskReviewedAt??null});
  }
  pools.push({id,status,observed:items.length,admitted,blocked});
 }
 const signals=priority.concat(other).slice(0,maxDetails);
 return {day:view.day,checkedAt:now,maxQuoteAgeMs:QUOTE_NOTIFY_MAX_AGE_MS,quotes,pools,signals,
  omitted:total-signals.length,marketBlocked:!!market};
}
module.exports={qualification,inspectQuote};
