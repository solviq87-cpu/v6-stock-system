'use strict';
const path=require('node:path');
const fs=require('node:fs');
const store=require('./research-workspace-store');
const {isAShareCalendarDate:validDay,aShareCalendarDate}=require('./a-share-calendar');
const {readResearchCalendar,symbolExchange}=require('./research-calendar-source');
const {firstDailyObservation}=require('./kline-source-continuity');
const {workspacePriceReceipt}=require('./research-workspace-decision');
const benchmark=require('./pick-review-benchmark');
const {readExecutionSources,executionEvidence}=require('./pick-execution-evidence');
const {validateDecisionLedger}=require('./decision-ledger');
const {scanReceiptEvidenceGate}=require('./decision-center');
const {frozenQuoteWindow}=require('./decision-quote-receipt');
const {expectationGapReplay,openingArchive,scenarioForCalendar}=require('./expectation-gap-replay');
const {horizons,dueReviewDay,savedWindow,readWindowSessions,reviewExpectedDays,reviewReadWindowDisclosure}=require('./pick-review-horizons');
const close=day=>Date.parse(day+'T15:10:00+08:00');
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const clock=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const dayDir=(root,day)=>{
 if(!validDay(day))throw Error('名单日期无效');
 return path.join(store.privateRoot(root),day);
};
// A valid journal chain can be restored under the wrong directory. Bind
// admissions to their Shanghai day before reading or extending the chain.
// A later outcome belongs to that selection day, not its own write date.
function matchesReviewDay(events,day){
 return events.every(({data:d,recordedAt})=>{
  if(d.type==='daily-pick-outcomes')return d.day===day;
  if(d.type!=='daily-pick-freeze')return true;
  return d.day===day&&clock(d.at)&&d.at<=recordedAt&&aShareCalendarDate(d.at)===day&&
   (d.market?.day==null||d.market.day===day)&&Array.isArray(d.selected)&&Array.isArray(d.controls)&&
   d.selected.every(row=>clock(row?.quoteAt)&&row.quoteAt<=d.at&&aShareCalendarDate(row.quoteAt)===day&&
    (row.day==null||row.day===day)&&(row.tradeDate==null||row.tradeDate===day));
 });
}
function appendChanged(root,day,type,key,value,authorize,now,priorKey){
 const dir=dayDir(root,day),events=store.readEvents(dir),last=events.filter(e=>e.data.type===type).at(-1);
 if(!matchesReviewDay(events,day))throw Error('冻结名单与交易日不一致，未写入');
 // A visible link can survive an earlier directory-fsync failure. Replay the
 // existing request through the journal's locked readback and fsync boundary.
 const repeat=last?.data.key===key||Boolean(last&&priorKey&&(last.data.inputKeyVersion===undefined||
  (last.data.inputKeyVersion===2&&value.inputKeyVersion===3))&&
  Array.isArray(last.data.selected)&&Array.isArray(last.data.controls)&&priorKey(last.data)===key);
 return store.appendEvent(dir,'diagnostic',repeat?last.data:{type,day,key,...value},{
  requestId:repeat?last.requestId:store.digest([day,type,last?.hash||null,key]),now,beforeCommit:authorize,
  beforeCommitLocked:({events:locked})=>matchesReviewDay(locked,day)&&locked.filter(e=>e.data.type===type).at(-1)?.hash===last?.hash
 });
}
// Both empty outcomes expose a count of zero. The saved label alone is
// insufficient: the original scan must support the same outcome on replay.
function completedEmptyScan(scan,day,at,status,stocksVersion){
 const receipt=scan?.receipt,coverage=receipt?.coverage,listing=coverage?.listing;
 const count=x=>Number.isSafeInteger(x)&&x>=0;
 return (status==='screened-empty'||status==='risk-blocked')&&scan?.status==='finished'&&scan.outcome===status&&scan.enabled===true&&
  scanReceiptEvidenceGate(receipt,{day,stocksVersion})&&
  scan.selected===0&&scan.unassessed===0&&receipt?.day===day&&clock(receipt.receivedAt)&&
  clock(receipt.finishedAt)&&aShareCalendarDate(receipt.receivedAt)===day&&
  receipt.receivedAt<=receipt.finishedAt&&receipt.finishedAt<=at&&
  count(receipt.observed)&&receipt.observed>0&&coverage?.uniqueReceived===receipt.observed&&
  coverage.positivePrices===coverage.uniqueReceived&&coverage.duplicates===0&&coverage.invalidIdentifiers===0&&
  (listing==null||Array.isArray(listing.missing)&&!listing.missing.length&&Array.isArray(listing.outside)&&!listing.outside.length)&&
  count(receipt.prescreened)&&receipt.prescreened<=receipt.observed&&receipt.prescreened===receipt.scored&&
  receipt.scored===receipt.currentHistory&&receipt.evidenceMissing===0;
}
// An original source tick, score or price level can change while the decision ID
// remains stable. Receiving the same tick again does not change the research input.
function controlInputs(row){
 return [row.code,row.role,row.reason,row.exclusionKind??null,row.decisionStage??null,row.frozenWeather??null,row.score??null,row.price??null,row.source??null,row.priceBasis??null,row.quoteAt??null,row.decisionId??null,row.identityStatus??null];
}
function selectedInputs(row){
 const q=row.quoteBasis||row,plan=row.plan||{};
 const strategies=row.quoteBasis?(row.resonanceStrategies||[]).map(({id,label})=>({id,label})):row.strategies||[];
 const opposition=row.quoteBasis?(row.council?.views||[]).filter(v=>v.vote!=='支持').map(({label,vote,missing})=>({label,vote,missing})):row.opposition||[];
 const evidence=row.quoteBasis?row.conclusion?.evidence:row.evidence;
 return [row.decisionId,row.reason,strategies,row.sharedQuoteGroups||[],opposition,evidence||[],
  row.code,row.exclusionKind??null,row.decisionStage??null,row.frozenWeather??null,row.score??null,q.price??null,q.source??null,row.priceBasis??null,q.quoteAt??null,
  plan.buyLow??null,plan.buyHigh??null,plan.target??null,plan.stop??null,plan.positionPct??null,
  ...(q.quoteAvailableAt!=null||q.validUntil!=null?[q.quoteAvailableAt??null,q.validUntil??null]:[])];
}
// Do not lose a changed exclusion when the scan receipt itself is unchanged.
// Exclude request and refresh clocks from both admission and persistence.
function decisionEvidence(input){
 return {blockedCounts:input.blockedCounts||{},blockedKindCounts:input.blockedKindCounts||{},
  ...(Array.isArray(input.decisionEntries)?{decisionEntries:input.decisionEntries,decisionLedger:validateDecisionLedger(input)}:{}),
  ...((input.cards??input.selected)?.length===0?{
   reasons:Array.isArray(input.reasons)?input.reasons:[],
   missing:input.market?.missing??input.weather?.missing??[]
  }:{})};
}
function freezeKey(value){
 return store.digest({status:value.status,protocol:value.protocol?.fingerprint||null,study:value.study,rule:value.rule,
  ruleFingerprint:value.ruleFingerprint||null,weather:value.weather,scanStatus:value.scan?.status,scanReceipt:value.scan?.receipt||null,
  selected:value.selected.map(selectedInputs),controls:value.controls.map(controlInputs),
  ...decisionEvidence(value)});
}
// The idempotency key intentionally ignores repeated receipt times. Bind the
// actual first publication separately so a reimport cannot move those clocks.
function selectionReceipt(day,{at,key,selected}){
 return store.digest({day,at,key,selected});
}
function originalDecisionFreeze(d,recordedAt){
 try{
  if(!validDay(d.day)||!clock(d.at)||!clock(recordedAt)||d.at>recordedAt||aShareCalendarDate(d.at)!==d.day||
     d.status!=='selected'||!Array.isArray(d.selected)||!d.selected.length||!Array.isArray(d.controls)||
     !hash(d.key)||d.key!==freezeKey(d)||Object.hasOwn(d,'selectionReceipt')&&d.selectionReceipt!==selectionReceipt(d.day,d))return false;
  const {historicalReceiptOK}=require('./historical-market-receipt');
  const {decisionSourceVeto}=require('./decision-quote-receipt');
  const seen=new Set(),identities=new Set();
  if(!historicalReceiptOK(d,d.at)||d.canTrade===true||d.canNotify===true)return false;
  for(const row of d.selected){
   if(row.role!=='selected'||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||!hash(row.decisionId)||
      seen.has(row.code)||identities.has(row.decisionId)||row.exclusionKind!=null||
      !clock(row.quoteAt)||aShareCalendarDate(row.quoteAt)!==d.day||d.at-row.quoteAt>15000||
      !clock(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>d.at||
      !positive(row.price)||row.price!==row.plan?.buyHigh||!row.source||
      row.plan.validThrough!==Math.min(row.quoteAt+15000,row.validUntil??Infinity)||row.plan.validThrough<d.at||
      !historicalReceiptOK(row,d.at)||decisionSourceVeto({...row,quoteSource:row.source},d.at,{anchor:true})||
      !Array.isArray(row.strategies)||!Array.isArray(row.evidence)||
      row.evidence.some(c=>typeof c!=='string'&&(!historicalReceiptOK(c,d.at)||
       c.updatedAt!=null&&(!clock(c.updatedAt)||c.updatedAt>d.at))))return false;
   seen.add(row.code);identities.add(row.decisionId);
  }
  return true;
 }catch{return false;}
}
function freezeBoard(root,board,{now=Date.now(),authorize,calendarFile}={}){
 if(typeof authorize!=='function'||!authorize())throw Error('主实例授权已失效');
 const at=board?.calculatedAt,day=board?.day;
 if(board?.authority!=='fayo-decision-center'||board.schemaVersion!==1||!clock(at)||at>now||now-at>15000||
    day!==aShareCalendarDate(now)||!validDay(day)||board.sessionOpen!==true||!board.scan||!Array.isArray(board.cards))throw Error('只接受当次交易时段决策');
 const hasDecisionLedger=board.decisionEntries!==undefined||board.decisionLedger!==undefined,decisionLedger=validateDecisionLedger(board);
 if(hasDecisionLedger&&(decisionLedger.status!=='ready'||!require('node:util').isDeepStrictEqual(board.decisionLedger,decisionLedger)))throw Error('完整决策总账未通过闭合校验');
 const calendar=readResearchCalendar({asOf:at,calendarFile});
 const clockInChina=new Date(at+8*3600000),minute=clockInChina.getUTCHours()*60+clockInChina.getUTCMinutes();
 if(!calendar.tradeDates.includes(day)||!(minute>=570&&minute<690||minute>=780&&minute<897))throw Error('缺少原日期有效交易时段');
 const selectedCodes=new Set(),selectedIds=new Set();
 const entries=new Map((board.decisionEntries||[]).map(row=>[row.code,row]));
 const selected=Array.from(board.cards,card=>{
  if(!card||typeof card.code!=='string'||!/^\d{6}$/.test(card.code)||selectedCodes.has(card.code)||selectedIds.has(card.decisionId))
   throw Error('原始入选证券或决策身份重复或无效');
  selectedCodes.add(card.code);selectedIds.add(card.decisionId);
  const q=card.quoteBasis,plan=card.plan;
  if(card.authority!==board.authority||card.day!==day||!hash(card.decisionId)||plan?.decisionId!==card.decisionId||
     q?.code!==card.code||q.price!==plan.buyHigh||!positive(q.price)||!q.source||!clock(q.quoteAt)||
     at-q.quoteAt>15000||q.receivedAt<q.quoteAt||!clock(q.receivedAt)||q.receivedAt>at)throw Error('原始入选依据不完整');
  const window=frozenQuoteWindow(card,entries.get(card.code),at);
  if(!window||now>Math.min(q.quoteAt+15000,window.validUntil??Infinity))throw Error('原始入选报价、时点或用途声明与冻结依据不一致');
  return {...window,code:card.code,name:card.name,role:'selected',sector:card.sector||null,decisionId:card.decisionId,reason:card.reason,exclusionKind:null,decisionStage:card.decisionStage||null,frozenWeather:card.frozenWeather?{...card.frozenWeather,missing:[...(card.frozenWeather.missing||[])]}:null,score:card.score??null,
   price:q.price,source:q.source,quoteAt:q.quoteAt,receivedAt:q.receivedAt,priceBasis:card.priceBasis||null,
   strategyAt:card.strategyAt,sharedQuoteGroups:card.sharedQuoteGroups||[],strategies:(card.resonanceStrategies||[]).map(s=>({id:s.id,label:s.label})),
   opposition:(card.council?.views||[]).filter(v=>v.vote!=='支持').map(v=>({label:v.label,vote:v.vote,missing:v.missing})),
   plan:{buyLow:plan.buyLow,buyHigh:plan.buyHigh,target:plan.target,stop:plan.stop,positionPct:plan.positionPct??null,validThrough:Math.min(q.quoteAt+15000,window.validUntil??Infinity)},
   evidence:card.conclusion?.evidence||[],lineage:card.lineage||null};
 });
 const controls=(board.reviewControls||[]).filter(row=>!selected.some(card=>card.code===row.code)).map(row=>({...row,frozenWeather:row.frozenWeather?{...row.frozenWeather,missing:[...(row.frozenWeather.missing||[])]}:row.frozenWeather??null}));
 if(decisionLedger.status==='ready'){
  if(selected.some(card=>{const entry=entries.get(card.code);return entry?.status!=='selected'||entry.decisionId!==card.decisionId;}))throw Error('入选与冻结总账身份不一致');
  for(const row of controls){const entry=entries.get(row.code);
   if(entry?.identityStatus==='stable'&&(row.decisionId!==entry.decisionId||row.identityStatus!=='stable'))throw Error('对照与冻结总账身份不一致');
  }
 }
 const status=selected.length?'selected':completedEmptyScan(board.scan,day,at,board.scan.outcome,board.stocksVersion)?board.scan.outcome:'unavailable';
 for(const row of [...selected,...controls])row.benchmarkAnchor=benchmark.forPick(board.reviewIndices||[],row.code,row.quoteAt);
 const protocol=board.reviewStudy?require('./pick-review-protocol').registration(day,at,board.ruleFingerprint,calendarFile):null;
 const value={at,inputKeyVersion:selected.length?2:3,status,protocol,study:board.reviewStudy||null,rule:board.ruleVersion,ruleFingerprint:board.ruleFingerprint||null,
  market:{day:board.day,metrics:board.weather.metrics||{},basis:board.weather.basis||[],missing:board.weather.missing||[]},scan:board.scan,blockedCounts:board.blockedCounts||{},blockedKindCounts:board.blockedKindCounts||{},reasons:board.reasons,weather:board.weather.status,selected,controls,
  ...(decisionLedger.status==='ready'?{decisionEntries:board.decisionEntries,decisionLedger}:{})};
 // Preserve the first quote and append changed plans, membership, evidence or controls. Read time alone cannot create a revision.
 const key=freezeKey(value);
 if(selected.length)value.selectionReceipt=selectionReceipt(day,{at,key,selected});
 return appendChanged(root,day,'daily-pick-freeze',key,value,authorize,now,freezeKey);
}
const WINDOW_EVIDENCE='complete-original-window-v1';
// A later receipt cannot erase an earlier explicit nontradable observation.
const tradeBlocked=b=>b.suspended===true||b.tradable===false||b.status==='suspended'||b.volume===0;
// Corporate-action evidence completion is not a contradiction: the public
// collector declares corporateActions unknown and writes no corporateAction,
// so a later archive that finally declares false (with its knownAt, checked
// in stockWindow) must be able to heal an unknown window instead of
// conflicting with it forever. Two defined, different declarations still
// conflict, and the chosen target archive must itself carry the declaration
// -- an earlier archive cannot silently fill a later unknown one.
const sameFacts=(a,b)=>['open','high','low','close','suspended','volume'].every(k=>a[k]===b[k])&&
 (a.corporateAction===b.corporateAction||a.corporateAction===undefined||b.corporateAction===undefined)&&tradeBlocked(a)===tradeBlocked(b);
const identityOf=pick=>({symbol:pick.code,provider:pick.source,source:pick.source,priceBasis:'unadjusted',currency:'CNY'});
const disputed=row=>row&&(['sourceConflict','quoteSourceConflict','conflict'].some(k=>Object.hasOwn(row,k)&&row[k]!==false)||
 ['status','quoteStatus','evidenceStatus'].some(k=>row[k]==='conflict'));
function windowBase(days,target){return {days,target:target||null,status:'calendar-unknown',ohlc:null,changePct:null,
 execution:'unknown',benchmark:null,netReturn:null,source:null,receivedAt:null};}
function validOHLC(b){return b&&['open','high','low','close'].every(k=>positive(b[k]))&&
 b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close,b.high);}
// Validate explicit receipt clocks without inventing missing legacy clocks.
// Original observation can be at 15:00, but daily evidence cannot be
// available before the existing 15:10 closing-review boundary.
function barReceiptProblem(b,date){
 const keys=['knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt','recordedAt'];
 const actual=keys.filter(k=>Object.hasOwn(b,k));
 if(actual.some(k=>!clock(b[k])||b[k]<close(date)))return true;
 const originals=['sourceTimestamp','observedAt'].filter(k=>b[k]!=null);
 if(originals.some(k=>actual.some(r=>b[r]<b[k])))return true;
 if(b.sourceTimestamp!=null&&b.observedAt!=null&&b.sourceTimestamp>b.observedAt)return true;
 if(b.recordedAt!=null&&actual.some(k=>k!=='recordedAt'&&b[k]>b.recordedAt))return true;
 return b.firstKnownAt!=null&&b.knownAt!=null&&b.firstKnownAt>b.knownAt;
}
// The journal timestamp only controls visibility of the sealed run. Late
// source data cannot become available at its earlier analysis timestamp.
function disputedSource(row){
 return [row,row?.quality,row?.feed,row?.feed?.quality,row?.sourceReceipt,row?.sourceReceipt?.quality].some(disputed);
}
function parentProblem(e,identity){
 if(disputedSource(e.data))return 'conflict';
 return workspacePriceReceipt(e.data,identity,e.data.asOf)?null:'invalid-bar';
}
function originalBarProblem(b,e,date,identity){
 if(disputedSource(b))return 'conflict';
 if(!workspacePriceReceipt(b,identity,e.data.asOf,{daily:true})||
  firstDailyObservation(b,e.data.asOf)==='invalid'||
  !clock(b?.knownAt)||b.knownAt<close(date)||!validOHLC(b)||barReceiptProblem(b,date))return 'invalid-bar';
 return null;
}
// Only the private dated readout requests this view. Use the exact bars that
// passed stockWindow, never the selection-day high/low or a second history.
function reviewPath(pick,dates,chosen,last,meta){
 const bars=dates.map(date=>date===last.date?last:chosen.get(date));
 let top=bars[0],bottom=bars[0];
 for(const bar of bars){
  if(bar.high>top.high)top=bar;
  if(bar.low<bottom.low)bottom=bar;
 }
 const mfePct=Math.max(0,(top.high/pick.price-1)*100);
 const maePct=Math.min(0,(bottom.low/pick.price-1)*100);
 if(!Number.isFinite(mfePct)||!Number.isFinite(maePct))return null;
 const plan=pick.plan;
 const levelsVerified=positive(plan?.target)&&positive(plan?.stop)&&plan.target>pick.price&&plan.stop<pick.price;
 return {status:'observed',start:dates[0],target:last.date,days:dates.length,archiveHash:meta.archiveHash,
  high:top.high,highDay:top.date,low:bottom.low,lowDay:bottom.date,mfePct,maePct,levelsVerified,
  ...(levelsVerified?{firstTarget:bars.find(b=>b.high>=plan.target)?.date||null,
   firstStop:bars.find(b=>b.low<=plan.stop)?.date||null}:{})};
}
function stockWindow(pick,sessions,days,events,now,includePath=false){
 const target=sessions[days-1],base=windowBase(days,target);
 if(!target||!Number.isSafeInteger(days)||days<1)return base;
 for(let i=0;i<days;i++)if(!validDay(sessions[i])||i>0&&sessions[i]<=sessions[i-1])return base;
 if(now<close(target))return {...base,status:'pending-close'};
 const identity=identityOf(pick),windowDates=sessions.slice(0,days);
 const dated=events.filter(e=>e.kind==='analysis'&&e.data?.symbol===pick.code&&e.data.priceBasis==='unadjusted'&&
  e.data.provider===pick.source&&hash(e.data.observationHash)&&clock(e.recordedAt)&&clock(e.data.asOf)&&
  e.recordedAt<=now&&e.data.asOf<=e.recordedAt&&e.data.asOf>=close(windowDates[0]));
 const matches=[];
 for(const e of dated){
  // Scope is already restricted by symbol, provider, basis and the first
  // session. A source withdrawal may precede the target and carry no bars.
  const problemAtSource=parentProblem(e,identity);
  if(problemAtSource)return {...base,status:problemAtSource};
  if(e.data.asOf<close(target))continue;
  if(!Array.isArray(e.data.bars))return {...base,status:'invalid-bar'};
  const targetBars=e.data.bars.filter(b=>b?.date===target);
  if(targetBars.length>1)return {...base,status:'conflict'};
  const b=targetBars[0];if(!b)continue;
  const problem=originalBarProblem(b,e,target,identity);
  if(problem)return {...base,status:problem};
  matches.push({e,b});
 }
 if(!matches.length)return {...base,status:'missing-bar'};
 const {e,b}=matches.at(-1);
 // Undefined can be completed, but cannot bridge two conflicting declarations.
 const reference=matches.find(m=>m.b.corporateAction!==undefined)?.b??b;
 if(matches.some(m=>!sameFacts(m.b,reference)))return {...base,status:'conflict'};
 const meta={...base,source:e.data.provider,receivedAt:e.recordedAt,archiveHash:e.hash,observationHash:e.data.observationHash};
 if(tradeBlocked(b))return {...meta,status:'suspended-or-no-volume'};
 const ohlc={open:b.open,high:b.high,low:b.low,close:b.close};
 if(pick.priceBasis!=='unadjusted')return {...meta,ohlc,status:'basis-unknown'};
 if(!positive(b.volume))return {...meta,ohlc,status:'volume-unknown'};
 // The selected target archive must itself cover each original session;
 // an earlier archive can disprove a later value, but cannot silently fill it.
 // Index the relevant rows once per receipt, not once per day per receipt.
 const earlier=new Set(windowDates.slice(0,-1)),chosen=new Map(),seen=new Map(),issues=new Map();
 for(const archive of dated){
  if(!earlier.size)break;
  if(!Array.isArray(archive.data.bars)){
   for(const date of earlier)if(archive.data.asOf>=close(date)&&!issues.has(date))issues.set(date,'invalid-bar');
   continue;
  }
  const perDate=new Map();
  for(const row of archive.data.bars){
   const date=row?.date;
   if(!earlier.has(date)||archive.data.asOf<close(date))continue;
   if(perDate.has(date)){issues.set(date,'conflict');continue;}
   perDate.set(date,row);
  }
  for(const [date,row] of perDate){
   const issue=originalBarProblem(row,archive,date,identity);
   if(issue&&(issues.get(date)!=='conflict'))issues.set(date,issue);
   const prior=seen.get(date);
   if(prior&&!sameFacts(prior,row))issues.set(date,'conflict');
   else if(!prior||prior.corporateAction===undefined)seen.set(date,row);
   if(archive===e)chosen.set(date,row);
  }
 }
 for(const date of earlier){
  const row=chosen.get(date),issue=issues.get(date);
  if(issue)return {...meta,ohlc,status:issue,windowIssueDate:date};
  if(!row)return {...meta,ohlc,status:'missing-bar',windowIssueDate:date};
  if(tradeBlocked(row))return {...meta,ohlc,status:'suspended-or-no-volume',windowIssueDate:date};
  if(!positive(row.volume))return {...meta,ohlc,status:'volume-unknown',windowIssueDate:date};
 }
 // A dated affirmative declaration cannot be repaired by re-fetching
 // prices. Keep missing declarations separate even in a mixed window.
 const corporateActionDates=[],corporateActionUnknownDates=[];
 for(const date of windowDates){
  const row=date===target?b:chosen.get(date);
  if(typeof row.corporateAction!=='boolean'||!clock(row.corporateActionKnownAt)||row.corporateActionKnownAt>e.data.asOf)
   corporateActionUnknownDates.push(date);
  else if(row.corporateAction)corporateActionDates.push(date);
 }
 const affected=corporateActionDates.length>0;
 const actionUnresolved=affected||corporateActionUnknownDates.length>0;
 // Raw OHLC is visible even when an intervening company action makes performance attribution unsafe.
 // rawChangePct is always the unadjusted price change; while corporate-action
 // evidence is unknown it must never be read as an attributed return, so the
 // basis and the exact unresolved sessions travel with the value.
 const changePct=positive(pick.price)?(b.close/pick.price-1)*100:NaN;
 const levels=pick.plan;
 const touches=!actionUnresolved&&positive(levels?.target)&&positive(levels?.stop)&&levels.target>pick.price&&levels.stop<pick.price?
  {target:b.high>=levels.target,stop:b.low<=levels.stop}:null;
 const path=includePath&&!actionUnresolved&&Number.isFinite(changePct)?reviewPath(pick,windowDates,chosen,b,meta):null;
 return {...meta,ohlc,...(path?{path}:{}),rawChangePct:Number.isFinite(changePct)?changePct:null,rawChangePctBasis:'unadjusted',
  corporateActionEvidence:affected?'declared-action':actionUnresolved?'unknown':'declared-no-action',
  ...(affected?{corporateActionDates}:{}),
  ...(corporateActionUnknownDates.length?{corporateActionUnknownDates}:{}),touches,order:touches?.target&&touches?.stop?'unknown-intraday-order':null,
  status:affected?'corporate-action-present':actionUnresolved?'corporate-action-unknown':!Number.isFinite(changePct)?'invalid-return':'observed',
  changePct:!actionUnresolved&&Number.isFinite(changePct)?changePct:null,
  ...(!actionUnresolved&&Number.isFinite(changePct)?{windowEvidenceVersion:WINDOW_EVIDENCE,windowEvidenceDates:windowDates}:{} )};
}
const receiptStatuses=new Set(['calendar-unknown','pending-close','missing-bar','awaiting-review','invalid-bar','conflict',
 'suspended-or-no-volume','basis-unknown','volume-unknown','corporate-action-present','corporate-action-unknown','invalid-return','observed']);
// Standalone validation of a saved observed receipt against its own recorded
// target. Used when the calendar is unavailable (e.g. past the bundled
// calendar's coverage year): absence of a calendar is not evidence against an
// already observed window, so a sweep must fail closed and preserve it
// instead of overwriting it with calendar-unknown. Every other check --
// source, hashes, receipt clock, arithmetic, full-session evidence -- is the
// same strength as the calendar-backed path; a tampered receipt is not
// preserved. When a calendar returns, the normal recomputation (including
// conflict detection) resumes and can still supersede the preserved window.
function savedObservedValid(saved,row,days,now){
 if(!saved||saved.days!==days||saved.status!=='observed'||disputed(saved)||!validDay(saved.target)||
  now<close(saved.target)||row.priceBasis!=='unadjusted'||!positive(row.price)||!validOHLC(saved.ohlc)||
  saved.source!==row.source||!clock(saved.receivedAt)||saved.receivedAt<close(saved.target)||saved.receivedAt>now||
  !hash(saved.archiveHash)||!hash(saved.observationHash)||typeof saved.changePct!=='number'||!Number.isFinite(saved.changePct)||
  Math.abs(saved.changePct-(saved.ohlc.close/row.price-1)*100)>1e-8)return false;
 if(saved.rawChangePct!==undefined){
  const raw=(saved.ohlc.close/row.price-1)*100;
  if(!Number.isFinite(saved.rawChangePct)||Math.abs(saved.rawChangePct-raw)>1e-8)return false;
 }
 // An older short-window receipt remains readable. Long windows produced
 // before the full-session gate need genuine archive revalidation.
 if(days===1&&saved.windowEvidenceVersion===undefined)return saved.windowEvidenceDates===undefined;
 const dates=saved.windowEvidenceDates;
 return saved.windowEvidenceVersion===WINDOW_EVIDENCE&&Array.isArray(dates)&&dates.length===days&&
  dates.at(-1)===saved.target&&dates.every((d,i)=>validDay(d)&&(!i||d>dates[i-1]));
}
function receiptMatches(saved,row,target,days,sessions,now){
 if(!saved||saved.target!==target||!receiptStatuses.has(saved.status)||disputed(saved)||
  saved.status==='pending-close'&&(!target||now>=close(target)))return false;
 if(saved.ohlc!=null&&!validOHLC(saved.ohlc))return false;
 if(saved.rawChangePct!==undefined){
  const raw=saved.ohlc&&positive(row.price)?(saved.ohlc.close/row.price-1)*100:null;
  if(raw===null?saved.rawChangePct!==null:!Number.isFinite(saved.rawChangePct)||Math.abs(saved.rawChangePct-raw)>1e-8)return false;
 }
 if(saved.status!=='observed')return saved.changePct===null;
 if(!savedObservedValid(saved,row,days,now))return false;
 return days===1&&saved.windowEvidenceVersion===undefined||
  JSON.stringify(saved.windowEvidenceDates)===JSON.stringify(sessions.slice(0,days));
}
function dateList(root){
 const dir=store.privateRoot(root);
 if(!fs.existsSync(dir))return [];
 return fs.readdirSync(dir,{withFileTypes:true}).filter(f=>f.isDirectory()&&validDay(f.name)).map(f=>f.name).sort();
}
function frozenRevision({root,day,code,revision,now=Date.now()}){
 if(!hash(revision)||!/^\d{6}$/.test(code)||!validDay(day))throw Error('冻结版本身份无效');
 const events=store.readEvents(dayDir(root,day),{asOf:now});
 if(!matchesReviewDay(events,day))return {status:'unavailable',day,code};
 const event=events.find(e=>e.hash===revision&&e.data.type==='daily-pick-freeze');
 const registered=event&&[...event.data.selected,...event.data.controls].filter(r=>r.code===code),row=registered?.[0];
 if(!row)return {status:'unavailable',day,code};
 const result={status:'observed',day,code,revision,at:event.data.at,rule:event.data.rule,ruleFingerprint:event.data.ruleFingerprint||null,
  role:row.role,reason:row.reason,exclusionKind:row.exclusionKind??null,decisionStage:row.decisionStage??null,frozenWeather:row.frozenWeather??null,score:row.score??null,quoteAt:row.quoteAt,receivedAt:row.receivedAt??null,source:row.source,price:row.price,priceBasis:row.priceBasis??null,plan:row.plan||null,opposition:row.opposition||[]};
 // This endpoint has no role parameter: duplicate code registrations are not a
 // licence to choose one role. Likewise, only the latest receipt's exact
 // revision/code/role fact can supply windows; never borrow the first revision.
 if(registered.length!==1)return {...result,outcomeStatus:'conflict'};
 const latest=events.filter(e=>e.data.type==='daily-pick-outcomes').at(-1);
 if(!latest)return {...result,outcomeStatus:'missing'};
 if(!Array.isArray(latest.data.facts))return {...result,outcomeStatus:'unknown'};
 const facts=latest.data.facts.filter(f=>Array.isArray(f)&&f[0]===revision&&f[1]===code&&f[2]===row.role);
 if(facts.length>1)return {...result,outcomeStatus:'conflict'};
 if(!facts.length)return {...result,outcomeStatus:'missing'};
 const windows=facts[0].length===4?facts[0][3]:null;
 if(!Array.isArray(windows)||!windows.length||windows.some(w=>!w||typeof w!=='object'||!horizons.includes(w.days)))
  return {...result,outcomeStatus:'unknown'};
 if(new Set(windows.map(w=>w.days)).size!==windows.length||windows.some(w=>disputed(w)||w.status==='conflict'))
  return {...result,outcomeStatus:'conflict'};
 return {...result,outcomeStatus:'available',windows};
}
function dailyReview(options){return reviewDay(options);}
function reviewDay({root,workspaceRoot,day,now=Date.now(),calendarFile,indexSeries,manualRoot,executionRoot,auctionRoot,save=false,authorize,includeAccountReview=true,summaryOnly=false,centralOnly=false},snapshot){
 const calendar=readResearchCalendar({asOf:now,calendarFile});
 const previous=calendar.tradeDates.filter(d=>d<aShareCalendarDate(now)).at(-1);
 day=day||previous;
 if(!day)return {status:'calendar-unknown',day:null,rows:[],counts:null};
 // A real holding need not have appeared in the frozen selection. Read the
 // original manual journal separately; never add it to the selected sample,
 // its outcome hash, or the five-window performance denominator.
 const account=includeAccountReview&&!summaryOnly?{accountReview:require('./daily-trade-review').dailyAccountReview({manualRoot,executionRoot,day,now})}:{};
 const events=store.readEvents(dayDir(root,day),{asOf:now});
 if(!matchesReviewDay(events,day)){
  if(save)throw Error('冻结名单与交易日不一致，未写入');
  return {status:'unavailable',reason:'review-day-mismatch',day,rows:[],counts:null,...account};
 }
 // Keep just the selected day's outcome references, never the entire 40-day archive.
 if(snapshot&&!snapshot.receipts)snapshot.receipts=events.filter(e=>e.data.type==='daily-pick-outcomes');
 const producerReview=centralOnly?null:require('./pick-producer-freeze').reviewProducerPublications({root,workspaceRoot,calendarFile,day,now,events,save,authorize,summaryOnly},snapshot?.history),frozen=events.filter(e=>e.data.type==='daily-pick-freeze').map(e=>
  !e.data.selected.length&&!completedEmptyScan(e.data.scan,day,e.data.at,e.data.status)?
   {...e,data:{...e.data,status:'unavailable'}}:e);
 if(!frozen.length)return {status:'no-freeze',day,rows:[],counts:null,producerReview,...account};
 const first=new Map(),revisions=[];
 for(const event of frozen){
  for(const row of [...event.data.selected,...event.data.controls]){
   const revision={...row,study:event.data.study,protocol:event.data.protocol||null,at:event.data.at,freezeRecordedAt:event.recordedAt,freezeHash:event.hash,rule:event.data.rule,ruleFingerprint:event.data.ruleFingerprint||null,market:event.data.market||null,versions:[event.hash],
    scanStagesHash:typeof event.data.scan?.receipt?.scanStages?.stagesHash==='string'?event.data.scan.receipt.scanStages.stagesHash:null};
   revisions.push(revision);
   const id=row.role+'/'+row.code,prior=first.get(id);
   if(prior){if(prior.versions.at(-1)!==event.hash)prior.versions.push(event.hash);continue;}
   first.set(id,revision);
  }
 }
 const latest=events.filter(e=>e.data.type==='daily-pick-outcomes').at(-1);
 let history=save&&first.size?store.readEvents(workspaceRoot,{asOf:now}):null;
 const receipts=new Map(),disputedReceipts=new Set();
 const keyOf=(freeze,code,role)=>JSON.stringify([freeze,code,role]);
 for(const fact of Array.isArray(latest?.data.facts)?latest.data.facts:[]){
  if(!Array.isArray(fact)||fact.length!==4)continue;
  const [freeze,code,role,windows]=fact,key=keyOf(freeze,code,role);
  if(receipts.has(key)){disputedReceipts.add(key);continue;}
  receipts.set(key,windows);
 }
 // A receipt hash proves storage integrity, not the exchange calendar. A
 // missing calendar cannot authorize moving T+1 to another plausible bar.
 // Cross-check each position against all retained observed prefixes for
 // this exact freeze, security and role. Never derive sessions from bars.
 let prefixes;
 function consistentPrefix(key,dates){
  if(!prefixes){
   prefixes=new Map();
   for(const event of events){
    if(event.data.type!=='daily-pick-outcomes'||!Array.isArray(event.data.facts))continue;
    for(const fact of event.data.facts){
     if(!Array.isArray(fact)||!Array.isArray(fact[3]))continue;
     const id=keyOf(...fact.slice(0,3));
     if(!receipts.has(id))continue;
     const shared=prefixes.get(id)??[];
     for(const w of fact[3]){
      if(w?.status!=='observed'||!horizons.includes(w.days))continue;
      const sequence=w.days===1?[w.target]:w.windowEvidenceDates;
      if(!Array.isArray(sequence)||sequence.length!==w.days||sequence.at(-1)!==w.target||
         !sequence.every((d,i)=>validDay(d)&&d>(i?sequence[i-1]:day)))continue;
      sequence.forEach((d,i)=>{
       if(shared[i]===undefined)shared[i]=d;
       else if(shared[i]!==d)shared[i]=null;
      });
     }
     prefixes.set(id,shared);
    }
   }
  }
  const prefix=prefixes.get(key);
  return dates.every((d,i)=>prefix?.[i]===d);
 }
 let allOutcomesFromReceipt=Array.isArray(latest?.data.facts);
 const calendars=new Map(),openingByDay=new Map();
 // Reconstruct the execution view from the original private source prefix.
 // A matching decision ID in an outcomes file cannot certify copied prices,
 // fees or a future/manual fill. Later corrections do not rewrite this prefix.
 const executionAsOf=save?now:clock(latest?.recordedAt)?latest.recordedAt:now;
 // C23 and C37 read the isolated central view. It still has to revoke
 // results whose original source was withdrawn after the saved outcome.
 // Load at most one bounded history prefix, only for mature selections.
 let centralEvents;
 function checkCentral(row,sessions){
  if(centralEvents===undefined){
   try{
    if(workspaceRoot)history??=store.readEvents(workspaceRoot,{asOf:now});
    centralEvents=history?eventsBySource(history):null;
   }catch{centralEvents=null;}
  }
  const events=centralEvents?.get(JSON.stringify([row.code,row.source]))||[];
  const checked=researchWindows(row,day,sessions,events,now,indexSeries,
   {bounded:centralEvents!==null,includePath:true});
  return {...row,reviewPaths:checked.map(reviewPathStatus)};
 }
 const fills=!centralOnly&&first.size&&(save||latest)?readExecutionSources({manualRoot,executionRoot,day,now:executionAsOf}):{};
 // One row/outcome implementation serves both the first-row display and every
 // frozen revision. Later revisions add facts, never another primary sample.
 function calculateRevisionOutcome(row){
  let exchange;try{exchange=symbolExchange(row.code);}catch{exchange='unknown';}
  if(!calendars.has(exchange))calendars.set(exchange,readResearchCalendar({asOf:now,symbol:row.code,calendarFile}));
  const c=calendars.get(exchange),i=c.tradeDates.indexOf(day),sessions=i>=0?c.tradeDates.slice(i+1):[];
  const receiptKey=keyOf(row.freezeHash,row.code,row.role),old=receipts.get(receiptKey);
  const windows=horizons.map(h=>{
   const ambiguous=disputedReceipts.has(receiptKey)||Array.isArray(old)&&old.filter(w=>w?.days===h).length>1;
   const saved=ambiguous?undefined:savedWindow(old,h),target=sessions[h-1]||null;
   // Preserve only the original observed dates. Do not invent dates when
   // the calendar is missing, or override an available, conflicting calendar.
   if(!target && c.status!=='available' && !ambiguous &&
      savedObservedValid(saved,row,h,latest?.recordedAt) &&
      saved.receivedAt<=latest.recordedAt && saved.target>day &&
      consistentPrefix(receiptKey,saved.windowEvidenceDates??[saved.target])){
    const dates=saved.windowEvidenceDates??[saved.target];
    if(!history&&workspaceRoot)history=snapshot?snapshot.history():store.readEvents(workspaceRoot,{asOf:now});
    const originals=history?.filter(event=>event.hash===saved.archiveHash)??[];
    const original=originals.length===1?stockWindow(row,dates,h,originals,latest.recordedAt):null;
    if(original?.status==='observed'&&original.observationHash===saved.observationHash&&
      original.receivedAt===saved.receivedAt&&store.digest(original.ohlc)===store.digest(saved.ohlc)){
     const checked=stockWindow(row,dates,h,history,now);
     const preserved={...checked,calendarPreserved:true,
      benchmark:benchmark.closingIndex(row.benchmarkAnchor,saved.target,indexSeries,now,saved.benchmark)};
     if(store.digest(preserved)!==store.digest(saved))allOutcomesFromReceipt=false;
     return preserved;
    }
   }
   if(!save){
    if(!ambiguous&&receiptMatches(saved,row,target,h,sessions,now)){
     const validated={...saved,execution:'unknown',netReturn:null,
      benchmark:benchmark.closingIndex(row.benchmarkAnchor,target,indexSeries,now,saved.benchmark)};
     if(store.digest(validated)!==store.digest(saved))allOutcomesFromReceipt=false;
     return validated;
    }
    // A duplicate is a conflict, not whichever value was stored last.
    // A fresh write can only resolve it by re-reading the original archive.
    allOutcomesFromReceipt=false;
    if(ambiguous&&target&&now>=close(target))return {...windowBase(h,target),status:'conflict'};
   }
   const w=stockWindow(row,sessions,h,save?history:[],now);
   if(!save&&w.status==='missing-bar')return {...w,status:'awaiting-review'};
   return {...w,benchmark:benchmark.closingIndex(row.benchmarkAnchor,w.target,indexSeries,now,saved?.target===w.target?saved?.benchmark:undefined)};

  });
  return {outcome:{...row,windows},sessions,calendar:c,calendarIndex:i};
 }
 const revisionOutcomes=[],calculatedByRevision=new Map();
 for(const [index,revision] of revisions.entries()){
  const calculated=calculateRevisionOutcome(revision);
  // The isolated central read revalidates every selected revision used by long
  // diagnostics, not only the row visible in the primary projection.
  const outcome=centralOnly&&!save&&revision.role==='selected'&&calculated.outcome.windows.some(w=>w.status==='observed')?
   checkCentral(calculated.outcome,calculated.sessions):calculated.outcome;
  revisionOutcomes.push(outcome);calculatedByRevision.set(revision,{...calculated,outcome,index});
 }
 const primaryResults=new Map(),rows=[...first.values()].map(row=>{
  const {outcome,sessions,calendar:c,calendarIndex:i}=calculatedByRevision.get(row);
  if(centralOnly){primaryResults.set(row,outcome);return outcome;}
  const stored=latest?.data.scenarios?.find(item=>item.freezeHash===row.freezeHash&&item.code===row.code);
  if(save&&new Date(day).getUTCDay()===5&&sessions[1]&&!openingByDay.has(sessions[1]))
   openingByDay.set(sessions[1],openingArchive(auctionRoot,sessions[1]));
  const scenario=save&&row.role==='selected'?expectationGapReplay(row,day,sessions,history,now,openingByDay.get(sessions[1]),c.tradeDates[i-1]):scenarioForCalendar(stored?.value,c.tradeDates);
  const savedFills=Array.isArray(latest?.data.fills)?latest.data.fills.filter(f=>f?.id===row.decisionId):[];
  const previousFill=savedFills.length===1?savedFills[0].evidence:null;
  const execution=save||savedFills.length?executionEvidence(row,day,fills,executionAsOf):null;
  if(!save&&(savedFills.length>1||previousFill&&store.digest(previousFill)!==store.digest(execution)))allOutcomesFromReceipt=false;
  const result={...outcome,execution,scenario,calendarHash:c.metadata?.sha256||null,
   calendarStatus:c.status,calendarReason:c.status==='available'?null:c.reason||'calendar-unavailable'};
  primaryResults.set(row,result);return result;
 });
 for(const [revision,result] of primaryResults)revisionOutcomes[calculatedByRevision.get(revision).index]=result;
 // Attach the frozen per-security scan stage to each central row by exact
 // stagesHash identity: the central freeze binds the summary hash, the
 // candidate-pool freeze holds the full grouped archive. No hash (legacy
 // freeze), a missing archive, or a conflicting archive all stay unknown
 // -- the stage is never borrowed from a different scan.
 const scanStageIndex=centralOnly?null:require('./pick-producer-freeze').frozenScanStageArchives(events,day);
 for(const row of rows){
  if(!row.scanStagesHash){row.scanStage='unknown';row.scanStageStatus='legacy-freeze-without-scan-stage-hash';continue;}
  const found=scanStageIndex?.byHash.get(row.scanStagesHash);
  if(!found){row.scanStage='unknown';row.scanStageStatus=centralOnly?'central-only-readout':'scan-stage-archive-missing';continue;}
  if(found.status!=='valid'){row.scanStage='unknown';row.scanStageStatus='conflict';continue;}
  const looked=require('./candidate-scan-coverage').lookupScanStage(found.archive,row.code,{day});
  row.scanStage=looked.stage;row.scanStageStatus=looked.status;row.scanStageFreezeHash=found.freezeHash;
 }
 const picked=rows.filter(r=>r.role==='selected'),last=frozen.at(-1);
 const counts={selected:picked.length,observed:0,up:0,down:0,flat:0,unknown:0,pending:0};
 for(const row of picked){
  const w=savedWindow(row.windows,1);
  if(w?.status==='pending-close')counts.pending++;
  else if(w?.status!=='observed'||typeof w.changePct!=='number'||!Number.isFinite(w.changePct))counts.unknown++;
  else {counts.observed++;counts[w.changePct>0?'up':w.changePct<0?'down':'flat']++;}
 }
 const status=picked.length?'selected':frozen.some(e=>e.data.status==='unavailable')?'coverage-incomplete':frozen.every(e=>e.data.status==='risk-blocked')?'risk-blocked':'screened-empty';
 const priorDay=calendar.tradeDates.filter(d=>d<day).at(-1);
 const earlier=save&&priorDay?store.readEvents(dayDir(root,priorDay),{asOf:now}):null;
 const prior=earlier&&matchesReviewDay(earlier,priorDay)?earlier.filter(e=>e.data.type==='daily-pick-outcomes').at(-1)?.data.health:null;
 const diagnostics=require('./pick-review-diagnostics').dailyDiagnostics(frozen,rows,save?prior:latest?.data.priorHealth,now,revisionOutcomes);
 const decisionLedger=validateDecisionLedger(last.data);
 const result={day,status,counts,rows,diagnostics,freezeCount:frozen.length,lastFreezeHash:last.hash,fullSessionCertified:false,producerReview,
  decisionLedger,decisionEntries:decisionLedger.status==='ready'?last.data.decisionEntries:null,...account};
 // Keep unavailable decisions separate from independent strategy publications.
 // Bind the explanation to the last incomplete event, even after a later empty scan.
 if(status==='coverage-incomplete'){
  const gaps=frozen.filter(e=>e.data.status==='unavailable'),event=gaps.at(-1);
  result.coverageGap={day,freezeHash:event.hash,at:event.data.at,recordedAt:event.recordedAt,
   incomplete:gaps.length,reasons:Array.isArray(event.data.reasons)?
    event.data.reasons.filter(r=>typeof r==='string'&&r.trim()).slice(0,8).map(r=>r.slice(0,300)):[]};
 }
 if(save){
  const facts=revisionOutcomes.map(r=>[r.freezeHash,r.code,r.role,r.windows]);
  const scenarios=rows.filter(r=>r.scenario).map(r=>({code:r.code,freezeHash:r.freezeHash,value:r.scenario}));
  const fills=rows.filter(r=>r.decisionId).map(r=>({id:r.decisionId,evidence:r.execution}));
  const key=store.digest([last.hash,facts,scenarios,fills,diagnostics.pairedDay,diagnostics.recent,prior||null]);
  result.reviewHash=appendChanged(root,day,'daily-pick-outcomes',key,{at:now,pairedDay:diagnostics.pairedDay,lastFreezeHash:last.hash,counts,facts,scenarios,fills,health:diagnostics.recent,priorHealth:prior||null},authorize,now).hash;
 }else result.reviewHash=allOutcomesFromReceipt&&latest?.data.lastFreezeHash===last.hash?latest.hash:null;
 return result;
}
// A re-read can reveal a withdrawal, but it cannot resolve an ambiguous
// saved outcome identity. Preserve the dated receipt and gate research only.
function researchWindows(row,day,sessions,events,now,indexSeries,{bounded,includePath=false}){
 const problem=require('./pick-review-diagnostics').frozenReviewInputProblem(row,day,now);
 return horizons.map(h=>{
  const target=sessions[h-1]||null,saved=savedWindow(row.windows,h);
  if(saved?.status==='conflict'||saved?.target!==target||saved?.days!==h)
   return {...windowBase(h,target),status:'conflict'};
  if(problem||!bounded)return {...windowBase(h,target),status:problem||'source-unavailable'};
  const w=stockWindow(row,sessions,h,events,now,includePath);
  // A second workspace can contain plausible bars for the same code and
  // dates. Verify the exact saved receipt as well as the current history.
  if(saved.status==='observed'&&w.status==='observed'){
   const original=events.find(e=>e.hash===saved.archiveHash);
   if(!original)return {...windowBase(h,target),status:'source-unavailable'};
   const proof=w.archiveHash===saved.archiveHash?w:stockWindow(row,sessions,h,[original],now);
   if(proof.status!=='observed'||proof.observationHash!==saved.observationHash||
      proof.receivedAt!==saved.receivedAt||store.digest(proof.ohlc)!==store.digest(saved.ohlc))
    return {...windowBase(h,target),status:'conflict'};
  }
  return {...w,benchmark:benchmark.closingIndex(row.benchmarkAnchor,target,indexSeries,now,saved.benchmark)};
 });
}

function eventsBySource(history){
 const bySource=new Map();
 for(const event of history){
  const key=JSON.stringify([event.data?.symbol,event.data?.provider]),group=bySource.get(key)||[];
  group.push(event);bySource.set(key,group);
 }
 return bySource;
}
function reviewPathStatus(w){
 return w.path||{days:w.days,target:w.target,
  status:w.status==='observed'?'invalid-return':w.status,issueDay:w.windowIssueDate||null};
}
// Read the original journals in this same private worker. No new scheduler,
// outcome store or promotion path is created. A fixed calendar window includes
// days with missing freezes, so successful days cannot define the denominator.
function readPickReviewResearch(options={}){
 // A single verified prefix per read request, including a failed read. Neither
 // a later append nor a retry in another consumer can change this denominator.
 const now=options.now??Date.now();
 let observations,failed;
 const snapshot={history(){
  if(failed)throw failed;
  try{return observations??=store.readEvents(options.workspaceRoot,{asOf:now});}
  catch(error){failed=error;throw error;}
 }};
 const result=reviewDay({...options,now,save:false},snapshot);
 if(!result.day)return result;
 result.asOf=now;
 if(result.status==='unavailable')return result;
 const historyReceipts=snapshot.receipts;
 result.reviewHistory={total:historyReceipts.length,limit:50,earlierOmitted:Math.max(0,historyReceipts.length-50),
  rows:historyReceipts.slice(-50).reverse().map(e=>({reviewHash:e.hash,recordedAt:e.recordedAt,lastFreezeHash:e.data.lastFreezeHash}))};
 const calendar=readResearchCalendar({asOf:now,calendarFile:options.calendarFile});
 // 40 sessions = 20 cohort sessions + 20-session max horizon, so the oldest
 // 20 cohorts can actually mature at T+20 instead of being read-truncated.
 // Missing-freeze days stay in the denominator; original journals unchanged.
 const expectedDays=reviewExpectedDays(calendar.tradeDates,result.day),reviews=[],caseReviews=[];
 const readWindow=reviewReadWindowDisclosure(expectedDays);
 // Preserve the original per-session row capacity (1200/20) across the
 // doubled read window; the budget stays explicit and bounded.
 const rowBudget=60*readWindowSessions;
 let history=[],sourceStatus='available',checkedRows=0;
 try{history=snapshot.history();}catch{sourceStatus='unavailable';}
 const bySource=eventsBySource(history);
 const calendars=new Map();
 for(const day of expectedDays){
  let review;try{review=day===result.day?result:reviewDay({...options,day,now,save:false,includeAccountReview:false},snapshot);}
  catch{const missing={day,status:'unavailable',rows:[]};reviews.push(missing);caseReviews.push(missing);continue;}
  // Keep the original frozen control rows as well as selections for the
  // recent-case consumer. The health view below remains selected-only.
  caseReviews.push(review);
  // Current research must recheck the original observations; immutable saved
  // receipts still remain available in the normal dated review above.
  const current={...review,originalReviewHash:review.reviewHash,rows:[]};
  for(const row of review.rows||[]){
   if(row.role!=='selected')continue;
   let sessions=[];try{
    const exchange=symbolExchange(row.code);
    if(!calendars.has(exchange))calendars.set(exchange,readResearchCalendar({asOf:now,symbol:row.code,calendarFile:options.calendarFile}).tradeDates);
    const dates=calendars.get(exchange),i=dates.indexOf(day);sessions=i<0?[]:dates.slice(i+1);
   }catch{}
   const bounded=++checkedRows<=rowBudget&&sourceStatus==='available';
   const events=bySource.get(JSON.stringify([row.code,row.source]))||[];
   const windows=researchWindows(row,day,sessions,events,now,options.indexSeries,
    {bounded,includePath:day===result.day});
   if(day===result.day){
    const first=savedWindow(windows,1);
    row.nextSession=require('./pick-close-scorecard').nextSessionComparison(row,day,first,events,now);
    row.reviewPaths=windows.map(reviewPathStatus);
   }
   current.rows.push({...row,windows});
  }
  reviews.push(current);
 }
 result.strategyEvaluation=require('./strategy-health-monitor').frozenPickStrategyEvaluation(reviews,{asOf:now,expectedDays,
  sourceStatus:sourceStatus==='available'&&checkedRows<=rowBudget?'available':sourceStatus==='unavailable'?'unavailable':'over-budget'});
 result.strategyEvaluation.checkedRows=Math.min(checkedRows,rowBudget);result.strategyEvaluation.rowBudget=rowBudget;
 result.reviewReadWindow=readWindow;result.strategyEvaluation.readWindow={...readWindow};
 // Independent publications already have causal, naturally matured windows.
 // Consume them separately: they never acquire the central selection scope.
 result.producerStrategyEvaluation=require('./strategy-health-monitor').frozenProducerStrategyEvaluation(reviews,{asOf:now,expectedDays});
 result.producerStrategyEvaluation.readWindow={...readWindow};
 let knowledge;try{knowledge=sourceStatus==='available'?require('./research-knowledge-index').readKnowledgeIndex(options.workspaceRoot,{asOf:now,events:history}):{status:'unavailable',rows:[]};}
 catch{knowledge={status:'unavailable',rows:[]};}
 const caseBuilder=require('./pick-review-diagnostics').buildReviewCaseIndex;
 if(caseBuilder)result.caseIndex=caseBuilder({day:result.day,rows:result.rows,knowledge,asOf:now,reviewHash:result.reviewHash,
  offset:options.caseOffset??0,limit:options.caseLimit??50,code:options.caseCode,category:options.caseCategory});
 // Current-day allCases cannot declare a whole-period frozen denominator.
 // Reuse the original per-day reads and the same checked workspace prefix;
 // missing original days and bounded omissions stay explicit unknowns.
 const recentRows=[],missingFreezeDays=[],incompleteFreezeDays=[];
 let recentCheckedRows=0,frozenRowsRead=0;
 for(const review of caseReviews){
  if(!Number.isSafeInteger(review.freezeCount)||review.freezeCount<1||!hash(review.lastFreezeHash))
   missingFreezeDays.push(review.day);
  else if(review.status==='coverage-incomplete')incompleteFreezeDays.push(review.day);
  for(const row of review.rows||[]){
   frozenRowsRead++;
   if(recentCheckedRows>=rowBudget)continue;
   recentCheckedRows++;
   let sessions=[];
   try{
    const exchange=symbolExchange(row.code);
    if(!calendars.has(exchange))calendars.set(exchange,readResearchCalendar({asOf:now,symbol:row.code,calendarFile:options.calendarFile}).tradeDates);
    const dates=calendars.get(exchange),i=dates.indexOf(review.day);sessions=i<0?[]:dates.slice(i+1);
   }catch{}
   const windows=researchWindows(row,review.day,sessions,
    bySource.get(JSON.stringify([row.code,row.source]))||[],now,options.indexSeries,
    {bounded:sourceStatus==='available'});
   // The original producer retained near/contrast rows from its qualified pool.
   recentRows.push({...row,windows,inScope:row.inScope===true||['near','contrast'].includes(row.role)});
  }
 }
 const keyOf=row=>JSON.stringify([row.freezeHash,row.code,row.role]);
 const checkedByFreeze=new Map(recentRows.map(row=>[keyOf(row),row]));
 // Never backfill a missing or omitted live case with an older saved label.
 const currentCases=result.rows.map(row=>checkedByFreeze.get(keyOf(row))||{...row,windows:[]});
 // DTL 只读投影：near/contrast/blocked 对照行进入类型化合同视图
 // （来源/排除身份/学习资格披露），阈值仍由调用方声明，未声明时
 // 全部 unknown；不改正式 counts/diagnostics/策略口径，不写回。
 result.controlCaseProjection=require('./review-case-contract').projectReviewControlCases(
  {day:result.day,asOf:now,rows:currentCases,thresholds:options.caseContractThresholds||{}});
 // 重复错误跨日聚合：复用本入口已读的逐日 reviews 的原 warnings
 // 类型码与 failureCases，只读汇总；身份冲突 fail-closed、重读幂等。
 result.diagnosticsHistory=require('./pick-review-diagnostics').aggregateReviewDiagnosticsHistory(
  reviews.map(r=>({day:r.day,warnings:r.diagnostics?.warnings,failureCases:r.diagnostics?.failureCases})));
 // DTL 假设草案链消费（只读）：仅当调用方显式声明草案时，沿本入口
 // 已分类对照案例复验生成 pending-owner-ruling 草案；未声明不发明
 // hypothesis，采纳/登记待 QS/C 裁定，不写回、不晋级。
 const draftThresholds={...(options.caseContractThresholds||{}),
  horizonDays:result.controlCaseProjection.horizonDays,asOf:now};
 const selectedClassification=require('./review-case-contract').classifyReviewCases(
  currentCases.filter(r=>r.role==='selected'),draftThresholds);
 const allCases=[...result.controlCaseProjection.cases,...selectedClassification.cases];
 result.hypothesisDrafts=require('./review-case-contract').buildHypothesisDrafts(
  allCases,options.hypothesisDraftDeclarations||[],draftThresholds,
  {asOf:now,evidenceIndex:history});
 // DTL case-feature consumer in the original review entry: the same
 // classified control+selected cases feed feature/exclusion evidence;
 // its nextAction drives the research follow-up below. Unverified
 // design-defect claims are downgraded inside the projection and the
 // draft chain above rejects them, so they never enter learning.
 result.caseFeatureEvidence=require('./evolution-research-statistics')
  .projectCaseFeatureEvidence({classification:{cases:allCases},
   thresholds:result.controlCaseProjection.thresholds
     ?{...result.controlCaseProjection.thresholds,
       horizonDays:result.controlCaseProjection.horizonDays}:null,
   minSamples:options.caseFeatureMinSamples??null,asOf:now,evidenceIndex:history});
 // DTL degradation consumer in the original review entry: per frozen
 // strategy/rule group, split mature selected rows into strictly ordered
 // baseline/current signal periods. Cost/regime-definition/QS inputs are
 // caller-declared (options.degradationBasis); without them the verdict
 // stays unknown with the exact gap, never a fabricated decline.
 result.strategyDegradationEvidence=projectReviewDegradation(reviews,options,now);
 // Former island projections, now consumed by this original entry on the
 // same classified cases: four-type sample study, recent strategy case
 // evidence, four-type hypothesis formation and multi-horizon
 // classification. Read-only; thresholds stay caller-declared.
 const evo=require('./evolution-research-statistics');
 const caseThresholds=result.controlCaseProjection.thresholds
  ?{...result.controlCaseProjection.thresholds,
    horizonDays:result.controlCaseProjection.horizonDays}:null;
 result.fourTypeSampleStudy=evo.projectFourTypeSampleStudy(
  {classification:{cases:allCases},thresholds:caseThresholds,
   minSamples:options.caseFeatureMinSamples??null,asOf:now,evidenceIndex:history});
 const recentScopeReason=!expectedDays.length?'original-calendar-window-unavailable':
  missingFreezeDays.length?'original-freeze-days-missing':
  incompleteFreezeDays.length?'original-freeze-days-incomplete':
  sourceStatus!=='available'?'original-outcome-source-unavailable':
  frozenRowsRead>rowBudget?'original-case-row-budget-exceeded':null;
 const recentClassification=require('./review-case-contract').classifyReviewCases(recentRows,draftThresholds);
 result.recentStrategyCaseEvidence=evo.projectRecentStrategyCaseEvidence({classification:recentClassification,
  period:{from:expectedDays[0]??result.day,to:aShareCalendarDate(now)},
  declaredDenominator:{frozenSignals:recentScopeReason===null?frozenRowsRead:null},thresholds:caseThresholds,
  asOf:now,evidenceIndex:history});
 result.recentStrategyCaseEvidence.frozenScope={basis:'original-frozen-role-code-rows-per-day',
  from:expectedDays[0]??null,through:result.day,days:[...expectedDays],missingFreezeDays,incompleteFreezeDays,
  frozenRowsRead,checkedRows:recentCheckedRows,omittedRows:frozenRowsRead-recentCheckedRows,rowBudget,
  sourceStatus,reason:recentScopeReason,fullMarketCertified:false};
 const frozenDiagnosticsReviews=caseReviews.map(review=>({...review,rows:(review.rows||[]).map(row=>({
  ...row,windows:checkedByFreeze.get(keyOf(row))?.windows||[]}))}));
 result.frozenSignalResearch={scope:{...result.recentStrategyCaseEvidence.frozenScope},
  horizons:horizons.map(horizonDays=>{
   const projection=require('./pick-review-diagnostics').projectFrozenReviewDiagnostics(frozenDiagnosticsReviews,
    {asOf:now,horizonDays,edges:options.scoreCalibrationEdges??null,
     minSample:options.frozenSignalMinSample??null,rowBudget});
   if(recentScopeReason){
    if(projection.repeat)projection.repeat.decayObserved=null;
    if(projection.calibration)projection.calibration.highScoreAdvantage=null;
    projection.scopeReason=recentScopeReason;
   }
   return projection;
  })};
 result.fourTypeHypothesisFormation=require('./review-case-contract')
  .projectFourTypeHypothesisFormation({classification:{cases:allCases},
   declarations:options.hypothesisDraftDeclarations||[],
   thresholds:draftThresholds,asOf:now,evidenceIndex:history});
 result.multiHorizonClassification=require('./review-case-contract')
  .classifyReviewCasesMultiHorizon(currentCases,draftThresholds);
 result.researchNextActions=[result.caseFeatureEvidence.nextAction,
  result.strategyDegradationEvidence.nextAction].filter(Boolean);
 return result;
}

function projectReviewDegradation(reviews,options,now){
 const {projectStrategyDegradationEvidence}=require('./evolution-research-statistics');
 const horizon=Number.isSafeInteger(options.degradationHorizonDays)
  ?options.degradationHorizonDays:1;
 const groups=new Map();
 for(const review of reviews||[])for(const row of review.rows||[]){
  if(row.role!=='selected')continue;
  const strategies=Array.isArray(row.strategies)&&row.strategies.length
   ?row.strategies.map(x=>x?.id).filter(x=>typeof x==='string'&&x):['unknown'];
  const w=(row.windows||[]).find(x=>(x.days??x.horizonDays)===horizon);
  for(const strategyId of strategies){
   const key=JSON.stringify([strategyId,row.ruleFingerprint??null,row.source??null,row.priceBasis??null]);
   const g=groups.get(key)||{strategyId,ruleFingerprint:row.ruleFingerprint??null,
    source:row.source??null,priceBasis:row.priceBasis??null,rows:[]};
   g.rows.push({symbol:row.code,signalDate:review.day,targetDate:w?.target??null,
    outcomeKnownAt:w?.receivedAt??null,regime:row.frozenWeather?.status||'unknown',
    // stockWindow is a fixed-horizon gross price observation. An original
    // execution round trip is a separate receipt, without this window's
    // horizon/cost-definition binding; neither a caller cost hash nor its
    // existence makes the gross close change a net strategy outcome.
    netReturnPct:null,grossChangePct:w?.status==='observed'?w.changePct:null,
    freezeHash:row.freezeHash??null,decisionId:row.decisionId??null});
   groups.set(key,g);}}
 const basis=options.degradationBasis||{};
 const projected=[...groups.values()].slice(0,50).map(g=>{
  const days=[...new Set(g.rows.map(r=>r.signalDate))].sort();
  const split=Math.floor(days.length/2);
  const mk=(periodId,ds)=>({periodId,startDate:ds[0]??null,endDate:ds.at(-1)??null,
   strategyId:g.strategyId,version:basis.version||g.ruleFingerprint||'unknown-version',
   costFingerprint:basis.costFingerprint??null,horizonDays:horizon,
   regimeDefinitionFingerprint:basis.regimeDefinitionFingerprint??null,
   priceBasis:g.priceBasis||'unknown',
   rows:g.rows.filter(r=>ds.includes(r.signalDate))});
  const evidence=days.length>=2
   ?projectStrategyDegradationEvidence({baseline:mk('baseline',days.slice(0,split)),
     current:mk('current',days.slice(split)),qs:options.degradationQs??null,asOf:now})
   :{status:'unknown',reason:'insufficient-signal-periods',verdict:'unknown',
     degradationVerified:false};
  const grossRows=g.rows.filter(r=>typeof r.grossChangePct==='number'&&Number.isFinite(r.grossChangePct));
  return {strategyId:g.strategyId,ruleFingerprint:g.ruleFingerprint,
   source:g.source,priceBasis:g.priceBasis,signalDays:days.length,...evidence,
   ...(days.length>=2?{reason:'original-same-horizon-net-outcomes-unavailable',
    originalGateReason:evidence.reason}:{}),
   grossPriceEvidence:{basis:'unadjusted-price-change-before-costs',observedRows:grossRows.length,
    unknownRows:g.rows.length-grossRows.length}};});
 return {schemaVersion:1,kind:'dtl-review-strategy-degradation',asOf:now,horizonDays:horizon,
  status:projected.some(g=>g.status==='descriptive-only')?'descriptive-only':'unknown',
  groups:projected,degradationVerified:false,autoPromotion:false,canTrade:false,
  nextAction:projected.some(g=>g.verdict==='within-regime-decline-descriptive')
   ?'review-degradation-with-qs-no-auto-action'
   :'provide-cost-regime-definition-qs-and-mature-non-overlapping-periods',
  limitations:['原冻结窗口只给毛价变化；成本指纹声明不能产生同期限净收益，原执行往返结果保持独立口径',
   '环境来自冻结天气状态，定义指纹/QS阈值未声明时verdict恒unknown']};
}
module.exports={decisionEvidence,controlInputs,selectedInputs,completedEmptyScan,originalDecisionFreeze,freezeBoard,dailyReview,dateList,dueReviewDay,frozenRevision,reviewOriginalPriceWindow:stockWindow,readPickReviewResearch};
