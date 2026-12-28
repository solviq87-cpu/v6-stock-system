'use strict';
const {isDeepStrictEqual}=require('node:util');
const {FLAGS,digest}=require('./research-workspace-store');
const {conditionChanges,declaredObservationProblem,workspacePriceReceipt}=require('./research-workspace-decision');
const {describeTail,environmentEvidence}=require('./research-review-metrics');
const evaluationProtocol=require('./research-evaluation-protocol');
const {quoteUseEligibility,quoteObservationView}=require('./quote-observation-view');
const {returnDistribution}=require('./return-distribution');
const finite=x=>typeof x==='number'&&Number.isFinite(x),array=x=>Array.isArray(x)?x:[];
const average=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const round=x=>finite(x)?+x.toFixed(4):null;
const day=at=>new Date(at+28800000).toISOString().slice(0,10);
// Legacy archived observations can predate the current builder's validation.
// A later valid numeric price cannot erase explicit source/quality objections.
const unusableObservation=row=>!row||['retracted','withdrawn','superseded','sourceConflict','conflict','simulated','synthetic','fixture','mock','invalidated','expired'].some(k=>row[k]===true)||
 row.closed===false||row.isClosed===false||row.valid===false||row.mode==='simulation'||
 ['status','evidenceStatus','qualityStatus','dataStatus'].some(k=>typeof row[k]==='string'&&/retract|withdraw|supersed|conflict|simulat|synthetic|fixture|mock|invalid|expired|unavailable/i.test(row[k]))||
 typeof row.source==='string'&&['simulated','synthetic','fixture','mock'].includes(row.source.trim().toLowerCase());
const declaredIdentityMatches=(row,identity)=>Object.entries(identity).every(([key,value])=>!Object.hasOwn(row,key)||row[key]===value);
const declaredClocksVisible=(row,cutoff)=>{
 const keys=['observedAt','sourceTimestamp','availableAt','knownAt','receivedAt','retrievedAt','recordedAt'];
 if(keys.some(k=>row[k]!=null&&(!Number.isSafeInteger(row[k])||row[k]<=0||row[k]>cutoff)))return false;
 return keys.slice(2).every(k=>row[k]==null||['observedAt','sourceTimestamp'].every(o=>row[o]==null||row[o]<=row[k]));
};
function analysisEvents(events,asOf){return events.filter(e=>e.kind==='analysis'&&e.recordedAt<=asOf&&e.data.asOf<=asOf).sort((a,b)=>a.data.asOf-b.data.asOf||a.sequence-b.sequence);}
function marketPosition(events,symbol,asOf){
 const clock=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;
 const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(Date.parse(d)).toISOString().slice(0,10)===d;
 const validCode=x=>typeof x==='string'&&/^\d{6}$/.test(x);
 const eligible=clock(asOf)?analysisEvents(events,asOf).filter(e=>clock(e.recordedAt)&&clock(e.data.asOf)&&e.data.asOf<=e.recordedAt):[];
 const own=eligible.filter(e=>e.data.symbol===symbol),latest=own.at(-1)?.data;
 const out={status:'unknown',role:'unknown',phase:'unknown',boards:[],scope:'selected-frozen-boards-only',...FLAGS};
 if(!latest)return {...out,reason:'尚无该股封存观察'};
 const dates=latest.tradeDates,calendarOK=Array.isArray(dates)&&dates.every((d,i)=>validDay(d)&&(!i||d>dates[i-1]))&&dates.includes(latest.tradeDate);
 const currentOf=d=>d.context?.sectorContext?.current;
 const boardsOf=d=>array(currentOf(d)?.boards);
 const comparableBoard=(d,b)=>b&&b.membershipComplete===true&&Array.isArray(b.members)&&b.members.length>0&&
  b.members.every(validCode)&&new Set(b.members).size===b.members.length&&b.members.includes(symbol)&&
  ['industry','concept'].includes(b.category)&&typeof b.code==='string'&&!!b.code.trim()&&
  validDay(d.tradeDate)&&b.quoteDate===d.tradeDate&&clock(b.quoteAt)&&b.quoteAt<=d.asOf&&
  day(b.quoteAt)===b.quoteDate&&b.quoteAt>=Date.parse(b.quoteDate+'T15:00:00+08:00')&&
  clock(b.membersObservedAt)&&b.membersObservedAt<=d.asOf&&day(b.membersObservedAt)===d.tradeDate&&
  b.simulated!==true&&b.retracted!==true;
 const boardIdentity=(d,b)=>JSON.stringify([d.provider,b.source??currentOf(d)?.source??currentOf(d)?.provider??null,
  b.classificationVersion??currentOf(d)?.classificationVersion??null,b.category,b.code]);
 const validClose=(bar,date,d,e)=>bar&&bar.date===date&&finite(bar.close)&&bar.close>0&&clock(bar.knownAt)&&
  bar.knownAt>=Date.parse(date+'T15:10:00+08:00')&&bar.knownAt<=Math.min(asOf,d.asOf,e.recordedAt)&&
  bar.closed!==false&&bar.isClosed!==false&&bar.simulated!==true&&bar.retracted!==true&&
  (bar.priceBasis==null||bar.priceBasis===d.priceBasis)&&(bar.source==null||bar.source===d.provider);
 for(const board of boardsOf(latest)){
  if(!comparableBoard(latest,board)||boardsOf(latest).filter(b=>b?.category===board.category&&b?.code===board.code).length!==1)continue;
  const memberHash=digest([...board.members].sort()),history=new Map(),identity=boardIdentity(latest,board);
  for(const e of own){
   const d=e.data,matching=boardsOf(d).filter(b=>b?.category===board.category&&b?.code===board.code);
   const b=matching.length===1?matching[0]:null;
   if(comparableBoard(d,b)&&boardIdentity(d,b)===identity&&digest([...b.members].sort())===memberHash&&finite(b.changePct)&&b.changePct>=-100)
    history.set(b.quoteDate,{date:b.quoteDate,changePct:b.changePct,evidence:e.hash});
  }
  const end=calendarOK?dates.indexOf(latest.tradeDate):-1;
  const expected=end>=2?dates.slice(end-2,end+1):[];
  const last3=expected.map(d=>history.get(d)).filter(Boolean);
  const consecutive=expected.length===3&&last3.length===3;
  const phase=consecutive?last3[2].changePct>last3[1].changePct&&last3[1].changePct>last3[0].changePct?'warming':
   last3[2].changePct<last3[1].changePct&&last3[1].changePct<last3[0].changePct?'cooling':'mixed':'unknown';
  const members=new Map();
  if(end>0)for(const e of eligible){
   const s=e.data;
   if(board.members.includes(s.symbol)&&s.tradeDate===latest.tradeDate&&s.provider===latest.provider&&
      s.priceBasis==='unadjusted'&&latest.priceBasis==='unadjusted'&&Array.isArray(s.bars)&&s.bars.length>=2){
    const b=s.bars.at(-1),p=s.bars.at(-2);
    if(validClose(b,latest.tradeDate,s,e)&&validClose(p,dates[end-1],s,e)){
     const changePct=100*(b.close/p.close-1);
     if(finite(changePct))members.set(s.symbol,{symbol:s.symbol,changePct,evidence:e.hash});
    }
   }
  }
  const ranked=[...members.values()].sort((a,b)=>b.changePct-a.changePct||a.symbol.localeCompare(b.symbol));
  const coverage=ranked.length/board.members.length,target=members.get(symbol);
  const eligibleRank=ranked.length>=5&&coverage>=.8&&!!target;
  const equal=x=>Math.abs(x.changePct-target.changePct)<=1e-8;
  const best=eligibleRank?ranked.filter(x=>!equal(x)&&x.changePct>target.changePct).length+1:null;
  const worst=eligibleRank?best+ranked.filter(equal).length-1:null;
  const classify=n=>n<=Math.max(1,Math.ceil(ranked.length*.2))?'relative-front':n>ranked.length*.8?'relative-back':'relative-middle';
  const role=eligibleRank&&classify(best)===classify(worst)?classify(best):'unknown';
  out.boards.push({code:board.code,name:board.name,category:board.category,tradeDate:board.quoteDate,quoteAt:board.quoteAt,membersObservedAt:board.membersObservedAt,
   memberHash,memberCount:board.members.length,observedMembers:ranked.length,coveragePct:round(coverage*100),
   rank:role==='unknown'||best!==worst?null:best,rankRange:eligibleRank?{best,worst}:null,
   fullMembershipRankBounds:eligibleRank?{best,worst:worst+board.members.length-ranked.length}:null,
   returnDispersion:ranked.length>=5&&coverage>=.8?returnDistribution(ranked.map(r=>r.changePct).reverse()):null,
   phase,role,history:last3,phaseBasis:'截止最新交易日同身份同成员连续3个交易日涨幅变化，仅描述性观察',
   roleBasis:'已封存同日同价基成员涨幅相对位置，并列跨分位时保持未知，不认证龙头或补涨',
   changePct:finite(board.changePct)&&board.changePct>=-100?board.changePct:null,
   mainNetInflow:finite(board.mainNetInflow)?board.mainNetInflow:null});
 }
 out.status=out.boards.length?'observed-unverified':'unknown';
 const aggregate=key=>{const values=[...new Set(out.boards.map(b=>b[key]).filter(x=>x!=='unknown'))];return values.length===1?values[0]:'unknown';};
 out.role=aggregate('role');out.phase=aggregate('phase');
 out.reason=out.boards.length?'按明确选择的板块展示，不代表全市场主线或因果关系':'缺少同日成员和板块时点';return out;
}
function timeline(events,symbol,asOf){
 const rows=analysisEvents(events,asOf).filter(e=>e.data.symbol===symbol);
 const latestByIdentity=new Map();
 return rows.map(e=>{
  const key=e.data.provider+'|'+e.data.priceBasis,prior=latestByIdentity.get(key);latestByIdentity.set(key,e);
  const changes=conditionChanges(e.data,prior?.data);
  return {id:e.hash,previousRunId:prior?.hash??null,sequence:e.sequence,recordedAt:e.recordedAt,asOf:e.data.asOf,tradeDate:e.data.tradeDate,provider:e.data.provider,
   targetDate:e.data.targetDate,dueAt:e.data.dueAt,systems:e.data.systems,
   changes,changeDetected:!!prior&&(changes.changes.length>0||changes.systemChanges.length>0||changes.assessmentChanges.length>0),status:e.data.dueAt&&e.data.dueAt<=asOf?'awaiting-evidence':'observed'};
 });
}
// The decision's observation clocks are distinct from the server's later
// journal timestamp. Reject explicit late and withdrawn system evidence
// before a counterfactual projection can turn it into a pass.
function decisionReceiptUsable(row,symbol,cutoff,tradeDate){
 if(!row||typeof row!=='object'||Array.isArray(row))return false;
 const layers=[row,row.quality,row.feed,row.feed?.quality,row.sourceReceipt,row.sourceReceipt?.quality];
 return layers.filter(x=>x&&typeof x==='object').every(x=>
  !declaredObservationProblem(x,{symbol},cutoff)&&!unusableObservation(x)&&
  x.partial!==true&&x.usable!==false&&x.fresh!==false&&x.finalized!==false&&
  !['revokedAt','withdrawnAt','expiredAt'].some(k=>x[k]!=null)&&
  !['status','state','feedStatus','evidenceStatus'].some(k=>/^(?:partial|incomplete|unfinished|revoked|invalid)$/i.test(x[k]))&&
  ['date','tradeDate','signalDate','observedThrough'].every(k=>x[k]==null||tradeDate!=null&&x[k]===tradeDate)&&
  ['capturedAt','revisedAt','firstObservedAt','generatedAt','decisionAt','signalAt','asOf'].every(k=>x[k]==null||
   Number.isSafeInteger(x[k])&&x[k]>0&&x[k]<=cutoff));
}
// Older native-only diagnostic receipts can lack a price series. If a
// signal date is supplied, it must have a single admissible close. Trial
// days require the original full price bar and never use this legacy path.
function decisionSignalUsable(d,{requireDaily=false}={}){
 if(!workspacePriceReceipt(d,d,d?.asOf))return false;
 const basis=array(d.bars).filter(b=>b?.date===d.tradeDate);
 if(!basis.length)return !requireDaily;
 return basis.length===1&&workspacePriceReceipt(basis[0],d,d.asOf,{daily:true});
}
function decisionInputUsable(source,d){
 if(!decisionReceiptUsable(source,d.symbol,d.asOf,d.tradeDate))return false;
 const visible=child=>!child||typeof child!=='object'||decisionReceiptUsable(child,d.symbol,d.asOf,d.tradeDate);
 for(const key of ['stock','sector','auction','profitRatio','lhb','aucTicks','scores','market','rounds']){
  const value=source[key];
  if(Array.isArray(value)?!value.every(visible):!visible(value))return false;
 }
 return true;
}
function scorecards(events,options={}){
 const {asOf=Date.now(),feeBps=8,slippageBps=10,sellTaxBps=5}=options;
 if(!Number.isSafeInteger(asOf)||asOf<=0)throw Error('成绩单观察时点无效');
 if(![feeBps,slippageBps,sellTaxBps].every(x=>finite(x)&&x>=0&&x<=1000))throw Error('成绩单费用假设无效');
 const sensitivity=['feeBps','slippageBps','sellTaxBps'].some(k=>Object.hasOwn(options,k));
 const requestedCosts={feeBps,slippageBps,sellTaxBps},legacySpec=evaluationProtocol.specification(requestedCosts);
 const runs=analysisEvents(events,asOf),latest=new Map(),first=new Map(),prices=new Map();
 const priceIdentity=d=>{
  // Version-one workspace decisions predate the currency field and contain
  // unadjusted CNY A-share bars. Unknown schemas/bases are never interchangeable.
  const legacy=d.schemaVersion===1&&d.researchOnly===true&&d.canTrade===false&&d.canNotify===false&&d.productionWeightsChanged===false&&/^[a-f0-9]{64}$/.test(d.observationHash||'');
  if(!legacy||!/^\d{6}$/.test(d.symbol||'')||!['tencent','eastmoney'].includes(d.provider)||d.priceBasis!=='unadjusted'||Object.hasOwn(d,'currency')&&d.currency!=='CNY')return null;
  return d.symbol+'|'+d.provider+'|unadjusted|CNY';
 };
 // Keep the existing latest analysis-time correction policy per date. A rolling
 // snapshot omitting a date does not erase older evidence for that date.
 for(const e of runs){const identity=priceIdentity(e.data);if(!identity)continue;latest.set(identity,e);if(!prices.has(identity))prices.set(identity,new Map());
  const counts=new Map();for(const bar of array(e.data.bars))if(typeof bar?.date==='string')counts.set(bar.date,(counts.get(bar.date)||0)+1);
  for(const bar of array(e.data.bars))if(typeof bar?.date==='string')prices.get(identity).set(bar.date,{bar,event:e,duplicate:counts.get(bar.date)>1});
 }
 // Recheck the same price contract used for archival display. The most
 // recent correction remains authoritative even when it is unusable.
 const acceptedRuns=new Map(),acceptedBars=new Map(),acceptedSignals=new Map();
 const runReceipt=e=>{
  if(!acceptedRuns.has(e))acceptedRuns.set(e,workspacePriceReceipt(e.data,e.data,Math.min(asOf,e.data.asOf,e.recordedAt)));
  return acceptedRuns.get(e);
 };
 const signalReceipt=(run,s)=>{
  const d=run.data;
  if(!acceptedSignals.has(run))acceptedSignals.set(run,{
   visible:d.asOf<=run.recordedAt&&decisionSignalUsable(d),systems:new Map()
  });
  const {visible,systems:accepted}=acceptedSignals.get(run);
  if(!accepted.has(s)){
   const source=d.nativeInputs?.[s.id];
   accepted.set(s,visible&&decisionReceiptUsable(s,d.symbol,d.asOf,d.tradeDate)&&
    (source==null||decisionInputUsable(source,d)));
  }
  return accepted.get(s);
 };
 const checkPrice=row=>{const {bar:b,event:e}=row,closed=Date.parse(b.date+'T15:10:00+08:00');
  return /^\d{4}-\d{2}-\d{2}$/.test(b.date)&&Number.isFinite(closed)&&day(closed)===b.date&&Number.isSafeInteger(b.knownAt)&&b.knownAt>=closed&&b.knownAt<=Math.min(asOf,e.data.asOf,e.recordedAt)&&
   runReceipt(e)&&workspacePriceReceipt(b,e.data,Math.min(asOf,e.data.asOf,e.recordedAt),{daily:true})&&
   !unusableObservation(b)&&declaredIdentityMatches(b,{symbol:e.data.symbol,code:e.data.symbol,provider:e.data.provider,source:e.data.provider,priceBasis:e.data.priceBasis,currency:'CNY'})&&
   declaredClocksVisible(b,Math.min(asOf,e.data.asOf,e.recordedAt))&&
   ['open','high','low','close'].every(k=>finite(b[k])&&b[k]>0)&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close,b.high)&&finite(b.volume)&&b.volume>=0;
 };
 const validPrice=row=>{
  if(!row||row.duplicate)return false;
  if(!acceptedBars.has(row))acceptedBars.set(row,checkPrice(row));
  return acceptedBars.get(row);
 };
 // The first server receipt owns the signal; a later backdated analysis must
 // not replace an already frozen pass/fail or remove its outcome sample.
 // Older sealed evidence can predate strategy summaries. Keep it readable;
 // absent systems supply no scorecard samples and cannot become a pass.
 for(const e of runs.slice().sort((a,b)=>a.recordedAt-b.recordedAt||a.sequence-b.sequence)){
  const d=e.data,members=new Map(),conflicts=new Set();
  // Multiple declarations in one sealed analysis are not revisions. A
  // disputed verdict or withdrawal makes only this system unknown. Record
  // that first receipt even when rejected, to prevent later backfilling.
  for(const s of array(d.systems)){
   if(!s||typeof s!=='object')continue;
   if(!members.has(s.id))members.set(s.id,s);
   else if(!isDeepStrictEqual(members.get(s.id),s))conflicts.add(s.id);
  }
  for(const s of array(d.systems)){
   if(!s||typeof s!=='object')continue;
   const key=[d.symbol,d.provider,d.tradeDate,s.id,s.version].join('|');
   if(!first.has(key))first.set(key,{run:e,data:d,system:s,conflicting:conflicts.has(s.id)});
  }
 }
 const buckets=new Map(),observations=[],attempts=[],protocolContexts=new Map(),calendarValidity=new Map();
 const calendarFor=data=>{if(!calendarValidity.has(data))calendarValidity.set(data,evaluationProtocol.validCalendar(data?.tradeDates)?data.tradeDates:[]);return calendarValidity.get(data);};
 for(const {run,data:d,system:s,conflicting}of first.values())for(const horizon of [1,5,20,60]){
  if(!protocolContexts.has(run)){
   const declared=Object.hasOwn(d,'evaluationProtocol'),p=d.evaluationProtocol;
   const protocolValid=declared&&evaluationProtocol.validateEvaluationProtocol(p,d,{recordedAt:run.recordedAt});
   const evaluationMode=declared&&!protocolValid?'invalid-protocol':sensitivity?'sensitivity':protocolValid?p.preregistered?'preregistered-primary':'late-registration':'legacy-descriptive';
   const costs=protocolValid?{...p.specification.costs,...Object.fromEntries(Object.keys(requestedCosts).filter(k=>Object.hasOwn(options,k)).map(k=>[k,requestedCosts[k]]))}:requestedCosts;
   const dates=calendarFor(d);
   protocolContexts.set(run,{declared,p,protocolValid,evaluationMode,costs,specificationHash:digest(evaluationProtocol.specification(costs)),dates,calendarHash:dates.length?digest(dates):null});
  }
  const {declared,p,protocolValid,evaluationMode,costs,specificationHash,dates,calendarHash}=protocolContexts.get(run);
  const benchmarkScope=protocolValid?p.scope.benchmark:null,benchmarkScopeHash=protocolValid?digest(benchmarkScope):null;
  const key=[s.id,s.version,d.regime,horizon,d.provider,evaluationMode,specificationHash,benchmarkScopeHash].join('|');
  if(!buckets.has(key))buckets.set(key,{system:s.id,version:s.version,regime:d.regime,horizon,provider:d.provider,evaluationMode,specificationHash,costs,benchmarkScope,benchmarkScopeHash,
   total:0,passed:0,rejected:0,unknown:0,pending:0,missing:0,blocked:0,price:[],net:[],excess:[],matchedExcess:[],dates:new Set(),symbols:new Set(),windows:[]});
  const b=buckets.get(key);b.total++;
  const identity=priceIdentity(d),currentEvent=latest.get(identity),current=currentEvent?.data,evidence=prices.get(identity);
  const index=dates.indexOf(d.tradeDate);
  const entryDate=index>=0?dates[index+1]||null:null,exitDate=index>=0?dates[index+1+horizon]||null:null;
  const evaluationDueAt=exitDate?Date.parse(exitDate+'T15:10:00+08:00'):null;
  const obs={sampleId:digest({runId:run.hash,system:s.id,version:s.version,horizon}),runId:run.hash,symbol:d.symbol,system:s.id,strategyVersion:s.version,
   horizon,signalDate:d.tradeDate,signalAt:d.asOf,signalRecordedAt:run.recordedAt,entryDate,exitDate,evaluationDueAt,status:'missing',netReturnPct:null,
   evaluationMode,protocolHash:protocolValid?p.fingerprint:null,specificationHash,costs:declared&&!protocolValid?null:costs,
   preregistered:protocolValid&&p.preregistered&&!sensitivity,calendarHash,evaluationReason:null,
   benchmarkNetReturnPct:null,matchedCostExcessReturnPct:null,benchmarkScope,benchmarkScopeHash,
   outcomePolicy:'latest-available-snapshot-containing-date',entryOutcomeRunId:null,exitOutcomeRunId:null,entryOutcomeRecordedAt:null,exitOutcomeRecordedAt:null};
  attempts.push(obs);
  if(conflicting){b.unknown++;obs.status='unknown';obs.evaluationReason='conflicting-original-system-receipt';observations.push(obs);continue;}
  if(!signalReceipt(run,s)){b.unknown++;obs.status='unknown';obs.evaluationReason='signal-source-or-knowledge-conflict';continue;}
  if(s.verdict!=='pass'){obs.status=s.verdict==='fail'?'rejected':'unknown';b[obs.status]++;continue;}b.passed++;
  if(declared&&!protocolValid){b.blocked++;obs.status='invalid-evaluation-protocol';obs.evaluationReason='declared-protocol-does-not-match-original-signal';observations.push(obs);continue;}
  if(index<0){b.missing++;obs.evaluationReason='original-calendar-unavailable';continue;}
  const currentDates=calendarFor(current),currentIndex=currentDates.indexOf(d.tradeDate);
  if(currentIndex<0){b.missing++;obs.evaluationReason='current-calendar-unavailable';continue;}
  if(!exitDate){const state=dates.at(-1)>=day(asOf)?'pending':'missing';b[state]++;obs.status=state;obs.evaluationReason='original-calendar-window-incomplete';continue;}
  // Never shift a historical holding window after a provider calendar revision.
  // An incomplete or conflicting current calendar remains visible and unscored.
  if(digest(dates.slice(index,index+horizon+2))!==digest(currentDates.slice(currentIndex,currentIndex+horizon+2))){
   b.blocked++;obs.status='calendar-revision-conflict';obs.evaluationReason='current-calendar-differs-from-frozen-window';observations.push(obs);continue;
  }
  if(asOf<evaluationDueAt){b.pending++;obs.status='pending';continue;}
  const entrySource=evidence?.get(entryDate),exitSource=evidence?.get(exitDate),entry=entrySource?.bar,exit=exitSource?.bar;
  Object.assign(obs,{entryOutcomeRunId:entrySource?.event.hash??null,exitOutcomeRunId:exitSource?.event.hash??null,
   entryOutcomeRecordedAt:entrySource?.event.recordedAt??null,exitOutcomeRecordedAt:exitSource?.event.recordedAt??null});
  if(!validPrice(entrySource)||!validPrice(exitSource)){b.missing++;obs.evaluationReason='entry-or-exit-outcome-invalid-or-unavailable';observations.push(obs);continue;}
  if(!(entry.open>0&&exit.open>0)){b.missing++;observations.push(obs);continue;}
  const entryOpen=Date.parse(entryDate+'T09:30:00+08:00');
  if(d.asOf>=entryOpen||run.recordedAt>=entryOpen){b.blocked++;obs.status='signal-frozen-after-entry';observations.push(obs);continue;}
  const priceReturn=100*(exit.open/entry.open-1);if(!finite(priceReturn)){b.missing++;observations.push(obs);continue;}b.price.push(priceReturn);
  // Zero/negative sentinels are unknown, not evidence available before entry.
  const knownAtOpen=(value,date)=>Number.isSafeInteger(value)&&value>0&&value<=Date.parse(date+'T09:30:00+08:00');
  const usable=x=>x.volume>0&&x.suspended===false&&x.tradable===true&&x.isST===false&&x.corporateAction===false&&
   knownAtOpen(x.statusKnownAt,x.date)&&knownAtOpen(x.corporateActionKnownAt,x.date)&&x.high!==x.low;
  const limits=x=>{if(x.noPriceLimit!==false||!(x.limitReferencePrice>0)||!finite(x.limitPct)||x.limitPct<=0||x.limitPct>30||!knownAtOpen(x.limitKnownAt,x.date))return null;
   const up=Math.round(x.limitReferencePrice*(1+x.limitPct/100)*100)/100,down=Math.round(x.limitReferencePrice*(1-x.limitPct/100)*100)/100;
   return finite(x.limitUpPrice)&&Math.abs(x.limitUpPrice-up)<.011&&x.high<=up+.011&&x.low>=down-.011?{up,down}:null;};
  const entryLimit=limits(entry),exitLimit=limits(exit),windowDates=dates.slice(index+1,index+2+horizon),windowBars=windowDates.map(date=>evidence?.get(date));
  const actionVerified=windowBars.length===windowDates.length&&windowBars.every(row=>validPrice(row)&&row.bar.corporateAction===false&&knownAtOpen(row.bar.corporateActionKnownAt,row.bar.date));
  if(!usable(entry)||!usable(exit)||!actionVerified||!entryLimit||!exitLimit||entry.open>=entryLimit.up-.005||exit.open<=exitLimit.down+.005){b.blocked++;obs.status='unverified-execution';obs.priceReturnPct=round(priceReturn);observations.push(obs);continue;}
  const estimate=(entryPrice,exitPrice)=>100*((exitPrice*(1-costs.slippageBps/10000)*(1-(costs.feeBps+costs.sellTaxBps)/10000))/(entryPrice*(1+costs.slippageBps/10000)*(1+costs.feeBps/10000))-1);
  const net=estimate(entry.open,exit.open);
  if(!finite(net)){b.blocked++;obs.status='invalid-cost-estimate';observations.push(obs);continue;}
  b.net.push(net);b.dates.add(d.tradeDate);b.symbols.add(d.symbol);b.windows.push({from:entryDate,to:exitDate});obs.status='paper-estimate';obs.netReturnPct=round(net);obs.priceReturnPct=round(priceReturn);
  const benchmark=current.benchmarkSeries,indexRows=array(benchmark?.bars),entryRows=indexRows.filter(x=>x?.date===entryDate),exitRows=indexRows.filter(x=>x?.date===exitDate),be=entryRows[0],bx=exitRows[0];
  const benchmarkSelectionValid=!protocolValid||benchmarkScope&&digest(benchmarkScope)===digest(evaluationProtocol.benchmarkIdentity(benchmark,d));
  obs.benchmarkStatus=protocolValid&&!benchmarkScope?'benchmark-not-preregistered':!benchmarkSelectionValid?'benchmark-identity-conflict':'missing-matching-open-series';
  const benchmarkCutoff=Math.min(asOf,current.asOf,currentEvent.recordedAt);
  const validBenchmark=row=>row&&!unusableObservation(row)&&finite(row.open)&&row.open>0&&Number.isSafeInteger(row.knownAt)&&row.knownAt>=Date.parse(row.date+'T09:30:00+08:00')&&
   row.knownAt<=benchmarkCutoff&&row.date<=current.tradeDate&&declaredClocksVisible(row,benchmarkCutoff)&&
   declaredIdentityMatches(row,{symbol:benchmark.symbol,code:benchmark.symbol,provider:benchmark.provider,source:benchmark.source,priceBasis:benchmark.priceBasis,currency:'CNY'});
  if(benchmarkSelectionValid&&!unusableObservation(benchmark)&&declaredClocksVisible(benchmark,benchmarkCutoff)&&
   declaredIdentityMatches(benchmark,{code:benchmark.symbol,currency:'CNY'})&&benchmark?.provider===d.provider&&benchmark.priceBasis===d.priceBasis&&benchmark.frequency==='1d'&&/^\d{6}$/.test(benchmark.symbol||'')&&
   typeof benchmark.source==='string'&&benchmark.source.trim()&&entryRows.length===1&&exitRows.length===1&&validBenchmark(be)&&validBenchmark(bx)){
   const gross=100*(bx.open/be.open-1),benchmarkNet=estimate(be.open,bx.open);
   if(finite(gross)&&finite(benchmarkNet)){
    obs.benchmarkReturnPct=gross;obs.benchmarkStatus='matched-open-to-open';b.excess.push(net-gross);
    obs.benchmarkNetReturnPct=round(benchmarkNet);obs.matchedCostExcessReturnPct=round(net-benchmarkNet);
    obs.benchmarkComparisonBasis='same-window-same-proportional-costs';b.matchedExcess.push(net-benchmarkNet);
   }
  }
  observations.push(obs);
 }
 const systems=['fourteen','bazi','gpt','python'];
 const groups=[...buckets.values()].map(b=>{let nonOverlappingWindows=0,end='';for(const w of b.windows.slice().sort((a,b)=>a.to.localeCompare(b.to)))if(w.from>end){nonOverlappingWindows++;end=w.to;}
 return {system:b.system,version:b.version,regime:b.regime,horizon:b.horizon,provider:b.provider,evaluationMode:b.evaluationMode,specificationHash:b.specificationHash,costs:b.costs,benchmarkScope:b.benchmarkScope,benchmarkScopeHash:b.benchmarkScopeHash,
  total:b.total,passed:b.passed,rejected:b.rejected,unknown:b.unknown,pending:b.pending,missing:b.missing,blocked:b.blocked,
  observedPriceCount:b.price.length,modeledCount:b.net.length,independentSignalDays:b.dates.size,nonOverlappingWindows,distinctSymbols:b.symbols.size,
  averagePriceReturnPct:round(average(b.price)),averageNetReturnPct:round(average(b.net)),benchmarkMatched:b.excess.length,
  excessReturnPct:round(average(b.excess)),matchedCostExcessReturnPct:round(average(b.matchedExcess)),positiveFractionPct:b.net.length?round(100*b.net.filter(n=>n>0).length/b.net.length):null,
  tailRisk:describeTail(b.net,b.passed),
  status:b.net.length>=30&&nonOverlappingWindows>=10&&b.symbols.size>=10?'descriptive-only':'insufficient-independent-samples'};}).map(g=>({...g,environmentEvidence:environmentEvidence(g)}));
 return {groups,observations,attempts,attemptTotal:attempts.length,systems:systems.map(id=>({id,groups:groups.filter(g=>g.system===id).length,status:groups.some(g=>g.system===id)?'observed':'not-evaluated'})),
  evaluation:{version:evaluationProtocol.VERSION,mode:sensitivity?'sensitivity':'original-protocol-or-legacy-descriptive',legacySpecification:legacySpec,
   preregisteredAttempts:attempts.filter(o=>o.preregistered).length,legacyAttempts:attempts.filter(o=>o.evaluationMode==='legacy-descriptive').length,
   invalidProtocolAttempts:attempts.filter(o=>o.evaluationMode==='invalid-protocol').length,effectVerified:false,trainingEligible:false,autoPromotion:false},
  assumptions:{feeBps,slippageBps,sellTaxBps,costSelection:sensitivity?'explicit-sensitivity-overrides':'frozen-per-signal; defaults-for-legacy-only',entry:'next-session-open',exit:'entry-plus-horizon-session-open',quantityMode:'percentage-paper-estimate-not-account-ledger',signalSelection:'first-server-receipt',outcomeSelection:'latest-available-snapshot-containing-date',calendarSelection:'original-frozen-analysis-window'},
  limitations:['含成本估计不是权威模拟账本收益；不报告没有成交证据的净收益','同股连续信号和重叠周期非独立样本；不按收益自动调权','缺同日期/口径基准时超额保持未知',
   '同日信号取首次服务端接收；逐日期价格沿用截至查看时点最新分析快照中的修订，滚动窗口省略不删除旧证据',
   '旧档案没有事前协议，保持描述性；显式费用改动仅为敏感性分析，不能回写原成功口径',
   '原超额列为个股成本后减基准毛收益；同成本超额单列，均不认证指数可交易性、最低佣金或真实容量'],...FLAGS};
}
function holdingDefense(events,accounts,quotes,asOf,preferences={}){
 const runs=analysisEvents(events,asOf),rows=[];
 for(const [accountId,account]of Object.entries(accounts||{})){
  const positions=Object.entries(account.positions||{}),marks=new Map();
  for(const [symbol]of positions){const q=quotes?.get?.(symbol)?.wireQuote||quotes?.get?.(symbol);if(q&&quoteUseEligibility(q,asOf).canTrade)marks.set(symbol,q);}
  const complete=marks.size===positions.length,total=complete?positions.reduce((n,[s,p])=>n+marks.get(s).price*p.shares,0):null;
  for(const [symbol,p]of positions){
   const entry=runs.filter(e=>e.data.symbol===symbol&&e.recordedAt<=(p.buyTs||0)&&e.data.asOf<=(p.buyTs||0)).at(-1);
   const latest=runs.filter(e=>e.data.symbol===symbol&&(!entry||e.data.provider===entry.data.provider)).at(-1);
   const q=marks.get(symbol),raw=quotes?.get?.(symbol)?.wireQuote||quotes?.get?.(symbol),quote=quoteObservationView(raw,asOf),cost=finite(p.buyPrice)?p.buyPrice:finite(p.cost)?p.cost:null,weight=total>0?q.price*p.shares/total*100:null;
   const originally=new Set(array(entry?.data.conditions).filter(c=>c.status==='pass'&&!c.coverageOnly).map(c=>c.id));
   const invalidated=array(latest?.data.conditions).filter(c=>originally.has(c.id)&&c.status==='fail');
   const missing=array(latest?.data.conditions).filter(c=>originally.has(c.id)&&c.status==='unknown');
   const market=marketPosition(events,symbol,asOf);
   rows.push({accountId,symbol,name:p.name||symbol,price:q?.price??null,lastObservedPrice:finite(raw?.price)?raw.price:null,quoteAt:quote.quoteAt,quoteAgeMs:quote.quoteAgeMs,quoteStatus:quote.quoteStatus,quoteMissingReason:quote.missingReason,
    cost,shares:p.shares,weightPct:round(weight),weightBasis:'current-holdings-market-value-excluding-cash',
    costChangePct:q&&cost>0?round((q.price/cost-1)*100):null,entryRunId:entry?.hash??null,currentRunId:latest?.hash??null,
    entryEvidenceAt:entry?.recordedAt??null,entryTradeDate:entry?.data.tradeDate??null,currentEvidenceAt:latest?.recordedAt??null,currentTradeDate:latest?.data.tradeDate??null,
    invalidated:invalidated.map(c=>({id:c.id,name:c.name,evidenceIds:c.evidenceIds})),missing:missing.map(c=>c.field),
    locked:!!p.locked,muted:!!p.mute,concentrationWarning:weight!==null&&weight>=(preferences.maxPositionPct||30),
    avoidedBoards:market.boards.filter(b=>array(preferences.avoidSectors).includes(b.name)).map(b=>b.name),excludedByResearchPreference:array(preferences.excludedSymbols).includes(symbol),
    boards:market.boards.map(b=>({code:b.code,name:b.name,memberHash:b.memberHash,category:b.category})),
    status:!q?'quote-unusable':!entry?'entry-evidence-missing':invalidated.length?'review-invalidation':'observed-unverified'});
  }
 }
 const exposures=new Map();
 for(const p of rows)for(const b of p.boards){const key=p.accountId+'|'+b.category+'|'+b.code;const e=exposures.get(key)||{accountId:p.accountId,name:b.name,code:b.code,symbols:[],weightPct:0,complete:true};e.symbols.push(p.symbol);if(p.weightPct===null)e.complete=false;else e.weightPct+=p.weightPct;exposures.set(key,e);}
 return {rows,exposures:[...exposures.values()].map(e=>({...e,weightPct:e.complete?round(e.weightPct):null})),
  meaning:'只读原账户；主题有交叉不能相加为总仓位，缺少完整报价不输出估值权重',...FLAGS};
}
function qualityReport(decision){
 const bySource=new Map();
 for(const e of array(decision?.evidence)){const key=e.source||'unknown';const r=bySource.get(key)||{source:key,total:0,known:0,missing:0,maxAgeMs:null};r.total++;
  if(e.value===null||e.availableAt===null)r.missing++;else{r.known++;const age=decision.asOf-e.availableAt;r.maxAgeMs=Math.max(r.maxAgeMs??0,age);}bySource.set(key,r);}
 const gaps=new Map();for(const c of array(decision?.conditions).filter(c=>c.status==='unknown')){const g=gaps.get(c.field)||{field:c.field,strategies:new Set(),reason:c.reason};g.strategies.add(c.system);gaps.set(c.field,g);}
 return {sources:[...bySource.values()],gaps:[...gaps.values()].map(g=>({...g,strategies:[...g.strategies],affectedStrategies:g.strategies.size})).sort((a,b)=>b.affectedStrategies-a.affectedStrategies||a.field.localeCompare(b.field)),...FLAGS};
}
module.exports={analysisEvents,marketPosition,timeline,scorecards,decisionReceiptUsable,decisionSignalUsable,decisionInputUsable,holdingDefense,qualityReport,
 buildEvaluationProtocol:evaluationProtocol.buildEvaluationProtocol,validateEvaluationProtocol:evaluationProtocol.validateEvaluationProtocol};
