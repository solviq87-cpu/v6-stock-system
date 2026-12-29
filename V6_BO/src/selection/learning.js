'use strict';
// Reconcile only original registrations. No pool card, import or request can
// register a signal here. The only output is a retrospective, private report.
const path=require('node:path');
const A=require('../../analysis');
const audit=require('../core/learning-sample-audit');
const integrity=require('../core/learning-outcome-integrity');
const {iso,tradeDay,nextDay}=require('../core/settled-calendar');
const {aShareCalendarDate,knownOnMarketDay}=require('../core/a-share-calendar');
const {targetFor,label}=require('../core/probability-contract');
const {readEvidence}=require('../core/production-signal-journal');
const {reviewProductionSignalEvidence}=require('../core/signal-evidence-chain');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {dailySecurityIdentity,dailyProviderRowsValid,dailyKlineResearchEvidenceValid,chartPercent}=require('../core/kline-source-continuity');
const {historicalInput}=require('../server/personal-risk');
const {readSamples,stageHistory}=require('./learning-history');

function veto(r){
 return r&&(historicalInput(r)||marketEvidenceAdverse(r)||r.hist||r.researchOnly||r.research||
  r.learningEligible===false||r.canLearn===false||r.learningQuoteVeto||r.riskBlocked||r.voidReason||
  ['observation','dated-stock-observation','posthoc','invalid','unknown','unverified'].includes(r.category)||
  r.backtest||r.backfill||r.replay||r.void||r.risk?.pass===false||r.providerAuthenticated===false||
  r.sourceVerified===false||r.decisionUsable===false||r.verifiedLive===false||
  /archive|histor|backtest|backfill|wb122|import|research|replay|模拟|回测|研究|历史|补录/i
    .test([r.kind,r.mode,r.source,r.src,r.quoteSource,r.category].join(' ')));
}
function original(root,s,target,now){
 const date=iso(s.date);
 if(!tradeDay(date)||typeof s.code!=='string'||!/^\d{6}$/.test(s.code)||!s.name||
    !Number.isSafeInteger(s.ts)||s.ts<=0||s.ts>now||aShareCalendarDate(s.ts)!==date||
    s.evidenceArchiveStatus!=='archived'||typeof s.signalId!=='string'||!s.signalId||
    s.signalId!==s.evidenceFingerprint||!Number.isFinite(s.price)||s.price<=0||
    [s.eventTarget,s._fz?.target].some(t=>t!=null&&targetFor(s.type,t)!==target))return null;
 // Original f70ee237 isRetiredProbScale. The pre-h2 auction scale was retired.
 if(s.type==='auczt'&&!s.cal&&s.prob>20)return null;
 if(['yier','lianban'].includes(s.type)&&s.ts<Date.parse(date+'T15:30:00+08:00'))return null;
 if(target==='ztToday'&&s.ts>=Date.parse(date+'T15:00:00+08:00'))return null;
 const {records}=readEvidence(path.join(root,'data','signal-evidence'),{date,code:s.code,id:s.signalId});
 const {recordedAt,evidence:e}=records[0],review=reviewProductionSignalEvidence(e);
 if(review.status!=='recorded'||review.predictionVetoes||e.supersedes||e.triggerAt!==s.ts||
    e.type!==s.type||e.strategyVersion!==s.strategyVersion||e.quote.price!==s.price||
    e.model.kind!=='model-estimate'||!Number.isFinite(s.prob)||s.prob<0||s.prob>100||
    e.model.value!==s.prob||!e.model.target||targetFor(s.type,e.model.target)!==target||
    e.inputs.metrics?.originalRecord?.name!=null&&e.inputs.metrics.originalRecord.name!==s.name||
    e.governanceEvidence?.decision?.allow===false||veto(e.quote)||veto(e.inputs.metrics?.originalRecord)||
    e.inputs.bars.some(veto)||!Number.isSafeInteger(recordedAt)||recordedAt<s.ts||
    e.capturedAt>recordedAt||recordedAt>now||aShareCalendarDate(recordedAt)!==date||
    target==='ztToday'&&recordedAt>=Date.parse(date+'T15:00:00+08:00'))return null;
 return e;
}
function provider(k,s,now){
 const last=k?.rows?.at(-1)?.date;
 return k&&k.name===s.name&&
   knownOnMarketDay(k.sourceAt,last,k.receivedAt)&&k.sourceAt>=Date.parse(last+'T15:00:00+08:00')&&
   (k.sourceTimestamp==null||k.sourceTimestamp===k.sourceAt)&&
   dailyKlineResearchEvidenceValid(k,{observedAt:k.receivedAt,now})&&k.adjust==='unadjusted'&&k.priceBasis==='unadjusted'&&
   typeof k.src==='string'&&!!k.src.trim()&&(k.source==null||k.source===k.src)&&
   (k.kind==null||k.kind==='provider')&&dailySecurityIdentity(k,s.code)==='matched'&&
   !veto(k)&&!k.rows.some(veto)&&dailyProviderRowsValid(k.rows,now)&&
   integrity.trainingSource(k,s.code,now)&&k.receivedAt<=now&&k.receivedAt>s.ts;
}
// f70ee237 resolveWithKline / resolveNextDay. Preserve each original event's
// label and rounding, including 3% peak versus an entirely different seal.
function outcome(s,k,same,now){
 const bar=same&&integrity.usableSameDayBar(s,k,now);
 const pair=!same&&integrity.usableBars(s,k,now);
 if(!bar&&!pair)return null;
 const b=bar||pair.next,base=same?s.price:pair.base.close;
 const pct=price=>(price-base)/base*100;
 const maxGain=+pct(b.high).toFixed(2);
 const common={date:b.date,nextPct:b.pct,maxGain,limitUp:A.isLimitUp(s.code,s.name,b.pct)};
 if(same)return {...common,mode:'当日',hit:pct(b.high)>=3,integrity:{receivedAt:k.receivedAt}};
 const closeGain=+pct(b.close).toFixed(2);
 const fallback=+Math.max(0,maxGain-closeGain).toFixed(2);
 const quality=maxGain>=5&&closeGain>=3&&fallback<=3?'strong':
   maxGain>=3&&closeGain>=1&&fallback<=5?'ok':maxGain>=3?'fake':'miss';
 return {...common,mode:'次日',hit:maxGain>=3,closeGain,fallback,quality,
   open:b.open,openGap:+pct(b.open).toFixed(2),oneLine:A.isOneLineBoard(s.code,s.name,base,b),
   integrity:{version:'calendar-final-ohlcv-v1',targetDate:pair.target,receivedAt:k.receivedAt}};
}
function classify(root,s,klines,now,verified){
 const category=integrity.statusCategory(s,now);
 if(!['pending','matured'].includes(category))return {reason:category};
 const target=targetFor(s.type);
 if(!target||s.canNotify===false||s.canRecommend===false||s.probKind==='score'||
    [s,s.nd,s.resolved].some(veto))return {reason:'ineligible'};
 const e=original(root,s,target,now);
 if(!e)return {reason:'unverified'};
 verified?.(s,e);
 const same=target==='ztToday',field=same?'resolved':'nd',prior=s[field];
 const day=same?iso(s.date):nextDay(s.date);
 if(!day||Date.parse(day+'T15:10:00+08:00')>now)return {pending:true};
 const k=klines.get(s.code);
 if(!k)return {pending:true};
 if(!provider(k,s,now))return {reason:'provider'};
 const result=outcome(s,k,same,now);
 if(!result)return {pending:true};
 const i=k.rows.findIndex(r=>r.date===day);
 if(i>0&&nextDay(k.rows[i-1].date)===day){
  const prev=k.rows[i-1].close;
  if(chartPercent(k.rows[i].close,prev,prev)!==result.nextPct)return {reason:'conflict'};
 }
 // A retained dispute is not a missing label. Never overwrite or silently
 // repair an inconsistent, withdrawn or not-yet-visible archived outcome.
 if(prior&&(integrity.outcomeWindow(s,same,now)!=='matured'||
   ['maxGain','closeGain','openGap','nextPct','hit','limitUp'].some(key=>
     Object.hasOwn(prior,key)&&prior[key]!==result[key])))return {reason:'conflict'};
 const reviewed={...s,[field]:result};
 if(integrity.outcomeWindow(reviewed,same,now)!=='matured'||
    same&&result.limitUp&&result.maxGain<=.5||
    !same&&integrity.statusCategory(reviewed,now)!=='matured')return {reason:'invalid'};
 const factors=new Map();
 for(const c of e.conditions){
  const key=JSON.stringify([c.id,c.operator,c.threshold,c.source]);
  factors.set(key,{id:c.id,name:c.label||c.id,operator:c.operator,threshold:c.threshold,source:c.source});
 }
 const {signalId,code,name,price,type,strategyVersion,ts}=s;
 return {row:{signalId,code,name,price,type,strategyVersion,ts,event:label(target),source:k.src,
   sourceAt:k.sourceAt,result,hit:target==='up3Next'?result.hit:result.limitUp,factors:[...factors.values()]}};
}
function learningBatch(root,state,now,verified,onReview){
 const samples=readSamples(path.join(root,'stats.json'));
 if(!samples||!samples.data.signals.length)return null;
 if(state.day!==aShareCalendarDate(now))throw Error('学习日期不一致');
 // Restore on this private read only. The archive and all old labels remain unchanged.
 const learn={signals:samples.data.signals};
 const total=learn.signals.length;
 audit.restore(learn);
 const rows=[],reasons={duplicate:total-learn.signals.length};
 let pending=0;
 for(const signal of learn.signals){
  let entry;
  try{entry=classify(root,signal,state.klines,now,verified);}
  catch{entry={reason:'unverified'};}
  if(entry.pending)pending++;
  else if(entry.reason)reasons[entry.reason]=(reasons[entry.reason]||0)+1;
  else rows.push(entry.row);
 }
 const report={day:state.day,asOf:now,sourceHash:samples.sourceHash,
   rows,reasons,pending,excluded:total-rows.length-pending};
 if(onReview)return onReview(report);
 return stageHistory(root,report);
}
module.exports={learningBatch};
