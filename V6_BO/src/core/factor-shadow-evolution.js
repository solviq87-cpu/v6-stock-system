'use strict';
/**
 * Rolling, research-only factor evolution. Actual signal-time feature freezes
 * are linked to the existing forward-signal observer by cohort fingerprint.
 * No production-weight, strategy, account, trade, or HTTP mutation.
 */
const crypto=require('node:crypto');
const pack=require('../../strategies/extended-factor-pack.json');
const {freezeCohort}=require('./forward-signal-observer');
const {auditForwardRules}=require('./forward-rule-audit');
const {assessMarketShock}=require('./market-shock-learning-gate');
const {assessFactorReliability,pairedStability,assessShadowDecay,assessShadowRecovery}=require('./factor-learning-reliability');
const {compareShadowVersions}=require('./factor-model-comparison');
const {normalizeSizeEvidence,buildSizePartition,compareSizeVersions}=require('./factor-size-style-evidence');
const {assessFactorRedundancy}=require('./factor-redundancy');
const {assessFactorMarginalContribution}=require('./factor-marginal-contribution');
const {verifyPreregisteredCandidate,SEED_MODE}=require('./factor-candidate-prereg');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&
 Number.isFinite(Date.parse(s+'T00:00:00Z'))&&
 new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const chinaDay=t=>new Date(t+8*3600000).toISOString().slice(0,10);
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=200;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const PACK_HASH=hash(pack),MODEL='v6-factor-shadow-evolution-v1',HORIZON=5;
function factorsFor(ids){
 if(!Array.isArray(ids)||ids.length<2||ids.length>pack.factors.length||
    new Set(ids).size!==ids.length)throw Error('需要至少两个不同的已登记扩展因子');
 return ids.map(id=>{
  const f=pack.factors.find(x=>x.id===id);
  if(!f||!finite(f.weight)||f.weight<=0)throw Error('未知扩展因子或基础权重');
  return {id:f.id,field:f.field,baseWeight:f.weight,group:f.group};
 });
}
function validCohort(cohort,now){
 if(!cohort||cohort.mode!=='frozen-forward-signal-cohort'||
    cohort.feed?.source!=='imported'||cohort.feed?.priceBasis!=='unadjusted'||
    !text(cohort.feed.provider)||!text(cohort.feed.datasetId)||
    !finite(cohort.frozenAt)||cohort.frozenAt>now||cohort.frozenAt<=0||
    cohort.canTrade!==false||cohort.prospectiveCertified!==false||
    !Array.isArray(cohort.signals)||cohort.signals.length<5||
    cohort.signals.length>500)throw Error('缺少已有同源导入的冻结信号');
 const recreated=freezeCohort({schemaVersion:1,feed:cohort.feed,signals:cohort.signals},
  {now:cohort.frozenAt});
 if(hash(recreated)!==hash(cohort))throw Error('冻结信号完整性不符');
 const first=cohort.signals[0].signalDate;
 if(!cohort.signals.every(s=>s.signalDate===first)||!day(first)||
    chinaDay(cohort.frozenAt)!==first)
  throw Error('因子学习仅接同一日真实冻结批次');
 return first;
}
// Keep only reproducible signal-time provenance. Source observation and
// local availability are separate clocks, including when one is unknown.
function normalizeFactorObservation(ev,{feed,symbol,cutoff,observedAt=ev?.observedAt}){
 if(!ev||ev.source!==feed.provider||!Number.isSafeInteger(observedAt)||observedAt<=0||observedAt>cutoff||
    ev.observedAt!==undefined&&ev.observedAt!==observedAt||
    ['symbol','code'].some(k=>ev[k]!==undefined&&String(ev[k])!==symbol)||
    ev.datasetId!==undefined&&ev.datasetId!==feed.datasetId||
    ['simulated','synthetic','fixture','retracted','revoked','sourceConflict','conflict'].some(k=>ev[k]===true)||
    ['simulation','simulated','synthetic','fixture'].includes(ev.mode)||
    ['withdrawn','retracted','revoked','conflict','conflicting','superseded'].includes(ev.status))return null;
 const normalized={source:ev.source,observedAt};
 for(const field of ['datasetId','evidenceId']){
  if(ev[field]===undefined)continue;
  if(!text(ev[field]))return null;
  normalized[field]=ev[field];
 }
 for(const field of ['firstKnownAt','knownAt','availableAt','receivedAt','recordedAt','revisedAt']){
  if(ev[field]===undefined)continue;
  const at=ev[field];
  if(!Number.isSafeInteger(at)||at<=0||at>cutoff||field!=='revisedAt'&&at<observedAt)return null;
  normalized[field]=at;
 }
 // Publication and first observation can legitimately precede a refreshed snapshot.
 for(const field of ['firstObservedAt','priceKnownAt','amountKnownAt','publishedAt','retrievedAt','factorsPublishedAt']){
  if(ev[field]===undefined)continue;
  if(!Number.isSafeInteger(ev[field])||ev[field]<=0||ev[field]>cutoff)return null;
  normalized[field]=ev[field];
 }
 if(normalized.receivedAt!==undefined&&normalized.recordedAt<normalized.receivedAt)return null;
 return normalized;
}
/**
 * Call only when the original cohort has just been frozen. The five-minute
 * cut-off blocks retrospective creation of "predictive" factor features.
 */
function freezeFeatureEpisode({cohort,factorIds,rows,feed,marketContext}={}, {now=Date.now()}={}){
 if(!Number.isSafeInteger(now)||now<=0)throw Error('因子冻结时钟无效');
 const signalDay=validCohort(cohort,now),defs=factorsFor(factorIds);
 if(now<cohort.frozenAt||now-cohort.frozenAt>300000||
    chinaDay(now)!==signalDay)throw Error('因子分数只能在信号冻结后五分钟内封存');
 if(!feed||feed.source!=='imported'||!text(feed.provider)||!text(feed.datasetId))
  throw Error('因子证据必须有明确授权导入来源');
 if(!Array.isArray(rows)||rows.length!==cohort.signals.length)throw Error('逐信号因子证据覆盖数量不一致');
 const lookup=new Map();
 for(const row of rows){
  if(!row||!text(row.signalId)||lookup.has(row.signalId))throw Error('重复或无效信号ID');
  lookup.set(row.signalId,row);
 }
 const features=cohort.signals.map(s=>{
  const row=lookup.get(s.signalId);
  if(!row||row.symbol!==s.symbol||row.signalDate!==s.signalDate||
     !row.values||typeof row.values!=='object'||!row.evidence)
   throw Error('因子样本与冻结信号不一致');
  const values={},factorEvidence={};
  for(const f of defs){
   const score=row.values[f.id],ev=row.evidence[f.id];
   const proof=normalizeFactorObservation(ev,{feed,symbol:s.symbol,cutoff:s.signalAt});
   if(!finite(score)||score<0||score>100||!proof||s.signalAt-proof.observedAt>86400000)
    throw Error('因子分数缺失或证据时点晚于信号、来源不符');
   values[f.id]=score;factorEvidence[f.id]=proof;
  }
  // Industry classification is frozen at the signal date, never reconstructed
  // using a later industry index or current-day constituents.
  let industry;
  if(row.industry!==undefined){
   const e=row.industry;
   if(!e||typeof e!=='object'||Array.isArray(e)||
      typeof e.code!=='string'||!/^[A-Za-z0-9_.-]{2,32}$/.test(e.code)||
      e.source!==feed.provider||!text(e.classificationVersion)||
      !Number.isSafeInteger(e.observedAt)||e.observedAt<=0||
      e.observedAt>s.signalAt||s.signalAt-e.observedAt>86400000||
      chinaDay(e.observedAt)!==s.signalDate)
    throw Error('行业分类缺少信号当时来源、版本或有效时间戳');
   industry={code:e.code,source:e.source,
    classificationVersion:e.classificationVersion,observedAt:e.observedAt};
  }
  const size=row.sizeEvidence===undefined?null:normalizeSizeEvidence(row.sizeEvidence,{symbol:s.symbol,tradeDate:s.signalDate,signalAt:s.signalAt,provider:feed.provider,datasetId:feed.datasetId});
  if(row.sizeEvidence!==undefined&&!size)throw Error('冻结市值证据身份、单位、来源或可知时间无效');
  return {signalId:s.signalId,symbol:s.symbol,signalDate:s.signalDate,
   signalAt:s.signalAt,baselineClose:s.baselineClose,values,factorEvidence,
   ...(industry?{industry}:{}),...(size?{sizeEvidence:size}:{})};
 });
 // Classify regime using only evidence already observed when the signal was
 // frozen. Future shocks must never retroactively label historic features.
 const marketGate=marketContext===undefined?null:
  assessMarketShock(marketContext,{asOf:cohort.frozenAt});
 const marketRegime=marketGate?.status==='observed-unverified'?
  {status:'observed-unverified',regime:marketGate.regime,
   tradeDate:marketGate.tradeDate,observedAt:marketGate.observedAt,
   provider:marketGate.provider}:
  {status:'unavailable',regime:'unknown'};
 const payload={schemaVersion:1,mode:'frozen-factor-feature-episode',signalDay,
  capturedAt:now,originalCohortFrozenAt:cohort.frozenAt,cohortFingerprint:cohort.fingerprint,
  feed:{source:feed.source,provider:feed.provider,datasetId:feed.datasetId},
  priceFeed:cohort.feed,packFingerprint:PACK_HASH,packVersion:pack.version,
  factors:defs,features,marketRegime,canTrade:false,prospectiveCertified:false};
 return {...payload,fingerprint:hash(payload)};
}
function verifyEpisode(frozen,now){
 const {fingerprint,...data}=frozen||{};
 if(!text(fingerprint)||fingerprint!==hash(data)||data?.mode!=='frozen-factor-feature-episode'||
    !Number.isSafeInteger(data.capturedAt)||data.capturedAt>now||
    !Number.isSafeInteger(data.originalCohortFrozenAt)||
    data.originalCohortFrozenAt>data.capturedAt||
    data.capturedAt-data.originalCohortFrozenAt>300000||
    data.canTrade!==false||data.prospectiveCertified!==false||
    data.packFingerprint!==PACK_HASH||data.packVersion!==pack.version||
    !day(data.signalDay)||chinaDay(data.capturedAt)!==data.signalDay||
    !Array.isArray(data.features)||data.features.length<5||data.features.length>500)
  throw Error('因子特征冻结指纹、版本或时点失效');
 const defs=factorsFor(data.factors?.map(x=>x.id));
 if(hash(defs)!==hash(data.factors))throw Error('扩展因子绑定结构变化');
 if(data.marketRegime!==undefined&&(
    !data.marketRegime||!['unknown','systemic-selloff','not-systemic-selloff'].includes(data.marketRegime.regime)||
    !['unavailable','observed-unverified'].includes(data.marketRegime.status)||
    (data.marketRegime.status==='unavailable'&&data.marketRegime.regime!=='unknown')||
    (data.marketRegime.status==='observed-unverified'&&(
     data.marketRegime.regime==='unknown'||data.marketRegime.tradeDate!==data.signalDay||
     !Number.isSafeInteger(data.marketRegime.observedAt)||
     data.marketRegime.observedAt>data.originalCohortFrozenAt))))
  throw Error('因子所属市场环境证据无效');
 if(data.feed?.source!=='imported'||!text(data.feed.provider)||!text(data.feed.datasetId)||
    !text(data.priceFeed?.provider)||!text(data.priceFeed?.datasetId)||
    data.priceFeed?.source!=='imported'||
    data.priceFeed.priceBasis!=='unadjusted')throw Error('未授权或模拟来源禁止自学习');
 const ids=new Set();
 for(const row of data.features){
  if(!row||!text(row.signalId)||ids.has(row.signalId)||
    !/^\d{6}$/.test(row.symbol)||row.signalDate!==data.signalDay||
    !Number.isSafeInteger(row.signalAt)||row.signalAt<=0||row.signalAt>data.originalCohortFrozenAt||
    !finite(row.baselineClose)||row.baselineClose<=0)throw Error('因子冻结样本无效');
  ids.add(row.signalId);
  if(row.industry!==undefined){
   const industry=row.industry;
   if(!industry||typeof industry!=='object'||Array.isArray(industry)||
      typeof industry.code!=='string'||!/^[A-Za-z0-9_.-]{2,32}$/.test(industry.code)||
      industry.source!==data.feed.provider||!text(industry.classificationVersion)||
      !Number.isSafeInteger(industry.observedAt)||industry.observedAt<=0||
      industry.observedAt>row.signalAt||row.signalAt-industry.observedAt>86400000||
      chinaDay(industry.observedAt)!==data.signalDay)
    throw Error('冻结行业分类来源或信号时间无效');
  }
  if(row.sizeEvidence!==undefined){
   const size=normalizeSizeEvidence(row.sizeEvidence,{symbol:row.symbol,tradeDate:row.signalDate,signalAt:row.signalAt,provider:data.feed.provider,datasetId:data.feed.datasetId});
   if(!size||hash(size)!==hash(row.sizeEvidence))throw Error('冻结市值证据身份、单位、来源或可知时间无效');
  }
  // Pre-existing archives have no per-factor receipts. Preserve their
  // immutable fingerprints without inventing clocks for retrospective use.
  if(row.factorEvidence!==undefined){
   if(!row.factorEvidence||Object.keys(row.factorEvidence).length!==defs.length)throw Error('冻结因子证据覆盖不足');
   for(const f of defs){
    const saved=row.factorEvidence[f.id];
    const proof=normalizeFactorObservation(saved,{feed:data.feed,symbol:row.symbol,cutoff:row.signalAt});
    if(!proof||row.signalAt-proof.observedAt>86400000||hash(proof)!==hash(saved))throw Error('冻结因子证据来源或时点无效');
   }
  }
  for(const f of defs)
   if(!finite(row.values?.[f.id])||row.values[f.id]<0||row.values[f.id]>100)
    throw Error('因子冻结样本分数无效');
 }
 return data;
}
/**
 * Check each 1/5/20/60-day status against its actual observation date.
 * A self-signed SHA cannot turn future outcomes or missing prices into H5 data.
 */
function validateForwardWindowChronology(record,asOf){
 if(!Array.isArray(record?.windows)||record.windows.length!==4||
    !day(record.signalDate))throw Error('远期观察窗口日期或数量无效');
 let lastTarget=null,calendarExhausted=false;
 for(const w of record.windows){
  if(!w||typeof w.status!=='string')
   throw Error('远期观察窗口状态无效');
  if(w.status==='calendar-incomplete'){
   if(w.targetDate!==null||w.priceReturnPct!==null)
    throw Error('日历未覆盖的远期窗口不得有目标日或收益');
   calendarExhausted=true;
   continue;
  }
  if(calendarExhausted||!day(w.targetDate)||
     w.targetDate<=record.signalDate||
     (lastTarget!==null&&w.targetDate<=lastTarget))
   throw Error('远期观察窗口目标日期不递增或早于信号日');
  lastTarget=w.targetDate;
  if(w.status==='pending'){
   if(w.targetDate<=asOf||w.priceReturnPct!==null)
    throw Error('已到期窗口不能伪装待观察，待观察不能带收益');
  }else if(['observed','missing-or-suspended','corporate-action-unresolved'].includes(w.status)){
   if(w.targetDate>asOf)throw Error('未来交易日未到期的远期窗口不能伪装成熟');
   if(w.status==='observed'){
    if(!finite(w.priceReturnPct)||w.priceReturnPct<=-100)
     throw Error('成熟窗口收益无效');
   }else if(w.priceReturnPct!==null){
    throw Error('未成熟记录缺价停牌或公司行为未解决不得附带收益（不能填零）');
   }
  }else throw Error('未知远期观察窗口状态');
 }
}
function verifyAndJoin(frozen,report,now){
 const data=verifyEpisode(frozen,now);
 if(!report||report.mode!=='forward-signal-price-observation'||
    report.cohortFingerprint!==data.cohortFingerprint||
    report.feed?.source!=='imported'||hash(report.feed)!==hash(data.priceFeed)||
    report.canTrade!==false||report.verifiedLive!==false||
    report.prospectiveCertified!==false||report.executionSimulated!==false||
    !day(report.asOf)||report.asOf<data.signalDay||
    !/^[a-f0-9]{64}$/.test(report.marketFingerprint)||
    !Number.isSafeInteger(report.observedAt)||report.observedAt>now||
    report.observedAt<Date.parse(report.asOf+'T16:00:00+08:00')||
    !Array.isArray(report.records)||report.records.length!==data.features.length)
  throw Error('远期观察与冻结因子来源或时间不一致');
 auditForwardRules(report); // Revalidate the source record count and 1/5/20/60 protocol.
 const records=new Map();
 for(const r of report.records){
  if(records.has(r.signalId))throw Error('重复远期信号');
  records.set(r.signalId,r);
 }
 return data.features.map(x=>{
  const r=records.get(x.signalId),w=r?.windows?.[1];
  if(!r||r.symbol!==x.symbol||r.signalDate!==x.signalDate||
     r.baselineClose!==x.baselineClose||!w||w.tradingDays!==HORIZON)
   throw Error('远期观察记录与原始因子快照不一致');
  validateForwardWindowChronology(r,report.asOf);
  if(w.status==='observed')
   return {...x,targetDate:w.targetDate,returnPct:w.priceReturnPct};
  return {...x,targetDate:null,returnPct:null};
 });
}
function ranks(xs){
 const ordered=xs.map((v,i)=>({v,i})).sort((a,b)=>a.v-b.v);
 const result=new Array(xs.length);
 for(let i=0;i<ordered.length;){
  let j=i+1;
  while(j<ordered.length&&ordered[j].v===ordered[i].v)j++;
  const avg=(i+j-1)/2;
  for(let k=i;k<j;k++)result[ordered[k].i]=avg;
  i=j;
 }
 return result;
}
function correlation(xs,ys){
 if(xs.length<5||xs.length!==ys.length)return null;
 const a=ranks(xs),b=ranks(ys),n=a.length;
 const am=a.reduce((x,y)=>x+y,0)/n,bm=b.reduce((x,y)=>x+y,0)/n;
 let covariance=0,aa=0,bb=0;
 for(let i=0;i<n;i++){const x=a[i]-am,y=b[i]-bm;covariance+=x*y;aa+=x*x;bb+=y*y;}
 return aa>0&&bb>0?covariance/Math.sqrt(aa*bb):null;
}
function dailyIC(days,ids,weights){
 const perDay=[];
 for(const day of days){
  const records=day.rows;
  if(records.length<5)continue;
  const sumWeights=ids.reduce((s,id)=>s+weights[id],0);
  const scores=records.map(r=>ids.reduce((s,id)=>s+r.values[id]*weights[id],0)/sumWeights);
  const ic=correlation(scores,records.map(r=>r.returnPct));
  if(ic!==null)perDay.push(ic);
 }
 return {days:perDay.length,meanIC:perDay.length?
  perDay.reduce((a,b)=>a+b,0)/perDay.length:null};
}
function factorIC(days,id){
 const results=[];
 for(const day of days){
  const ic=correlation(day.rows.map(x=>x.values[id]),day.rows.map(x=>x.returnPct));
  if(ic!==null)results.push(ic);
 }
 return {days:results.length,meanIC:results.length?
   results.reduce((a,b)=>a+b,0)/results.length:null};
}
/**
 * Prevent repeat observations of one symbol from acting like independent
 * training evidence while an earlier 5-session outcome is still unresolved.
 * This thins only the research IC sample; the original frozen signals and
 * forward-observation records remain untouched and auditable.
 */
function selectNonOverlappingMaturedCrossSections(sorted){
 const seenUntil=new Map(),used=new Set(),observed=[];
 let excludedOverlappingRows=0,excludedDuplicateSameDayRows=0;
 for(const e of sorted){
  const counts=new Map();
  for(const row of e.rows)counts.set(row.symbol,(counts.get(row.symbol)||0)+1);
  const candidates=[];
  for(const row of e.rows){
   if(row.returnPct===null)continue; // Pending is never a zero return.
   if(counts.get(row.symbol)!==1){excludedDuplicateSameDayRows++;continue;}
   if(seenUntil.has(row.symbol)&&seenUntil.get(row.symbol)>=e.day){
    excludedOverlappingRows++;
    continue;
   }
   candidates.push(row);
  }
  // An IC cross-section requires 5 independent symbols with the same
  // matured target date. Otherwise do not consume any symbol's window.
  if(candidates.length<5||new Set(candidates.map(r=>r.targetDate)).size!==1)
   continue;
  for(const row of candidates)seenUntil.set(row.symbol,row.targetDate);
  used.add(e.day);
  observed.push({day:e.day,rows:candidates,targetDate:candidates[0].targetDate,
   featureCapturedAt:e.features.capturedAt,
   regime:e.features.marketRegime?.regime||'unknown',
   sizePartition:buildSizePartition(e.rows,{provider:e.features.feed?.provider,datasetId:e.features.feed?.datasetId,signalDay:e.day})});
 }
 return {used,observed,excludedOverlappingRows,excludedDuplicateSameDayRows};
}
/**
 * An unsuccessful challenger has already viewed its holdout. Its immutable
 * research report therefore consumes that holdout even without an accepted
 * new shadow version. A restarted worker supplies the last sealed trial.
 */
// A sealed report must cover its complete declared observation prefix.
// Merely checking every provided pair accepts an empty or truncated list.
function sealedObservationPrefixMatches(report,sorted){
 const prefix=report?.observedFingerprints,end=report?.lastObservationDay;
 if(!day(end)||!Array.isArray(prefix)||!prefix.length||prefix.length>sorted.length||
    sorted[prefix.length-1]?.day!==end)return false;
 return prefix.every((pair,i)=>hash(pair)===hash([sorted[i].featureFingerprint,sorted[i].marketFingerprint]));
}
// Reconstruct the ORIGINAL test boundary at the claimed transition date,
// not today's later rolling split. The non-overlapping observation prefix
// has already been selected from the authenticated original episodes.
function historicalMonitoringTest(sorted,observed,through,acceptedDay){
 const n=sorted.findIndex(e=>e.day===through)+1;
 if(!n)return [];
 const testStart=Math.floor(n*.56)+5+Math.floor(n*.16)+5;
 const days=new Set(sorted.slice(testStart,n).map(e=>e.day));
 return observed.filter(e=>days.has(e.day)&&e.day>acceptedDay);
}
// A matching archive fingerprint alone cannot establish research authority.
// The historical report predating review timestamps may be inspected, but
// never supply an invented reviewedAt or authorization to the rollback path.
function shadowArchiveConsistent(report,now,sorted){
 const {researchBoundary}=require('./factor-research-boundary');
 const {historicalReceiptOK}=require('./historical-market-receipt');
 const review=report.factorPromotionReview,audit=report.trialAudit;
 const when=review?.reviewedAt??now;
 const recovery=report.cooldown?.recovery;
 const research=layer=>researchBoundary(layer)&&(when==null||historicalReceiptOK(layer,when))&&
  ['productionStrategyChanged','verifiedLive','prospectiveCertified','causalEffectProven',
   'independentEconomicValueVerified'].every(k=>!Object.hasOwn(layer,k)||layer[k]===false)&&
  (!Object.hasOwn(layer,'shadowOnly')||layer.shadowOnly===true);
 if(!research(report)||[review,audit,report.preregistration,report.globalTrialBudget,
   report.cooldown,recovery,recovery?.firstBlock,recovery?.secondBlock,report.shadowDecay,report.holdout]
   .some(v=>v!=null&&!research(v)))return false;
 if(audit&&Object.hasOwn(audit,'previousAcceptedFingerprint')&&
    audit.previousAcceptedFingerprint!==report.previousFingerprint)return false;
 if(!Object.hasOwn(report,'factorPromotionReview'))return true;
 if(!review||!audit||review.requiresOriginalHumanApproval!==true||
    !Array.isArray(review.approvedUses)||review.approvedUses.length||
    review.candidateFingerprint!==audit.candidateFingerprint||review.packFingerprint!==report.packFingerprint||
    review.trialStatus!==audit.status||review.preregistrationStatus!==report.preregistration?.status||
    review.holdoutFirstDay!==audit.firstHoldoutDay||review.holdoutLastDay!==audit.lastHoldoutDay||
    review.originalShadowOutcome!==(report.status==='shadow-updated'?'shadow-updated':'shadow-unchanged'))return false;
 if(!['inputsObservedAt','reviewedAt','rollbackReviewSuggested'].some(k=>Object.hasOwn(review,k)))return true;
 try{require('./shadow-rollback-executor').validateArchivedShadowReview(report);}
 catch{return false;}
 if(now!=null&&review.reviewedAt>now)return false;
 if(sorted){
  const prefix=sorted.slice(0,report.observedFingerprints?.length);
  if(review.inputsObservedAt!==Math.max(...prefix.map(x=>x.marketObservedAt)))return false;
 }
 return true;
}

// Coverage fields were added later. Compare every original statistic,
// including both five-day blocks, without editing a legacy report.
function monitoringResultMatches(saved,actual){
 if(!saved||typeof saved!=='object'||Array.isArray(saved))return false;
 return Object.entries(actual).every(([key,value])=>{
  if(!Object.hasOwn(saved,key)&&['missingDays','coverageComplete'].includes(key))return true;
  if(key==='windowDays'&&!Object.hasOwn(saved,key)&&Object.hasOwn(actual,'recovered'))return true;
  return value!==null&&typeof value==='object'?
   monitoringResultMatches(saved[key],value):saved[key]===value;
 });
}
// Legacy recovery receipts contained only assessedDays. Later summaries
// also declare window length, missing observations and coverage.
function observationCountsMatch(row,recovery){
 const {windowDays,assessedDays}=row;
 if(!Number.isSafeInteger(assessedDays)||assessedDays<0||assessedDays>10)return false;
 if(!Object.hasOwn(row,'windowDays'))return recovery&&
  !Object.hasOwn(row,'missingDays')&&!Object.hasOwn(row,'coverageComplete');
 return Number.isSafeInteger(windowDays)&&windowDays>=assessedDays&&windowDays<=10&&
  (!Object.hasOwn(row,'missingDays')||row.missingDays===windowDays-assessedDays)&&
  (!Object.hasOwn(row,'coverageComplete')||row.coverageComplete===(assessedDays===(recovery?10:windowDays)));
}
// Restart and health reads have only the sealed summary. Check the
// declarations before a preregistration/budget skip. The full episode
// consumer below independently recomputes both observation windows.
function monitoringArchiveConsistent(report,previous,now,sorted){
 if(!shadowArchiveConsistent(report,now,sorted))return false;
 const gate=report.cooldown,recovery=gate?.recovery;
 const recovered=report.status==='shadow-recovered';
 if(report.shadowDecay&&!observationCountsMatch(report.shadowDecay,false))return false;
 if(gate&&(!['active','recovered'].includes(gate.phase)||
    gate.sourceAcceptedFingerprint!==previous.fingerprint||
    !day(gate.alertDay)||gate.alertDay<=previous.lastObservationDay||
    gate.alertDay>report.lastObservationDay||
    (gate.phase==='active'?gate.recoveryDay!==null:
     !day(gate.recoveryDay)||gate.recoveryDay<=gate.alertDay||gate.recoveryDay>report.lastObservationDay)))return false;
 // A second alert after a recovery is emitted as paused-shadow-cooldown,
 // with a fresh alert day and no recovery observations yet.
 const newAlert=gate?.phase==='active'&&gate.alertDay===report.lastObservationDay;
 if(newAlert&&recovered)return false;
 if(report.status==='paused-shadow-decay'||newAlert){
  if(gate&&(gate.phase!=='active'||gate.alertDay!==report.lastObservationDay||recovery!=null))return false;
  if(report.shadowDecay&&report.shadowDecay.alert!==true)return false;
 }else if(!gate||recovered!==(gate.phase==='recovered'&&gate.recoveryDay===report.lastObservationDay))return false;
 if(recovery){
  if(recovery.recovered!==(gate.phase==='recovered')||recovery.requiredDays!==10||
     !observationCountsMatch(recovery,true))return false;
  if(recovery.recovered&&(recovery.assessedDays!==10||recovery.coverageComplete===false||
     ![recovery.firstBlock,recovery.secondBlock].every(b=>b?.days===5&&b.passed===true)))return false;
 }
 // Reduced historical summaries can still describe the latest gate. They
 // cannot authorize evolution without the full observation prefix.
 if(!Object.hasOwn(report,'observedFingerprints')&&!report.trialAudit&&!report.shadowWeights)return true;
 const ids=previous.factorIds;
 return Array.isArray(ids)&&report.version===previous.version&&report.shadowWeightsChanged===false&&
  !!report.shadowWeights&&Object.keys(report.shadowWeights).length===ids.length&&
  ids.every(id=>report.shadowWeights[id]===previous.shadowWeights?.[id])&&
  report.pausedForShadowDecay===!recovered&&report.rollbackReviewSuggested===!recovered&&
  report.holdout?.candidateEvaluated!==true&&
  (!report.globalTrialBudget||report.globalTrialBudget.consumedThisRun===false)&&
  (!report.trialAudit||report.trialAudit.status==='not-evaluated')&&
  (report.status==='paused-shadow-decay'||newAlert||!!recovery);
}
function cooldownEvidenceMatches(report,gate,previous,sorted,observed,ids,officialWeights,acceptedWeights,now){
 if(!gate||!monitoringArchiveConsistent(report,previous,now,sorted))return false;
 const at=when=>historicalMonitoringTest(sorted,observed,when,previous.lastObservationDay);
 const current=assessShadowDecay(at(report.lastObservationDay),ids,officialWeights,acceptedWeights,dailyIC);
 if(!monitoringResultMatches(report.shadowDecay,current))return false;
 const alert=gate.alertDay===report.lastObservationDay?current:
  assessShadowDecay(at(gate.alertDay),ids,officialWeights,acceptedWeights,dailyIC);
 if(!alert.alert)return false;
 if(gate.alertDay===report.lastObservationDay)return gate.recovery==null;
 const through=gate.phase==='recovered'?gate.recoveryDay:report.lastObservationDay;
 const recovery=assessShadowRecovery(at(through).filter(row=>row.day>gate.alertDay),
  ids,officialWeights,acceptedWeights,dailyIC);
 return recovery.recovered===(gate.phase==='recovered')&&
  monitoringResultMatches(gate.recovery,recovery);
}
function verifyPreviousTrial(previousTrial,previous,sorted,ids,feed,now){
 if(previousTrial===null)return {cutoff:previous?.lastObservationDay||null,
  count:0,priorFingerprint:null};
 const {fingerprint,...contents}=previousTrial||{};
 const audit=contents.trialAudit;
 const legacy=!audit&&['shadow-retained','paused-market-shock'].includes(contents.status);
 const cutoff=legacy?contents.lastObservationDay:audit?.lastHoldoutDay;
 const expectedParent=previous?.fingerprint||null;
 const sameEvidence=sealedObservationPrefixMatches(contents,sorted);
 if(typeof fingerprint!=='string'||fingerprint!==hash(contents)||
    contents.mode!==MODEL||contents.previousFingerprint!==expectedParent||
    !['shadow-retained','shadow-updated','paused-market-shock'].includes(contents.status)||
    contents.packFingerprint!==PACK_HASH||
    hash(contents.factorIds)!==hash(ids)||hash(contents.feed)!==hash(feed)||
    contents.canTrade!==false||contents.productionWeightsChanged!==false||
    !sameEvidence||!shadowArchiveConsistent(contents,now,sorted)||!day(cutoff)||
    cutoff<= (previous?.lastObservationDay||'0000-00-00')||
    cutoff>contents.lastObservationDay||
    contents.lastObservationDay>sorted.at(-1).day||
    (!legacy&&(
     audit.schemaVersion!==1||audit.status!=='consumed'||
     !day(audit.firstHoldoutDay)||audit.firstHoldoutDay>cutoff||
     !Number.isSafeInteger(audit.trialNumber)||audit.trialNumber<1||
     !Number.isSafeInteger(audit.holdoutDays)||audit.holdoutDays<5||
     typeof audit.candidateFingerprint!=='string'||
     !/^[0-9a-f]{64}$/.test(audit.candidateFingerprint))))
  throw Error('历史试验账本完整性或样本血缘无效，拒绝重复优化');
 return {cutoff,count:legacy?1:audit.trialNumber,
  priorFingerprint:fingerprint};
}
const modelFingerprint=data=>hash(data);
function baseResult(status,details){
 const payload={schemaVersion:1,mode:MODEL,status,shadowOnly:true,canTrade:false,
  productionWeightsChanged:false,productionStrategyChanged:false,
  autoPromotion:false,verifiedLive:false,prospectiveCertified:false,
  causalEffectProven:false,...details};
 return {...payload,fingerprint:modelFingerprint(payload)};
}
/**
 * Epochs are consumed in trading-date order, with a five-session purge between
 * training, validation and final untouched test. Research updates are bounded
 * by +/-8% of the previous shadow weights and require two positive holdouts.
 */
function evolveShadowFactors(episodes,{now=Date.now(),previous=null,
 previousCooldown=null,previousTrial=null,trialBudget=null,
 preRegistration=null,requirePreRegistration=false,marketContext}={}){
 if(!Number.isSafeInteger(now)||now<=0||!Array.isArray(episodes)||
    episodes.length<36||episodes.length>400)throw Error('至少需要36个连续批次的前瞻研究证据');
 const sorted=episodes.map(e=>{
  const data=verifyEpisode(e?.features,now);
  return {day:data.signalDay,features:data,rows:verifyAndJoin(e.features,e.report,now),
   featureFingerprint:e.features.fingerprint,featureCapturedAt:data.capturedAt,
   marketFingerprint:e.report.marketFingerprint,marketObservedAt:e.report.observedAt};
 }).sort((a,b)=>a.day.localeCompare(b.day));
 const days=new Set(sorted.map(x=>x.day));
 if(days.size!==sorted.length)throw Error('同一天只能有一个不可变训练批次');
 const ids=sorted[0].features.factors.map(x=>x.id);
 const defs=sorted[0].features.factors;
 const feed=sorted[0].features.feed;
 for(const e of sorted){
  if(hash(e.features.factors)!==hash(defs)||hash(e.features.feed)!==hash(feed)||
     hash(e.features.priceFeed)!==hash(sorted[0].features.priceFeed))
   throw Error('跨批次因子定义或供应商数据集不一致');
 }
 const {observed,excludedOverlappingRows,excludedDuplicateSameDayRows}=
  selectNonOverlappingMaturedCrossSections(sorted);
 const n=sorted.length,trainEnd=Math.floor(n*.56),validStart=trainEnd+5,
   validEnd=validStart+Math.floor(n*.16),testStart=validEnd+5;
 // Cut on original trading sessions, including days without a mature cohort.
 const byDay=new Map(observed.map(row=>[row.day,row]));
 const segment=(start,end)=>sorted.slice(start,end).map(e=>byDay.get(e.day)).filter(Boolean);
 const train=segment(0,trainEnd),valid=segment(validStart,validEnd),test=segment(testStart,n);
 if(testStart>=n||train.length<15||valid.length<5||test.length<5||
    train.some(x=>x.targetDate>=valid[0].day)||
    valid.some(x=>x.targetDate>=test[0].day))
  throw Error('样本不足或未来收益窗口重叠，拒绝训练');
 const trainingEnd=train.at(-1).day;
 let oldWeights=Object.fromEntries(defs.map(f=>[f.id,f.baseWeight]));
 let version=1,previousFingerprint=null,noNewTrainingWindow=false;
 if(previous!==null){
  const {fingerprint,...contents}=previous;
  // A valid unchanged training window is a normal skip; an invalid sealed
  // accepted parent is a hard failure. Never conflate those two conditions.
  if(fingerprint!==hash(contents)||contents.mode!==MODEL||
     contents.status!=='shadow-updated'||contents.packFingerprint!==PACK_HASH||
     hash(contents.factorIds)!==hash(ids)||hash(contents.feed)!==hash(feed)||
     !Number.isSafeInteger(contents.version)||contents.version<1||
     !day(contents.trainingEnd)||!day(contents.lastObservationDay)||
     contents.productionWeightsChanged!==false||contents.canTrade!==false)
   throw Error('上一个沙盒模型完整性或血缘无效，拒绝继续学习');
  if(contents.trainingEnd>trainingEnd||
     contents.lastObservationDay>sorted.at(-1).day)
   throw Error('历史研究证据时间倒退，拒绝继续学习');
  if(!contents.shadowWeights||ids.some(id=>!finite(contents.shadowWeights[id])))
   throw Error('历史研究权重无效');
  // Earlier data used to accept a shadow version must remain unchanged.
  if(!sealedObservationPrefixMatches(contents,sorted))
   throw Error('已有因子模型的历史冻结证据被替换或回写');
  if(!shadowArchiveConsistent(contents,now,sorted))
   throw Error('上一个沙盒模型的审阅或研究权限无效');
  // Audit every sealed historical observation before a no-op same-day
  // skip; otherwise rewritten evidence could hide behind the skip path.
  // Preserve the no-op state, but authenticate any previous rejected
  // trial and cooldown before letting the worker skip this calendar.
  noNewTrainingWindow=contents.trainingEnd===trainingEnd||
   contents.lastObservationDay===sorted.at(-1).day;
  oldWeights=Object.fromEntries(ids.map(id=>[id,previous.shadowWeights[id]]));
  for(const f of defs)if(oldWeights[f.id]<f.baseWeight*.5||oldWeights[f.id]>f.baseWeight*1.5)
   throw Error('旧研究权重越过边界');
  version=previous.version+1;previousFingerprint=previous.fingerprint;
 }
 // Audit the entire spent-holdout lineage before even a harmless no-op.
 const trialLineage=verifyPreviousTrial(previousTrial,previous,sorted,ids,feed,now);
 // The newest immutable cooldown report is as important as the latest
 // accepted model. Check its complete historical evidence lineage before
 // trusting a cooldown release or using a previously seen test window.
 if(previousCooldown!==null){
  const {fingerprint,...payload}=previousCooldown||{};
  // Older sealed PR #77 alerts had no cooldown field yet. Reconstruct only
  // the strict ACTIVE state from their authenticated alert day; never treat
  // the missing field as permission to resume learning.
  const gate=previousCooldown?.cooldown||
   (previousCooldown?.status==='paused-shadow-decay'?
    {phase:'active',alertDay:previousCooldown.lastObservationDay,recoveryDay:null,
     sourceAcceptedFingerprint:previous?.fingerprint}:null);
  if(!previous||fingerprint!==hash(payload)||
     !['paused-shadow-decay','paused-shadow-cooldown','shadow-recovered'].includes(previousCooldown.status)||
     previousCooldown.mode!==MODEL||
     previousCooldown.previousFingerprint!==previous.fingerprint||
     previousCooldown.packFingerprint!==PACK_HASH||
     hash(previousCooldown.factorIds)!==hash(ids)||
     hash(previousCooldown.feed)!==hash(feed)||
     previousCooldown.canTrade!==false||
     previousCooldown.productionWeightsChanged!==false||
     !sealedObservationPrefixMatches(previousCooldown,sorted)||
     !cooldownEvidenceMatches(previousCooldown,gate,previous,sorted,observed,ids,
      Object.fromEntries(defs.map(f=>[f.id,f.baseWeight])),oldWeights,now))
   throw Error('历史衰减冷却证据或血缘无效，拒绝恢复学习');
  // Identical evidence must never manufacture a new cooldown transition.
  if(previousCooldown.lastObservationDay===sorted.at(-1).day){
   if(noNewTrainingWindow)throw Error('未增加新的训练时间窗');
   return previousCooldown;
  }
 }
 if(noNewTrainingWindow)throw Error('未增加新的训练时间窗');
 // A rejected candidate also consumes its own earlier holdout evidence.
 const icByFactor=Object.fromEntries(ids.map(id=>{
  const daily=train.map(d=>({day:d.day,regime:d.regime,
   ic:correlation(d.rows.map(x=>x.values[id]),d.rows.map(x=>x.returnPct))}))
   .filter(x=>x.ic!==null);
  return [id,assessFactorReliability(daily)];
 }));
 // Correlated inputs cannot count as two independent causes of predictive
 // information. Only already-frozen TRAINING ranks may suppress an
 // overrepresented factor. Neither future price data nor holdout returns
 // enter the redundancy estimate; promotion still requires independent OOS.
 const factorRedundancy=assessFactorRedundancy(train,ids,icByFactor);
 const suppressed=new Set(factorRedundancy.suppressedFactorIds);
 const proposal={};
 for(const f of defs){
  const baseAdjustment=icByFactor[f.id].suggestedWeightMultiplier;
  // Suppress a weak redundant factor's research uplift and softly shrink it
  // at most 2% per version. Do not touch the formal factor configuration.
  const adjustment=suppressed.has(f.id)?
   Math.min(baseAdjustment,factorRedundancy.conservativeShadowPenalty):
   baseAdjustment;
  proposal[f.id]=+clamp(oldWeights[f.id]*(1+adjustment),f.baseWeight*.5,f.baseWeight*1.5).toFixed(8);
 }
 // Previous model's test days are no longer untouched. Require five NEW
 // chronologically later mature holdout days for a later self-upgrade.
 const monitoringTest=previous?test.filter(d=>d.day>previous.lastObservationDay):test;
 // An ACTIVE cooldown observes the whole post-acceptance history to seek
 // ten recovery days; such reports cannot promote or consume a new trial.
 // Recovered reports awaiting fresh holdout days still require a committed
 // candidate. A paused status alone must not exempt them from registration.
 const cooldownMonitoring=previousCooldown!==null&&
  (previousCooldown.cooldown?.phase==='active'||
   (!previousCooldown.cooldown&&previousCooldown.status==='paused-shadow-decay'));
 const freshTest=cooldownMonitoring?monitoringTest:
  monitoringTest.filter(d=>(!trialLineage.cutoff||d.day>trialLineage.cutoff)&&
   (!preRegistration||preRegistration.mode===SEED_MODE&&preRegistration.latestFrozenSignalDay===null||
    d.day>preRegistration.latestFrozenSignalDay));
 if(freshTest.length<5)
  throw Error(previousTrial?'新增独立试验保留日不足，禁止复用已检验样本外数据':
   '新增独立样本外交易日不足，不能重复优化已看过的测试集');
 // A true prospective candidate is sealed BEFORE the first future signal
 // in this holdout. A hash created after inspecting outcomes is NOT proof.
 // Legacy direct research calls remain explicitly marked as unregistered.
 const registrationRequired=requirePreRegistration===true;
 let preregistration={status:'not-preregistered-legacy-research',
  canTrade:false,productionWeightsChanged:false};
 if(!cooldownMonitoring&&(preRegistration!==null||registrationRequired)){
  if(preRegistration===null)throw Error('候选预注册缺失，严格研究模式拒绝查看样本外结果');
  const preregFreshTest=previousCooldown?.cooldown?.phase==='recovered'?
   freshTest.filter(d=>d.day>previousCooldown.cooldown.recoveryDay):freshTest;
  if(preregFreshTest.length<5)
   throw Error('恢复后未达到5个事前注册的全新成熟保留日');
  preregistration=verifyPreregisteredCandidate(preRegistration,{
   sorted,ids,definitions:defs,packFingerprint:PACK_HASH,oldWeights,
   previousFingerprint:previous?.fingerprint||null,
   previousTrialFingerprint:previousTrial?.fingerprint||null,
   freshTest:preregFreshTest
  });
  // This choice was committed before the new signal, not optimized on
  // heldout outcomes. Its step and absolute ranges remain strictly bounded.
  for(const f of defs){
   const w=preRegistration.candidateWeights[f.id],old=oldWeights[f.id];
   if(!finite(w)||w<f.baseWeight*.5||w>f.baseWeight*1.5||
      w<old*.92-1e-7||w>old*1.08+1e-7)
    throw Error('预注册研究候选超出单轮或总权重范围');
   proposal[f.id]=w;
  }
 }else if(cooldownMonitoring&&registrationRequired){
  preregistration={status:'cooldown-monitoring-no-candidate-promoted',
   canTrade:false,productionWeightsChanged:false};
 }
 // Recovery observations are monitoring evidence, never candidate holdout evidence.
 const observedAfterRecovery=previousCooldown?.cooldown?.phase==='recovered'?
  freshTest.filter(d=>d.day>previousCooldown.cooldown.recoveryDay):freshTest;
 // Compare the already-accepted research weights against the immutable
 // original factor-pack baseline on NEW observations only. A persistent loss
 // pauses further research promotion and emits a rollback-review alert.
 // Never mutate the previously accepted model, formal weights or account.
 const officialWeights=Object.fromEntries(defs.map(f=>[f.id,f.baseWeight]));
 const shadowDecay=previous?
  assessShadowDecay(monitoringTest,ids,officialWeights,oldWeights,dailyIC):
  {status:'not-applicable-first-version',assessedDays:0,alert:false,
   rollbackReviewSuggested:false,canTrade:false,productionWeightsChanged:false};
 // State machine: alert -> active cooldown -> recovered (no weight
 // change) -> at least five MORE unseen mature holdout days -> eligible.
 // The recovery gate is evaluated only on evidence AFTER the alert date.
 const existingGate=previousCooldown?.cooldown||
  (previousCooldown?.status==='paused-shadow-decay'?
   {phase:'active',alertDay:previousCooldown.lastObservationDay,recoveryDay:null,
    sourceAcceptedFingerprint:previous.fingerprint}:null);
 let cooldown=null,postRecoveryHoldoutDays=0;
 let recovery=null,activeCooldown=false,recoveredNow=false;
 if(previous&&existingGate?.phase==='active'){
  const newRecoveryDays=monitoringTest.filter(d=>d.day>existingGate.alertDay);
  recovery=assessShadowRecovery(newRecoveryDays,ids,officialWeights,oldWeights,dailyIC);
  if(recovery.recovered){
   recoveredNow=true;
   cooldown={phase:'recovered',alertDay:existingGate.alertDay,
    recoveryDay:sorted.at(-1).day,sourceAcceptedFingerprint:previous.fingerprint,
    recovery};
  }else{
   activeCooldown=true;
   cooldown={phase:'active',alertDay:existingGate.alertDay,
    recoveryDay:null,sourceAcceptedFingerprint:previous.fingerprint,recovery};
  }
 }else if(previous&&shadowDecay.alert){
  activeCooldown=true;
  cooldown={phase:'active',alertDay:sorted.at(-1).day,
   recoveryDay:null,sourceAcceptedFingerprint:previous.fingerprint,
   recovery:null};
 }else if(previous&&existingGate?.phase==='recovered'){
  postRecoveryHoldoutDays=freshTest.filter(d=>d.day>existingGate.recoveryDay).length;
  if(postRecoveryHoldoutDays<5)activeCooldown=true;
  cooldown={...existingGate};
 }
 const shock=marketContext===undefined?null:assessMarketShock(marketContext,{asOf:now});
 const paused=shock?.deferLearningUpdate===true;
 const candidateChanged=ids.some(id=>proposal[id]!==oldWeights[id]);
 // Even a rejected or unchanged candidate has inspected the whole paired
 // holdout once. Persist its last used trading day and candidate identity in
 // an immutable model report; later trials must see five strictly NEW days.
 // Market-shock deferral does not erase already INSPECTED holdout scores:
 // changing only the market flag cannot buy a free second candidate trial.
 const consumed=!activeCooldown&&!recoveredNow;
 if(trialBudget!==null&&(
   !Number.isSafeInteger(trialBudget.maxTrials)||trialBudget.maxTrials!==6||
   !Number.isSafeInteger(trialBudget.windowTradingDays)||trialBudget.windowTradingDays!==90||
   !Number.isSafeInteger(trialBudget.usedTrials)||trialBudget.usedTrials<0||
   !Number.isSafeInteger(trialBudget.remainingTrials)||
   trialBudget.remainingTrials!==Math.max(0,6-trialBudget.usedTrials)||
   !day(trialBudget.windowStartDay)||
   trialBudget.asOfDay!==sorted.at(-1).day||
   trialBudget.status!==(trialBudget.remainingTrials?'budget-available':'budget-exhausted')))
  throw Error('全局研究预算协议或交易日不一致');
 // A pause-only audit may still record new mature observations even when
 // all trial slots are exhausted. Do not silently expend a new slot.
 if(consumed&&trialBudget&&trialBudget.remainingTrials===0)
  throw Error('全局研究试验预算已耗尽，候选不可再次查看样本外数据');
 // Monitoring may compare only the accepted and official baselines. An
 // uncharged challenger must not see per-day, style or ablation results.
 // Keep the number of available days separate from scored holdout days.
 const postRecoveryTest=consumed?observedAfterRecovery:[];
 const baselineValidation=dailyIC(valid,ids,oldWeights),
   evolvedValidation=dailyIC(valid,ids,proposal),
   baselineTest=dailyIC(postRecoveryTest,ids,oldWeights),
   evolvedTest=dailyIC(postRecoveryTest,ids,proposal);
 const validStability=pairedStability(valid,ids,oldWeights,proposal,dailyIC),
   testStability=postRecoveryTest.length>=5?
    pairedStability(postRecoveryTest,ids,oldWeights,proposal,dailyIC):
    {comparableDays:baselineTest.days,earlyDeltaIC:null,recentDeltaIC:null,
     positiveDayFractionPct:null,halfPeriodsConsistent:false};
 const validationDelta=finite(evolvedValidation.meanIC)&&finite(baselineValidation.meanIC)?evolvedValidation.meanIC-baselineValidation.meanIC:null,
   testDelta=finite(evolvedTest.meanIC)&&finite(baselineTest.meanIC)?evolvedTest.meanIC-baselineTest.meanIC:null;
 // Neither the recovery decision day nor a previous accepted model's holdout
 // can become "new" evidence for the next promotion.
 // Each immutable report retains the paired fixed-baseline / accepted /
 // proposed scores on truly fresh days. Previously consumed cooldown
 // recovery days are not eligible for renewed baseline certification.
 const modelComparison=compareShadowVersions(postRecoveryTest,ids,
  officialWeights,oldWeights,proposal,dailyIC);
 const sizeStyleComparison=compareSizeVersions(postRecoveryTest,ids,{original:officialWeights,accepted:oldWeights,proposed:proposal},dailyIC);
 // Do not infer that a changed factor added independent value merely
 // because the whole proposed model beat its predecessor. Paired
 // counterfactuals leave every other proposed weight fixed and revert
 // ONLY the factor under review to its previously accepted shadow value.
 // No parameter is retuned after reading validation/holdout outcomes.
 const factorMarginalContribution=assessFactorMarginalContribution({
  training:train,validation:valid,holdout:postRecoveryTest,ids,
  acceptedWeights:oldWeights,proposedWeights:proposal,score:dailyIC
 });
 const unseenReady=postRecoveryTest.length>=5;
 const postRecoveryStability=existingGate?.phase==='recovered'&&unseenReady?
  pairedStability(postRecoveryTest,ids,oldWeights,proposal,dailyIC):null;
 const postRecoveryBase=existingGate?.phase==='recovered'&&unseenReady?
  dailyIC(postRecoveryTest,ids,oldWeights):null;
 const postRecoveryEvolved=existingGate?.phase==='recovered'&&unseenReady?
  dailyIC(postRecoveryTest,ids,proposal):null;
 const postRecoveryGain=finite(postRecoveryBase?.meanIC)&&finite(postRecoveryEvolved?.meanIC)?
  postRecoveryEvolved.meanIC-postRecoveryBase.meanIC:null;
 const accepted=candidateChanged&&!paused&&!shadowDecay.alert&&
   !activeCooldown&&!recoveredNow&&unseenReady&&
   !factorMarginalContribution.blocksPromotion&&
   modelComparison.originalGatePassed&&
   validationDelta>0.002&&testDelta>0.002&&
   validStability.halfPeriodsConsistent&&testStability.halfPeriodsConsistent&&
   evolvedValidation.meanIC>0&&evolvedTest.meanIC>0&&
   (!postRecoveryStability||
    (postRecoveryGain>.002&&postRecoveryStability.halfPeriodsConsistent&&
     postRecoveryEvolved.meanIC>0));
 const weights=accepted?proposal:oldWeights;
 const globalTrialBudget=trialBudget?
  {...trialBudget,consumedThisRun:consumed,
   remainingAfterRun:Math.max(0,trialBudget.remainingTrials-(consumed?1:0))}:
  {status:'not-enforced-direct-research-call',consumedThisRun:consumed,
   canTrade:false,productionWeightsChanged:false};
 const trialAudit={schemaVersion:1,status:consumed?'consumed':'not-evaluated',
  trialNumber:trialLineage.count+(consumed?1:0),
  previousTrialFingerprint:trialLineage.priorFingerprint,
  previousAcceptedFingerprint:previous?.fingerprint||null,
  firstHoldoutDay:consumed?postRecoveryTest[0].day:null,
  lastHoldoutDay:consumed?postRecoveryTest.at(-1).day:null,
  holdoutDays:consumed?postRecoveryTest.length:0,
  candidateFingerprint:hash({factorIds:ids,oldWeights,proposal,trainingEnd}),
  reason:consumed?'candidate-evaluated-on-fresh-holdout':
   'cooldown-monitoring-not-a-promotion-trial',
  canTrade:false,productionWeightsChanged:false};
 return baseResult(accepted?'shadow-updated':recoveredNow?'shadow-recovered':
  activeCooldown?(shadowDecay.alert&&!existingGate?'paused-shadow-decay':'paused-shadow-cooldown'):
  paused?'paused-market-shock':shadowDecay.alert?'paused-shadow-decay':'shadow-retained',{
  version:accepted?version:previous?.version||0,packVersion:pack.version,
  packFingerprint:PACK_HASH,factorIds:ids,feed,trainingEnd,
  lastObservationDay:sorted.at(-1).day,previousFingerprint:accepted?previousFingerprint:
   previous?.fingerprint||null,
  trainDays:train.length,validationDays:valid.length,testDays:observedAfterRecovery.length,
  freshHoldoutOnly:previous!==null,
  marketRegimeDays:Object.fromEntries(['systemic-selloff','not-systemic-selloff','unknown']
   .map(label=>[label,train.filter(x=>x.regime===label).length])),
  excludedOrUnmaturedDays:sorted.length-observed.length,
  sampleIndependence:{eligibleCrossSectionDays:observed.length,
   excludedOverlappingRows,excludedDuplicateSameDayRows,
   overlappingOriginalSignalsPreserved:true,
   rule:'same-symbol-previous-target-before-new-signal'},
  horizonTradingDays:HORIZON,purgeSessions:5,
  factorLearning:icByFactor,factorRedundancy,
  validation:{baseline:baselineValidation,evolved:evolvedValidation,
   deltaIC:validationDelta,stability:validStability},
  holdout:{candidateEvaluated:consumed,baseline:baselineTest,evolved:evolvedTest,deltaIC:testDelta,
   stability:testStability,firstFreshDay:postRecoveryTest[0]?.day??null},
  shadowWeights:weights,proposedShadowWeights:proposal,
  shadowWeightsChanged:accepted,pausedForMarketShock:paused,
  pausedForShadowDecay:activeCooldown||shadowDecay.alert,
  rollbackReviewSuggested:activeCooldown||shadowDecay.rollbackReviewSuggested,
  shadowDecay,cooldown,modelComparison,sizeStyleComparison,factorMarginalContribution,trialAudit,
  factorPromotionReview:{candidateFingerprint:trialAudit.candidateFingerprint,packFingerprint:PACK_HASH,
   // lastObservationDay belongs to the signal and budget, not to a mature review.
   inputsObservedAt:Math.max(...episodes.map(e=>e.report.observedAt)),reviewedAt:now,
   rollbackReviewSuggested:activeCooldown||shadowDecay.rollbackReviewSuggested,
   preregistrationStatus:preregistration.status,trialStatus:trialAudit.status,
   holdoutFirstDay:trialAudit.firstHoldoutDay,holdoutLastDay:trialAudit.lastHoldoutDay,
   originalShadowOutcome:accepted?'shadow-updated':'shadow-unchanged',
   shadowResearchUse:accepted?'original-shadow-research-only':'not-approved-for-new-shadow-weights',
   approvedUses:[],independentEconomicValueVerified:false,requiresOriginalHumanApproval:true,
   canTrade:false,canNotify:false,productionWeightsChanged:false,
   note:'原影子晋级不等同正式批准；不复制权重到正式四体系。'},
  globalTrialBudget,preregistration,
  postRecoveryHoldoutDays,postRecoveryGainIC:postRecoveryGain,
  observedFingerprints:sorted.map(e=>[e.featureFingerprint,e.marketFingerprint]),
  limitations:['自报导入源与SHA无法独立认证历史先验性/行情来源',
   '在持有期重叠、幸存者偏差、股票相关性和多重检验未消除前不代表因果收益',
   '前瞻冻结、逐期样本外和实际交易费用/滑点仍须独立审计',
   '市场状态只使用信号发生时输入的未认证指数广度证据，无法证明宏观因果关系',
   '连续晋级必须有比上一已接受版本更晚的独立保留测试日',
   '晋级还需在同一新鲜保留集上显著优于固定原始因子权重，不允许仅相对上一弱版本略有改进',
   '因子冗余门禁只用训练期冻结分数估计相关性，不证明增量因果贡献；仅抑制可靠正向共线因子的研究增权',
   '每个因子调整须留下单独撤销其调权的反事实IC证据，稳定有害或不可比较时拒绝研究晋级；未证明因果独立性',
   '每次未暂停的候选评估都会占用不可复用的成熟保留日，即使晋级失败也记录试验次数和指纹',
   '启动研究进程时最多允许90个交易日观察窗内6次候选评估，跨旧成功和失败版本累计；本地调用需明确标为未启用全局预算',
   '事前候选权重承诺须早于新增保留集首日信号冻结；严格模式缺失预注册直接拒绝，旧兼容模式明确标记未预注册',
   '效果衰减提醒基于最新最多10个成熟样本，需进一步核对市场环境和统计不确定性',
   '衰减后必须有两个新的5日完整恢复块，恢复本身不提升研究权重；另需5个更新成熟日作下一次晋级验证',
   '只建议审查研究回退，不自动撤销既有研究档案，更不修改正式策略或账户',
   '仅研究沙盒自动进化，正式15因子/四套选股策略/模拟盘完全不变']
 });
}
module.exports={normalizeFactorObservation,freezeFeatureEpisode,evolveShadowFactors,verifyAndJoin,verifyEpisode,
 selectNonOverlappingMaturedCrossSections,shadowArchiveConsistent,monitoringArchiveConsistent};

// DTL 49.a/49.f consumer, wired into the original ablation experiment
// entry: paired with/without data-kind contribution. Caller-reported
// pairedDifferences alone are never accepted: each pair must carry its
// original with/without values, identity, dates, maturity and receipt
// hash, and the difference is recomputed here. Arms must share
// cohort/window/cost/horizon fingerprints and declare the exact
// with-vs-without-data-kind scope; subcondition ablation or any other
// scope stays unknown. Verdict stays unknown without QS minimum pairs.
// Descriptive only: no factor promotion or weight change is licensed.
function projectDataKindContribution({arms=[],qs=null,asOf=Date.now()}={}){
 const {sourceIds,validSourcePair}=require('./data-kind-paired-evidence');
 // Preserve the original two-kind archive and its missing-kind semantics.
 // Additional sources require revision-aware evidence and paired scores.
 const KINDS=Object.assign(Object.create(null),{'market-quote':'49.a','technical-pattern':'49.f'});
 if(Array.isArray(arms)&&arms.length<=100)for(const a of arms){
  if(typeof a?.dataKind==='string'&&Object.hasOwn(sourceIds,a.dataKind))KINDS[a.dataKind]=sourceIds[a.dataKind];
 }
 const fin=x=>typeof x==='number'&&Number.isFinite(x);
 const fp=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 const text=(x,n=160)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
 const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)
  &&Number.isFinite(Date.parse(x+'T00:00:00Z'))
  &&new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x;
 const stamp=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
 const base={schemaVersion:1,kind:'dtl-data-kind-contribution',originalConditions:Object.values(KINDS),
  asOf,canTrade:false,productionWeightsChanged:false,autoPromotion:false,contributionVerified:false};
 if(!Array.isArray(arms)||arms.length>100||!stamp(asOf))
  return {...base,status:'invalid',reason:'arms-over-budget-or-asof-invalid',results:[],
   nextAction:'provide-paired-originals-with-receipts'};
 const armKey=a=>JSON.stringify([a?.dataKind,a?.cohortFingerprint,a?.windowFingerprint,
  a?.costFingerprint,a?.horizonDays]);
 const seen=new Set(),dup=new Set();
 for(const a of arms){const k=armKey(a);
  if(seen.has(k))dup.add(k);else seen.add(k);}
 const results=arms.map(a=>{
  const unknown={dataKind:a?.dataKind??null,originalCondition:KINDS[a?.dataKind]??null,
   status:'unknown',pairedSamples:0,meanPairedDifferencePct:null,verdict:'unknown'};
  if(typeof a?.dataKind!=='string'||!KINDS[a.dataKind])return {...unknown,reason:'data-kind-not-in-original-scope'};
  if(dup.has(armKey(a)))return {...unknown,reason:'duplicate-arm-identity'};
  if(a.scope!=='with-vs-without-data-kind')
   return {...unknown,reason:'scope-not-with-vs-without-data-kind',
    claimedPairs:Array.isArray(a.pairs)?a.pairs.length
     :Array.isArray(a.pairedDifferences)?a.pairedDifferences.length:0};
  if(!fp(a.cohortFingerprint)||!fp(a.windowFingerprint)||!fp(a.costFingerprint)
     ||!Number.isSafeInteger(a.horizonDays)||a.horizonDays<1||a.horizonDays>250
     ||!text(a.source)||!Array.isArray(a.pairs)||a.pairs.length>100000)
   return {...unknown,reason:'shared-basis-or-paired-originals-missing',
    claimedPairs:Array.isArray(a.pairedDifferences)?a.pairedDifferences.length:0};
  const pairIds=new Set(),sampleIds=new Set(),diffs=[],seenBases=new Map();let invalid=0;
  for(const pair of a.pairs){
   const sampleKey=JSON.stringify([pair?.symbol,pair?.signalDate]);
   const ok=pair&&text(pair.pairId,180)&&!pairIds.has(pair.pairId)
    &&/^\d{6}$/.test(pair.symbol||'')&&validDay(pair.signalDate)
    &&validDay(pair.targetDate)&&pair.targetDate>pair.signalDate
    &&stamp(pair.outcomeKnownAt)
    &&pair.outcomeKnownAt>=Date.parse(pair.targetDate+'T15:10:00+08:00')
    &&pair.outcomeKnownAt<=asOf&&fp(pair.receiptHash)
    &&fin(pair.withValuePct)&&fin(pair.withoutValuePct)
    &&Math.abs(pair.withValuePct)<=2000&&Math.abs(pair.withoutValuePct)<=2000
    &&!sampleIds.has(sampleKey)
    &&(pair.claimedDifferencePct==null
      ||(fin(pair.claimedDifferencePct)
        &&Math.abs(pair.claimedDifferencePct-(pair.withValuePct-pair.withoutValuePct))<=1e-9));
   if(!ok||(Object.hasOwn(sourceIds,a.dataKind)||Object.hasOwn(pair,'quality'))&&!validSourcePair(a,pair,seenBases,asOf)){invalid++;continue;}
   pairIds.add(pair.pairId);sampleIds.add(sampleKey);
   diffs.push(pair.withValuePct-pair.withoutValuePct);}
  if(invalid||!diffs.length)
   return {...unknown,reason:invalid?'paired-original-invalid-or-duplicate':'paired-originals-missing',
    invalidPairs:invalid,claimedPairs:a.pairs.length};
  const qsOk=Number.isSafeInteger(qs?.minPairs)&&qs.minPairs>0;
  const ready=qsOk&&diffs.length>=qs.minPairs;
  return {...unknown,status:'descriptive-only',
   cohortFingerprint:a.cohortFingerprint,windowFingerprint:a.windowFingerprint,
   costFingerprint:a.costFingerprint,horizonDays:a.horizonDays,source:a.source,
   pairedSamples:diffs.length,
   meanPairedDifferencePct:diffs.reduce((sum,x)=>sum+x,0)/diffs.length,
   positivePairs:diffs.filter(x=>x>0).length,negativePairs:diffs.filter(x=>x<0).length,
   flatPairs:diffs.filter(x=>x===0).length,
   verdict:ready?'descriptive-only':'unknown',
   reason:ready?null:'qs-min-pairs-not-met-or-not-declared'};});
 const present=new Set(results.map(r=>r.dataKind));
 const missingKinds=Object.keys(KINDS).filter(k=>!present.has(k));
 return {...base,status:results.some(r=>r.status==='descriptive-only')?'descriptive-only':'unknown',
  results,missingKinds,
  nextAction:missingKinds.length?'obtain-with-vs-without-paired-originals-for-'+missingKinds.join('-and-')
   :results.some(r=>r.verdict!=='descriptive-only')?'await-qs-min-pairs-and-valid-paired-originals'
   :'review-descriptive-contribution-with-qs-no-promotion',
  limitations:['配对差由原件with/without值重算，为描述性增量对照，未做多重比较/独立性校正',
   '数据源独立贡献裁定待QS与真实同窗配对样本，不触发因子晋级或调权']};
}
module.exports.projectDataKindContribution=projectDataKindContribution;

// DTL 80.j preparation assembly: form the data/factor incremental-value
// study from the original data-kind contribution consumer (49.a/49.f),
// retaining unknown/failed kinds. Independent contribution is never
// claimed here; that verdict stays with QS and real paired samples.
function projectDataFactorIncrementalStudy({contribution=null,arms=null,qs=null,asOf=Date.now()}={}){
 const source=Array.isArray(arms)?projectDataKindContribution({arms,qs,asOf}):contribution;
 const base={schemaVersion:1,kind:'dtl-data-factor-incremental-study',
  originalConditions:['80.j'],formed:true,independentContributionVerified:false,
  acceptanceRegistered:false,canTrade:false,autoPromotion:false,
  productionWeightsChanged:false};
 if(!source||source.kind!=='dtl-data-kind-contribution'||!Array.isArray(source.results))
  return {...base,status:'unknown',reason:'contribution-projection-not-supplied',
   kinds:[],missingKinds:['market-quote','technical-pattern']};
 const kinds=source.results.map(r=>({dataKind:r.dataKind??null,
  originalCondition:r.originalCondition??null,status:r.status,
  pairedSamples:r.pairedSamples??0,
  meanPairedDifferencePct:r.meanPairedDifferencePct??null,
  verdict:r.verdict??'unknown',reason:r.reason??null}));
 const present=new Set(kinds.filter(k=>k.status==='descriptive-only').map(k=>k.dataKind));
 return {...base,status:kinds.some(k=>k.status==='descriptive-only')?'descriptive-only':'unknown',
  kinds,missingKinds:['market-quote','technical-pattern'].filter(k=>!present.has(k)),
  unknownKinds:kinds.filter(k=>k.status!=='descriptive-only').map(k=>k.dataKind),
  limitations:['形成增量价值研究汇编不等于独立贡献已识别；失败/未知kind保留不删除',
   ...(source.limitations||[])]};
}
module.exports.projectDataFactorIncrementalStudy=projectDataFactorIncrementalStudy;
