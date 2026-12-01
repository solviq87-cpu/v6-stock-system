'use strict';

// A participation plan is frozen research, not an order or an account. The
// original quote gate and fee calculator remain the authorities for their
// respective facts. A caller must persist each returned version separately.
const {digest,canonical}=require('./research-workspace-store');
const {quoteUseEligibility}=require('./quote-observation-view');
const {contextVisible}=require('../strategy/research-context-evidence');
const {aShareCalendarDate,assessDailyBarFinality}=require('./a-share-calendar');
const {tradingFees,validateFeePolicy}=require('./trading-fees');

const SCHEMA='fayo-participation-plan/v1';
const RULE_VERSION='structure-observed-range-20261130.1';
const STATES=Object.freeze({observe:'仅观察','wait-pullback':'等待回调','wait-breakout':'等待突破确认',
  ready:'满足参与条件','over-limit':'超过计划上限',invalid:'计划失效'});
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const positive=v=>finite(v)&&v>0;
const instant=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const text=v=>typeof v==='string'&&v.trim().length>0&&v.length<=300;
const list=v=>Array.isArray(v)?v:[];
const clean=v=>canonical(v);
const round=v=>finite(v)?+v.toFixed(6):null;
const price=(v,tick,direction=0)=>round((direction<0?Math.floor(v/tick+1e-8):direction>0?Math.ceil(v/tick-1e-8):Math.round(v/tick))*tick);
const unique=items=>[...new Set(items)];
const artificialSource=value=>typeof value==='string'&&/(?:^|[-_:/\.\s])(?:fixture|mock|synthetic|simulated|simulation|demo|test)(?:$|[-_:/\.\s])/i.test(value);
const NEGATIVE_FLAGS=['retracted','withdrawn','revoked','superseded','invalidated','conflict','sourceConflict','simulated','mock','synthetic','fixture','stale'];
const declaredBad=v=>v&&(NEGATIVE_FLAGS.some(k=>v[k]===true)||
  /^(unknown|unavailable|partial|withdrawn|retracted|superseded|invalid|invalidated|conflict|stale|expired)$/.test(v.status||''));
function stamp(v){
  if(instant(v))return v;
  if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)){
    const at=Date.parse(v),day=v.slice(0,10);
    if(instant(at)&&new Date(Date.parse(day+'T00:00:00Z')).toISOString().slice(0,10)===day)return at;
  }
  return null;
}
function normalizeSignal(input={}){
  const context=input.researchContext||input;
  const strategy=input.strategy&&typeof input.strategy==='object'?input.strategy:{};
  const horizon=context.horizon||context.holdingPeriod||{};
  return clean({signalId:context.signalId??null,signalVersion:context.signalVersion??null,
    code:input.code??input.symbol??context.code??context.symbol??null,name:input.name??context.name??null,
    strategyId:context.strategyId??strategy.id??input.strategyId??null,
    strategyName:context.strategyName??strategy.name??input.strategyName??null,
    strategyVersion:context.strategyVersion??strategy.ruleVersion??strategy.version??null,
    dataAt:stamp(context.dataAt??context.sourceAsOf),expiresAt:stamp(context.expiresAt??context.validUntil),
    horizon:{tradingDays:horizon.tradingDays??horizon.sessions??null},
    stage:context.stage??'observation',status:context.status??null,
    evidence:list(context.evidence??context.evidenceReferences),counterEvidence:list(context.counterEvidence),
    risks:list(context.risks),confirmation:context.confirmation??null,
    invalidation:list(context.invalidation??context.conditions?.invalidation),
    ...Object.fromEntries(NEGATIVE_FLAGS.filter(k=>context[k]===true).map(k=>[k,true])),
    ...(context.replacementSignalId?{replacementSignalId:context.replacementSignalId}:{})});
}
function evidenceValid(e,cutoff,expectedCode=null){
  if(!e||!text(e.source)||artificialSource(e.source)||declaredBad(e)||!contextVisible(e,cutoff))return false;
  if(expectedCode!==null&&['code','symbol'].some(k=>e[k]!=null&&e[k]!==expectedCode))return false;
  if(e.expiresAt!=null&&(stamp(e.expiresAt)===null||stamp(e.expiresAt)<=cutoff))return false;
  const at=stamp(e.dataAt??e.observedAt??e.sourceTimestamp),known=stamp(e.availableAt??e.knownAt??e.recordedAt);
  return at!==null&&known!==null&&at<=known&&known<=cutoff&&
    ['observedAt','sourceTimestamp','knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt','recordedAt',
      'retractedAt','revokedAt','supersededAt','invalidatedAt'].every(k=>e[k]==null||stamp(e[k])!==null&&stamp(e[k])>=at&&stamp(e[k])<=cutoff)&&
    ['retractedAt','revokedAt','supersededAt','invalidatedAt'].every(k=>e[k]==null);
}
function validateSignal(input,{now=Date.now()}={}){
  if(!instant(now))throw Error('参与计划时钟无效');
  const signal=normalizeSignal(input),missing=[];
  for(const key of ['signalId','strategyId','strategyName','strategyVersion','name'])if(!text(signal[key]))missing.push('missing-'+key);
  if(!(text(signal.signalVersion)||Number.isSafeInteger(signal.signalVersion)&&signal.signalVersion>0))missing.push('missing-signalVersion');
  if(!/^\d{6}$/.test(signal.code||''))missing.push('invalid-code');
  if(signal.dataAt===null||signal.dataAt>now)missing.push('invalid-signal-time');
  if(signal.expiresAt===null||signal.dataAt===null||signal.expiresAt<=signal.dataAt)missing.push('invalid-signal-expiry');
  if(!Number.isSafeInteger(signal.horizon.tradingDays)||signal.horizon.tradingDays<1||signal.horizon.tradingDays>60)missing.push('missing-strategy-horizon');
  if(!signal.evidence.length||signal.evidence.length>100||signal.evidence.some(e=>!evidenceValid(e,signal.dataAt,signal.code)))missing.push('insufficient-signal-evidence');
  const confirmation=signal.confirmation;
  if(!confirmation||!['pullback','breakout'].includes(confirmation.mode)||!Array.isArray(confirmation.conditions)||
    !confirmation.conditions.length||confirmation.conditions.length>20||confirmation.conditions.some(c=>!c||!text(c.id)||!text(c.description)||
      !text(c.field)||!['eq','gte','lte'].includes(c.operator)||!(finite(c.value)||typeof c.value==='boolean'))||
    new Set(confirmation.conditions.map(c=>c.id)).size!==confirmation.conditions.length)missing.push('missing-structured-confirmation');
  if(!signal.invalidation.length||signal.invalidation.some(c=>!(text(c)||c&&text(c.description))))missing.push('missing-invalidation');
  if(!['candidate','repair-observation','observation'].includes(signal.stage))missing.push('invalid-signal-stage');
  if(declaredBad(signal))missing.push('signal-unusable');
  return {valid:missing.length===0,signal,missing:unique(missing)};
}

function policyOf(settings,signal){
  const s=settings||{},days=signal.horizon?.tradingDays||5;
  const p={lookbackBars:s.lookbackBars??Math.max(20,Math.min(120,days*4)),tickSize:s.tickSize??0.01,
    minMedianAmount:s.minMedianAmount??10000000,minNetRewardRisk:s.minNetRewardRisk??1.5,
    maxRiskPct:s.maxRiskPct??8,rangeFraction:s.rangeFraction??0.25,parameterVersion:s.parameterVersion??RULE_VERSION};
  if(!Number.isSafeInteger(p.lookbackBars)||p.lookbackBars<20||p.lookbackBars>240||!positive(p.tickSize)||p.tickSize>1||
    !positive(p.minMedianAmount)||!positive(p.minNetRewardRisk)||p.minNetRewardRisk<1||p.minNetRewardRisk>20||
    !positive(p.maxRiskPct)||p.maxRiskPct>30||!positive(p.rangeFraction)||p.rangeFraction>0.5||!text(p.parameterVersion))throw Error('参与计划参数无效');
  return p;
}
function validateParticipationSettings(input){
  if(!input||Array.isArray(input)||typeof input!=='object')throw Error('参与计划设置必须为对象');
  const allowed=['lookbackBars','tickSize','minMedianAmount','minNetRewardRisk','maxRiskPct','rangeFraction','parameterVersion','costAssumptions'];
  if(Object.keys(input).some(k=>!allowed.includes(k)))throw Error('参与计划设置含未知字段');
  const settings=clean(input);policyOf(settings,{horizon:{tradingDays:5}});
  if(settings.costAssumptions!=null){
    const c=settings.costAssumptions;
    if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).some(k=>!['source','knownAt','referenceQuantity','slippageBps','feePolicy'].includes(k))||
      !text(c.source)||stamp(c.knownAt)===null||!Number.isSafeInteger(c.referenceQuantity)||c.referenceQuantity<=0||c.referenceQuantity>1000000000||
      !finite(c.slippageBps)||c.slippageBps<0||c.slippageBps>1000)throw Error('参与计划成本假设无效；参考数量仅用于计算场景');
    const p=c.feePolicy;
    if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!['version','feeBps','minFee','sellTaxBps','transferBps','commissionScope','knownAt','effectiveFrom'].includes(k)))
      throw Error('参与计划费率字段无效');
    validateFeePolicy(p);
    if(p.knownAt!==undefined&&stamp(p.knownAt)===null)throw Error('参与计划费率已知时点无效');
    if(p.effectiveFrom!==undefined&&!(typeof p.effectiveFrom==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.effectiveFrom)&&
      Number.isFinite(Date.parse(p.effectiveFrom))&&new Date(Date.parse(p.effectiveFrom+'T00:00:00Z')).toISOString().slice(0,10)===p.effectiveFrom))throw Error('参与计划费率生效日无效');
  }
  return settings;
}
function median(values){const sorted=values.slice().sort((a,b)=>a-b),n=sorted.length;return n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2;}
function inspectHistory(history,signal,policy){
  const missing=[],rows=list(history?.rows),cutoff=signal.dataAt;
  if(!text(history?.source))missing.push('missing-history-source');
  if(declaredBad(history)||artificialSource(history?.source))missing.push('unusable-history-source');
  if(history?.code!=null&&history.code!==signal.code||history?.symbol!=null&&history.symbol!==signal.code)missing.push('history-symbol-mismatch');
  if(!['unadjusted','raw','none'].includes(history?.priceBasis))missing.push('incompatible-or-unknown-price-basis');
  if(['adjust','adjustment'].some(k=>history?.[k]!=null&&!['unadjusted','raw','none'].includes(history[k])))missing.push('incompatible-or-unknown-price-basis');
  const envelopeAt=stamp(history?.availableAt??history?.receivedAt);
  if(rows.length<policy.lookbackBars||rows.length>10000)missing.push('insufficient-history');
  const accepted=[];
  let previousDay='';
  for(const r of rows){
    const date=r?.date,validDay=typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&
      Number.isFinite(Date.parse(date))&&new Date(Date.parse(date+'T00:00:00Z')).toISOString().slice(0,10)===date;
    const completedAt=validDay?Date.parse(date+'T15:00:00+08:00'):null;
    const availableAt=stamp(r?.availableAt??r?.knownAt??r?.recordedAt)??envelopeAt;
    if(!validDay||date<=previousDay||![r.open,r.high,r.low,r.close,r.volume,r.amount].every(finite)||
      r.low<=0||r.close<=0||r.open<=0||r.high<Math.max(r.open,r.close)||r.low>Math.min(r.open,r.close)||
      r.volume<=0||r.amount<=0||r.complete===false||r.closed===false||declaredBad(r)||
      r.code!=null&&r.code!==signal.code||r.symbol!=null&&r.symbol!==signal.code||
      r.priceBasis!=null&&!['unadjusted','raw','none'].includes(r.priceBasis)){
      missing.push('invalid-or-unfinished-history');break;
    }
    previousDay=date;
    // The receipt of a later download cannot be backdated to the bar's date.
    if(availableAt===null||availableAt<completedAt||availableAt>cutoff||completedAt>cutoff||
      !assessDailyBarFinality(date,{observedAt:availableAt,now:cutoff}).usable){missing.push('history-not-known-at-signal');continue;}
    accepted.push({...r,completedAt,availableAt});
  }
  if(accepted.length<policy.lookbackBars)missing.push('insufficient-known-history');
  if(missing.length)return {missing:unique(missing),rows:[]};
  const window=accepted.slice(-policy.lookbackBars),ranges=[];
  for(let i=1;i<window.length;i++)ranges.push(Math.max(window[i].high-window[i].low,Math.abs(window[i].high-window[i-1].close),Math.abs(window[i].low-window[i-1].close)));
  const typicalRange=median(ranges),medianAmount=median(window.map(r=>r.amount));
  if(!positive(typicalRange))missing.push('insufficient-observed-volatility');
  if(medianAmount<policy.minMedianAmount)missing.push('insufficient-liquidity');
  const lows=[],highs=[];
  for(let i=1;i<window.length-1;i++){
    const before=window[i-1],r=window[i],after=window[i+1];
    const evidence={date:r.date,confirmedAt:Math.max(r.availableAt,after.availableAt),source:history.source};
    if(r.low<=before.low&&r.low<after.low)lows.push({value:r.low,...evidence});
    if(r.high>=before.high&&r.high>after.high)highs.push({value:r.high,...evidence});
  }
  return {missing:unique(missing),rows:window,typicalRange,medianAmount,lows,highs,
    fingerprint:digest({source:history.source,priceBasis:history.priceBasis,rows:window}),
    source:history.source,throughDay:window.at(-1)?.date,cutoff};
}
function costComparison(entry,stop,target,costs,signal){
  if(!costs||!positive(costs.referenceQuantity)||!Number.isSafeInteger(costs.referenceQuantity)||
    !finite(costs.slippageBps)||costs.slippageBps<0||costs.slippageBps>1000||!text(costs.source))return null;
  try{
    validateFeePolicy(costs.feePolicy);
    const knownAt=stamp(costs.knownAt??costs.feePolicy.knownAt);
    if(knownAt===null||knownAt>signal.dataAt||costs.feePolicy.effectiveFrom&&costs.feePolicy.effectiveFrom>aShareCalendarDate(signal.dataAt))return null;
    const q=costs.referenceQuantity,buyPrice=entry*(1+costs.slippageBps/10000),stopPrice=stop*(1-costs.slippageBps/10000),targetPrice=target*(1-costs.slippageBps/10000);
    const tradeDate=aShareCalendarDate(signal.dataAt),fee=(side,px)=>tradingFees({side,quantity:q,price:px,tradeDate,policy:costs.feePolicy}).total;
    const buyFee=fee('buy',buyPrice),stopFee=fee('sell',stopPrice),targetFee=fee('sell',targetPrice);
    const risk=(buyPrice-stopPrice)*q+buyFee+stopFee,reward=(targetPrice-buyPrice)*q-buyFee-targetFee;
    if(!(positive(risk)&&finite(reward)))return null;
    return {referenceQuantity:q,entryPrice:round(buyPrice),stopScenarioPrice:round(stopPrice),targetScenarioPrice:round(targetPrice),
      lossSpace:round(risk),gainSpace:round(reward),ratio:round(reward/risk),entryFee:buyFee,stopExitFee:stopFee,targetExitFee:targetFee,
      scope:'hypothetical-cost-comparison',personalizedPosition:false,
      limitation:'仅按明确费用和滑点假设比较；跳空、流动性及T+1可能扩大损失，不能保证在风险线成交或获得收益'};
  }catch{return null;}
}
function frozenTerms(plan){
  return {schema:plan.schema,planId:plan.planId,planVersion:plan.planVersion,signalId:plan.signalId,signalVersion:plan.signalVersion,
    code:plan.code,strategyId:plan.strategyId,strategyVersion:plan.strategyVersion,dataAt:plan.dataAt,createdAt:plan.createdAt,
    expiresAt:plan.expiresAt,horizon:plan.horizon,entry:plan.entry,risk:plan.risk,targets:plan.targets,profitProtection:plan.profitProtection,
    costAssumptions:plan.costAssumptions,parameterSnapshot:plan.parameterSnapshot,signal:plan.signal,calculationEvidence:plan.calculationEvidence};
}
function verifyPlanIntegrity(plan){return !!plan&&plan.schema===SCHEMA&&typeof plan.termsHash==='string'&&digest(frozenTerms(plan))===plan.termsHash;}
function assertRevision(candidate,previous){
  if(!verifyPlanIntegrity(previous)||!verifyPlanIntegrity(candidate)||previous.code!==candidate.code||previous.strategyId!==candidate.strategyId)
    throw Error('原计划或候选身份、完整性不一致');
  if(previous.state==='invalid'&&((candidate.signalId===previous.signalId&&candidate.signalVersion===previous.signalVersion)||candidate.dataAt<=previous.dataAt))
    throw Error('失效计划不能原样恢复：须有较晚时点的新信号版本及明确重评理由');
  if(previous.entry&&candidate.entry&&candidate.entry.high>previous.entry.high){
    const support=candidate.calculationEvidence?.support;
    if(!support||candidate.dataAt<=previous.dataAt||support.confirmedAt<=previous.createdAt||
      support.date<=previous.calculationEvidence?.throughDay||
      candidate.calculationEvidence.historyFingerprint===previous.calculationEvidence?.historyFingerprint||
      digest(candidate.signal.evidence)===digest(previous.signal.evidence))throw Error('禁止为追随现价抬高区间：缺少原计划之后独立确认的新支撑和证据');
  }
}
function reviseParticipationPlanFromCandidate(candidate,previous,{reason,now=Date.now()}={}){
  if(!instant(now)||!text(reason)||reason.trim().length<4)throw Error('调整计划必须有有效时间及明确理由');
  assertRevision(candidate,previous);
  if(!instant(candidate.createdAt)||candidate.createdAt>now||candidate.dataAt!==null&&candidate.dataAt>now||previous.createdAt>now)
    throw Error('候选或原计划尚未可知，不能回填新版本');
  const state=candidate.state==='invalid'||instant(candidate.expiresAt)&&now>=candidate.expiresAt?'invalid':'observe';
  const revised={...clean(candidate),planId:previous.planId,planVersion:previous.planVersion+1,createdAt:now,
    state,stateLabel:STATES[state],stateReason:state==='invalid'?'候选已失效或过期，保留原事实':'新版本已保存，等待原条件和有效报价重新核验',
    canParticipate:false,canTrade:false,canNotify:false,evaluatedAt:now,
    revision:{previousVersion:previous.planVersion,previousTermsHash:previous.termsHash,reason:reason.trim(),recordedAt:now,
      sourceCandidatePlanId:candidate.planId,sourceCandidateVersion:candidate.planVersion,sourceCandidateTermsHash:candidate.termsHash}};
  revised.termsHash=digest(frozenTerms(revised));return revised;
}
function createParticipationPlan({signal:input={},quote={},history={},market={},settings=null,previousPlan=null,revisionReason=null,now=Date.now()}={}){
  settings=validateParticipationSettings(settings??previousPlan?.parameterSnapshot??{});
  const validation=validateSignal(input,{now}),signal=validation.signal,policy=policyOf(settings,signal),missing=[...validation.missing];
  if(previousPlan&&(!verifyPlanIntegrity(previousPlan)||previousPlan.code!==signal.code||previousPlan.strategyId!==signal.strategyId))throw Error('原计划身份或完整性不一致');
  if(previousPlan&&(!text(revisionReason)||revisionReason.trim().length<4))throw Error('调整计划必须给出明确理由并生成新版本');
  if(previousPlan?.state==='invalid'&&((signal.signalId===previousPlan.signalId&&signal.signalVersion===previousPlan.signalVersion)||signal.dataAt<=previousPlan.dataAt))
    throw Error('失效计划不能原样恢复：须有较晚时点的新信号版本及明确重评理由');
  const planId=previousPlan?.planId||'participation-'+digest({code:signal.code,strategyId:signal.strategyId,signalId:signal.signalId}).slice(0,32);
  const plan={schema:SCHEMA,ruleVersion:RULE_VERSION,planId,planVersion:previousPlan?previousPlan.planVersion+1:1,
    signalId:signal.signalId,signalVersion:signal.signalVersion,code:signal.code,name:signal.name,
    strategyId:signal.strategyId,strategyName:signal.strategyName,strategyVersion:signal.strategyVersion,
    dataAt:signal.dataAt,createdAt:now,expiresAt:signal.expiresAt,horizon:signal.horizon,signal,
    state:'observe',stateLabel:STATES.observe,entry:null,risk:null,targets:[],profitProtection:null,
    supportEvidence:signal.evidence,counterEvidence:signal.counterEvidence,risks:unique([...signal.risks,
      '计划成立不代表已成交；请记录本人确认的实际成交',
      '风险条件、通知和实际成交分别记录；停牌、价格限制、T+1及跳空可能限制执行']),
    costAssumptions:settings.costAssumptions?clean(settings.costAssumptions):null,riskReward:null,
    parameterSnapshot:clean(settings),policy,positionReference:null,calculationEvidence:null,missing:[],
    revision:previousPlan?{previousVersion:previousPlan.planVersion,previousTermsHash:previousPlan.termsHash,reason:revisionReason.trim(),recordedAt:now}:null,
    canTrade:false,canParticipate:false,canNotify:false,performanceValidated:false};
  const examined=inspectHistory(history,signal,policy);missing.push(...examined.missing);
  if(!market||!['favorable','neutral','adverse'].includes(market.regime)||!text(market.source)||
    !evidenceValid(market,signal.dataAt))missing.push('missing-market-environment');
  if(market?.regime==='adverse'||market?.riskBlocked===true)missing.push('independent-market-risk-block');
  if(validation.valid&&examined.missing.length===0&&!missing.length){
    const tick=policy.tickSize,span=Math.max(tick,examined.typicalRange*policy.rangeFraction),last=examined.rows.at(-1);
    const mode=signal.confirmation.mode;
    const support=examined.lows.filter(x=>x.value<last.close).sort((a,b)=>b.value-a.value)[0];
    // A breakout level is a completed local swing. An intraday high cannot
    // confirm its own breakout; the separate confirmation feed is required.
    const breakout=examined.highs.slice().sort((a,b)=>b.date.localeCompare(a.date))[0];
    const anchor=mode==='pullback'?support?.value:breakout?.value;
    const low=positive(anchor)?price(anchor+tick,tick,1):null;
    const high=positive(anchor)?price(anchor+span,tick,-1):null;
    const stop=support?price(support.value-span,tick,-1):null;
    const resistances=positive(high)?examined.highs.filter(x=>x.value>high+tick).sort((a,b)=>a.value-b.value).filter((x,i,all)=>i===0||x.value-all[i-1].value>=span):[];
    if(!support||!positive(low)||!positive(high)||high<low||!positive(stop)||stop>=low)missing.push('insufficient-confirmed-support');
    if(resistances.length<2)missing.push('insufficient-staged-resistance-targets');
    if(!missing.length){
      const targets=resistances.slice(0,2).map((r,i)=>({stage:i+1,low:price(Math.max(high+tick,r.value-span/2),tick,-1),high:price(r.value,tick,-1),
        basis:{kind:'confirmed-historical-swing-high',...r}}));
      const rr=costComparison(high,stop,targets[0].low,plan.costAssumptions,signal);
      if(!rr)missing.push('missing-explicit-cost-assumptions');
      else if(rr.gainSpace<=0||rr.ratio<policy.minNetRewardRisk)missing.push('insufficient-net-risk-space');
      if((high-stop)/high*100>policy.maxRiskPct)missing.push('structural-risk-exceeds-configured-budget');
      if(!missing.length){
        plan.entry={mode,low,high,trigger:mode==='breakout'?low:high,noChase:high,
          belowRangeAction:'保持观察，重新核验承接和原失效条件，不能当作更便宜',
          aboveRangeAction:'暂停原参与提示；高开越过上限不追，等待新的可验证计划'};
        plan.risk={initialStop:stop,warningLine:price(stop+span,tick,1),invalidation:signal.invalidation,
          basis:'已确认历史支撑减去已冻结的实际波动距离；风险过宽则观察，不移动止损凑赔率'};
        plan.targets=targets;plan.riskReward=rr;
        plan.profitProtection={activationPrice:targets[0].low,trailingDistance:round(examined.typicalRange),
          breakEvenAfterActivation:true,ruleVersion:RULE_VERSION,
          basis:'本次实际持仓建立后的有效报价高点减去冻结历史波动距离；保护线仅收紧，未扣成本前不声称保本'};
        plan.calculationEvidence={method:'confirmed-structure-and-observed-range',ruleVersion:RULE_VERSION,
          source:examined.source,throughDay:examined.throughDay,cutoff:signal.dataAt,historyFingerprint:examined.fingerprint,
          support,breakout:mode==='breakout'?breakout:null,resistances:resistances.slice(0,2),
          medianTrueRange:round(examined.typicalRange),rangeDistance:round(span),medianAmount:round(examined.medianAmount),lastClose:last.close,
          lookbackBars:examined.rows.length,priceBasis:history.priceBasis,market:clean(market),policy,
          validation:'研究规则；未把固定比例或某ATR倍数认证为最优方案'};
      }
    }
  }
  if(previousPlan?.entry&&plan.entry&&plan.entry.high>previousPlan.entry.high){
    const support=plan.calculationEvidence.support;
    if(signal.dataAt<=previousPlan.dataAt||support.confirmedAt<=previousPlan.createdAt||support.date<=previousPlan.calculationEvidence?.throughDay||
      plan.calculationEvidence.historyFingerprint===previousPlan.calculationEvidence?.historyFingerprint||
      digest(signal.evidence)===digest(previousPlan.signal.evidence))throw Error('禁止为追随现价抬高区间：缺少原计划之后独立确认的新支撑和证据');
  }
  plan.missing=unique(missing);plan.termsHash=digest(frozenTerms(plan));
  return evaluateParticipationPlan(plan,{quote,signal,now});
}
function confirmationResult(plan,confirmation,quote,now){
  const result={satisfied:false,missing:[],observedAt:null};
  if(!confirmation||confirmation.signalId!==plan.signalId||confirmation.signalVersion!==plan.signalVersion||
    !text(confirmation.source)||!instant(confirmation.dataAt)||!instant(confirmation.availableAt)||
    confirmation.dataAt<plan.dataAt||confirmation.dataAt>confirmation.availableAt||confirmation.availableAt>now||
    now-confirmation.dataAt>15000||confirmation.dataAt>quote.quoteAt||!evidenceValid(confirmation,now,plan.code)){
    result.missing.push('missing-current-bound-confirmation');return result;
  }
  const values=confirmation.values||{},mode=plan.entry.mode;
  for(const field of mode==='pullback'?['supportHeld','reboundConfirmed']:['breakoutHeld','volumeConfirmed'])
    if(values[field]!==true)result.missing.push(field);
  for(const condition of plan.signal.confirmation.conditions){
    const actual=values[condition.field],ok=condition.operator==='eq'?actual===condition.value:
      finite(actual)&&finite(condition.value)&&(condition.operator==='gte'?actual>=condition.value:actual<=condition.value);
    if(!ok)result.missing.push(condition.id);
  }
  result.observedAt=confirmation.dataAt;result.satisfied=result.missing.length===0;return result;
}
function evaluateParticipationPlan(plan,{quote={},confirmations=null,signal=null,riskFacts=[],now=Date.now()}={}){
  if(!instant(now)||!verifyPlanIntegrity(plan))throw Error('参与计划时钟或冻结内容完整性无效');
  let state='observe',reason='计划依据尚不完整',degraded=false;
  const quoteIdentities=[quote.code,quote.symbol].filter(value=>value!=null);
  const quoteIdentityMatches=quoteIdentities.length>0&&quoteIdentities.every(value=>value===plan.code);
  const quality=quoteUseEligibility(quote,now);
  const current=signal?normalizeSignal(signal):plan.signal;
  const invalidRisk=list(riskFacts).some(f=>f?.triggered===true&&f?.independent!==false&&
    text(f.reason)&&instant(f.dataAt)&&f.dataAt<=now&&(!f.code||f.code===plan.code));
  let confirmation={satisfied:false,missing:[],observedAt:null};
  const signalChanged=current.signalId!==plan.signalId||current.signalVersion!==plan.signalVersion||current.code!==plan.code||current.strategyId!==plan.strategyId||current.strategyVersion!==plan.strategyVersion;
  if(plan.state==='invalid'){state='invalid';reason=plan.stateReason||'原计划已失效，须建立有理由的新版本';}
  else if(signalChanged||declaredBad(current)||current.evidence.some(e=>!evidenceValid(e,current.dataAt,current.code))){state='invalid';reason=signalChanged?'原信号被新版本替代':'原信号已撤回或失效';}
  else if(instant(plan.expiresAt)&&now>=plan.expiresAt){state='invalid';reason='计划已到期，不能自动延长';}
  else if(invalidRisk){state='invalid';reason='独立风险已触发，策略修复或洗盘判断不能覆盖';}
  else if(!plan.entry||plan.missing.length){reason='依据不足：'+plan.missing.join('、');}
  else if(!quoteIdentityMatches||quality.quoteStatus!=='recent-unverified'||quality.missingReason!==null||!quality.canNotify){
    reason='监测降级：'+(!quoteIdentityMatches?'报价标的缺失、冲突或不匹配':quality.missingReason||'原报价未授权用于可靠提醒');degraded=true;
  }
  else if(quote.price<=plan.risk.initialStop){state='invalid';reason='原始有效报价已触及风险线；不代表已经卖出，也不保证可按该价成交';}
  else if(plan.gapAboveLimit===true||positive(quote.open)&&quote.open>plan.entry.noChase||quote.price>plan.entry.noChase){
    state='over-limit';reason='价格或本次开盘超过不追高上限，原参与提示暂停';
  }
  else if(quote.price<plan.entry.low){state='observe';reason='价格低于参考区间，重新核验承接及失效条件，不解释为更便宜';}
  else if(plan.signal.stage!=='candidate'){state='observe';reason='修复迹象或观察信号尚未升级为已确认候选';}
  else{
    confirmation=confirmationResult(plan,confirmations,quote,now);
    state=confirmation.satisfied?'ready':plan.entry.mode==='pullback'?'wait-pullback':'wait-breakout';
    reason=confirmation.satisfied?'已满足冻结条件；仅研究参与提示，实际成交须由用户确认':
      plan.entry.mode==='pullback'?'进入区间仍须承接、回升及原条件确认':'进入区间仍须站稳突破、量能及原条件确认';
  }
  return {...plan,state,stateLabel:STATES[state],stateReason:reason,evaluatedAt:now,monitoringDegraded:degraded,
    gapAboveLimit:plan.gapAboveLimit===true||!!(plan.entry&&quality.quoteStatus==='recent-unverified'&&quality.missingReason===null&&
      quality.canNotify&&quoteIdentityMatches&&positive(quote.open)&&quote.open>plan.entry.noChase),
    confirmation,quoteQuality:quality,currentPrice:positive(quote.price)?quote.price:null,
    canParticipate:state==='ready',canTrade:false,canNotify:state==='ready'&&quality.canNotify};
}

module.exports={SCHEMA,RULE_VERSION,STATES,normalizeSignal,validateSignal,createParticipationPlan,
  evaluateParticipationPlan,verifyPlanIntegrity,validateParticipationSettings,reviseParticipationPlanFromCandidate,costComparison,
  inspectParticipationConfirmation:confirmationResult};
