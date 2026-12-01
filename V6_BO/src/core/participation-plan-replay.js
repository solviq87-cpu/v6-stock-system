'use strict';

// A matched, descriptive research comparison. Touches record conditions; only
// an explicit next-open model can produce hypothetical fills. It never calls
// paperBuy, changes a portfolio or certifies an actual strategy improvement.
const {digest,canonical}=require('./research-workspace-store');
const {evaluateParticipationPlan,verifyPlanIntegrity,inspectParticipationConfirmation}=require('./participation-plan');
const {aShareCalendarDate}=require('./a-share-calendar');
const {tradingFees}=require('./trading-fees');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const positive=x=>finite(x)&&x>0;
const instant=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const round=x=>finite(x)?+x.toFixed(6):null;

function fixedPercentageReference(plan,policy){
  if(!verifyPlanIntegrity(plan)||!plan.entry||!plan.calculationEvidence||!policy||typeof policy.version!=='string'||!policy.version||
    !instant(policy.frozenAt)||policy.frozenAt>plan.dataAt||!['entryLowPct','entryHighPct','stopPct','target1Pct','target2Pct'].every(k=>finite(policy[k]))||
    !(policy.stopPct>0&&policy.stopPct<30&&policy.entryLowPct<policy.entryHighPct&&policy.entryLowPct>-policy.stopPct&&
      policy.entryHighPct<policy.target1Pct&&policy.target1Pct<policy.target2Pct&&policy.target2Pct<100))throw Error('固定比例对照必须事前冻结完整参数');
  const anchor=plan.calculationEvidence.lastClose;
  if(!positive(anchor))throw Error('原计划缺少同一信号时点的历史参考价');
  const at=p=>round(anchor*(1+p/100));
  const reference={schema:'fayo-fixed-plan-research-reference/v1',method:'fixed-percentage-reference',sourcePlanId:plan.planId,
    sourceTermsHash:plan.termsHash,createdAt:plan.createdAt,dataAt:plan.dataAt,expiresAt:plan.expiresAt,code:plan.code,
    signalId:plan.signalId,signalVersion:plan.signalVersion,horizon:plan.horizon,policy:canonical(policy),
    entry:{mode:plan.entry.mode,low:at(policy.entryLowPct),high:at(policy.entryHighPct),noChase:at(policy.entryHighPct)},
    risk:{initialStop:at(-policy.stopPct)},targets:[{stage:1,low:at(policy.target1Pct),high:at(policy.target1Pct)},
      {stage:2,low:at(policy.target2Pct),high:at(policy.target2Pct)}],costAssumptions:plan.costAssumptions,
    confirmationContract:plan.signal.confirmation,sourceSignalStage:plan.signal.stage,canTrade:false,canNotify:false};
  return {...reference,fingerprint:digest(reference)};
}
function fixedReady(reference,observation,now){
  const {quote,confirmation}=observation||{},c=confirmation||{},q=quote||{};
  // Reuse the original full plan gate for provenance and condition semantics;
  // the comparison substitutes only the predeclared price interval below.
  if(!observation?.sourcePlan||!verifyPlanIntegrity(observation.sourcePlan)||
    observation.sourcePlan.termsHash!==reference.sourceTermsHash)return false;
  const original=observation.sourcePlan;
  const evaluated=evaluateParticipationPlan(original,{quote:q,confirmations:c,now});
  const quality=evaluated.quoteQuality;
  if(evaluated.state==='invalid'||evaluated.monitoringDegraded||(q.code??q.symbol)!==reference.code||!quality.canNotify||quality.missingReason!==null||q.price<reference.entry.low||q.price>reference.entry.high||
    positive(q.open)&&q.open>reference.entry.noChase||reference.sourceSignalStage!=='candidate')return false;
  return inspectParticipationConfirmation(original,c,q,now).satisfied;
}
function replayParticipationPlan({plan,bars=[],confirmations=[],assumptions,asOf=Date.now()}={}){
  const fixed=plan?.schema==='fayo-fixed-plan-research-reference/v1';
  const {fingerprint,...fixedBody}=fixed?plan:{};
  if(!instant(asOf)||!(fixed?digest(fixedBody)===fingerprint:verifyPlanIntegrity(plan))||!plan.entry||!plan.risk||!plan.targets?.length)throw Error('回放需要完整冻结计划');
  if(!assumptions||assumptions.executionModel!=='next-open-after-confirmation'||
    !['stop-first','ambiguous'].includes(assumptions.sameBarPolicy)||![0,1].includes(assumptions.settlementDays)||
    !positive(assumptions.quantity)||!Number.isSafeInteger(assumptions.quantity)||!positive(assumptions.maxParticipationRate)||
    assumptions.maxParticipationRate>0.1||typeof assumptions.calendar?.isOpen!=='function')throw Error('回放缺少明确的成交、T+1、流动性或同K线规则');
  if(!Array.isArray(bars)||bars.length>100000||!Array.isArray(confirmations)||confirmations.length>100000)throw Error('回放样本超限或无效');
  const costs=plan.costAssumptions;
  if(!costs||!finite(costs.slippageBps)||costs.slippageBps<0)throw Error('回放缺少冻结成本');
  const events=[],qty=assumptions.quantity,slip=costs.slippageBps/10000;
  let entry=null,exit=null,pendingExit=null,previousClose=0,ambiguous=false,sessions=0,lastDay=null,unfilledReason=null,
    lastAttemptedConfirmation=0,entryCancelled=false;
  const fee=(side,price,at)=>tradingFees({side,quantity:qty,price,tradeDate:aShareCalendarDate(at),policy:costs.feePolicy}).total;
  const badBar=b=>['retracted','withdrawn','revoked','invalidated','superseded','conflict','sourceConflict','simulated','synthetic','mock'].some(k=>b?.[k]===true)||['code','symbol'].some(k=>b?.[k]!=null&&b[k]!==plan.code)||b?.priceBasis!=null&&!['raw','unadjusted','none'].includes(b.priceBasis);
  const rowValid=b=>b&&!badBar(b)&&instant(b.openAt)&&instant(b.closeAt)&&instant(b.availableAt)&&b.openAt<b.closeAt&&b.closeAt<=b.availableAt&&
    b.availableAt<=asOf&&[b.open,b.high,b.low,b.close].every(positive)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&
    b.high>=b.low&&b.complete===true&&b.openAt>=plan.createdAt&&b.openAt>=previousClose;
  const liquid=b=>b.suspended!==true&&b.tradable!==false&&b.volumeUnit==='shares'&&positive(b.volume)&&
    qty<=b.volume*assumptions.maxParticipationRate;
  // Check the whole supplied range even if the modeled position closes early.
  // Otherwise a bad trailing row could be included in a supposedly bound cohort.
  for(const b of bars){
    if(!rowValid(b))throw Error('回放K线无效、乱序、未结束、标的冲突或尚未可知');
    previousClose=b.closeAt;
  }
  for(const b of bars){
    const day=aShareCalendarDate(b.openAt),isOpen=assumptions.calendar.isOpen(day);
    if(isOpen!==true){events.push({kind:'calendar-block',at:b.openAt,day});continue;}
    if(entry&&day!==lastDay){sessions++;lastDay=day;}
    if(entry&&pendingExit){
      const sellable=assumptions.settlementDays===0||day!==aShareCalendarDate(entry.at);
      if(!sellable||!liquid(b)||b.limitDown===true){events.push({kind:'exit-not-executable',at:b.openAt,reason:!sellable?'T+1':b.limitDown?'limit-down':'liquidity-or-suspension'});}
      else{const price=round(b.open*(1-slip));exit={at:b.openAt,price,quantity:qty,fee:fee('sell',price,b.openAt),reason:pendingExit.reason,
        fillAssumption:'next-open-model-only',triggeredAt:pendingExit.at};events.push({kind:'hypothetical-exit',...exit});break;}
    }
    if(!entry&&!entryCancelled&&b.openAt<plan.expiresAt){
      const candidates=confirmations.filter(o=>instant(o?.observedAt)&&o.observedAt<b.openAt&&o.observedAt>=plan.createdAt&&
        o.observedAt<plan.expiresAt&&o.observedAt>=b.openAt-86400000&&o.observedAt>lastAttemptedConfirmation&&
        o.confirmation?.signalId===plan.signalId).sort((a,c)=>c.observedAt-a.observedAt);
      const latest=candidates[0];
      const sameClock=latest?candidates.filter(o=>o.observedAt===latest.observedAt):[];
      const conflict=sameClock.length>1&&new Set(sameClock.map(o=>digest({quote:o.quote,confirmation:o.confirmation}))).size>1;
      const confirmed=latest&&!conflict&&(fixed?fixedReady(plan,latest,latest.observedAt):
        evaluateParticipationPlan(plan,{quote:latest.quote,confirmations:latest.confirmation,now:latest.observedAt}).canParticipate)?latest:null;
      if(confirmed){
        lastAttemptedConfirmation=confirmed.observedAt;
        const price=round(b.open*(1+slip));
        if(!liquid(b)||b.isST===true||b.limitUp===true||price<plan.entry.low||price>plan.entry.high){
          unfilledReason='next-open-outside-range-or-not-executable';
          entryCancelled=price>plan.entry.high||price<=plan.risk.initialStop;
          events.push({kind:'entry-not-executable',at:b.openAt,reason:unfilledReason,cancelled:entryCancelled});
        }
        else{entry={at:b.openAt,price,quantity:qty,fee:fee('buy',price,b.openAt),confirmedAt:confirmed.observedAt,
          fillAssumption:'next-open-model-only'};lastDay=day;sessions=1;events.push({kind:'hypothetical-entry',...entry});}
      }
    }
    if(!entry)continue;
    const stop=b.low<=plan.risk.initialStop,target=b.high>=plan.targets[0].low;
    if(stop||target){
      events.push({kind:'condition-triggered',at:b.closeAt,stop,target,actualSale:false});
      if(stop&&target&&assumptions.sameBarPolicy==='ambiguous'){
        ambiguous=true;events.push({kind:'ambiguous-path',at:b.closeAt,reason:'同一K线同时触及风险与目标，无法推定先后或成交'});break;
      }
      // A new risk cannot be downgraded by an earlier target condition.
      if(!pendingExit||stop)pendingExit={at:b.closeAt,reason:stop?'risk-triggered':'stage-1-target',sameBarConservative:stop&&target};
    }
    if(!pendingExit&&sessions>=(plan.horizon?.tradingDays||1))pendingExit={at:b.closeAt,reason:'holding-horizon-expired'};
  }
  const pnl=entry&&exit&&!ambiguous?(exit.price-entry.price)*qty-entry.fee-exit.fee:null;
  return {schema:'fayo-participation-replay/v1',method:fixed?'fixed-percentage-reference':'structure-and-observed-range',
    planId:plan.planId??plan.sourcePlanId,planVersion:plan.planVersion??null,status:ambiguous?'ambiguous':exit?'hypothetical-closed':entry?'hypothetical-open':'not-filled',
    entry,exit,events,pendingExit,unfilledReason,netPnl:round(pnl),grossPnl:entry&&exit&&!ambiguous?round((exit.price-entry.price)*qty):null,
    totalCosts:entry&&exit&&!ambiguous?round(entry.fee+exit.fee):null,
    assumptions:{executionModel:assumptions.executionModel,sameBarPolicy:assumptions.sameBarPolicy,settlementDays:assumptions.settlementDays,
      quantity:qty,maxParticipationRate:assumptions.maxParticipationRate},
    evidenceCoverage:{providedBars:bars.length,explicitSameSecurityBars:bars.filter(b=>b.code===plan.code||b.symbol===plan.code).length,
      explicitRawPriceBasisBars:bars.filter(b=>['raw','unadjusted','none'].includes(b.priceBasis)).length,providerVerified:false,
      settlementBasis:assumptions.settlementDays===1?'A-share-T+1-hypothetical':'non-T+1-counterfactual-only',
      liquidityBasis:'completed-bar-volume-hypothesis-not-known-at-open'},
    canTrade:false,actualExecutionClaim:false,independentValueCertified:false,
    limitation:'仅比较同一输入和事前规则；触碰不视为成交，下一有效开盘仍是明确的研究假设，不能证明真实收益'};
}
function compareParticipationPlans({structuralPlan,fixedPolicy,bars,confirmations,assumptions,asOf=Date.now()}={}){
  if(!assumptions||assumptions.settlementDays!==1||typeof assumptions.calendar?.isOpen!=='function'||!Array.isArray(bars)||bars.length>100000)
    throw Error('A股方法公平对照需要同一日历及T+1');
  // Freeze the calendar answers once. Calling a mutable external calendar
  // separately for each arm would make the comparison unfair.
  const calendarDays=new Map();
  for(const b of bars){
    if(!instant(b?.openAt))throw Error('回放K线时点无效');
    const day=aShareCalendarDate(b.openAt);
    if(!calendarDays.has(day))calendarDays.set(day,assumptions.calendar.isOpen(day)===true);
  }
  const sharedAssumptions={...assumptions,calendar:{isOpen:day=>calendarDays.get(day)===true}};
  const fixedPlan=fixedPercentageReference(structuralPlan,fixedPolicy);
  const observations=(confirmations||[]).map(o=>({...o,sourcePlan:structuralPlan}));
  const structural=replayParticipationPlan({plan:structuralPlan,bars,confirmations:observations,assumptions:sharedAssumptions,asOf});
  const fixed=replayParticipationPlan({plan:fixedPlan,bars,confirmations:observations,assumptions:sharedAssumptions,asOf});
  const comparable=structural.status==='hypothetical-closed'&&fixed.status==='hypothetical-closed';
  return {schema:'fayo-participation-method-comparison/v1',status:comparable?'descriptive-comparison':'insufficient-comparable-outcomes',
    sourceSignalId:structuralPlan.signalId,inputFingerprint:digest({bars,confirmations:confirmations||[]}),fixed,structural,
    comparisonContractFingerprint:digest({sourceTermsHash:structuralPlan.termsHash,fixedFingerprint:fixedPlan.fingerprint,
      inputFingerprint:digest({bars,confirmations:confirmations||[]}),assumptions:structural.assumptions,calendar:[...calendarDays],asOf}),
    calendarEvidence:{days:[...calendarDays].map(([day,open])=>({day,open})),independentlyVerified:false},
    netDifference:comparable?round(structural.netPnl-fixed.netPnl):null,winner:null,
    independentValueCertified:false,canTrade:false,canNotify:false,
    limitation:'一组历史回放不认证策略有效；前向效果、样本外和成本压力需独立验收'};
}
module.exports={fixedPercentageReference,replayParticipationPlan,compareParticipationPlans};
