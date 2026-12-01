'use strict';
// Supplementary observations on the original aligned portfolio/exit inputs.
// No account writes, order authority, causal attribution or fitted probabilities.
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const clock=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const label=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=128&&!/[\x00-\x1f\x7f]/.test(x);
const badSource=x=>typeof x==='string'&&/(?:^|[-_:/\.\s])(?:mock|synthetic|fixture|test|demo|simulated)(?:$|[-_:/\.\s])/i.test(x);
const bad=x=>!x||['synthetic','simulated','mock','fixture','testSample','retracted','withdrawn','revoked','expired','sourceConflict','quoteSourceConflict','conflict'].some(k=>x[k]===true)||['conflict','retracted','withdrawn','revoked','expired','invalid'].some(s=>[x.status,x.evidenceStatus,x.quoteStatus].includes(s))||['test','demo','synthetic','simulated','fixture'].includes(x.sampleSet)||badSource(x.source);
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,writesAccount:false,causalPropagationEstablished:false,actualExecutionVerified:false});
const round=x=>finite(x)?+x.toFixed(8):null;
function usableHistoricalObservation(o,asOf){
 if(bad(o)||!clock(asOf)||!clock(o.availableAt)||o.availableAt>asOf)return false;
 const times=['knownAt','receivedAt','recordedAt'];
 for(const k of times)if(Object.hasOwn(o,k)&&(!clock(o[k])||o[k]>asOf))return false;
 if(o.knownAt!==undefined&&o.knownAt>o.availableAt||o.receivedAt!==undefined&&o.receivedAt>o.availableAt||o.recordedAt!==undefined&&o.recordedAt<o.availableAt)return false;
 if(o.knownAt!==undefined&&o.receivedAt!==undefined&&o.knownAt>o.receivedAt)return false;
 return true;
}
function portfolioMarketStress(assets,observations,asOf,returnBasis){
 const base={mode:'aligned-common-downside-stress-v1',status:'unknown',reason:null,sampleCount:0,pairCount:0,exposure:null,scenarios:[],jointDownside:[],historicalWorst:null,...flags};
 if(!clock(asOf)||!['total-return','adjusted-price'].includes(returnBasis)||!Array.isArray(assets)||assets.length<1||assets.length>100||!Array.isArray(observations)||observations.length<60||observations.length>3000)return {...base,reason:'insufficient-aligned-original-evidence'};
 const ids=assets.map(a=>a?.symbol),weights=assets.map(a=>a?.weight),total=weights.reduce((s,w)=>s+w,0);
 if(!ids.every(code)||new Set(ids).size!==ids.length||!weights.every(w=>finite(w)&&w>0&&w<=1)||!finite(total)||total>1+1e-9)return {...base,reason:'invalid-portfolio-weights'};
 let previous='';
 const vectors=[];
 for(const o of observations){
  const close=typeof o?.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(o.date)?Date.parse(o.date+'T15:00:00+08:00'):NaN;
  if(!usableHistoricalObservation(o,asOf)||!finite(close)||new Date(close+28800000).toISOString().slice(0,10)!==o.date||o.date<=previous||o.availableAt<close||!label(o.source)||!label(o.dataVersion)||o.evidenceKind!=='historical'||o.returnBasis!==returnBasis||!o.returns||!ids.every(id=>Object.hasOwn(o.returns,id)&&finite(o.returns[id])&&o.returns[id]>=-1&&o.returns[id]<=100))return {...base,reason:'invalid-aligned-return-evidence'};
  previous=o.date;vectors.push(ids.map(id=>o.returns[id]));
 }
 const n=vectors.length,groups=new Map();let unknownIndustryWeight=0;
 for(const [i,a] of assets.entries()){if(!label(a.industry)||['未知','未分类','unknown'].includes(a.industry)){unknownIndustryWeight+=weights[i];continue;}groups.set(a.industry,(groups.get(a.industry)||0)+weights[i]);}
 const exposures=[...groups].map(([industry,weight])=>({industry,weight:round(weight)})).sort((a,b)=>b.weight-a.weight||a.industry.localeCompare(b.industry));
 const scenarios=[.05,.1,.2].map(shock=>({kind:'uniform-market-price-shock',assumedReturn:-shock,portfolioLossFraction:round(total*shock),assumptionOnly:true}));
 for(const g of exposures)scenarios.push({kind:'declared-industry-shock',industry:g.industry,assumedReturn:-.1,portfolioLossFraction:round(g.weight*.1),assumptionOnly:true});
 if(unknownIndustryWeight>0)scenarios.push({kind:'unclassified-holdings-joint-shock',assumedReturn:-.1,portfolioLossFraction:round(unknownIndustryWeight*.1),assumptionOnly:true});
 // Co-decline frequency is descriptive on the same aligned observations.
 // No conditioning on the outcome to claim a causal transmission direction.
 const pairs=[];for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
  const both=vectors.filter(v=>v[i]<0&&v[j]<0).length;
  const before=vectors.slice(-60,-30).filter(v=>v[i]<0&&v[j]<0).length,after=vectors.slice(-30).filter(v=>v[i]<0&&v[j]<0).length;
  pairs.push({symbols:[ids[i],ids[j]],bothDownCount:both,observations:n,bothDownFraction:round(both/n),previous30Fraction:round(before/30),recent30Fraction:round(after/30),change:round((after-before)/30)});
 }
 pairs.sort((a,b)=>b.bothDownFraction-a.bothDownFraction||b.change-a.change||a.symbols[0].localeCompare(b.symbols[0])||a.symbols[1].localeCompare(b.symbols[1]));
 const returns=vectors.map((v,i)=>({date:observations[i].date,returnFraction:v.reduce((s,r,j)=>s+r*weights[j],0),decliningWeight:v.reduce((s,r,j)=>s+(r<0?weights[j]:0),0)}));
 const worst=returns.reduce((a,b)=>b.returnFraction<a.returnFraction?b:a);
 return {...base,status:'descriptive-unverified',sampleCount:n,pairCount:pairs.length,exposure:{investedWeight:round(total),cashWeight:round(Math.max(0,1-total)),singleNameHHI:round(weights.reduce((s,w)=>s+(w/total)**2,0)),industry:exposures,unknownIndustryWeight:round(unknownIndustryWeight)},scenarios,jointDownside:pairs.slice(0,100),omittedPairs:Math.max(0,pairs.length-100),historicalWorst:{date:worst.date,portfolioReturnFraction:round(worst.returnFraction),decliningWeight:round(worst.decliningWeight)},limitations:['当前固定持仓权重重放历史共同下跌，非历史实际账户收益','行业分类仅为输入声明，未知类别不推定分散','固定压力幅度不是预测、真实跳空幅度或可成交保证']};
}
function exitGapStress(position,price){
 const base={mode:'static-mark-exit-gap-stress-v1',status:'unknown',scenarios:[],guaranteedFill:false,...flags};
 if(!position||!code(position.symbol)||!Number.isSafeInteger(position.quantity)||position.quantity<0||!Number.isSafeInteger(position.sellable)||position.sellable<0||position.sellable>position.quantity||!finite(price)||price<=0||!finite(position.quantity*price))return base;
 return {...base,status:'assumption-only',symbol:position.symbol,mark:price,quantity:position.quantity,sellable:position.sellable,restrictedQuantity:position.quantity-position.sellable,scenarios:[.05,.1,.2].map(loss=>({assumedGapPct:-loss*100,scenarioMark:round(price*(1-loss)),wholePositionMarkLoss:round(position.quantity*price*loss),restrictedMarkLoss:round((position.quantity-position.sellable)*price*loss),actualFillPrice:null,actualFillQuantity:null,executionCost:null})),note:'固定跳空压力不等同于涨跌停规则、订单、止损成交或可卖性认证；不修改原风控。'};
}
// First announcement response must not be interpreted against a restated actual.
function disclosureReactionMechanism({firstDisclosure,basis,priceReaction,matchedPreEvent,matchedIndustry}={}){
 const base={mode:'first-disclosure-response-review-v1',status:'unknown',surpriseDirection:null,responseDirection:null,observation:null,alternatives:[],counterevidence:[],required:['same-definition first disclosure and authorized pre-event expectation','original event-linked price response','independent matched controls'],causalInferenceVerified:false,pricedInConfirmed:false,probability:null,...flags};
 const d=firstDisclosure?.first,cmp=basis?.comparison;
 if(firstDisclosure?.status!=='declared-first-disclosure'||!d||!finite(d.value)||!['declared-issuer-guidance','declared-consensus-entitlement'].includes(basis?.status)||!cmp||!finite(cmp.actual)||cmp.actual!==d.value||![-1,0,1].includes(cmp.direction)||!priceReaction||!finite(priceReaction.returnPct)||!clock(priceReaction.startAt)||!clock(priceReaction.endAt)||priceReaction.startAt<d.announcementAt||priceReaction.endAt<=priceReaction.startAt)return base;
 const surprise=cmp.direction,response=Math.sign(priceReaction.returnPct),opposite=surprise!==0&&response!==0&&surprise!==response;
 const alternatives=opposite?['pre-event pricing or expectation composition','market or industry-wide movement','other simultaneous issuer or liquidity information']:[];
 const counterevidence=[];
 if(matchedPreEvent?.status==='descriptive-unverified'&&finite(matchedPreEvent.placeboGrossExcessPct))counterevidence.push({kind:'pre-event-stock-minus-market',returnPct:matchedPreEvent.placeboGrossExcessPct});
 if(matchedIndustry?.status==='descriptive-unverified'&&finite(matchedIndustry.post?.peerExcessPct))counterevidence.push({kind:'post-event-stock-minus-frozen-peers',returnPct:matchedIndustry.post.peerExcessPct,observation:matchedIndustry.weaknessObservation??null});
 return {...base,status:'descriptive-unverified',surpriseDirection:surprise,responseDirection:response,observation:opposite?'opposite-first-disclosure-response':'no-opposite-sign-observation',alternatives,counterevidence,firstDisclosureValue:d.value,priceReactionReturnPct:priceReaction.returnPct};
}
module.exports={usableHistoricalObservation,portfolioMarketStress,exitGapStress,disclosureReactionMechanism};
