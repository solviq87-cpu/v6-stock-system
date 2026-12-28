'use strict';
// Read-only views of the original candidate intersection and frozen plan
// observations. No new orders, notification, execution or approval rights.
const {QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const time=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const day=t=>new Date(t+28800000).toISOString().slice(0,10);
const round=x=>finite(x)?+x.toFixed(6):null;
const genuine=x=>!!x&&!['synthetic','simulated','fixture','mock','testSample','modelGenerated','retracted','withdrawn','revoked','expired','sourceConflict','quoteSourceConflict','conflict'].some(k=>x[k]===true)&&!['conflict','retracted','withdrawn','revoked','expired','synthetic','invalid'].some(k=>[x.status,x.evidenceStatus,x.quoteStatus].includes(k))&&!['test','demo','synthetic','fixture'].includes(x.sampleSet);
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x;
const explicitTime=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(x)&&validDay(x.slice(0,10))&&time(Date.parse(x))?Date.parse(x):null;

const artificialSource=/(?:^|[-_:/\s])(?:fixture|mock|synthetic|simulated|test|demo)(?:$|[-_:/\s])/i;
function currentEvidence(value,asOf){
 return genuine(value)&&['expiresAt','validUntil'].every(key=>value[key]==null||time(value[key])&&asOf<value[key])&&
   (value.receivedAt==null||time(value.receivedAt)&&value.receivedAt<=asOf);
}
function candidateOpportunityReview(candidate,risk,intersection,asOf){
 const id=String(candidate?.code??candidate?.symbol??''),score=finite(candidate?.finalScore)?candidate.finalScore:null;
 const base={mode:'original-candidate-evidence-review-v1',symbol:code(id)?id:null,originalScore:score,riskStatus:'unknown',quoteStatus:'unknown',quote:null,priceOpportunity:null,netValue:null,executionStatus:'not-certified',canTrade:false,canNotify:false};
 if(!code(id)||!time(asOf)||candidate.code!=null&&candidate.symbol!=null&&String(candidate.code)!==String(candidate.symbol))return base;
 const blocked=candidate.isST===true||candidate.suspended===true||candidate.tradable===false||finite(candidate.riskScore)&&candidate.riskScore>=85||risk?.code===id&&risk.riskStatus==='blocked';
 const riskStatus=blocked?'blocked':currentEvidence(candidate,asOf)&&currentEvidence(risk,asOf)&&risk?.code===id&&risk.riskStatus==='research-only'&&risk.evidenceReady===true?'research-evidence-only':'unknown';
 const rejected=intersection?.usable===false&&intersection.items?.length===0;
 const rows=rejected?intersection.expiredObservations:intersection?.items;
 const q=Array.isArray(rows)?rows.filter(r=>r?.code===id):[];
 let quote=null,quoteStatus='unknown';
 if(q.length===1){
  const r=q[0],source=r.source;
  const identity=(r.symbol==null||String(r.symbol)===id)&&typeof source==='string'&&source.trim()&&
    source===intersection.source&&!artificialSource.test(source);
  const matchingDay=r.requestDate===intersection.date&&r.requestDate===r.quoteDate&&
    time(r.quoteAt)&&r.quoteDate===day(r.quoteAt)&&r.quoteDate===day(asOf);
  // A previously computed age belongs to that projection's decision time.
  // Its quote cannot be replayed before that observation was available.
  const age=asOf-r.quoteAt;
  const causal=age>=0&&(r.receivedAt==null||r.receivedAt>=r.quoteAt)&&
    (r.quoteAgeMs===undefined||Number.isSafeInteger(r.quoteAgeMs)&&r.quoteAgeMs>=0&&r.quoteAgeMs<=age);
  if(identity&&matchingDay&&causal&&currentEvidence(candidate,asOf)&&currentEvidence(intersection,asOf)&&
     currentEvidence(r,asOf)&&(intersection.usable===true||rejected&&age>QUOTE_NOTIFY_MAX_AGE_MS&&r.quoteAgeMs>QUOTE_NOTIFY_MAX_AGE_MS)&&r.canTrade===false&&
     finite(r.observedLatestPrice)&&r.observedLatestPrice>0&&(r.quoteTimeStatus==='recent-source-unverified'||rejected&&r.quoteTimeStatus==='stale-source-time')){
   quote={price:r.observedLatestPrice,quoteAt:r.quoteAt,source,ageMs:age};
   quoteStatus=age<=QUOTE_NOTIFY_MAX_AGE_MS?'recent-source-unverified':'stale-for-15s-gate';
  }
 }
 return {...base,riskStatus,quoteStatus,quote,executionStatus:blocked?'blocked-by-original-risk':'not-certified'};
}
// Count unique symbols using the existing independent risk receipt. Never
// call a research candidate a tradable opportunity or inflate density via
// repeated strategy origins. The caller's pool is not the market universe.
function summarizeCandidateOpportunities(candidates,riskEvidence,intersection,asOf){
 const base={mode:'original-candidate-opportunity-density-v1',status:'unknown',asOf:time(asOf)?asOf:null,scope:'supplied-candidate-pool-only',provided:null,invalid:null,uniqueSymbols:null,duplicateOrigins:null,blocked:null,unknownRisk:null,researchEvidenceOnly:null,recentResearchEvidence:null,staleOrUnknownQuote:null,descriptiveDensity:null,action:'unknown',tradableOpportunityCount:null,expectedReturn:null,reason:null,canTrade:false,canNotify:false,canApprove:false,productionWeightsChanged:false,rankingModified:false};
 const fail=reason=>({...base,reason});
 if(!time(asOf)||!Array.isArray(candidates)||candidates.length>50)return fail('invalid-candidate-scope-or-clock');
 base.provided=candidates.length;
 const groups=new Map();let invalid=0;
 for(const [i,c] of candidates.entries()){
  const id=String(c?.code??c?.symbol??'');
  if(!c||typeof c!=='object'||Array.isArray(c)||!code(id)){invalid++;continue;}
  if(!groups.has(id))groups.set(id,[]);groups.get(id).push({c,pos:i+1});
 }
 Object.assign(base,{invalid,uniqueSymbols:groups.size,duplicateOrigins:candidates.length-invalid-groups.size});
 const coverage=riskEvidence?.candidateCoverage,items=riskEvidence?.items;
 if(!genuine(riskEvidence)||riskEvidence.canTrade!==false||riskEvidence.canNotify!==false||riskEvidence.rankingModified!==false||riskEvidence.canQualify!==false||!Array.isArray(items)||items.length!==groups.size||coverage?.suppliedCount!==base.provided||coverage.validCount!==base.provided-invalid||coverage.invalidCount!==invalid||coverage.uniqueCodeCount!==groups.size||coverage.displayedCodeCount!==items.length||coverage.omittedCodeCount!==0||coverage.omittedOriginCount!==0||coverage.duplicateOriginCount!==base.duplicateOrigins)return fail('original-risk-scope-incomplete-or-mismatched');
 let blocked=0,unknownRisk=0,researchEvidenceOnly=0,recentResearchEvidence=0,staleOrUnknownQuote=0;
 const seen=new Set();
 for(const r of items){
  if(!genuine(r)||!code(r.code)||!groups.has(r.code)||seen.has(r.code)||r.canTrade!==false||!['blocked','unknown','research-only'].includes(r.riskStatus)||r.evidenceReady!==(r.riskStatus==='research-only'))return fail('original-risk-item-invalid');
  seen.add(r.code);const origins=groups.get(r.code);
  if(r.originCount!==origins.length||!Array.isArray(r.origins)||r.origins.length!==origins.length||r.origins.some((o,i)=>o?.inputPosition!==origins[i].pos))return fail('original-risk-origin-mismatch');
  // A contradictory security identity cannot be counted as a qualified opportunity.
  const reviews=origins.map(o=>candidateOpportunityReview(o.c,r,intersection,asOf));
  if(r.riskStatus==='blocked'||reviews.some(o=>o.riskStatus==='blocked')){blocked++;continue;}
  if(r.riskStatus!=='research-only'||reviews.some(o=>o.riskStatus!=='research-evidence-only')){unknownRisk++;continue;}
  researchEvidenceOnly++;
  if(reviews.every(o=>o.quoteStatus==='recent-source-unverified'))recentResearchEvidence++;
  else staleOrUnknownQuote++;
 }
 const counts=riskEvidence.counts;
 if(counts?.total!==items.length||counts.blocked!==items.filter(r=>r.riskStatus==='blocked').length||counts.unknown!==items.filter(r=>r.riskStatus==='unknown').length||counts.evidenceReady!==items.filter(r=>r.evidenceReady).length)return fail('original-risk-count-mismatch');
 return {...base,status:invalid?'partial-scope':'descriptive-unverified',blocked,unknownRisk,researchEvidenceOnly,recentResearchEvidence,staleOrUnknownQuote,descriptiveDensity:groups.size&&!invalid?recentResearchEvidence/groups.size:null,action:recentResearchEvidence?'observe':invalid||unknownRisk||staleOrUnknownQuote?'unknown':'wait',reason:'仅统计原候选池内证据可用性；未知不是通过，保留等待，不认证可成交机会或未来收益'};
}
// Only consume the original matched-cost, mature review rows. A retrospective
// choice cannot become a claimed opportunity known at the decision time.
function compareOpportunityCost(frozen,rows,complete){
 const base={mode:'frozen-alternative-opportunity-cost-v1',status:'not-comparable',horizonDays:frozen?.horizonDays??null,period:null,rows:[],canTrade:false,actualExecutionClaim:false,independentValueCertified:false};
 if(complete!==true||!genuine(frozen)||frozen?.classification!=='prospective'||!time(frozen.recordedAt)||!Number.isSafeInteger(frozen.horizonDays)||frozen.horizonDays<1||frozen.horizonDays>60||!Array.isArray(rows)||rows.length<2||rows.length>5||new Set(rows.map(r=>r?.id)).size!==rows.length||!Array.from(rows).every(r=>genuine(r)&&typeof r.id==='string'&&r.id.trim().length>0&&r.status==='hypothetical-evaluated'&&[r.netPnl,r.grossPnl,r.totalCosts].every(finite)&&r.totalCosts>=0&&Math.abs(r.grossPnl-r.totalCosts-r.netPnl)<=.011&&time(r.periodStartAt)&&time(r.periodEndAt)&&r.periodStartAt<r.periodEndAt&&r.periodStartAt>=frozen.recordedAt&&r.periodStartAt===rows[0].periodStartAt&&r.periodEndAt===rows[0].periodEndAt))return base;
 const hold=rows.filter(r=>r.action==='hold'),cash=rows.filter(r=>r.action==='cash');
 if(rows.some(r=>hold.length===1&&!finite(r.netPnl-hold[0].netPnl)||cash.length===1&&!finite(r.netPnl-cash[0].netPnl)))return base;
 return {...base,status:hold.length===1&&cash.length===1?'descriptive-both-baselines':'descriptive-partial-baselines',period:{from:rows[0].periodStartAt,to:rows[0].periodEndAt},rows:rows.map(r=>({id:r.id,action:r.action,netPnl:r.netPnl,totalCosts:r.totalCosts,differenceFromHold:hold.length===1?round(r.netPnl-hold[0].netPnl):null,differenceFromCash:cash.length===1?round(r.netPnl-cash[0].netPnl):null}))};
}
// Explicit original observations only. This is a path of sampled prices
// relative to a frozen range, not a registered breakout strategy or fill.
function observedPlanPath(plan,samples,{day:date,cutoff}={}){
 const base={mode:'frozen-range-sampled-path-v1',status:'unknown',planId:plan?.id??null,firstAbove:null,firstReturn:null,firstStop:null,firstTarget:null,invalidated:null,scenarios:[],pathComplete:false,preregisteredBreakout:false,canTrade:false,canNotify:false};
 const frozen=explicitTime(plan?.frozenAt);
 if(!genuine(plan)||typeof plan.id!=='string'||!plan.id.trim()||!time(cutoff)||!time(frozen)||frozen>cutoff||!code(plan?.code)||!validDay(date)||!Array.isArray(samples)||samples.length>100000||![plan.entryMin,plan.entryMax,plan.stop,plan.target].every(x=>finite(x)&&x>0)||!(plan.stop<plan.entryMin&&plan.entryMin<=plan.entryMax&&plan.entryMax<plan.target))return base;
 const rows=[],seen=new Map();
 for(const r of samples){if(!genuine(r)||r.code!=null&&r.code!==plan.code||r.symbol!=null&&r.symbol!==plan.code||r.planId!==plan.id||r.day!==date||!hash(r.fingerprint)||!time(r.quoteAt)||!time(r.receivedAt)||!time(r.observedAt)||r.quoteAt<frozen||r.quoteAt>r.receivedAt||r.receivedAt>r.observedAt||r.observedAt>cutoff||r.observedAt-r.quoteAt>15000||day(r.quoteAt)!==date||typeof r.source!=='string'||!r.source.trim()||/(?:^|[-_:/\s])(?:fixture|mock|synthetic|simulated|test|demo)(?:$|[-_:/\s])/i.test(r.source)||!finite(r.price)||r.price<=0)return base;
  const k=r.source+'|'+r.quoteAt;if(seen.has(k)){const prior=seen.get(k);if(prior.price!==r.price||prior.fingerprint!==r.fingerprint||prior.receivedAt!==r.receivedAt||prior.observedAt!==r.observedAt)return {...base,status:'conflicting-samples'};continue;}seen.set(k,r);rows.push(r);}
 if(!rows.length)return base;
 if(new Set(rows.map(r=>r.source)).size!==1)return {...base,status:'incompatible-sources'};
 rows.sort((a,b)=>a.quoteAt-b.quoteAt||a.observedAt-b.observedAt);
 if(rows.some((r,i)=>i&&r.observedAt<rows[i-1].observedAt))return {...base,status:'out-of-order-receipts'};
 const ref=r=>r?{evidenceId:r.fingerprint,price:r.price,quoteAt:r.quoteAt,observedAt:r.observedAt,source:r.source}:null;
 const above=rows.find(r=>r.price>plan.entryMax),back=above&&rows.find(r=>r.quoteAt>above.quoteAt&&r.price>=plan.entryMin&&r.price<=plan.entryMax),stop=rows.find(r=>r.price<=plan.stop),target=rows.find(r=>r.price>=plan.target);
 const priorToStop=r=>r&&(!stop||r.quoteAt<stop.quoteAt)?ref(r):null;
 return {...base,status:'sampled-observation-only',firstAbove:ref(above),firstReturn:ref(back),firstStop:ref(stop),firstTarget:ref(target),invalidated:stop?true:null,
  scenarios:[{id:'continuation',condition:'observed-price-above-frozen-entry-range',invalidatedBy:'observed-price-at-or-below-frozen-stop',observed:priorToStop(above),invalidatingEvidence:ref(stop)},{id:'return-to-range',condition:'later-sample-inside-frozen-entry-range',invalidatedBy:'observed-price-at-or-below-frozen-stop',observed:priorToStop(back),invalidatingEvidence:ref(stop)}],scope:'recorded-quote-samples-only; intervening path and OHLC order unknown',observedThrough:rows.at(-1).observedAt};
}
module.exports={candidateOpportunityReview,summarizeCandidateOpportunities,compareOpportunityCost,observedPlanPath};
