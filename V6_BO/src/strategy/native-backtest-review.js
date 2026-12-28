'use strict';

const path=require('node:path');
const {SYSTEMS}=require('../core/independent-strategy-attribution');
const {summarizeReplayReturns,stratifyReplayOutcomes}=require('../core/strategy-evidence-replay');
const {auditHistoricalRosterCompleteness}=require('../core/historical-universe');
const {readIndex}=require('../core/close-shanghai-index');
const {localReviewContext}=require('../core/local-close-breadth');

const finite=x=>typeof x==='number'&&Number.isFinite(x);
const round=x=>Number(x.toFixed(4));
const mean=xs=>xs.length?round(xs.reduce((n,x)=>n+x/xs.length,0)):null;
const costKeys=['feeBps','slippageBps','sellTaxBps'];

function sameTrade(legs,sessions){
 const first=legs[0].opportunity;
 const window=sessions.get(legs[0].signalDate);
 if(!window||first.entryDate!==window.entryDate||first.exitDate!==window.exitDate)return false;
 return legs.every(({opportunity:o})=>o.status==='paper-estimate'&&finite(o.netReturnPct)&&o.netReturnPct> -100&&
  o.entryDate===first.entryDate&&o.exitDate===first.exitDate&&o.netReturnPct===first.netReturnPct&&
  costKeys.every(k=>finite(first.costAssumptions?.[k])&&first.costAssumptions[k]>=0&&
   first.costAssumptions[k]<=1000&&o.costAssumptions?.[k]===first.costAssumptions[k]));
}

function comparableOpportunities(records,dates){
 const sessions=new Map(dates.slice(0,-2).map((d,i)=>[d,{entryDate:dates[i+1],exitDate:dates[i+2]}]));
 const groups=new Map();
 for(const row of records){
  const key=JSON.stringify([row.symbol,row.signalDate]),legs=groups.get(key)||[];
  legs.push(row);groups.set(key,legs);
 }
 const counts={opportunities:groups.size,unknownDecisions:0,receiptUnavailable:0,executionUnavailable:0,conflictingExecution:0,
  missingVersion:0,comparable:0,coTriggered:0,singleTriggered:0,noPass:0};
 const rows=[];
 for(const legs of groups.values()){
  if(legs.length!==SYSTEMS.length||SYSTEMS.some(id=>legs.filter(r=>r.system===id).length!==1)||
     legs.some(r=>!['pass','fail'].includes(r.verdict))){
   counts.unknownDecisions++;continue;
  }
  if(legs.some(r=>r.receipt?.status!=='declared-before-entry')){
   counts.receiptUnavailable++;continue;
  }
  if(legs.some(r=>r.opportunity?.status!=='paper-estimate')){
   counts.executionUnavailable++;continue;
  }
  if(legs.some(r=>typeof r.evaluatorVersion!=='string'||!r.evaluatorVersion.trim())){
   counts.missingVersion++;continue;
  }
  if(!sameTrade(legs,sessions)){
   counts.conflictingExecution++;continue;
  }
  const passed=legs.filter(r=>r.verdict==='pass').map(r=>r.system);
  const {symbol,signalDate,opportunity:{entryDate,exitDate,netReturnPct}}=legs[0];
  const costs=costKeys.map(k=>legs[0].opportunity.costAssumptions[k]);
  rows.push({symbol,signalDate,entryDate,exitDate,netReturnPct,passed,costs});
  counts.comparable++;
  counts[passed.length>1?'coTriggered':passed.length===1?'singleTriggered':'noPass']++;
 }
 return {counts,rows};
}

function summarizeResonance(records,dates){
 const {counts,rows}=comparableOpportunities(records,dates);
 const byDate=new Map(),versionSets=new Map(SYSTEMS.map(k=>[k,new Set()]));
 for(const r of records)if(typeof r.evaluatorVersion==='string'&&r.evaluatorVersion.trim())versionSets.get(r.system)?.add(r.evaluatorVersion);
 // Freeze one comparison date at a time. Each single arm uses the same
 // date, execution window and costs. Aggregate within date before averaging.
 for(const row of rows){
  const key=JSON.stringify([row.signalDate,row.entryDate,row.exitDate]);
  if(!byDate.has(key))byDate.set(key,[]);
  byDate.get(key).push(row);
 }
 // A date is the equal-weight unit. Do not select the first cost regime
 // or pair a cheap basket with an expensive control on that date.
 const conflictingCostDates=[];
 for(const [key,items] of byDate){
  if(new Set(items.map(x=>JSON.stringify(x.costs))).size===1)continue;
  conflictingCostDates.push(items[0].signalDate);
  byDate.delete(key);
 }
 conflictingCostDates.sort();
 const mixesVersions=[...versionSets.values()].some(v=>v.size>1);
 const comparisons=SYSTEMS.map(system=>{
  let lastExit=null,coCount=0,singleCount=0,overlappingWindowsSkipped=0;
  const paired=[];
  for(const items of [...byDate.values()].sort((a,b)=>a[0].signalDate.localeCompare(b[0].signalDate))){
   const co=items.filter(x=>x.passed.includes(system)&&x.passed.length>1);
   const single=items.filter(x=>x.passed[0]===system&&x.passed.length===1);
   if(!co.length||!single.length)continue;
   const {signalDate,entryDate,exitDate}=items[0];
   if(lastExit&&entryDate<=lastExit){overlappingWindowsSkipped++;continue;}
   lastExit=exitDate;coCount+=co.length;singleCount+=single.length;
   paired.push({signalDate,entryDate,exitDate,costAssumptions:Object.fromEntries(costKeys.map((k,i)=>[k,items[0].costs[i]])),coCount:co.length,singleCount:single.length,
    coReturnPct:mean(co.map(x=>x.netReturnPct)),singleReturnPct:mean(single.map(x=>x.netReturnPct))});
  }
  const coMean=mean(paired.map(x=>x.coReturnPct)),singleMean=mean(paired.map(x=>x.singleReturnPct));
  return {system,pairedDates:paired.length,coCount,singleCount,overlappingWindowsSkipped,coMean,singleMean,
   differencePctPoints:coMean===null||mixesVersions?null:round(coMean-singleMean),paired};
 });
 return {status:mixesVersions?'mixed-versions':comparisons.some(x=>x.pairedDates)?'descriptive-only':'no-comparable-pairs',
  counts,comparisons,conflictingCostDates,mixesVersions,versions:Object.fromEntries([...versionSets].map(([k,v])=>[k,[...v].sort()])),
  effectVerified:false,
  note:'每体系按同信号日、同开平仓日和成本比较共同触发与仅该策略触发。按日等权，剔除重叠交易窗口。样本可比仍不足以独立归因。'};
}

function marketStrata(records,index,dates){
 const rows=new Map(),previousSessions=new Map(dates.slice(1).map((d,i)=>[d,dates[i]]));
 if(index){
  for(let i=1;i<index.records.length;i++){
   const previous=index.records[i-1],current=index.records[i];
   if(previousSessions.get(current.tradeDate)!==previous.tradeDate)continue;
   const move=current.shanghaiClose-previous.shanghaiClose;
   rows.set(current.tradeDate,move>0?'index-up':move<0?'index-down':'index-flat');
  }
 }
 const measuredDates=[...new Set(records.map(r=>r.signalDate))];
 const dateCounts=new Map();
 for(const date of measuredDates){const key=rows.get(date)||'unknown';dateCounts.set(key,(dateCounts.get(key)||0)+1);}
 const signals=records.filter(r=>r.verdict==='pass');
 const observations=signals.map(r=>({symbol:r.symbol,signalDate:r.signalDate,system:r.system,
  netReturnPct:r.outcome.status==='paper-estimate'?r.outcome.netReturnPct:null,
  tradable:null,blocked:r.outcome.status==='blocked',environment:rows.get(r.signalDate)}));
 const strata=stratifyReplayOutcomes(observations).dimensions.environment||[];
 const byEnvironment=new Map();
 for(const row of observations){
  const env=row.environment||'unknown',key=env+'|'+row.system;
  if(!byEnvironment.has(key))byEnvironment.set(key,[]);
  byEnvironment.get(key).push(row);
 }
 const environments=['index-up','index-down','index-flat','unknown'].map(name=>{
  const stat=strata.find(s=>s.value===name),systems=Object.fromEntries(SYSTEMS.map(system=>{
   const candidates=byEnvironment.get(name+'|'+system)||[];
   const completed=candidates.filter(r=>finite(r.netReturnPct)).sort((a,b)=>a.netReturnPct-b.netReturnPct);
   const returns=completed.map(r=>r.netReturnPct);
   return [system,{signals:candidates.length,matured:completed.length,blocked:candidates.filter(r=>r.blocked).length,
    meanNetReturnPct:summarizeReplayReturns(returns,[]).meanNetReturnPct,
    winRatePct:stat?.bySystem[system]?.winRatePct??null,
    lossCount:returns.filter(x=>x<0).length,worstLoss:completed[0]?.netReturnPct<0?completed[0]:null}];
  }));
  return {name,dates:dateCounts.get(name)||0,signals:stat?.count??0,matured:stat?.matured??0,systems};
 });
 return {status:index?'retrospective-index-direction':'index-receipt-unavailable',environments,
  index:index?{symbol:index.symbol,source:index.source,receivedAt:index.retrievedAt,rawHash:index.rawHash,
   from:index.records[0].tradeDate,through:index.records.at(-1).tradeDate}:null,
  note:'市场分层采用上证指数当日收盘较前一交易日上涨、下跌或持平。批量回源用于事后分层，首次可知时点未确认。空组和未完成交易不计算收益。'};
}

function rosterReview(history,dataset,archive){
 const tradingDates=history.stocks[0].bars.map(b=>b.date);
 const calendar=history.rosterCalendar;
 const exactCalendar=Array.isArray(calendar)&&calendar.length===tradingDates.length&&
  calendar.every((date,i)=>date===tradingDates[i]);
 const result=exactCalendar&&dataset.rosterCompleteness||
  auditHistoricalRosterCompleteness(history.universeHistory??null,tradingDates,{asOf:history.asOf});
 return {status:result.status,scope:'provided-securities-and-dates',
  requestedDates:tradingDates.length,missingDates:result.missingDates,knownDates:result.dates,
  lateKnownRows:result.lateKnownRows,unexplainedEntryCount:result.unexplainedEntryCount??null,
  unexplainedExitCount:result.unexplainedExitCount??null,fullHistoricalUniverseVerified:false,
  listedSample:archive?{day:archive.breadth.day,source:archive.breadth.source,rosterCount:archive.breadth.total,
   quotedCount:archive.breadth.observed,knownAt:archive.breadth.knownAt}:null,
  note:'按原区间逐日核对名册、停牌和退市。收盘样本名册仅证明该批分母，无法补历时的证券主数据。'};
}

// Audit the native T+1 entry/T+2 exit protocol, not the configurable ledger.
// Count evaluations independently of whether any of them passed the strategy.
function reviewSplit(dates,replay){
 if(replay.splitDay==null)return null;
 const cut=replay.splitDate;
 if(!cut||dates[replay.splitDay]!==cut)throw Error('原策略样本外分界与交易日不符');
 const index=new Map(dates.map((date,i)=>[date,i]));
 const summary={splitDate:cut,lastTrainingExit:null,firstValidationSignal:null,groups:{}};
 for(const key of ['inSample','unassigned','outOfSample']){
  const records=replay.windows[key].records;
  const totals={evaluations:records.length,unknown:0,incompleteWindow:0,passed:0,estimated:0,losses:0};
  for(const row of records){
   const i=index.get(row.signalDate),exit=dates[i+2];
   if(i===undefined||!row.observedThrough||row.observedThrough>row.signalDate||
      (row.signalDate>=cut?'outOfSample':exit&&exit<cut?'inSample':'unassigned')!==key)
     throw Error('原策略观察时点或持有窗口越过分界');
   for(const leg of [row.opportunity,row.outcome]){
    if(leg?.status==='paper-estimate'&&(!exit||leg.entryDate!==dates[i+1]||leg.exitDate!==exit))
     throw Error('原策略估算与持有窗口不符');
   }
   if(key==='inSample'&&(!summary.lastTrainingExit||exit>summary.lastTrainingExit))summary.lastTrainingExit=exit;
   if(key==='outOfSample'&&(!summary.firstValidationSignal||row.signalDate<summary.firstValidationSignal))
    summary.firstValidationSignal=row.signalDate;
   if(!exit)totals.incompleteWindow++;
   if(row.verdict==='unknown')totals.unknown++;
   if(row.verdict==='pass')totals.passed++;
   if(row.outcome?.status==='paper-estimate'){
    const {netReturnPct,costAssumptions,entryDate,exitDate}=row.outcome;
    if(row.verdict!=='pass'||!finite(netReturnPct)||!costKeys.every(k=>finite(costAssumptions?.[k])&&costAssumptions[k]>=0))
     throw Error('纸面估算缺少成本或策略依据');
    totals.estimated++;
    if(netReturnPct<0){
     totals.losses++;
     if(!totals.worstLoss||netReturnPct<totals.worstLoss.netReturnPct)
      totals.worstLoss={system:row.system,symbol:row.symbol,signalDate:row.signalDate,entryDate,exitDate,netReturnPct,costAssumptions};
    }
   }
  }
  summary.groups[key]=totals;
 }
 return summary;
}

function reviewNativeBacktest(history,dataset,native,{index,roster}={}){
 const dates=history.stocks[0].bars.map(b=>b.date);
 const windows=Object.fromEntries(Object.entries(native.replay.windows).map(([key,value])=>
  [key,{market:marketStrata(value.records,index,dates),resonance:summarizeResonance(value.records,dates)}]));
 return {schemaVersion:1,mode:'native-backtest-scope-review',datasetFingerprint:native.dataFingerprint,
  canTrade:false,canTrain:false,canNotify:false,verifiedLive:false,eligibleForPromotion:false,
  executionBasis:'next-open to following open, proportional fees and slippage from native strategy replay',
  roster:rosterReview(history,dataset,roster),splitReview:reviewSplit(dates,native.replay),windows};
}

function readBacktestReviewArchive(day){
 if(!day)return {};
 const dirs=(process.env.V6_CLOSE_HISTORY_DIR||'').split(path.delimiter).filter(Boolean);
 return {index:dirs.length>0&&dirs.length<=3?readIndex(dirs,day,Date.now()):null,
  roster:localReviewContext({marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}},
   process.env.V6_LOCAL_BREADTH_DIR)};
}
module.exports={reviewNativeBacktest,readBacktestReviewArchive};
