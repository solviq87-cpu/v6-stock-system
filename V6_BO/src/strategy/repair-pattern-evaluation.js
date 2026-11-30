'use strict';
const {matchesDeclaredSecurity}=require('./repair-evidence-identity');
const {latestEvidenceTime}=require('./repair-evidence-time');
const {contextVisible}=require('./research-context-evidence');
// Frozen scan denominators and a deliberately conservative offline evaluator.
// Future observations only enter outcome(); they never enter freezeRepairScan().
const crypto = require('node:crypto');
const {summarizeTemporalSignalEpisodes} = require('./research-signal-episodes');
const {validateHistoricalBars} = require('./feed-quality');

const VERSION = 'repair-pattern-evaluation-v2';
const DEFAULT_COSTS = Object.freeze({feeBps:8, slippageBps:10, sellTaxBps:5});
const DEFAULT_CRITERIA = Object.freeze({cumulativeGainPct:3, consecutiveUpDays:3,
  popGainPct:3, popFinalMaxPct:0.5, maxCloseDrawdownPct:8});
const finite = v => typeof v === 'number' && Number.isFinite(v);
const stamp = v => Number.isSafeInteger(v) && v > 0 && v < 8e15;
const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const text = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 180;
const clone = v => JSON.parse(JSON.stringify(v));
const digest = v => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const closeAt = d => Date.parse(d+'T15:10:00+08:00');
const openAt = d => Date.parse(d+'T09:30:00+08:00');
const chinaDay = t => stamp(t) ? new Date(t+8*3600000).toISOString().slice(0,10) : null;
const mean = values => values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
const rounded = v => finite(v) ? +v.toFixed(6) : null;
const validCalendar = a => Array.isArray(a) && a.length >= 2 && a.length <= 10000 &&
  a.every((d,i)=>date(d) && (!i || d > a[i-1]));
const validCode = code => typeof code === 'string' && /^\d{6}$/.test(code);
const benchmarkIdentityOk = v => !!v && /^[A-Za-z0-9_.-]{1,32}$/.test(v.code||'') && text(v.source) && basisOk(v.priceBasis);
const knownAt = b => latestEvidenceTime(b,v=>stamp(v)?v:null);
// Explicit date aliases must describe this scan, not a prior decision.
const sameDeclaredTradeDate=(v,d)=> (v.date==null||v.date===d) && (v.tradeDate==null||v.tradeDate===d);
const artificial = v => /synthetic|fixture|mock|demo|test-sample/i.test(String(v || ''));
const basisOk = b => b === 'unadjusted' || b === 'split-adjusted-point-in-time';
function check(condition, message) { if (!condition) throw new Error(message); }
function seal(body) { return {...clone(body), fingerprint:digest(body)}; }
function verified(value) {
  if (!value || typeof value !== 'object') return false;
  const {fingerprint,...body}=value; return fingerprint === digest(body);
}

function createRepairEvaluationProtocol({strategyVersion, registeredAt, experimentId,
  tradeDates, split, horizons=[5,10], costs=DEFAULT_COSTS, criteria=DEFAULT_CRITERIA,
  minTestSamples=30, parameters={}, benchmarkIdentities={market:null,sectors:{}}, originalStrategyVersion=null, ablation=null}={}) {
  check(text(strategyVersion) && text(experimentId) && stamp(registeredAt) && registeredAt<=Date.now(), '评价版本、试验编号或登记时点无效');
  check(validCalendar(tradeDates), '评价需要明确递增且不重复的交易日历');
  check(split && ['trainEnd','validationEnd','testEnd'].every(k=>date(split[k]) && tradeDates.includes(split[k])) &&
    split.trainEnd < split.validationEnd && split.validationEnd < split.testEnd, '训练、调参和最终测试边界无效');
  check(Array.isArray(horizons) && horizons.length > 0 && horizons.length <= 6 &&
    horizons.every((h,i)=>Number.isSafeInteger(h) && h >= 2 && h <= 60 && (!i || h > horizons[i-1])), '评价期限必须是递增的2至60个交易日');
  check(costs && Object.keys(costs).length === 3 && Object.keys(DEFAULT_COSTS).every(k=>finite(costs[k]) && costs[k]>=0 && costs[k]<=1000), '费用假设无效');
  check(criteria && Object.keys(criteria).length === 5 && Object.keys(DEFAULT_CRITERIA).every(k=>finite(criteria[k]) && criteria[k]>=0 && criteria[k]<=100) &&
    Number.isSafeInteger(criteria.consecutiveUpDays) && criteria.consecutiveUpDays >= 2, '结果判据无效');
  check(Number.isSafeInteger(minTestSamples) && minTestSamples>=20 && minTestSamples<=100000, '最终测试最低样本数无效');
  check(parameters && typeof parameters==='object' && !Array.isArray(parameters) && JSON.stringify(parameters).length<=50000, '试验参数无效');
  check(benchmarkIdentities && (benchmarkIdentities.market===null || benchmarkIdentityOk(benchmarkIdentities.market)) &&
    benchmarkIdentities.sectors && typeof benchmarkIdentities.sectors==='object' && !Array.isArray(benchmarkIdentities.sectors) &&
    Object.keys(benchmarkIdentities.sectors).length<=1000 && Object.entries(benchmarkIdentities.sectors).every(([id,b])=>text(id)&&benchmarkIdentityOk(b)), '基准身份必须在协议中明确冻结');
  check(originalStrategyVersion===null || text(originalStrategyVersion), '原策略基准版本无效');
  check(ablation===null || ablation && text(ablation.baselineVersion) && ablation.augmentedVersion===strategyVersion &&
    ablation.baselineVersion!==ablation.augmentedVersion && Array.isArray(ablation.deltaFeatures) && ablation.deltaFeatures.length>0 &&
    ablation.deltaFeatures.length<=20 && ablation.deltaFeatures.every(text) && new Set(ablation.deltaFeatures).size===ablation.deltaFeatures.length,
    '增量对照须预先固定原版本、新版本和唯一改变的特征组');
  return seal({schemaVersion:1, version:VERSION, strategyVersion, experimentId, registeredAt,
    tradeDates:tradeDates.slice(), split:{...split}, horizons:horizons.slice(), costs:{...costs}, criteria:{...criteria},
    minTestSamples, parameters:clone(parameters), parameterFingerprint:digest(parameters),
    outcome:'signal-close to horizon-close; up-day streak and pop-then-retreat reported separately',
    paperExecution:'next-session-open to entry-plus-horizon-session-open; T+1; no deferred fills',
    drawdown:'maximum observed close-to-close drawdown within each sample; not a portfolio equity curve',
    overlap:'earliest scheduled symbol window retained; later overlapping rows preserved but excluded from aggregates',
    missingPolicy:'keep every frozen scan member, including no signal, missing, nonexecutable and immature',
    selectionPolicy:'geometric confirmation is reported separately; only active, current-day, unexpired and explicitly plan-review-eligible confirmations are selected',
    benchmarks:['same-date-market','same-date-sector','original-strategy','simple-close-above-ma20'],
    benchmarkIdentities:clone(benchmarkIdentities), originalStrategyVersion, simpleTrendVersion:'frozen-close-above-ma20-v1',
    ablation:ablation?clone(ablation):null,
    effectVerified:false, autoPromotion:false, canTrade:false});
}

function qualitySnapshot(item, asOf, tradeDate, calendarIndex, protocol) {
  const signal=item?.signal, rows=Array.isArray(item?.rows)?item.rows:[];
  const source=item?.source ?? signal?.source, priceBasis=item?.priceBasis;
  const signalAt=knownAt({knownAt:signal?.asOf,availableAt:signal?.evaluatedAt});
  let reason=null;
  if (!text(source) || !basisOk(priceBasis)) reason='missing-source-or-price-basis';
  if (!matchesDeclaredSecurity(item,item.code)) reason ||= 'feature-security-identity-conflict';
  if (rows.length<20 || rows.length>500) reason ||= 'insufficient-frozen-history';
  const window=rows.slice(-60);
  if (window.some(b=>!matchesDeclaredSecurity(b,item.code))) reason ||= 'feature-security-identity-conflict';
  if (window.length>=2 && !validateHistoricalBars(window,{requireDates:true}).usable) reason ||= 'invalid-original-feed-quality';
  if (window.some((b,i)=>!b || !calendarIndex.has(b.date) || i && calendarIndex.get(b.date)!==calendarIndex.get(window[i-1].date)+1))
    reason ||= 'missing-feature-trading-session';
  if (window.some((b,i)=>!b || !date(b.date) || b.date>tradeDate || i && b.date<=window[i-1].date ||
      !['open','high','low','close'].every(k=>finite(b[k]) && b[k]>0) || b.high<Math.max(b.open,b.close,b.low) ||
      b.low>Math.min(b.open,b.close,b.high) || !finite(b.volume) || b.volume<=0 ||
      b.complete===false || !stamp(knownAt(b)) || knownAt(b)<closeAt(b.date) || knownAt(b)>asOf ||
      b.source!=null && b.source!==source || b.priceBasis!=null && b.priceBasis!==priceBasis)) reason ||= 'unavailable-or-invalid-feature-history';
  if (window.at(-1)?.date!==tradeDate) reason ||= 'feature-date-mismatch';
  if (signal && (!stamp(signalAt) || signalAt>asOf || signal.strategyVersion==null ||
      signal.code!==item.code || !matchesDeclaredSecurity(signal,item.code) || !stamp(signal.availableAt) || signal.availableAt>asOf ||
      !stamp(signal.dataAt) || signal.dataAt>asOf || signal.source!==source ||
      signal.priceBasis!=null && signal.priceBasis!==priceBasis ||
      signal.dataAt>signal.availableAt || signal.availableAt>signalAt ||
      chinaDay(signal.dataAt)===tradeDate && window.some(b=>stamp(knownAt(b))&&knownAt(b)>signal.availableAt)))
    reason ||= 'signal-evidence-identity-or-time';
  const closes=window.slice(-20).map(b=>b?.close), amount=window.slice(-20).map(b=>b?.amount);
  const original=item?.originalStrategy;
  const originalUsable=matchesDeclaredSecurity(original,item.code) && typeof original.selected==='boolean' && text(original.version) && original.version===protocol.originalStrategyVersion &&
    sameDeclaredTradeDate(original,tradeDate) && stamp(original.availableAt) && stamp(knownAt(original)) && knownAt(original)<=asOf;
  const context=item?.marketContext;
  const regime=contextVisible(context,asOf) && ['up','sideways','down'].includes(context.regime) &&
    (context.date==null||context.date===tradeDate) && (context.tradeDate==null||context.tradeDate===tradeDate) &&
    stamp(context.availableAt) && stamp(knownAt(context)) && knownAt(context)<=asOf && text(context.source) ? context.regime : 'unknown';
  return {qualityReason:reason, source:source||null, priceBasis:priceBasis||null,
    synthetic:artificial(source) || item?.synthetic===true, featureFingerprint:digest(window),
    featureAvailableAt:window.length && window.every(b=>stamp(knownAt(b)))?Math.max(...window.map(knownAt)):null,
    signalPrice:!reason ? window.at(-1).close : null,
    simpleTrendSelected:!reason ? window.at(-1).close>mean(closes) : null,
    originalSelected:originalUsable?original.selected:null, originalVersion:originalUsable?original.version:null,
    liquidityAmount:amount.length===20 && amount.every(v=>finite(v)&&v>=0)?mean(amount):null,
    sectorId:text(item?.sectorId) && stamp(item?.sectorKnownAt) && item.sectorKnownAt<=asOf?item.sectorId:null, regime};
}

function selectionSnapshot(signal, state, qualityReason, tradeDate, asOf) {
  const geometrySelected = qualityReason || state==='insufficient_evidence' ? null : state==='repair_confirmed';
  const selectionReasons = [];
  if (qualityReason) return {geometrySelected,planReviewSelected:null,selectionReasons:['unavailable-feature-or-signal-evidence']};
  if (state==='insufficient_evidence') return {geometrySelected:null,planReviewSelected:null,selectionReasons:['formation-evidence-insufficient']};
  if (!geometrySelected) return {geometrySelected:false,planReviewSelected:false,selectionReasons:['formation-not-confirmed']};
  let blocked=false, unknown=false;
  const block = reason => {blocked=true;selectionReasons.push(reason);};
  const miss = reason => {unknown=true;selectionReasons.push(reason);};
  if (signal?.lifecycle==='expired' || signal?.lifecycle==='invalidated') block('signal-'+signal.lifecycle);
  else if (signal?.lifecycle!=='active') miss('unknown-signal-lifecycle');
  if (!stamp(signal?.validUntil)) miss('unknown-signal-validity');
  else if (signal.validUntil<=asOf) block('signal-expired-at-scan');
  if (chinaDay(signal?.dataAt)!==tradeDate || signal?.signalDate!=null && signal.signalDate!==tradeDate)
    block('projected-prior-or-mismatched-signal-date');
  if (signal?.eligibleForPlanReview===false) block('plan-review-ineligible');
  else if (signal?.eligibleForPlanReview!==true) miss('unknown-plan-review-eligibility');
  if (Array.isArray(signal?.independentRisks) && signal.independentRisks.length) block('independent-risk-priority');
  if (Array.isArray(signal?.planReviewBlockers) && signal.planReviewBlockers.length) block('explicit-plan-review-blocker');
  return {geometrySelected,planReviewSelected:blocked?false:unknown?null:true,selectionReasons};
}

// expectedSymbols is the original scanner denominator, frozen before outcomes.
// Missing supplied items remain visible and cannot quietly become no-signal cases.
function freezeRepairScan({scanId, protocol, asOf, frozenAt=asOf, tradeDate, expectedSymbols, items=[]}={}) {
  check(verified(protocol) && protocol.version===VERSION, '评价协议缺失或指纹不一致');
  check(text(scanId) && stamp(asOf) && stamp(frozenAt) && frozenAt>=asOf && frozenAt<=Date.now() && date(tradeDate) &&
    protocol.tradeDates.includes(tradeDate) && asOf>=closeAt(tradeDate), '扫描标识、时间或交易日无效');
  check(Array.isArray(expectedSymbols) && expectedSymbols.length>0 && expectedSymbols.length<=10000 &&
    expectedSymbols.every(validCode) && new Set(expectedSymbols).size===expectedSymbols.length &&
    Array.isArray(items) && items.length<=10000, '必须保留无重复的完整扫描股票池');
  const supplied=new Map(),expectedSet=new Set(expectedSymbols),calendarIndex=new Map(protocol.tradeDates.map((d,i)=>[d,i]));
  for (const item of items) {
    check(item && validCode(item.code) && expectedSet.has(item.code) && !supplied.has(item.code), '扫描标的重复或不在冻结股票池内');
    supplied.set(item.code,item);
  }
  const idx=protocol.tradeDates.indexOf(tradeDate), deadline=protocol.tradeDates[idx+1]?openAt(protocol.tradeDates[idx+1]):null;
  const records=expectedSymbols.map(code=>{
    const item=supplied.get(code);
    if (!item) return {code,state:'insufficient_evidence',signalId:null,selected:null,geometrySelected:null,planReviewSelected:null,
      selectionReasons:['missing-scan-member'],qualityReason:'missing-scan-member',
      source:null,priceBasis:null,synthetic:false,originalSelected:null,simpleTrendSelected:null,regime:'unknown',sectorId:null};
    const signal=item.signal, quality=qualitySnapshot(item,asOf,tradeDate,calendarIndex,protocol);
    if (signal && signal.strategyVersion!==protocol.strategyVersion) quality.qualityReason ||= 'strategy-version-mismatch';
    const state=signal?.state??'no_signal';
    check(['observing','repair_candidate','repair_confirmed','weakening','insufficient_evidence','no_signal'].includes(state), '扫描信号状态无效');
    const selection=selectionSnapshot(signal,state,quality.qualityReason,tradeDate,asOf);
    const extreme=signal?.cohort==='extreme' || signal?.riskBucket==='extreme-or-extended' || item.cohort==='extreme';
    const baseline=item.ablationBaseline,baselineUsable=protocol.ablation && baseline &&
      baseline.version===protocol.ablation.baselineVersion && typeof baseline.selected==='boolean' &&
      sameDeclaredTradeDate(baseline,tradeDate) && stamp(baseline.availableAt) && stamp(knownAt(baseline)) && knownAt(baseline)<=asOf &&
      stamp(quality.featureAvailableAt) && knownAt(baseline)>=quality.featureAvailableAt && baseline.inputFingerprint===quality.featureFingerprint &&
      baseline.code===code && matchesDeclaredSecurity(baseline,code) && baseline.source===quality.source &&
      (baseline.priceBasis==null || baseline.priceBasis===quality.priceBasis);
    return {code,state,signalId:typeof signal?.signalId==='string'?signal.signalId:null,
      selected:selection.planReviewSelected, ...selection, ...quality,
      cohort:extreme?'extreme':'ordinary',
      ablationBaselineSelected:baselineUsable?baseline.selected:null,
      ablationBaselineFirstCandidateDate:baselineUsable&&date(baseline.firstCandidateDate)?baseline.firstCandidateDate:null,
      ablationBaselineConfirmedDate:baselineUsable&&date(baseline.confirmedDate)?baseline.confirmedDate:null,
      lifecycle:signal?.lifecycle??null,
      signalDataAt:stamp(signal?.dataAt)?signal.dataAt:null,signalValidUntil:stamp(signal?.validUntil)?signal.validUntil:null,
      firstCandidateDate:date(signal?.firstCandidateDate)?signal.firstCandidateDate:null,
      confirmedDate:date(signal?.confirmedDate)?signal.confirmedDate:(state==='repair_confirmed'?tradeDate:null),
      patternIds:Array.isArray(signal?.patterns)?signal.patterns.filter(p=>p.matched).map(p=>String(p.id)).sort():[]};
  });
  return seal({schemaVersion:1,scanId,protocolFingerprint:protocol.fingerprint,strategyVersion:protocol.strategyVersion,
    asOf,frozenAt,tradeDate,expectedSymbols:expectedSymbols.slice(),records,
    preregistered:protocol.registeredAt<=asOf, beforeEntry:deadline!==null && frozenAt<deadline,
    synthetic:records.some(r=>r.synthetic), canTrade:false});
}

function registerRepairAttempt(history, {attemptId, protocol, registeredAt, resultFingerprint=null, finalTestUsed=false}={}) {
  check(Array.isArray(history) && history.length<=10000 && history.every(verified), '试验历史缺失或指纹不一致');
  check(text(attemptId) && verified(protocol) && stamp(registeredAt) && registeredAt>=protocol.registeredAt &&
    (resultFingerprint===null || /^[a-f0-9]{64}$/.test(resultFingerprint)) && typeof finalTestUsed==='boolean', '试验登记无效');
  const body={schemaVersion:1,attemptId,registeredAt,protocolFingerprint:protocol.fingerprint,experimentId:protocol.experimentId,
    strategyVersion:protocol.strategyVersion,parameterFingerprint:protocol.parameterFingerprint,
    split:clone(protocol.split),resultFingerprint,finalTestUsed};
  const old=history.find(r=>r.attemptId===attemptId);
  if (old) { check(old.fingerprint===digest(body), '同一试验编号不能改写参数或旧结果'); return clone(history); }
  return [...clone(history),seal(body)];
}

function seriesIndex(series, asOf) {
  if (!series || !text(series.source) || !basisOk(series.priceBasis) || !Array.isArray(series.bars) || series.bars.length>10000) return null;
  const code=series.code??series.symbol;
  if(!text(code)||!matchesDeclaredSecurity(series,code))return null;
  const map=new Map(), conflicted=new Set();
  for (const bar of series.bars) {
    if (!bar || !date(bar.date)) continue;
    // Unavailable observations cannot overwrite the first recorded observation.
    if (!stamp(knownAt(bar)) || knownAt(bar)>asOf) continue;
    if (map.has(bar.date) || conflicted.has(bar.date)) {map.delete(bar.date);conflicted.add(bar.date);continue;}
    const valid=matchesDeclaredSecurity(bar,code) && bar.complete!==false && ['open','high','low','close'].every(k=>finite(bar[k]) && bar[k]>0) &&
      bar.high>=Math.max(bar.open,bar.close,bar.low) && bar.low<=Math.min(bar.open,bar.close,bar.high) &&
      knownAt(bar)>=closeAt(bar.date) && (bar.source==null||bar.source===series.source) &&
      (bar.priceBasis==null||bar.priceBasis===series.priceBasis);
    if (!valid) {conflicted.add(bar.date);continue;}
    map.set(bar.date,bar);
  }
  return {source:series.source,priceBasis:series.priceBasis,bars:map,conflicted};
}

function executionReason(bar, side, priceBasis) {
  if (!bar) return 'missing-execution-observation';
  if (!stamp(bar.statusKnownAt) || bar.statusKnownAt>openAt(bar.date) ||
    typeof bar.tradable!=='boolean' || typeof bar.suspended!=='boolean') return 'unknown-session-status';
  if (bar.suspended || !bar.tradable || !finite(bar.volume) || bar.volume<=0) return 'nontradable-session';
  if (!stamp(bar.corporateActionKnownAt) || bar.corporateActionKnownAt>openAt(bar.date) ||
    typeof bar.corporateAction!=='boolean') return 'unknown-corporate-action';
  if (bar.corporateAction) return 'corporate-action';
  if (priceBasis!=='unadjusted') return 'adjusted-price-not-executable';
  if (bar.noPriceLimit===true && stamp(bar.limitKnownAt) && bar.limitKnownAt<=openAt(bar.date)) return null;
  if (bar.noPriceLimit!==false || !stamp(bar.limitKnownAt) || bar.limitKnownAt>openAt(bar.date) ||
    !finite(bar.limitUpPrice) || !finite(bar.limitDownPrice) || bar.limitDownPrice<=0 || bar.limitUpPrice<=bar.limitDownPrice)
    return 'missing-price-limit-evidence';
  // Contradictory raw opening prices are not executable on either side.
  if (bar.open<bar.limitDownPrice-0.005 || bar.open>bar.limitUpPrice+0.005) return 'open-outside-price-limit';
  if (side==='buy' && bar.open>=bar.limitUpPrice-0.005) return 'limit-up-at-entry';
  if (side==='sell' && bar.open<=bar.limitDownPrice+0.005) return 'limit-down-at-exit';
  return null;
}
function costedReturn(entry, exit, costs) {
  const fee=costs.feeBps/10000, slip=costs.slippageBps/10000, tax=costs.sellTaxBps/10000;
  return 100*(exit*(1-slip)*(1-fee-tax)/(entry*(1+slip)*(1+fee))-1);
}
function outcome(record, scan, horizon, protocol, index, asOf) {
  const dates=protocol.tradeDates, start=dates.indexOf(scan.tradeDate),targetDate=dates[start+horizon]??null,
    entryDate=dates[start+1]??null,exitDate=dates[start+horizon+1]??null;
  const result={targetDate,entryDate,exitDate,labelStatus:'unknown',executionStatus:'unknown',
    cumulativeReturnPct:null,upDays:null,maxConsecutiveUpDays:null,consecutiveRise:null,overallRise:null,popThenRetreat:null,
    maximumCloseDrawdownPct:null,maximumAdversePct:null,maximumFavorablePct:null,success:null,
    netReturnPct:null,reason:null,executionReason:null};
  if (!targetDate || closeAt(targetDate)>asOf) return {...result,labelStatus:'immature',reason:'future-label-not-mature'};
  if (!index || index.source!==record.source || index.priceBasis!==record.priceBasis) return {...result,reason:'missing-or-mismatched-outcome-series'};
  const origin=index.bars.get(scan.tradeDate),future=dates.slice(start+1,start+horizon+1).map(d=>index.bars.get(d));
  if (!origin || origin.close!==record.signalPrice) return {...result,reason:'frozen-origin-price-conflict'};
  if (future.some(b=>!b)) return {...result,reason:'missing-or-conflicting-label-session'};
  if (future.some(b=>b.corporateAction===true)) return {...result,reason:'corporate-action-needs-point-in-time-adjustment'};
  if (future.some(b=>b.corporateAction!==false || !stamp(b.corporateActionKnownAt) || b.corporateActionKnownAt>asOf))
    return {...result,reason:'unknown-label-corporate-action'};
  let prev=origin.close,peak=origin.close,dd=0,streak=0,maxStreak=0,up=0;
  for (const b of future) {
    if(b.close>prev){up++;streak++;maxStreak=Math.max(maxStreak,streak);}else streak=0;
    peak=Math.max(peak,b.close);dd=Math.max(dd,100*(1-b.close/peak));prev=b.close;
  }
  const ret=100*(future.at(-1).close/origin.close-1), favorable=100*(Math.max(...future.map(b=>b.high))/origin.close-1),
    adverse=100*(Math.min(...future.map(b=>b.low))/origin.close-1),c=protocol.criteria;
  Object.assign(result,{labelStatus:'mature',cumulativeReturnPct:rounded(ret),upDays:up,maxConsecutiveUpDays:maxStreak,
    consecutiveRise:maxStreak>=c.consecutiveUpDays,overallRise:ret>=c.cumulativeGainPct,
    popThenRetreat:favorable>=c.popGainPct && ret<=c.popFinalMaxPct,
    maximumCloseDrawdownPct:rounded(dd),maximumAdversePct:rounded(adverse),maximumFavorablePct:rounded(favorable),
    success:ret>=c.cumulativeGainPct && dd<=c.maxCloseDrawdownPct});
  if (!exitDate || closeAt(exitDate)>asOf) return {...result,executionStatus:'immature',executionReason:'future-exit-not-mature'};
  const entry=index.bars.get(entryDate),exit=index.bars.get(exitDate),reason=executionReason(entry,'buy',index.priceBasis)||executionReason(exit,'sell',index.priceBasis);
  if(reason) return {...result,executionStatus:'nonexecutable-or-unknown',executionReason:reason};
  // A known low-liquidity origin remains in the denominator; it never becomes a free fill.
  if(record.liquidityAmount===null || record.liquidityAmount<20000000)
    return {...result,executionStatus:'nonexecutable-or-unknown',executionReason:record.liquidityAmount===null?'unknown-prior-liquidity':'low-prior-liquidity'};
  return {...result,executionStatus:'paper-assumption',netReturnPct:rounded(costedReturn(entry.open,exit.open,protocol.costs))};
}
function benchmarkReturn(index, row, asOf, costs) {
  if (!index || !row.exitDate || closeAt(row.exitDate)>asOf) return null;
  const a=index.bars.get(row.entryDate),b=index.bars.get(row.exitDate);
  if(!a||!b)return null;
  return rounded(costedReturn(a.open,b.open,costs));
}
function frozenBenchmark(series, identity, asOf) {
  if(!identity || !series || (series.code??series.symbol)!==identity.code || series.source!==identity.source || series.priceBasis!==identity.priceBasis) return null;
  return seriesIndex(series,asOf);
}
function partition(d, split) { return d<=split.trainEnd?'train':d<=split.validationEnd?'validation':d<=split.testEnd?'test':'outside'; }
function summarize(rows) {
  const eligible=rows.filter(r=>!r.exclusion),mature=eligible.filter(r=>r.labelStatus==='mature'),
    selected=mature.filter(r=>r.selected===true),unselected=mature.filter(r=>r.selected===false),
    executed=selected.filter(r=>finite(r.netReturnPct));
  return {scheduled:rows.length,eligible:eligible.length,mature:mature.length,selected:selected.length,
    geometricConfirmations:eligible.some(r=>typeof r.geometrySelected==='boolean')?mature.filter(r=>r.geometrySelected===true).length:null,
    geometryBlockedFromPlanReview:eligible.some(r=>typeof r.geometrySelected==='boolean')?mature.filter(r=>r.geometrySelected===true && r.planReviewSelected===false).length:null,
    unknownPlanReviewEligibility:eligible.filter(r=>r.planReviewSelected===null).length,
    falseSignals:selected.filter(r=>r.success===false).length,
    missedWithinScannedUniverse:unselected.filter(r=>r.success===true).length,
    popThenRetreat:selected.filter(r=>r.popThenRetreat).length,
    nonexecutableOrUnknown:eligible.filter(r=>r.selected===true && r.executionStatus==='nonexecutable-or-unknown').length,
    immatureLabels:eligible.filter(r=>r.labelStatus==='immature').length,
    immatureExits:eligible.filter(r=>r.executionStatus==='immature').length,
    missingLabels:eligible.filter(r=>r.labelStatus==='unknown').length,
    paperReturns:executed.length,meanNetReturnPct:rounded(mean(executed.map(r=>r.netReturnPct))),
    maximumSampleCloseDrawdownPct:selected.length?Math.max(...selected.map(r=>r.maximumCloseDrawdownPct)):null,
    meanCandidateLeadSessions:rounded(mean(selected.map(r=>r.candidateLeadSessions).filter(finite))),
    meanConfirmationDelaySessions:rounded(mean(selected.map(r=>r.confirmationDelaySessions).filter(finite))),
    portfolioMaxDrawdownPct:null,executionVerified:false};
}
// Comparisons use the scheduled denominator, not a convenient subset that
// happened to have data. Prespecified design exclusions remain separate from
// missing decisions/observations, which invalidate a complete-date comparison.
function scheduledByDate(rows) {
  const byDate=new Map();
  for(const row of rows){
    if(row.designExclusion)continue;
    if(!byDate.has(row.signalDate))byDate.set(row.signalDate,[]);
    byDate.get(row.signalDate).push(row);
  }
  return byDate;
}
const knownSelection=r=>!r.exclusion&&typeof r.selected==='boolean';
function matchedComparisons(rows) {
  const daily=[];
  for (const [signalDate,group] of scheduledByDate(rows)) {
    const selected=group.filter(r=>knownSelection(r)&&r.selected===true);
    if(!selected.length&&group.every(knownSelection))continue;
    const selectionCoverageComplete=group.every(knownSelection);
    const complete=selectionCoverageComplete&&selected.length>0&&selected.every(r=>finite(r.netReturnPct)),
      value=complete?mean(selected.map(r=>r.netReturnPct)):null,
      market=selected.filter(r=>finite(r.marketNetReturnPct)),sector=selected.filter(r=>finite(r.sectorNetReturnPct));
    const originalKnown=group.every(r=>!r.exclusion&&typeof r.originalSelected==='boolean'),
      trendKnown=group.every(r=>!r.exclusion&&typeof r.simpleTrendSelected==='boolean'),
      original=group.filter(r=>r.originalSelected===true),trend=group.filter(r=>r.simpleTrendSelected===true);
    daily.push({signalDate,scheduledSymbols:group.length,unknownDecisions:group.filter(r=>!knownSelection(r)).length,
      selectionCoverageComplete,selected:selected.length,executable:selected.filter(r=>finite(r.netReturnPct)).length,netReturnPct:rounded(value),
      marketExcessPct:complete && market.length===selected.length?rounded(value-mean(market.map(r=>r.marketNetReturnPct))):null,
      sectorExcessPct:complete && sector.length===selected.length?rounded(value-mean(sector.map(r=>r.sectorNetReturnPct))):null,
      originalExcessPct:complete && originalKnown && original.length && original.every(r=>finite(r.netReturnPct))?rounded(value-mean(original.map(r=>r.netReturnPct))):null,
      simpleTrendExcessPct:complete && trendKnown && trend.length && trend.every(r=>finite(r.netReturnPct))?rounded(value-mean(trend.map(r=>r.netReturnPct))):null});
  }
  const summary={};
  for (const name of ['market','sector','original','simpleTrend']) {
    const xs=daily.map(d=>d[name+'ExcessPct']).filter(finite);
    summary[name]={pairedDates:xs.length,meanNetExcessPct:rounded(mean(xs))};
  }
  return {summary,daily,weighting:'equal-weight securities per common signal date and horizon; no portfolio compounding'};
}

function pairedAblation(rows,protocol,asOf){
  if(!protocol.ablation)return {status:'not-prespecified',pairedSamples:0,effectVerified:false,autoPromotion:false};
  const knownPair=r=>knownSelection(r)&&typeof r.ablationBaselineSelected==='boolean';
  const paired=rows.filter(knownPair);
  const baseline=paired.map(r=>({...r,selected:r.ablationBaselineSelected,planReviewSelected:r.ablationBaselineSelected,geometrySelected:null,candidateLeadSessions:r.baselineCandidateLeadSessions,
    confirmationDelaySessions:r.baselineConfirmationDelaySessions})),prior=summarize(baseline),augmented=summarize(paired);
  const daily=[];
  for(const [signalDate,group]of scheduledByDate(rows)){
    const common=group.filter(knownPair),
      old=common.filter(r=>r.ablationBaselineSelected),next=common.filter(r=>r.selected),
      pairingComplete=common.length===group.length,
      exitMature=group.every(r=>r.exitDate&&closeAt(r.exitDate)<=asOf),
      complete=pairingComplete&&exitMature&&old.every(r=>finite(r.netReturnPct))&&next.every(r=>finite(r.netReturnPct));
    daily.push({signalDate,scheduledSymbols:group.length,pairedSymbols:common.length,missingPairs:group.length-common.length,
      pairingComplete,exitMature,baselineSelections:old.length,augmentedSelections:next.length,
      paperDeltaPct:complete?rounded((next.length?mean(next.map(r=>r.netReturnPct)):0)-(old.length?mean(old.map(r=>r.netReturnPct)):0)):null});
  }
  const deltas={};
  for(const field of ['falseSignals','missedWithinScannedUniverse','nonexecutableOrUnknown','meanNetReturnPct',
    'maximumSampleCloseDrawdownPct','meanCandidateLeadSessions','meanConfirmationDelaySessions'])
    deltas[field]=finite(prior[field])&&finite(augmented[field])?rounded(augmented[field]-prior[field]):null;
  return {status:paired.length?'descriptive-paired-ablation':'unverified',specification:clone(protocol.ablation),
    pairedSamples:paired.length,missingBaseline:rows.filter(r=>!r.designExclusion&&r.ablationBaselineSelected==null).length,
    incompleteDecisionRows:rows.filter(r=>!r.designExclusion&&!knownPair(r)).length,
    completeDecisionDays:daily.filter(d=>d.pairingComplete).length,
    baseline:prior,augmented,deltas,daily,matchedPaperDays:daily.filter(d=>finite(d.paperDeltaPct)).length,
    meanMatchedPaperDayDeltaPct:rounded(mean(daily.map(d=>d.paperDeltaPct).filter(finite))),
    addedSelections:paired.filter(r=>!r.ablationBaselineSelected&&r.selected).length,
    removedSelections:paired.filter(r=>r.ablationBaselineSelected&&!r.selected).length,
    scope:'identical frozen stock-date pairs, horizon, costs, availability gates and nonoverlap schedule',
    dailyCashConvention:'zero only after a mature exit window and complete decisions for the scheduled universe explicitly show no selection; partial coverage and unexecutable selected trades remain unknown',
    effectVerified:false,autoPromotion:false,winnerSelected:false};
}

function evaluateRepairStudy({protocol,scans=[],series=[],marketSeries=null,sectorSeries={},asOf,attempts=[]}={}) {
  check(verified(protocol) && protocol.version===VERSION && stamp(asOf) && asOf<=Date.now(), '评价协议或截止时点无效');
  check(Array.isArray(scans) && scans.length<=20000 && scans.every(s=>verified(s) && s.protocolFingerprint===protocol.fingerprint && s.asOf<=asOf && s.frozenAt<=asOf), '冻结扫描缺失、篡改、未来时点或协议不匹配');
  check(Array.isArray(series) && series.length<=10000 && Array.isArray(attempts) && attempts.every(verified), '历史行情或试验登记无效');
  check(sectorSeries && typeof sectorSeries==='object' && !Array.isArray(sectorSeries) && Object.keys(sectorSeries).length<=1000, '板块历史输入无效');
  const scansById=new Map(),scanDates=new Set();
  for(const scan of scans){
    const old=scansById.get(scan.scanId);
    check(!old || old.fingerprint===scan.fingerprint,'同一扫描ID出现冲突版本');
    if(old)continue;
    check(!scanDates.has(scan.tradeDate),'同一交易日必须先合并全部标的为一个冻结扫描，不能择取有利扫描');
    scansById.set(scan.scanId,scan);scanDates.add(scan.tradeDate);
  }
  check([...scansById.values()].reduce((n,s)=>n+s.records.length,0)*protocol.horizons.length<=200000,
    '离线评价超过200000条标的期限预算，请按预注册范围分批');
  const indexes=new Map();
  for(const s of series){check(validCode(s?.code??s?.symbol) && !indexes.has(s.code??s.symbol),'历史证券身份重复或无效');indexes.set(s.code??s.symbol,seriesIndex(s,asOf));}
  const market=frozenBenchmark(marketSeries,protocol.benchmarkIdentities.market,asOf),
    sectors=new Map(Object.entries(sectorSeries).map(([id,s])=>[id,frozenBenchmark(s,protocol.benchmarkIdentities.sectors[id],asOf)]));
  const ordered=[...scansById.values()].sort((a,b)=>a.tradeDate.localeCompare(b.tradeDate)),rows=[],previous=new Map(),events=[];
  for (const scan of ordered) for (const record of scan.records) for (const horizon of protocol.horizons) {
    const part=partition(scan.tradeDate,protocol.split),out=outcome(record,scan,horizon,protocol,indexes.get(record.code),asOf),
      i=protocol.tradeDates.indexOf(scan.tradeDate),end=i+horizon+1,key=record.code+'|'+horizon;
    let designExclusion=!scan.preregistered?'unregistered-scan':!scan.beforeEntry?'late-scan-freeze':null;
    if(part==='outside')designExclusion ||= 'outside-split';
    const boundary=part==='train'?protocol.split.trainEnd:part==='validation'?protocol.split.validationEnd:protocol.split.testEnd;
    if(out.exitDate && out.exitDate>boundary)designExclusion ||= 'cross-boundary-label-purged';
    if(record.cohort==='extreme')designExclusion ||= 'extreme-cohort-isolated';
    if(!designExclusion && i<=(previous.get(key)??-1))designExclusion='same-symbol-overlap-purged';
    // Reserve the earliest scheduled window even when its data is missing.
    // Neither availability nor later outcomes may choose the overlap schedule.
    if(!designExclusion)previous.set(key,end);
    const exclusion=record.qualityReason||designExclusion;
    // Preserve historical frozen bytes: older snapshots could label explicit
    // insufficient evidence as false. The report treats this as unknown.
    const insufficient=record.state==='insufficient_evidence';
    const candidateIndex=protocol.tradeDates.indexOf(record.firstCandidateDate),confirmedIndex=protocol.tradeDates.indexOf(record.confirmedDate);
    const baselineCandidate=protocol.tradeDates.indexOf(record.ablationBaselineFirstCandidateDate),
      baselineConfirmed=protocol.tradeDates.indexOf(record.ablationBaselineConfirmedDate);
    const row={scanId:scan.scanId,code:record.code,signalId:record.signalId,signalDate:scan.tradeDate,horizon,partition:part,
      state:record.state,selected:insufficient?null:record.selected,regime:record.regime,cohort:record.cohort||'ordinary',synthetic:record.synthetic,
      geometrySelected:insufficient?null:record.geometrySelected,planReviewSelected:insufficient?null:record.planReviewSelected,
      selectionReasons:insufficient?[...new Set([...(record.selectionReasons||[]),'formation-evidence-insufficient'])]:record.selectionReasons,
      lifecycle:record.lifecycle,signalDataAt:record.signalDataAt,signalValidUntil:record.signalValidUntil,
      originalSelected:record.originalSelected,simpleTrendSelected:record.simpleTrendSelected,designExclusion,exclusion,...out,
      ablationBaselineSelected:record.ablationBaselineSelected??null,
      baselineCandidateLeadSessions:baselineCandidate>=0&&baselineCandidate<=i?i-baselineCandidate:null,
      baselineConfirmationDelaySessions:baselineCandidate>=0&&baselineConfirmed>=baselineCandidate&&baselineConfirmed<=i?baselineConfirmed-baselineCandidate:null,
      candidateLeadSessions:candidateIndex>=0 && candidateIndex<=i?i-candidateIndex:null,
      confirmationDelaySessions:candidateIndex>=0 && confirmedIndex>=candidateIndex && confirmedIndex<=i?confirmedIndex-candidateIndex:null,
      marketNetReturnPct:benchmarkReturn(market,out,asOf,protocol.costs),
      sectorNetReturnPct:benchmarkReturn(sectors.get(record.sectorId),out,asOf,protocol.costs)};
    rows.push(row);
    if(row.selected===true)events.push({symbol:record.code,ruleId:'repair-confirmation',signalDate:scan.tradeDate,horizon});
  }
  const byHorizon={};
  for (const horizon of protocol.horizons) {
    const group=rows.filter(r=>r.horizon===horizon);
    byHorizon[horizon]={all:summarize(group),byPartition:{},byRegime:{},comparisons:{},pairedAblation:{}};
    for(const part of ['train','validation','test']){
      const subset=group.filter(r=>r.partition===part);
      byHorizon[horizon].byPartition[part]=summarize(subset);
      byHorizon[horizon].comparisons[part]=matchedComparisons(subset);
      byHorizon[horizon].pairedAblation[part]=pairedAblation(subset,protocol,asOf);
    }
    for(const regime of ['up','sideways','down','unknown'])byHorizon[horizon].byRegime[regime]=summarize(group.filter(r=>r.regime===regime));
  }
  const excluded={};for(const row of rows)if(row.exclusion)excluded[row.exclusion]=(excluded[row.exclusion]||0)+1;
  const finalTestDates=protocol.tradeDates.filter(d=>partition(d,protocol.split)==='test');
  // A one-day boundary change does not make an already inspected holdout new.
  // Binary upper bounds keep this bounded even when the attempt ledger is long.
  const after = value => {
    let left=0,right=finalTestDates.length;
    while(left<right){const mid=(left+right)>>>1;if(finalTestDates[mid]<=value)left=mid+1;else right=mid;}
    return left;
  };
  const testReuse=[];
  for(const attempt of attempts){
    if(!attempt.finalTestUsed || attempt.protocolFingerprint===protocol.fingerprint)continue;
    const first=after(attempt.split.validationEnd),end=after(attempt.split.testEnd);
    if(first<end)testReuse.push({attemptId:attempt.attemptId,protocolFingerprint:attempt.protocolFingerprint,
      firstSharedDate:finalTestDates[first],lastSharedDate:finalTestDates[end-1],sharedTradingSessions:end-first});
  }
  const testRows=rows.filter(r=>r.partition==='test' && !r.exclusion),minReady=protocol.horizons.every(h=>byHorizon[h].byPartition.test.paperReturns>=protocol.minTestSamples),
    comparisonReady=protocol.horizons.every(h=>Object.values(byHorizon[h].comparisons.test.summary).every(v=>v.pairedDates>=5)),
    regimesReady=protocol.horizons.every(h=>['up','sideways','down'].every(regime=>testRows.filter(r=>r.horizon===h && r.regime===regime && r.selected===true && finite(r.netReturnPct)).length>=5)),
    decisionCoverageReady=rows.filter(r=>r.partition==='test'&&!r.designExclusion).every(knownSelection);
  const limitations=['工程测试与策略真实效果分开；本报告不自动晋级、改权重、发送提醒或改变持仓风险',
    '最大回撤为每个样本内实际已观察收盘路径的最大回撤；未模拟资金重叠的组合净值回撤',
    '费用和滑点是预先冻结的比例假设，不包含最低佣金、成交容量、排队及冲击成本认证',
    '不可成交不延期择价；缺失/未成熟/失败/未触发与极端形态均保留在原始结果',
    '未知市场或板块基准不补零；未知原策略不视作未命中；比较只用同日期同期限完整共同样本',
    '漏选仅指本次冻结扫描股票池，不代表全市场召回率；描述性分段不证明统计独立',
    '形态确认单列；到期、失效、旧日确认投影或计划门禁未通过不算当日选股，未知准入不补成未命中',
    '最终测试被其他参数版本使用时明确登记，不因本次成绩好自动选择最好版本'];
  const body={schemaVersion:1,version:VERSION,evaluationRevision:'complete-scheduled-universe-20261201-v1',protocolFingerprint:protocol.fingerprint,strategyVersion:protocol.strategyVersion,asOf,
    status:minReady && comparisonReady && regimesReady && decisionCoverageReady && !testRows.some(r=>r.synthetic) && !testReuse.length?'independent-review-required':'unverified',
    effectVerified:false,forwardObservationComplete:false,autoPromotion:false,canTrade:false,
    scans:ordered.length,scannedMembers:ordered.reduce((n,s)=>n+s.records.length,0),rows,excluded,byHorizon,
    episodes:summarizeTemporalSignalEpisodes(events,[{id:'repair-confirmation',family:'repair'}],protocol.horizons,protocol.tradeDates),
    attempts:clone(attempts),testReuseDetected:testReuse.length>0,testReuse,attemptCount:attempts.length,
    missingReadiness:{minimumIndependentPaperSamples:!minReady,syntheticSamples:testRows.some(r=>r.synthetic),
      matchedBenchmarkCoverage:!comparisonReady,marketRegimeCoverage:!regimesReady,incompleteFinalTestDecisions:!decisionCoverageReady,
      sameTestReused:testReuse.length>0,forwardObservation:true},limitations};
  return seal(body);
}

module.exports={VERSION,DEFAULT_COSTS,DEFAULT_CRITERIA,createRepairEvaluationProtocol,freezeRepairScan,
  registerRepairAttempt,evaluateRepairStudy,validCalendar,digest};
