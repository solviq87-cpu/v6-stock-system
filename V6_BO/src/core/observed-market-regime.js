'use strict';
/** Provenance-aware market-regime adapter. No synthetic breadth or hidden neutral fallback. */
const {analyzeMarketBreadth}=require('./observed-breadth');
const {classifyMarket}=require('./market-regime');
const {researchInstant}=require('./observed-market-timing');
const {assessResearchTiming}=require('./market-research-context');
const SCORE_KEYS=['indexTrendScore','marketVolumeScore','riskScore','volatilityScore','sentimentScore'];
function classifyObservedMarket(snapshot, options={}){
 const cutoff=researchInstant(options.asOf===undefined?Date.now():options.asOf);
 if(cutoff===null)return {usable:false,reason:'研究决策时钟无效',breadth:null,regime:null,weights:null};
 const historical=snapshot?.historicalOnly===true;
 const breadth=analyzeMarketBreadth(snapshot,{...options,asOf:cutoff,requireLimitCoverage:true,describeReturns:historical||options.describeReturns===true});
 if(historical){
   const identities=require('./historical-universe').describeHistoricalIdentities(snapshot,cutoff);
   return {...(identities?{identities}:{}),usable:false,historicalOnly:true,reason:'导入历史样本仅供描述，不参与判断或评分',
   breadth,regime:null,weights:null};
 }
 if(!breadth.usable||breadth.decisionUsable!==true)return {usable:false,reason:breadth.reason||'合格市场证据覆盖不足，暂停市场环境判断',breadth,regime:null,weights:null};
 const scores=options.scores;
 if(!scores||typeof scores!=='object'||Array.isArray(scores))
  return {usable:false,reason:'缺少独立来源的市场环境评分',breadth,regime:null,weights:null};
 const missing=SCORE_KEYS.filter(k=>typeof scores[k]!=='number'||!Number.isFinite(scores[k])||scores[k]<0||scores[k]>100);
 if(missing.length)return {usable:false,reason:'市场环境评分缺失或越界: '+missing.join(','),breadth,regime:null,weights:null};
 if(typeof options.scoreSource!=='string'||!options.scoreSource.trim())
  return {usable:false,reason:'市场环境评分缺少来源',breadth,regime:null,weights:null};
 if(['scoreSource','source'].some(key=>scores[key]!=null&&scores[key]!==options.scoreSource))
  return {usable:false,reason:'市场环境评分内部来源与声明来源不一致',breadth,regime:null,weights:null};
 if(options.scoreDate!==breadth.date)
  return {usable:false,reason:'市场环境评分日期与股票快照不一致',breadth,regime:null,weights:null};
 const timingEvidence=assessResearchTiming(snapshot,scores,cutoff);
 if(timingEvidence.status==='blocked')
  return {usable:false,reason:timingEvidence.reason,breadth,timingEvidence,regime:null,weights:null};
 const classified=classifyMarket({...scores,breadthScore:breadth.decisionBreadthScore});
 return {usable:true,date:breadth.date,source:breadth.source,scoreSource:options.scoreSource,breadth,timingEvidence,
  regime:classified.regime,attackScore:classified.attackScore,defensiveScore:classified.defensiveScore,
  weights:classified.weights,inputs:classified.inputs,
  note:'仅为研究环境分类；不自动更改现有选股阈值或权重'};
}

const dayOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const REGIMES=['risk_on','risk_off','trend','mean_reversion','neutral'];
// DTL 25.a/26.a regime sequence projection: consecutive declared trade dates
// only; an unknown regime breaks dwell (it is not carried forward), and the
// first regime is left-censored (its true start is outside the window).
function projectRegimeTransitions(rows,{tradeDates,asOf}={}){
 const base={status:'unknown',method:'regime-transition-projection-v1',transitions:[],dwell:{},currentRegime:null,currentSince:null,leftCensored:true,canTrade:false};
 if(!Array.isArray(tradeDates)||tradeDates.length<2||tradeDates.length>5000||!tradeDates.every((d,i)=>dayOK(d)&&(!i||d>tradeDates[i-1]))||
    !Array.isArray(rows)||rows.length<2||rows.length>5000)return {...base,reason:'invalid-transition-scope'};
 const cutoff=asOf===undefined?tradeDates.at(-1):asOf;
 if(!dayOK(cutoff))return {...base,reason:'invalid-transition-cutoff'};
 const idx=new Map(tradeDates.map((d,i)=>[d,i]));
 if(!rows.every(r=>r&&dayOK(r.date)&&idx.has(r.date)&&(REGIMES.includes(r.regime)||r.regime==='unknown'||r.regime===null)&&dayOK(r.knownAt)&&r.knownAt>=r.date&&r.knownAt<=cutoff&&r.date<=cutoff)||
    rows.some((r,i)=>i&&idx.get(r.date)!==idx.get(rows[i-1].date)+1))return {...base,reason:'rows-not-consecutive-or-knownAt-invalid'};
 const transitions=[],dwell={};let unknownSessions=0;
 rows.forEach((r,i)=>{
  if(!REGIMES.includes(r.regime)){unknownSessions++;return;}
  dwell[r.regime]=(dwell[r.regime]||0)+1;
  const prev=rows[i-1];
  if(i&&REGIMES.includes(prev.regime)&&prev.regime!==r.regime)transitions.push({date:r.date,from:prev.regime,to:r.regime});
 });
 const last=rows.at(-1);let since=null;
 if(REGIMES.includes(last.regime)){since=last.date;for(let i=rows.length-2;i>=0;i--){if(rows[i].regime===last.regime)since=rows[i].date;else break;}}
 return {...base,status:'observed-descriptive',reason:null,sessions:rows.length,unknownSessions,transitions,
  transitionCount:transitions.length,dwell,currentRegime:REGIMES.includes(last.regime)?last.regime:null,currentSince:since,
  observedRegimes:Object.keys(dwell).sort()};
}
// DTL 30.a/b/d/e/f/g recovery-order projection. Thresholds are QS/caller
// supplied per dimension (never invented here); recovery needs the crossing
// session plus the next declared session confirming. A missing session makes
// that dimension unknown (no interpolation) without blocking other
// dimensions. 30.c funds is explicitly unknown: price/volume strength is
// not a funds series.
const RECOVERY_DIMENSIONS=['breadth','volume','sector','coreStocks','strategySignals'];
function projectRecoveryOrder({tradeDates,troughDate,dimensions={},thresholds={},asOf}={}){
 const base={status:'unknown',method:'recovery-order-projection-v1',troughDate:dayOK(troughDate)?troughDate:null,order:[],dimensions:{},canTrade:false};
 if(!Array.isArray(tradeDates)||tradeDates.length<3||tradeDates.length>5000||!tradeDates.every((d,i)=>dayOK(d)&&(!i||d>tradeDates[i-1]))||
    !dayOK(troughDate)||!dayOK(asOf)||asOf<troughDate)return {...base,reason:'invalid-recovery-scope'};
 const idx=new Map(tradeDates.map((d,i)=>[d,i]));
 if(!idx.has(troughDate))return {...base,reason:'trough-not-declared-trade-date'};
 const endIdx=tradeDates.filter(d=>d<=asOf).length-1;
 if(endIdx<=idx.get(troughDate))return {...base,reason:'no-session-after-trough'};
 const out={};
 for(const dim of RECOVERY_DIMENSIONS){
  const th=thresholds?.[dim],rows=dimensions?.[dim];
  if(!th||typeof th.value!=='number'||!Number.isFinite(th.value)||!['at-or-above','at-or-below'].includes(th.direction)){
   out[dim]={status:'unknown',reason:'qs-threshold-not-supplied',recoveredDate:null};continue;}
  if(!Array.isArray(rows)||!rows.length){out[dim]={status:'unknown',reason:'dimension-series-missing',recoveredDate:null};continue;}
  const byDate=new Map();let invalid=false;
  for(const r of rows){
   if(!r||!dayOK(r.date)||!idx.has(r.date)||typeof r.value!=='number'||!Number.isFinite(r.value)||
      !dayOK(r.knownAt)||r.knownAt<r.date||r.knownAt>asOf||byDate.has(r.date)){invalid=true;break;}
   byDate.set(r.date,r);
  }
  if(invalid){out[dim]={status:'unknown',reason:'dimension-row-invalid-or-duplicate',recoveredDate:null};continue;}
  const window=tradeDates.slice(idx.get(troughDate),endIdx+1);
  if(window.some(d=>!byDate.has(d))){out[dim]={status:'unknown',reason:'dimension-session-gap-no-interpolation',recoveredDate:null,
   missingSessions:window.filter(d=>!byDate.has(d))};continue;}
  const crosses=v=>th.direction==='at-or-above'?v>=th.value:v<=th.value;
  let recovered=null;
  for(let i=1;i<window.length;i++){ // trough session itself cannot be the recovery
   if(crosses(byDate.get(window[i]).value)&&i+1<window.length&&crosses(byDate.get(window[i+1]).value)){recovered=window[i];break;}
  }
  const lastCross=window.length>1&&crosses(byDate.get(window.at(-1)).value)&&!recovered;
  out[dim]=recovered?{status:'recovered-observed',recoveredDate:recovered,
     sessionsFromTrough:idx.get(recovered)-idx.get(troughDate),threshold:th}
   :{status:lastCross?'crossing-unconfirmed':'not-recovered-in-window',recoveredDate:null,threshold:th};
  // Retain the original descriptive projection for anonymous observations.
  // Only a dated and versioned series can support a research declaration.
  const series=window.map(d=>byDate.get(d));
  if(series.every(r=>[r.source,r.version].every(v=>typeof v==='string'&&v.trim())&&
      !['synthetic','simulated','mock','fixture','retracted','withdrawn','revoked','conflict'].some(k=>r[k]===true)&&
      r.scope===series[0].scope&&r.unit===series[0].unit))
   out[dim].seriesFingerprint=nb4Digest({dim,series:series.map(r=>[r.date,r.knownAt,r.source,r.version,
    r.scope,r.unit,r.value,r.receiptHash]),direction:th.direction,value:th.value});
 }
 out.funds={status:'unknown',reason:'funds-series-not-verified-price-strength-not-substitute',recoveredDate:null};
 const recovered=RECOVERY_DIMENSIONS.filter(d=>out[d].status==='recovered-observed')
  .sort((a,b)=>out[a].recoveredDate.localeCompare(out[b].recoveredDate)||a.localeCompare(b));
 const order=[];for(const d of recovered){const g=order.at(-1);
  if(g&&g.recoveredDate===out[d].recoveredDate)g.dimensions.push(d);
  else order.push({recoveredDate:out[d].recoveredDate,sessionsFromTrough:out[d].sessionsFromTrough,dimensions:[d]});}
 return {...base,status:recovered.length?'observed-descriptive':'unknown',
  reason:recovered.length?null:'no-dimension-recovered-or-all-unknown',dimensions:out,order,
  unrecovered:RECOVERY_DIMENSIONS.filter(d=>out[d].status!=='recovered-observed')};
}
module.exports={classifyObservedMarket,SCORE_KEYS,REGIMES,RECOVERY_DIMENSIONS,projectRegimeTransitions,projectRecoveryOrder};

// DTL 22.b/30.c/30.h preparation consumers. All classification/recovery
// thresholds are QS-supplied; missing thresholds keep verdicts unknown and
// only measurements are reported. Capital recovery reads explicit net-flow
// rows in one declared scope only — never inferred from price/volume.
const nb4Crypto=require('node:crypto');
const {MAX_TRIAL_BUDGET:nb4MaxBudget}=require('./review-case-contract');
const nb4Finite=x=>typeof x==='number'&&Number.isFinite(x);
const nb4Day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)
 &&Number.isFinite(Date.parse(x+'T00:00:00Z'))
 &&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const nb4Digest=x=>nb4Crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const nb4Base=(kind,conds)=>({schemaVersion:1,kind,originalConditions:conds,
 canTrade:false,autoPromotion:false,acceptanceRegistered:false});

function projectReboundDeclineClassification({sessions=[],qs=null,asOf=Date.now(),baselineDate=null}={}){
 const base=nb4Base('dtl-rebound-decline-classification',['22.b']);
 if(!Array.isArray(sessions)||sessions.length>10000||!Number.isSafeInteger(asOf))
  return {...base,status:'invalid',reason:'sessions-over-budget-or-asof-invalid',classification:'unknown'};
 const byDate=new Map();let invalid=0,duplicateDays=[];
 for(const s of sessions){
  if(!s||!nb4Day(s.tradeDate)||!nb4Finite(s.indexChangePct)||Math.abs(s.indexChangePct)>50
   ||(s.amount!=null&&(!nb4Finite(s.amount)||s.amount<0))
   ||Date.parse(s.tradeDate+'T00:00:00+08:00')>asOf
   ||(s.firstKnownAt!=null&&(!Number.isSafeInteger(s.firstKnownAt)||s.firstKnownAt>asOf
    ||s.firstKnownAt<Date.parse(s.tradeDate+'T00:00:00+08:00')))){invalid++;continue;}
  if(byDate.has(s.tradeDate)){duplicateDays.push(s.tradeDate);continue;}
  byDate.set(s.tradeDate,s);}
 const rows=[...byDate.values()].sort((a,b)=>a.tradeDate<b.tradeDate?-1:1);
 if(rows.length<2)return {...base,status:'unknown',reason:'insufficient-sessions',
  sessions:rows.length,invalidRows:invalid,duplicateDays,classification:'unknown'};
 if(baselineDate!==null&&(!nb4Day(baselineDate)||baselineDate>=rows[0].tradeDate))
  return {...base,status:'invalid',reason:'baseline-not-before-first-return',classification:'unknown'};
 let level=100,peak=100,trough=100,peakDate=baselineDate??rows[0].tradeDate,troughDate=peakDate;
 for(const r of rows){level*=1+r.indexChangePct/100;
  if(level>peak){peak=level;peakDate=r.tradeDate;}
  if(level<trough){trough=level;troughDate=r.tradeDate;}}
 const declineFromPeakPct=100*(level/peak-1);
 const reboundFromTroughPct=100*(level/trough-1);
 const amounts=rows.map(r=>r.amount).filter(nb4Finite);
 const priorAmounts=amounts.slice(0,-1).sort((a,b)=>a-b);
 const medianPrior=priorAmounts.length?priorAmounts[Math.floor(priorAmounts.length/2)]:null;
 const lastAmount=nb4Finite(rows[rows.length-1].amount)?rows[rows.length-1].amount:null;
 const volumeRatio=medianPrior>0&&lastAmount!=null?lastAmount/medianPrior:null;
 const last=rows[rows.length-1];
 const breadthRatio=nb4Finite(last.advancers)&&nb4Finite(last.decliners)&&(last.advancers+last.decliners)>0
  ?last.advancers/(last.advancers+last.decliners):null;
 let confirmationSessions=0;
 for(let i=rows.length-1;i>=0&&rows[i].indexChangePct>=0;i--)confirmationSessions++;
 const measurements={sessions:rows.length,invalidRows:invalid,duplicateDays,
  firstDate:rows[0].tradeDate,lastDate:last.tradeDate,peakDate,troughDate,
  declineFromPeakPct,reboundFromTroughPct,volumeRatio,breadthRatio,confirmationSessions};
 // A filtered row or a duplicate original is an evidence gap, not permission
 // to classify the remaining subsequence. Keep diagnostics, withhold the verdict.
 if(invalid||duplicateDays.length)
  return {...base,status:'unknown',...measurements,classification:'unknown',
   reason:'session-evidence-invalid-or-duplicate'};
 const qsFields=['weakReboundMaxPct','trendRepairMinPct','trueReversalMinPct',
  'shrinkVolumeRatioMax','expandVolumeRatioMin','riskReleaseDeclinePct',
  'confirmationSessions','breadthConfirmRatioMin'];
 if(!qs||qsFields.some(f=>!nb4Finite(qs[f]))||qs.weakReboundMaxPct<0
  ||qs.trendRepairMinPct<=qs.weakReboundMaxPct||qs.trueReversalMinPct<qs.trendRepairMinPct
  ||qs.riskReleaseDeclinePct>=0)
  return {...base,status:'descriptive-only',...measurements,classification:'unknown',
   reason:'qs-falsifiable-definition-not-declared',
   limitations:['弱反弹/趋势修复/风险释放/真实反转定义与阈值待QS裁定，缺失时只报测量不分类']};
 let classification='unknown';
 if(reboundFromTroughPct>=qs.trueReversalMinPct&&breadthRatio!=null
  &&breadthRatio>=qs.breadthConfirmRatioMin&&confirmationSessions>=qs.confirmationSessions)
  classification='true-reversal';
 else if(reboundFromTroughPct>=qs.trendRepairMinPct&&breadthRatio!=null
  &&breadthRatio>=qs.breadthConfirmRatioMin)classification='trend-repair';
 else if(declineFromPeakPct<=qs.riskReleaseDeclinePct&&volumeRatio!=null
  &&volumeRatio>=qs.expandVolumeRatioMin&&reboundFromTroughPct<=qs.weakReboundMaxPct)
  classification='risk-release';
 else if(reboundFromTroughPct>0&&reboundFromTroughPct<=qs.weakReboundMaxPct
  &&volumeRatio!=null&&volumeRatio<=qs.shrinkVolumeRatioMax)classification='weak-rebound';
 return {...base,status:'descriptive-only',...measurements,classification,
  qsThresholds:Object.fromEntries(qsFields.map(f=>[f,qs[f]])),
  limitations:['分类仅按QS外供阈值对测量值套用，未经独立时期验证不证明可交易反转',
   '量比为末日成交额/此前中位数，广度缺失时修复/反转类保持unknown']};
}

function projectCapitalRecoveryOrder({tradeDates=[],troughDate=null,capital=null,qs=null,asOf=Date.now()}={}){
 const base=nb4Base('dtl-capital-recovery-order',['30.c']);
 const calendar=Array.isArray(tradeDates)?tradeDates:[];
 if(!calendar.length||calendar.length>10000||!calendar.every((d,i)=>nb4Day(d)&&(!i||d>calendar[i-1]))||!nb4Day(troughDate)
  ||!calendar.includes(troughDate)||!Number.isSafeInteger(asOf))
  return {...base,status:'invalid',reason:'authorized-calendar-or-trough-invalid',recoveryDate:null};
 const scope=typeof capital?.scope==='string'&&capital.scope.trim()?capital.scope.trim().slice(0,120):null;
 const rows=Array.isArray(capital?.rows)?capital.rows:[];
 if(!scope||rows.length>10000)
  return {...base,status:'unknown',reason:'capital-scope-not-declared',scope,
   recoveryDate:null,capitalInferredFromPrice:false};
 const byDate=new Map();let invalid=0,duplicateDays=[],futureKnown=0,outOfCalendar=0;
 for(const r of rows){
  if(!r||!nb4Day(r.tradeDate)||!nb4Finite(r.netFlow)){invalid++;continue;}
  if(r.scope!=null&&r.scope!==scope){invalid++;continue;}
  if(!calendar.includes(r.tradeDate)){outOfCalendar++;continue;}
  const sessionStart=Date.parse(r.tradeDate+'T00:00:00+08:00');
  if(sessionStart>asOf||(r.firstKnownAt!=null&&(!Number.isSafeInteger(r.firstKnownAt)||r.firstKnownAt>asOf))){futureKnown++;continue;}
  if(r.firstKnownAt!=null&&r.firstKnownAt<sessionStart){invalid++;continue;}
  if(byDate.has(r.tradeDate)){duplicateDays.push(r.tradeDate);continue;}
  byDate.set(r.tradeDate,r.netFlow);}
 const after=calendar.filter(d=>d>troughDate);
 const missingDays=after.filter(d=>!byDate.has(d));
 let cumulative=0,recoveryDate=null,sessionsToRecover=null;
 const series=[];
 for(const d of after){
  if(!byDate.has(d)){series.push({tradeDate:d,netFlow:null,cumulativeNetFlow:null});continue;}
  cumulative+=byDate.get(d);
  series.push({tradeDate:d,netFlow:byDate.get(d),cumulativeNetFlow:cumulative});
  if(recoveryDate==null&&nb4Finite(qs?.cumulativeRecoveryThreshold)
   &&cumulative>=qs.cumulativeRecoveryThreshold){
   recoveryDate=d;sessionsToRecover=after.indexOf(d)+1;}}
 const thresholdDeclared=nb4Finite(qs?.cumulativeRecoveryThreshold);
 // Retain partial measurements and input counts, but never let a duplicate or
 // rejected original turn the surviving subsequence into recovery evidence.
 const evidenceGap=missingDays.length>0||invalid>0||duplicateDays.length>0||futureKnown>0||outOfCalendar>0||after.length===0;
 return {...base,status:!evidenceGap&&series.some(s=>s.netFlow!=null)?'descriptive-only':'unknown',
  scope,troughDate,series,missingDays,invalidRows:invalid,duplicateDays,
  cumulativeRecoveryThreshold:thresholdDeclared?qs.cumulativeRecoveryThreshold:null,
  futureKnownExcluded:futureKnown,outOfCalendarRows:outOfCalendar,
  cumulativeNetFlow:series.some(s=>s.netFlow!=null)?cumulative:null,
  recoveryDate:evidenceGap?null:recoveryDate,
  sessionsToRecover:evidenceGap?null:sessionsToRecover,
  recoveryVerdict:!thresholdDeclared||evidenceGap?'unknown'
   :recoveryDate?'recovered-by-qs-threshold-descriptive':'not-recovered-by-qs-threshold',
  reason:!thresholdDeclared?'qs-recovery-threshold-not-declared'
   :missingDays.length?'capital-series-missing-days'
   :evidenceGap?'capital-evidence-invalid-or-duplicate':null,
  capitalInferredFromPrice:false,crossDimensionOrder:'unknown-not-supplied-here',
  limitations:['资金只认显式同scope净流原件，不由价量推断；缺日时恢复日保持unknown',
   '本投影只给资金维恢复时点，跨维恢复顺序须与其余维度同窗序列合并后判定']};
}

function projectRecoveryResearchCandidate({recovery=null,capital=null,declaration=null}={}){
 const base=nb4Base('dtl-recovery-research-candidate',['30.h']);
 const available=new Map();
 // A completed observation without recovery is evidence too. An unconfirmed
 // final crossing, a missing row or absent definition cannot supply a date.
 if(recovery?.method==='recovery-order-projection-v1'&&dayOK(recovery.troughDate)){
  for(const dim of RECOVERY_DIMENSIONS){
   const row=recovery.dimensions?.[dim];
   if(!['recovered-observed','not-recovered-in-window'].includes(row?.status)||
     !/^[a-f0-9]{64}$/.test(row.seriesFingerprint||''))continue;
   available.set(dim,{status:row.status,date:row.recoveredDate,seriesFingerprint:row.seriesFingerprint});
  }
 }
 const funds=recovery?.kind==='dtl-capital-recovery-order'?recovery:capital;
 if(funds?.kind==='dtl-capital-recovery-order'&&funds.status==='descriptive-only'&&
   ['recovered-by-qs-threshold-descriptive','not-recovered-by-qs-threshold'].includes(funds.recoveryVerdict)&&
   nb4Finite(funds.cumulativeRecoveryThreshold)&&funds.troughDate===recovery?.troughDate)
  available.set('funds',{scope:funds.scope,recoveryDate:funds.recoveryDate,series:funds.series,
   cumulativeNetFlow:funds.cumulativeNetFlow,threshold:funds.cumulativeRecoveryThreshold});
 const selected=declaration&&Object.hasOwn(declaration,'dimensions')?declaration.dimensions:[...available.keys()];
 const evidenceOk=Array.isArray(selected)&&selected.length>0&&selected.length<=available.size&&
  new Set(selected).size===selected.length&&selected.every(dim=>available.has(dim));
 const evidenceFingerprint=evidenceOk?nb4Digest({troughDate:recovery.troughDate,
  dimensions:selected.map(dim=>[dim,available.get(dim)])}):null;
 if(!declaration)return {...base,status:'no-declaration',candidate:null,evidenceFingerprint,
  reason:'falsifiable-candidate-declaration-not-supplied-not-fabricated'};
 const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=600;
 if(!evidenceOk||!text(declaration.hypothesis)||!text(declaration.target)
  ||!text(declaration.refutation)||!Number.isSafeInteger(declaration.budget?.maxTrials)
  ||declaration.budget.maxTrials<1||declaration.budget.maxTrials>nb4MaxBudget)
  return {...base,status:'rejected',candidate:null,evidenceFingerprint,
   reason:!evidenceOk?'recovery-evidence-not-descriptive':'candidate-fields-or-budget-invalid'};
 return {...base,status:'pending-qs-ruling',evidenceFingerprint,
  candidate:{hypothesis:declaration.hypothesis.trim(),target:declaration.target.trim(),
   refutation:declaration.refutation.trim(),budget:{maxTrials:declaration.budget.maxTrials},
   dimensions:[...selected],evidenceFingerprint,falsifiable:true,validated:false},
  limitations:['候选待QS基于真实恢复序列裁定；未验证不自动改策略/阈值/权重']};
}
module.exports.projectReboundDeclineClassification=projectReboundDeclineClassification;
module.exports.projectCapitalRecoveryOrder=projectCapitalRecoveryOrder;
module.exports.projectRecoveryResearchCandidate=projectRecoveryResearchCandidate;
