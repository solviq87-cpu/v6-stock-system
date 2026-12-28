'use strict';
// Independent published research selections share the original private journal.
// They never acquire the decision center's live-quote authority or denominator.
const path=require('node:path');
const {isDeepStrictEqual:sameFields}=require('node:util');
const store=require('./research-workspace-store');
const {semanticRow,originalRowDay,producerSignalId,producerSignalIdentity}=require('./pick-producer-identity');
const {aShareCalendarDate,isAShareCalendarDate,knownOnMarketDay}=require('./a-share-calendar');
const {readResearchCalendar}=require('./research-calendar-source');
const {horizons}=require('./pick-review-horizons');
const {reviewRecommendationEvidence}=require('./recommendation-evidence-review');
const {immutableSnapshot}=require('./signal-evidence-chain');
const TYPE='daily-pick-producer-freeze',OUTCOMES='daily-pick-producer-outcomes';
const producers=new Set(['candidate-pool','trend-pool','ztPre','trendScan','steadyUp','yier','lianban']);
const clock=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const dayOf=value=>typeof value==='string'?value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null;
const close=day=>Date.parse(day+'T15:10:00+08:00');
const open=day=>Date.parse(day+'T09:30:00+08:00');
const directory=(root,day)=>path.join(store.privateRoot(root),day);

// Only the three closing scanners stamp both the publication and its rows
// with the same calculation clock. Never strip a provider or decision clock.
function repeatableScan(p){
 const receipt=p.sourceContext?.publication;
 return ['trendScan','ztPre','steadyUp'].includes(p.producer)&&p.sourceDay&&p.strategyVersion&&
  hash(p.ruleFingerprint)&&hash(receipt?.model)&&clock(receipt.scannedAt)&&receipt.scannedAt<=p.capturedAt&&
  p.sourceContext.day===p.sourceDay&&p.sourceContext.stale===false&&Array.isArray(receipt.codes)&&
  receipt.codes.length>0&&receipt.codes.length===p.rows.length;
}
function scanInput(p,row,i){
 const r=p.sourceContext.publication,e=row?.researchEvidence;
 if(row?.trendScannedAt!==r.scannedAt||row.code!==r.codes[i]||!e?.source||e.tradeDate!==p.sourceDay||
    !clock(e.receivedAt)||e.receivedAt>r.scannedAt)return null;
 const value=semanticRow(row);
 delete value.trendScannedAt;
 return value;
}
// The adjusted indicator series remains unchanged. Only a separately received
// closing quote can supply the baseline for prospective raw-price observation.
function closingReceipt(row,basis,index){
 const day=basis?.day,p=basis?.publication,e=row?.researchEvidence,q=basis?.originalCloses?.[index];
 if(!q||basis.stale!==false||!isAShareCalendarDate(day)||!Array.isArray(p?.codes)||p.codes[index]!==row.code||
    !clock(p.scannedAt)||p.scannedAt!==row.trendScannedAt||aShareCalendarDate(p.scannedAt)!==day||
    q.status!=='aligned'||q.code!==row.code||q.tradeDate!==day||e?.tradeDate!==day||
    !['tx','em'].includes(e.source)||q.source!==(e.source==='tx'?'tencent':e.source==='em'?'eastmoney':'')||
    !clock(q.quoteAt)||q.quoteAt<Date.parse(day+'T15:00:00+08:00')||!clock(q.receivedAt)||
    q.receivedAt<q.quoteAt||q.receivedAt>p.scannedAt||!clock(q.historyReceivedAt)||
    q.historyReceivedAt!==e.receivedAt||q.historyReceivedAt<close(day)||q.historyReceivedAt>p.scannedAt||
    q.price!==row.price||q.price!==q.adjustedClose||q.preClose!==q.adjustedPrevious||!(q.preClose>0)||
    q.retrospective!==true||q.label!==null||q.reportedPct!==q.changePct||!Number.isFinite(q.changePct)||
    q.canTrade!==false||q.canNotify!==false||q.canTrain!==false||!hash(q.quoteRecordId)||
    require('./quote-observation-view').quoteRecordId({...q,quoteSource:q.source,priceBasis:'unadjusted'})!==q.quoteRecordId)return null;
 return q;
}
function withClosingReceipts(rows,basis,stocks,histories,session){
 const at=basis?.publication?.scannedAt;
 if(!clock(at)||basis.stale!==false||!Array.isArray(rows)||!rows.length||rows.length>200)return basis;
 const {closingBasisReview}=require('./stock-measurements');
 const quotes=new Map(),codes=new Set(rows.map(r=>r.code));
 for(const q of stocks)if(codes.has(q?.code))quotes.set(q.code,quotes.has(q.code)?null:q);
 const enriched={...basis,originalCloses:{}};
 for(const [i,row] of rows.entries()){
  const quote=quotes.get(row.code);
  if(!quote||quote.baseAnalysisAllowed===false||quote.partial||quote.closed===false||quote.priceBasis!=='unadjusted')continue;
  enriched.originalCloses[i]=closingBasisReview(quote,histories.get(row.code),at,session);
  if(!closingReceipt(row,enriched,i))delete enriched.originalCloses[i];
 }
 return Object.keys(enriched.originalCloses).length?enriched:basis;
}
const rowIdentity=raw=>JSON.stringify([raw?.code??null,originalRowDay(raw)]);
function attributionConflict(publication){
 const {producer,sourceContext,sourceDay,capturedAt}=publication;
 return producer==='candidate-pool'&&sourceContext?.strategyAttribution!=null&&
  (sourceContext.day!=null&&sourceContext.day!==sourceDay||
   !knownOnMarketDay(sourceContext.strategyAttribution.asOf,sourceDay,capturedAt));
}
function captureProducerPublication(input,{capturedAt=Date.now()}={}){
 if(!clock(capturedAt)||!input||!producers.has(input.producer)||!Array.isArray(input.rows)||input.rows.length>(input.producer==='trend-pool'?870:200))
  throw Error('原策略发布输入无效');
 const declaredSourceDay=Object.hasOwn(input,'declaredSourceDay')?input.declaredSourceDay:input.sourceDay??null,normalized=dayOf(declaredSourceDay),captureDay=aShareCalendarDate(capturedAt);
 const sourceDay=isAShareCalendarDate(normalized)&&normalized<=captureDay?normalized:null,archiveDay=sourceDay||captureDay;
 if(input.strategyVersion!=null&&(typeof input.strategyVersion!=='string'||!input.strategyVersion.trim()||input.strategyVersion.length>160))throw Error('原策略发布版本无效');
 if(input.ruleFingerprint!=null&&!hash(input.ruleFingerprint))throw Error('原策略发布指纹无效');
 // Bounded, detached and synchronous: a producer cannot mutate a queued version.
 const detached=immutableSnapshot({rows:input.rows,sourceContext:input.sourceContext??null});
 const rows=store.canonical(detached.rows);
 const value={schemaVersion:1,producer:input.producer,sourceDay,declaredSourceDay,archiveDay,capturedAt,
  sourceContext:store.canonical(detached.sourceContext),
  strategyVersion:input.strategyVersion||null,ruleFingerprint:input.ruleFingerprint||null,
  completePublishedList:input.completePublishedList===true,rows};
 const semantic={...value,rows:rows.map(semanticRow)};delete semantic.capturedAt;
 if(repeatableScan(value)){
  const inputs=rows.map((row,i)=>scanInput(value,row,i));
  if(inputs.every(Boolean)){
   semantic.rows=inputs;
   semantic.sourceContext=store.canonical(value.sourceContext);
   delete semantic.sourceContext.publication.scannedAt;
  }
 }
 if(value.producer==='candidate-pool'&&semantic.sourceContext&&typeof semantic.sourceContext==='object'){
  const context=store.canonical(semantic.sourceContext);delete context.finishedAt;
  if(context.scanStages&&typeof context.scanStages==='object')delete context.scanStages.finishedAt;
  if(attributionConflict(value))semantic.attributionTimeConflict=true;
  else if(context.strategyAttribution)delete context.strategyAttribution.asOf;
  semantic.sourceContext=context;
 }
 return immutableSnapshot({...value,key:store.digest(semantic)});
}

// Replay the original selected row at its capture time, including archived
// quoteAvailableAt and evidenceStatus. Keep the signed event and task IDs.
function originalSelectionEligible(row,publication){
 const raw=row?.raw,at=publication?.capturedAt,evidence=row?.researchEvidence;
 if(!clock(at)||row?.canObserve!==true||row.status!=='selected'||!raw||raw.code!==row.code||
    !evidence||row.sourceDay!==evidence.tradeDate)return false;
 const input=Object.hasOwn(raw,'researchEvidence')?raw:{...raw,researchEvidence:evidence};
 if(['tradeDate','source','receivedAt'].some(k=>input.researchEvidence?.[k]!==evidence[k]))return false;
 try{return reviewRecommendationEvidence(input,{purpose:'dated-observation',now:at}).canObserve===true;}
 catch{return false;}
}

function registration(row,publication,now,calendarFile){
 const calendar=readResearchCalendar({asOf:publication.capturedAt,symbol:row.code,calendarFile});
 const index=calendar.tradeDates.indexOf(row.sourceDay),sessions=index<0?[]:calendar.tradeDates.slice(index+1);
 const first=sessions[0]||null,prospective=first?Math.max(publication.capturedAt,now)<open(first):null;
 const context={producer:publication.producer,sourceDay:row.sourceDay,code:row.code,originalOrdinal:row.ordinal,
  signalId:row.signalId,calendarHash:calendar.metadata?.sha256||null,registeredAt:now,capturedAt:publication.capturedAt,prospective};
 const tasks=horizons.map(days=>{
  const target=sessions[days-1]||null;
  const status=!target?'calendar-unknown':!row.canObserve?'original-evidence-incomplete':prospective?'registered':'late-observation';
  // IDs retain the complete original body; only its repeated representation is factored.
  const body={...context,days,target,status};
  return {id:store.digest(body),days,target,status,dueAt:target?close(target):null};
 });
 return {context,tasks};
}

// Review tasks retain the original registration fields in both legacy full
// tasks and the factored representation. Check that body without replacing its
// ID or asserting source authenticity; an observation changes only its status.
function matchesRegisteredProducerTask(row,task,asOf){
 if(!task||typeof task!=='object'||Array.isArray(task)||!hash(task.id)||task.prospective!==true||
  task.producer!==row?.producer||task.sourceDay!==row?.sourceDay||task.code!==row?.code||
  !hash(task.signalId)||task.signalId!==row?.signalId||!hash(task.calendarHash)||
  !Number.isSafeInteger(task.originalOrdinal)||task.originalOrdinal<0||
  !clock(task.capturedAt)||task.capturedAt!==row?.firstCapturedAt||
  !clock(task.registeredAt)||task.registeredAt<task.capturedAt||!clock(asOf)||task.registeredAt>asOf)return false;
 const {producer,sourceDay,code,originalOrdinal,signalId,calendarHash,registeredAt,capturedAt,prospective,days,target}=task;
 return task.id===store.digest({producer,sourceDay,code,originalOrdinal,signalId,calendarHash,registeredAt,capturedAt,prospective,days,target,status:'registered'});
}

// Both the private daily readout and the effectiveness cohort must validate
// the same registration, archived prices, receipt clocks and arithmetic.
function producerTaskStatus(row,task,asOf,historyStatus){
 if(!task||!['observed','pending-close'].includes(task.status))return task?.status;
 const registered=matchesRegisteredProducerTask(row,task,asOf)&&horizons.includes(task.days)&&
  isAShareCalendarDate(task.target)&&task.target>row.sourceDay&&task.dueAt===close(task.target);
 if(registered&&task.status==='pending-close'&&task.dueAt>asOf)return 'pending-close';
 if(registered&&task.status==='observed'&&historyStatus==='available'&&clock(row.firstCapturedAt)&&row.firstCapturedAt<=asOf&&
    require('./pick-review-diagnostics').originalWindowObserved({...row,at:row.firstCapturedAt},task,asOf))return 'observed';
 return 'unverified-original-task';
}

// Identical projection on write and replay. Replay must not consult today's
// calendar, issue replacements for a registration, or edit the source journal.
function publicationSnapshot(publication,prior,register,outOfOrder=false){
 const counts=new Map();for(const row of publication.rows)if(typeof row?.code==='string')counts.set(rowIdentity(row),(counts.get(rowIdentity(row))||0)+1);
 const badAttribution=attributionConflict(publication);
 const rows=publication.rows.map((raw,ordinal)=>{
  const validCode=typeof raw?.code==='string'&&/^\d{6}$/.test(raw.code);
  let evidence=raw?.researchEvidence,evidenceKind='attached-research-evidence';
  if(raw&&typeof raw==='object'&&!Object.hasOwn(raw,'researchEvidence')){
   evidenceKind='same-original-quote-fields';
   const quoteDay=clock(raw.quoteAt)?aShareCalendarDate(raw.quoteAt):null;
   evidence={tradeDate:raw.tradeDate??raw.sourceTradeDate??quoteDay,source:raw.quoteSource??null,receivedAt:raw.receivedAt??null};
  }
  const rowSourceDay=isAShareCalendarDate(evidence?.tradeDate)?evidence.tradeDate:null;
  const reviewInput=evidenceKind==='same-original-quote-fields'?{...raw,researchEvidence:evidence}:raw;
  let review;try{review=reviewRecommendationEvidence(reviewInput,{purpose:'dated-observation',now:publication.capturedAt});}
  catch{review={canObserve:false,contra:[],missing:[{code:'ORIGINAL_REVIEW_UNAVAILABLE'}]};}
  const reasons=[...review.contra,...review.missing].map(x=>x.code);
  if(!validCode)reasons.push('INVALID_ORIGINAL_SECURITY');
  if(badAttribution)reasons.push('ORIGINAL_ATTRIBUTION_TIME_CONFLICT');
  if(counts.get(rowIdentity(raw))>1)reasons.push('DUPLICATE_ORIGINAL_SECURITY');
  const quoteDay=clock(raw?.quoteAt)?aShareCalendarDate(raw.quoteAt):null;
  const quoteConflict=evidenceKind==='same-original-quote-fields'&&quoteDay&&[raw.tradeDate,raw.sourceTradeDate].some(day=>day!=null&&day!==quoteDay);
  if(quoteConflict)reasons.push('ORIGINAL_QUOTE_DATE_CONFLICT');
  const quoteTimeConflict=evidenceKind==='same-original-quote-fields'&&raw.quoteAt!=null&&(!clock(raw.quoteAt)||raw.quoteAt>publication.capturedAt||!clock(raw.receivedAt)||raw.receivedAt<raw.quoteAt);
  if(quoteTimeConflict)reasons.push('ORIGINAL_QUOTE_TIME_CONFLICT');
  const {inputHash,signalId}=producerSignalIdentity(publication.producer,rowSourceDay,raw,publication.strategyVersion);
  const canObserve=validCode&&!badAttribution&&counts.get(rowIdentity(raw))===1&&!quoteConflict&&!quoteTimeConflict&&review.canObserve===true;
  const withdrawn=review.contra?.some(x=>x.code==='INVALIDATED_RESEARCH_EVIDENCE')===true;
  const row={ordinal,sourceDay:rowSourceDay,researchEvidence:evidence??null,evidenceKind,code:validCode?raw.code:null,originalCode:raw?.code??null,inputHash,signalId,
   canObserve,status:withdrawn?'withdrawn':canObserve?'selected':review.contra?.length?'contra':'incomplete',reasons:[...new Set(reasons)],raw};
  if(!register)return row;
  const registered=validCode?register(row):{context:null,tasks:[]};
  return {...row,registration:registered.context,tasks:registered.tasks};
 });
 const completePublishedList=!outOfOrder&&publication.completePublishedList&&rows.length>0&&publication.sourceDay!==null&&rows.every(row=>row.canObserve&&row.code&&counts.get(rowIdentity(row.raw))===1&&row.sourceDay===publication.sourceDay);
 const codes=new Set(rows.filter(r=>r.code).map(r=>r.code));
 const withdrawn=completePublishedList&&prior?prior.data.rows.filter(r=>r.code&&!codes.has(r.code))
  .map(r=>({code:r.code,sourceDay:r.sourceDay,signalId:r.signalId,from:prior.hash,reason:'producer-no-longer-selected'})):[];
 const dates=[...new Set(rows.map(row=>row.sourceDay))];
 const sourceGroups=dates.map(sourceDay=>({sourceDay,sourceRowCount:rows.filter(row=>row.sourceDay===sourceDay).length,selected:rows.filter(row=>row.sourceDay===sourceDay&&row.canObserve).length,completeReplacement:false}));
 return {type:TYPE,day:publication.archiveDay,sourceDay:publication.sourceDay,declaredSourceDay:publication.declaredSourceDay,sourceContext:publication.sourceContext,publicationStatus:rows.length?'published-list':'published-empty-unconfirmed',key:publication.key,producer:publication.producer,
  capturedAt:publication.capturedAt,strategyVersion:publication.strategyVersion,ruleFingerprint:publication.ruleFingerprint,
  completePublishedList,...(outOfOrder?{outOfOrder:true}:{}),declaredCompletePublishedList:publication.completePublishedList,sourceRowCount:publication.rows.length,rows,withdrawn,
  coverage:{scope:'actual-published-list-only',universeComplete:false,sourceRowCount:rows.length,sourceGroups,
   selected:rows.filter(r=>r.canObserve).length,incomplete:rows.filter(r=>r.status==='incomplete').length,contra:rows.filter(r=>r.status==='contra').length,withdrawn:rows.filter(r=>r.status==='withdrawn').length}};
}

// Compact and legacy full registrations have one identical task identity.
// Recompute the exact body, including the archived (not current) calendar.
function originalRegistration(row,publication,recordedAt){
 if(!Array.isArray(row.tasks))return false;
 if(!row.code)return row.registration==null&&row.tasks.length===0;
 if(row.tasks.length!==horizons.length)return false;
 const context=row.registration??row.tasks[0];
 if(!context||!(context.calendarHash===null||hash(context.calendarHash)))return false;
 const first=row.tasks[0]?.target;
 const prospective=first?recordedAt<open(first):null;
 const original={producer:publication.producer,sourceDay:row.sourceDay,code:row.code,
  originalOrdinal:row.ordinal,signalId:row.signalId,calendarHash:context.calendarHash,
  registeredAt:recordedAt,capturedAt:publication.capturedAt,prospective};
 if(row.registration!==undefined&&!sameFields(row.registration,original))return false;
 let previous=row.sourceDay;
 for(const [i,task] of row.tasks.entries()){
  const days=horizons[i],target=task?.target;
  if(target!==null&&(!hash(context.calendarHash)||!previous||!isAShareCalendarDate(target)||target<=previous))return false;
  const status=!target?'calendar-unknown':!row.canObserve?'original-evidence-incomplete':prospective?'registered':'late-observation';
  const window={days,target,status};
  const expected={id:store.digest({...original,...window}),...window,dueAt:target?close(target):null};
  if(!sameFields(task,row.registration?expected:{...original,...expected}))return false;
  previous=target;
 }
 return true;
}

// A newly disclosed availability timestamp can only remove an observation.
// Recover the prior bytes solely for checking the old row and publication
// identifiers. The new veto stays on the original row returned to consumers.
function originalInput(row,publication){
 const raw=row.raw;
 if(!row.canObserve||!clock(raw?.quoteAvailableAt)||raw.quoteAvailableAt<=publication.capturedAt)return raw;
 const {quoteAvailableAt,...prior}=raw;
 return store.digest(semanticRow(prior))===row.inputHash?prior:raw;
}

function verifiedProducerPublications(events,day,now){
 const complete=new Map(),latest=new Map(),accepted=[];
 for(const event of events){
  const d=event?.data;
  if(d?.type!==TYPE||!producers.has(d.producer)||event.kind!=='diagnostic'||!hash(event.hash)||
     !clock(now)||!clock(event.recordedAt)||event.recordedAt>now||!clock(d.capturedAt)||
     d.capturedAt>event.recordedAt||d.day!==day||
     !Array.isArray(d.rows)||d.rows.length!==d.sourceRowCount)continue;
  try{
   const raw=d.rows.map(row=>originalInput(row,d));
   const publication=captureProducerPublication({...d,rows:raw,completePublishedList:d.declaredCompletePublishedList},
    {capturedAt:d.capturedAt});
   if(publication.key!==d.key||publication.archiveDay!==day)continue;
   const outOfOrder=d.capturedAt<(latest.get(d.producer)??0);
   const reference=publicationSnapshot(publication,complete.get(d.producer),null,outOfOrder);
   const {rows,...meta}=d,{rows:expected,...envelope}=reference;
   if(!sameFields(meta,envelope)||!rows.every((row,i)=>{
    const {tasks,registration,...selection}=row;
    return sameFields({...selection,raw:raw[i]},expected[i])&&originalRegistration(row,publication,event.recordedAt);
   }))continue;
   const laterVeto=rows.some((row,i)=>row.raw!==raw[i]);
   if(laterVeto&&d.withdrawn.length)continue;
   accepted.push(event);
   if(!outOfOrder)latest.set(d.producer,d.capturedAt);
   if(d.completePublishedList&&!laterVeto)complete.set(d.producer,event);
  }catch{
   // Isolate malformed publications. Never apply their withdrawals to
   // earlier valid selections or remove an independent producer's history.
  }
 }
 return accepted;
}

function freezeProducerPublication(root,input,{now=Date.now(),authorize,calendarFile}={}){
 if(typeof authorize!=='function'||!authorize())throw Error('主实例授权已失效');
 if(!clock(input?.capturedAt))throw Error('原策略发布冻结时钟或指纹无效');
 const publication=captureProducerPublication(input,{capturedAt:input?.capturedAt});
 if(publication.key!==input.key||!clock(now)||publication.capturedAt>now)throw Error('原策略发布冻结时钟或指纹无效');
 const dir=directory(root,publication.archiveDay),events=store.readEvents(dir),
  same=e=>e.data.type===TYPE&&e.data.producer===publication.producer,
  source=events.filter(same),last=source.at(-1),
  verified=verifiedProducerPublications(source,publication.archiveDay,now);
 // An out-of-order receipt cannot stand in for a later, current publication
 // of the same inputs. Retries within the same timing class remain idempotent.
 const outOfOrder=verified.some(e=>e.data.capturedAt>publication.capturedAt);
 if(last?.data.key===publication.key&&verified.at(-1)===last&&(!last.data.outOfOrder||outOfOrder))
  return store.appendEvent(dir,'diagnostic',last.data,{
  requestId:last.requestId,now,beforeCommit:authorize,
  beforeCommitLocked:({events:locked})=>locked.filter(same).at(-1)?.hash===last.hash});
 // Preserve a delayed callback's original registration. It cannot be a
 // replacement for a more recent capture, even if its own list was complete.
 const prior=verified.filter(e=>e.data.completePublishedList===true&&
  !e.data.rows.some(row=>originalInput(row,e.data)!==row.raw)).at(-1);
 const value=publicationSnapshot(publication,prior,row=>registration(row,publication,now,calendarFile),outOfOrder);
 return store.appendEvent(dir,'diagnostic',value,{requestId:store.digest([TYPE,publication.producer,publication.archiveDay,last?.hash||null,publication.key]),
  now,beforeCommit:authorize,beforeCommitLocked:({events:locked})=>locked.filter(same).at(-1)?.hash===last?.hash});
}


// Frozen per-security scan stages live in the candidate-pool freeze
// sourceContext (full grouped archive); the central freeze binds only the
// summary stagesHash. Index valid archives by that hash so the original
// review can attach the exact scan stage to each frozen row. Legacy
// freezes without the field stay unknown; conflicting archives fail
// closed and are disclosed, never silently trusted.
function frozenScanStageArchives(events,day){
 const candidates=(Array.isArray(events)?events:[]).filter(e=>e?.data?.type===TYPE&&e.data.producer==='candidate-pool');
 // The standalone stage-index utility also accepts projections containing
 // only a stage archive. Full journal entries require the publication chain.
 const projected=candidates.every(e=>e.kind===undefined&&e.recordedAt===undefined&&e.data.rows===undefined);
 return indexScanStages(projected?candidates:verifiedProducerPublications(candidates,day,Date.now()),day);
}
function indexScanStages(events,day){
 const {validateScanStageArchive}=require('./candidate-scan-coverage');
 const byHash=new Map(),freezes=[];
 const archiveIdentity=a=>a?JSON.stringify(store.canonical({...a,finishedAt:undefined})):null;
 for(const event of Array.isArray(events)?events:[]){
  if(event?.data?.type!==TYPE||event.data.producer!=='candidate-pool')continue;
  const archive=event.data.sourceContext?.scanStages??null;
  const checked=validateScanStageArchive(archive,{day});
  const entry={freezeHash:event.hash,capturedAt:event.data.capturedAt??null,
   status:checked.status,reason:checked.reason??null,
   stagesHash:typeof archive?.stagesHash==='string'?archive.stagesHash:null,
   counts:archive?.counts??null,total:archive?.total??null};
  freezes.push(entry);
  if(checked.status==='valid'&&entry.stagesHash){
   const prior=byHash.get(entry.stagesHash);
   // finishedAt is receipt metadata outside stagesHash (a repeat scan of
   // the same snapshot moves only it); strip it before comparing, or two
   // freezes of the identical archive read as a false conflict. Every
   // other field must still match exactly.
   if(prior&&archiveIdentity(prior.archive)!==archiveIdentity(archive))
    byHash.set(entry.stagesHash,{status:'conflict',reason:'same-stages-hash-different-archive',freezeHash:event.hash,archive:null});
   else if(!prior)byHash.set(entry.stagesHash,{status:'valid',freezeHash:event.hash,capturedAt:entry.capturedAt,archive});
  }
 }
 const valid=freezes.filter(f=>f.status==='valid');
 return {byHash,evidence:{schemaVersion:1,scope:'candidate-pool-frozen-scan-stages',
  status:!freezes.length||freezes.every(f=>f.status==='unknown')?'unknown':valid.length?'recorded':freezes.some(f=>f.status==='conflict')?'conflict':'over-budget',
  freezeCount:freezes.length,validFreezeCount:valid.length,
  conflictFreezeCount:freezes.filter(f=>f.status==='conflict').length,
  unknownFreezeCount:freezes.filter(f=>f.status==='unknown').length,
  overBudgetFreezeCount:freezes.filter(f=>f.status==='over-budget').length,
  latest:freezes.at(-1)??null,freezes:freezes.slice(-20),freezesOmitted:Math.max(0,freezes.length-20),
  rejectionCauseVerified:false,
  note:'阶段只证明该股在原扫描中到达哪一步，不证明被哪条规则拒绝或已错失机会；历史无此字段保持unknown。'}};
}

function reviewProducerPublications({root,workspaceRoot,calendarFile,day,now=Date.now(),events,save=false,authorize,summaryOnly=false}={},readHistory){
 const history=events||store.readEvents(directory(root,day),{asOf:now}),freezes=verifiedProducerPublications(history,day,now);
 const unverified=history.filter(event=>event.data.type===TYPE).length-freezes.length;
 const cases=new Map(),byDay=new Map();
 const bucket=(producer,date)=>JSON.stringify([producer,date]);
 for(const event of freezes){
  const p=event.data,scan=repeatableScan(p);
  for(const [index,original] of p.rows.entries()){
   const row=original.canObserve&&!originalSelectionEligible(original,p)?
    {...original,canObserve:false,status:'contra'}:original;
   // Invalid IDs remain in source counts; never invent a replacement security.
   if(!row.code)continue;
   // Legacy journals include the scan clock in signalId. Keep every signed
   // version, but only the first registration can supply evaluation windows.
   const input=scan&&scanInput(p,row.raw,index);
   const identity=input?'scan/'+store.digest([p.sourceContext.publication.model,input]):row.signalId;
   const id=JSON.stringify([p.producer,row.sourceDay,row.code,p.strategyVersion,identity]);
   let item=cases.get(id);
   const dayKey=bucket(p.producer,row.sourceDay);
   let byCode=byDay.get(dayKey);
   if(!byCode)byDay.set(dayKey,byCode=new Map());
   let versions=byCode.get(row.code);
   if(!versions)byCode.set(row.code,versions=[]);
   if(!p.outOfOrder)for(const prior of versions)if(prior!==item&&prior.currentStatus!=='withdrawn')prior.currentStatus='superseded';
   if(!item){
    const receipt=input&&row.canObserve&&row.sourceDay===p.sourceDay&&row.raw.priceBasis==null&&row.raw.quoteAt==null
     ?closingReceipt(row.raw,p.sourceContext,index):null;
    item={producer:p.producer,sourceDay:row.sourceDay,code:row.code,strategyVersion:p.strategyVersion,
    firstFreezeHash:event.hash,firstCapturedAt:p.capturedAt,firstRecordedAt:event.recordedAt,
    ruleFingerprint:p.ruleFingerprint??null,ruleFingerprintConflict:false,
    signalId:row.signalId,price:row.raw.price??null,name:row.raw.name??null,
    source:row.researchEvidence?.source??null,sourceReceivedAt:row.researchEvidence?.receivedAt??null,
    quoteAt:row.raw.quoteAt??null,priceBasis:row.raw.priceBasis??null,
    ...(receipt?{source:receipt.source,sourceReceivedAt:receipt.receivedAt,quoteAt:receipt.quoteAt,
     priceBasis:'unadjusted',originalClose:receipt}:{}),
    canObserve:row.canObserve,tasks:row.tasks.map(task=>row.registration?{...row.registration,...task}:task),versions:[],status:row.status};cases.set(id,item);versions.push(item);}
   if(item.ruleFingerprint!==(p.ruleFingerprint??null))item.ruleFingerprintConflict=true;
   item.versions.push({freezeHash:event.hash,signalId:row.signalId,inputHash:row.inputHash,capturedAt:p.capturedAt,
    recordedAt:event.recordedAt,status:row.status,...(row!==original?{recordedStatus:original.status}: {})});
   if(!p.outOfOrder)item.currentStatus=row.status;
   else item.currentStatus??='late-publication';
  }
  if(!p.outOfOrder&&!p.completePublishedList&&p.sourceDay){
   const codes=new Set(p.rows.filter(row=>row.code).map(row=>row.code));
   for(const [code,versions] of byDay.get(bucket(p.producer,p.sourceDay))||[]){
    if(!codes.has(code))for(const item of versions)if(item.currentStatus!=='withdrawn')item.currentStatus='unconfirmed-in-later-publication';
   }
  }
  for(const removed of p.withdrawn){
   for(const item of byDay.get(bucket(p.producer,removed.sourceDay))?.get(removed.code)||[])item.currentStatus='withdrawn';
  }
 }
 const needsHistory=[...cases.values()].some(row=>row.canObserve&&row.priceBasis==='unadjusted'&&
  ['tencent','eastmoney'].includes(row.source)&&row.tasks.some(task=>task.status==='registered'&&task.dueAt<=now));
 let historyStatus='not-needed',observations=[];
 if(needsHistory){
  if(typeof workspaceRoot!=='string')historyStatus='unavailable';
  else try{observations=!save&&readHistory?readHistory():store.readEvents(workspaceRoot,{asOf:now});historyStatus='available';}
  catch{historyStatus='unavailable';}
 }
 const bySource=new Map();
 for(const event of observations){
  const key=JSON.stringify([event.data?.symbol,event.data?.provider]),group=bySource.get(key)||[];
  group.push(event);bySource.set(key,group);
 }
 const calendars=new Map(),needed=new Map();
 // Prior observed task receipts, for fail-closed preservation when the
 // calendar becomes unavailable (see the calendar branch below).
 const priorOutcome=history.filter(e=>e.data.type===OUTCOMES).at(-1),priorObservedTasks=new Map();
 const priorData=priorOutcome?.data;
 if(priorData?.day===day&&priorData.checkedAt===priorOutcome.recordedAt&&priorOutcome.recordedAt<=now&&
    Array.isArray(priorData.facts)&&Array.isArray(priorData.outcomeReceipts)&&Array.isArray(priorData.sourceHashes)&&
    priorData.key===store.digest([priorData.sourceHashes,priorData.facts,priorData.outcomeReceipts,...(priorData.sessionWindows===undefined?[]:[priorData.sessionWindows])])){
  for(const fact of priorData.facts)for(const task of Array.isArray(fact?.tasks)?fact.tasks:[]){
   if(!hash(task?.id))continue;
   priorObservedTasks.set(task.id,priorObservedTasks.has(task.id)?null:{fact,task});
  }
 }
 function preservedObservation(row,task){
  const item=priorObservedTasks.get(task.id);
  if(!item||!matchesRegisteredProducerTask(row,task,priorOutcome.recordedAt))return null;
  const {fact,task:saved}=item,obs=saved.observation;
  if(fact.producer!==row.producer||fact.code!==row.code||fact.strategyVersion!==row.strategyVersion||
     fact.firstFreezeHash!==row.firstFreezeHash||!priorData.sourceHashes.includes(row.firstFreezeHash)||
     saved.status!=='observed'||!Array.isArray(obs)||obs.length!==4||obs[0]!=='observed'||
     !Number.isFinite(obs[1])||!Array.isArray(obs[2])||obs[2].length!==4||
     !Number.isSafeInteger(obs[3])||obs[3]<0)return null;
  const receipt=priorData.outcomeReceipts[obs[3]];
  if(!Array.isArray(receipt)||receipt.length!==5||receipt[0]!==row.source||!clock(receipt[1])||
     receipt[1]<task.dueAt||receipt[1]>priorOutcome.recordedAt||!hash(receipt[2])||
     !hash(receipt[3])||!hash(receipt[4])||receipt[4]!==task.calendarHash)return null;
  const evidence=bySource.get(JSON.stringify([row.code,row.source]))||[];
  const originals=evidence.filter(event=>event.hash===receipt[2]);
  if(originals.length!==1||!Array.isArray(originals[0].data.bars))return null;
  // Only replay calendar-backed dates. Bars cannot define trading days.
  // A legacy T+1 task already carries its entire window in the frozen target.
  const dates=priorData.sessionWindows?.[receipt[4]+'/'+row.sourceDay]?.[task.days]??
   (task.days===1?[task.target]:null);
  if(!Array.isArray(dates)||dates.length!==task.days||dates.at(-1)!==task.target||
    !dates.every((d,i)=>isAShareCalendarDate(d)&&d>(i?dates[i-1]:row.sourceDay)))return null;
  if(row.tasks.some(t=>t.status==='registered'&&t.days<=task.days&&dates[t.days-1]!==t.target))return null;
  const check=require('./daily-pick-review').reviewOriginalPriceWindow;
  const original=check(row,dates,task.days,originals,priorOutcome.recordedAt);
  if(original.status!=='observed'||original.observationHash!==receipt[3]||original.receivedAt!==receipt[1]||
     Math.abs(original.changePct-obs[1])>1e-8||
     !['open','high','low','close'].every((k,i)=>original.ohlc[k]===obs[2][i]))return null;
  const current=check(row,dates,task.days,evidence,now);
  return {...current,calendarEvidenceHash:receipt[4],calendarPreserved:true,
    outcomeStatus:current.status,netReturn:null,performanceCertified:false};
 }
 const rows=[...cases.values()].map(row=>({...row,tasks:row.tasks.map(task=>{
  const pending={...task,status:task.status!=='registered'?task.status:now<task.dueAt?'pending-close':'awaiting-original-evidence',
   changePct:null,netReturn:null,performanceCertified:false};
  if(task.status==='registered'&&!row.canObserve)return {...pending,status:'original-evidence-incomplete',
    missingOriginal:['ORIGINAL_SELECTION_EVIDENCE_INCOMPLETE']};
  if(task.status!=='registered'||now<task.dueAt)return pending;
  const missing=[];
  if(!row.canObserve)missing.push('ORIGINAL_SELECTION_EVIDENCE_INCOMPLETE');
  if(row.priceBasis!=='unadjusted')missing.push('ORIGINAL_PRICE_BASIS_UNVERIFIED');
  if(!['tencent','eastmoney'].includes(row.source))missing.push('ORIGINAL_PROVIDER_UNSUPPORTED');
  if(!Number.isFinite(row.price)||row.price<=0)missing.push('ORIGINAL_SELECTION_PRICE_UNAVAILABLE');
  if(missing.length)return {...pending,missingOriginal:missing};
  if(historyStatus!=='available')return {...pending,outcomeStatus:'source-unavailable'};
  if(!calendars.has(row.code))calendars.set(row.code,readResearchCalendar({asOf:now,symbol:row.code,calendarFile}));
  const calendar=calendars.get(row.code),index=calendar.tradeDates.indexOf(row.sourceDay),sessions=index<0?[]:calendar.tradeDates.slice(index+1);
  if(!sessions.length||sessions[task.days-1]!==task.target){
   // Fail closed: an unavailable calendar (e.g. past the bundled calendar's
   // coverage year) never overwrites an already observed task receipt on
   // save, and the read view keeps it observed with the preservation
   // disclosed. A calendar that is available but contradicts the registered
   // target stays calendar-conflict and is not preserved over.
   const prior=calendar.status!=='available'?preservedObservation(row,task):null;
   if(prior)return {...pending,...prior};
   return {...pending,
    outcomeStatus:calendar.status==='available'?'calendar-conflict':'calendar-unavailable',calendarEvidenceHash:calendar.metadata?.sha256??null};
  }
  // The original central review already enforces source, basis, full window,
  // original receipt times, suspension, corrections and corporate actions.
  // Reuse it without giving independent research a formal/performance license.
  const outcome=require('./daily-pick-review').reviewOriginalPriceWindow(row,sessions,task.days,
   bySource.get(JSON.stringify([row.code,row.source]))||[],now);
  // A bar whose corporate-action evidence is unknown also needs collection:
  // the public collector currently declares corporateActions unknown, so
  // without this demand the window could never self-heal once a producer
  // supplies the declaration. The window itself stays honestly unknown
  // (changePct null) until then; nothing is promoted to observed here.
  if(outcome.status==='missing-bar'||outcome.status==='corporate-action-unknown'){
   const key=row.source+'/'+row.code,prior=needed.get(key);
   if(!prior||task.target<prior.target)needed.set(key,{symbol:row.code,provider:row.source,target:task.target});
  }
  return {...pending,...outcome,id:task.id,status:outcome.status==='missing-bar'?'awaiting-original-evidence':outcome.status,
   outcomeStatus:outcome.status,calendarEvidenceHash:calendar.metadata?.sha256??null,netReturn:null,performanceCertified:false};
 })}));
 const producerCounts=Object.fromEntries([...producers].map(producer=>{
  const originals=freezes.filter(e=>e.data.producer===producer),group=rows.filter(r=>r.producer===producer);
  const rejectedOnRead=group.reduce((n,row)=>n+row.versions.filter(v=>v.recordedStatus==='selected').length,0);
  return [producer,{status:originals.length?'observed-publications':'unobserved',publications:originals.length,
   ...(rejectedOnRead?{rejectedOnRead}:{}),
   sourceRowCount:originals.reduce((n,e)=>n+e.data.sourceRowCount,0),uniqueSignalVersions:group.length,
   repeatedRows:group.reduce((n,r)=>n+r.versions.length-1,0),
   selected:group.filter(r=>r.canObserve).length,
   // selected counts every observable signal version; currentSelected is the
   // still-current denominator (superseded/withdrawn/unconfirmed excluded).
   currentSelected:group.filter(r=>r.canObserve&&r.currentStatus==='selected').length,
   superseded:group.filter(r=>r.currentStatus==='superseded').length,
   missing:group.filter(r=>r.currentStatus==='unconfirmed-in-later-publication').length,withdrawn:group.filter(r=>r.currentStatus==='withdrawn').length,
   incomplete:originals.reduce((n,e)=>n+e.data.coverage.incomplete,0),contra:originals.reduce((n,e)=>n+e.data.coverage.contra,0)}];
 }));
 const scanStageIndex=indexScanStages(freezes,day);
 for(const row of rows){
  if(row.producer!=='candidate-pool'){row.scanStage='unknown';row.scanStageStatus='not-candidate-pool-scan';continue;}
  const archive=freezes.find(e=>e.hash===row.firstFreezeHash)?.data.sourceContext?.scanStages??null;
  const found=require('./candidate-scan-coverage').lookupScanStage(archive,row.code,{day});
  row.scanStage=found.stage;row.scanStageStatus=found.status;row.scanStagesHash=found.stagesHash;
 }
 const result={scope:'independent-dated-producers',status:freezes.length?'recorded':unverified?'unverified-publications':'no-producer-freeze',
  ...(unverified?{unverifiedPublications:unverified}:{}),
  scanStageEvidence:scanStageIndex.evidence,
  centralCoverageCertified:false,performanceCertified:false,producerCounts,
  freezeCount:freezes.length,sourceHashes:freezes.map(e=>e.hash),rows:summaryOnly?[]:rows,
  taskCount:rows.reduce((n,r)=>n+r.tasks.length,0),...(freezes.length?{historyStatus,needed:[...needed.values()]}:{}),reviewHash:null};
 if(save&&freezes.length){
  if(typeof authorize!=='function'||!authorize())throw Error('主实例授权已失效');
  // Five windows frequently share one validated source receipt. Factor only
  // its repeated representation, not task identities or original evidence.
  // This keeps the existing 870-stock scope inside the original event budget.
  const outcomeReceipts=[],receiptIndices=new Map(),sessionWindows={};
  const compactTask=t=>{
   const task={id:t.id,status:t.status};
   if(t.missingOriginal)task.missingOriginal=t.missingOriginal;
   if(t.outcomeStatus){
    if(t.outcomeStatus==='observed'&&hash(t.calendarEvidenceHash)&&Array.isArray(t.windowEvidenceDates)){
     const windows=sessionWindows[t.calendarEvidenceHash+'/'+t.sourceDay]??={};
     const old=windows[t.days];
     if(old&&store.digest(old)!==store.digest(t.windowEvidenceDates))throw Error('同一日历的复盘交易日冲突');
     windows[t.days]=t.windowEvidenceDates;
    }
    const receipt=[t.source??null,t.receivedAt??null,t.archiveHash??null,t.observationHash??null,t.calendarEvidenceHash??null];
    const key=JSON.stringify(receipt);let index=receiptIndices.get(key);
    if(index===undefined){index=outcomeReceipts.length;receiptIndices.set(key,index);outcomeReceipts.push(receipt);}
    task.observation=[t.outcomeStatus,t.changePct,t.ohlc?[t.ohlc.open,t.ohlc.high,t.ohlc.low,t.ohlc.close]:null,index];
   }
   return task;
  };
  const facts=rows.map(r=>({producer:r.producer,code:r.code,strategyVersion:r.strategyVersion,firstFreezeHash:r.firstFreezeHash,
   versions:r.versions.map(v=>v.freezeHash),currentStatus:r.currentStatus,tasks:r.tasks.map(compactTask)}));
  const key=store.digest([result.sourceHashes,facts,outcomeReceipts,sessionWindows]),last=history.filter(e=>e.data.type===OUTCOMES).at(-1);
  const data=last?.data.key===key?last.data:{type:OUTCOMES,day,key,checkedAt:now,sourceHashes:result.sourceHashes,facts,
   outcomeFormat:'producer-original-price-windows-v1',outcomeReceipts,sessionWindows,performanceCertified:false,netReturn:null};
  const event=store.appendEvent(directory(root,day),'diagnostic',data,{requestId:last?.data.key===key?last.requestId:store.digest([OUTCOMES,day,last?.hash||null,key]),
   now,beforeCommit:authorize,beforeCommitLocked:({events:locked})=>locked.filter(e=>e.data.type===OUTCOMES).at(-1)?.hash===last?.hash&&
    JSON.stringify(locked.filter(e=>e.data.type===TYPE).map(e=>e.hash))===JSON.stringify(result.sourceHashes)});
  result.reviewHash=event.hash;
 }
 // Expose the original verification result only on full read projections.
 // Saved task bodies, source hashes and outcome identities stay immutable.
 if(!save&&!summaryOnly)for(const row of result.rows){
  const coverage=producerCounts[row.producer].windowCoverage??={
   total:0,verified:0,pendingClose:0,missingOriginal:0,unresolved:0};
  row.tasks=row.tasks.map(t=>t.status!=='observed'?t:{...t,originalWindowVerified:
   row.canObserve===true&&row.sourceDay===day&&producerTaskStatus(row,t,now,historyStatus)==='observed'});
  // Count windows once per distinct signal, never once per publication.
  for(const task of row.tasks){
   coverage.total++;
   if(task.status==='observed'&&task.originalWindowVerified===true)coverage.verified++;
   else if(task.status==='pending-close'&&producerTaskStatus(row,task,now,historyStatus)==='pending-close')coverage.pendingClose++;
   else if(task.status==='awaiting-original-evidence'&&task.missingOriginal?.length)coverage.missingOriginal++;
   else coverage.unresolved++;
  }
 }
 return result;
}
// Editor-only historical projection. Do not reconstruct the scoring rule using
// today's thresholds, or infer a strategy hit from a published pool membership.
function frozenSelection(event,code,day){
 const d=event.data,context=d.sourceContext,archive=context.scanStages;
 const rows=Array.isArray(d.rows)?d.rows.filter(r=>r?.code===code):[];
 const row=rows[0],raw=row?.raw;
 if(rows.length!==1||!originalSelectionEligible(row,d)||row.sourceDay!==day||d.sourceDay!==day||
    raw?.code!==code||!hash(context.snapshotVersion)||context.snapshotVersion!==archive.snapshotVersion||
    !clock(context.finishedAt)||context.finishedAt<archive.finishedAt||context.finishedAt>d.capturedAt||
    context.receivedAt!==archive.receivedAt||
    !clock(raw.quoteAt)||aShareCalendarDate(raw.quoteAt)!==day||!clock(raw.receivedAt)||
    raw.quoteAt>raw.receivedAt||raw.receivedAt>context.receivedAt||!clock(d.capturedAt)||
    d.capturedAt<archive.finishedAt||d.capturedAt>event.recordedAt||
    typeof raw.quoteSource!=='string'||!raw.quoteSource||!Number.isFinite(raw.price)||raw.price<=0||
    typeof d.strategyVersion!=='string'||!d.strategyVersion||!hash(d.ruleFingerprint)||
    row.inputHash!==store.digest(semanticRow(raw))||
    row.signalId!==producerSignalId(d.producer,day,code,d.strategyVersion,row.inputHash))return null;
 const unique=(rows,key,value)=>{
  const matches=Array.isArray(rows)?rows.filter(r=>r?.[key]===value):[];
  return matches.length===1?matches[0]:null;
 };
 const input=unique(raw.conditionInputs,'producer','rebuildPool.selection');
 const score=unique(raw.conditionEvidence,'id','rebuildPool.selection:score');
 const funding=unique(raw.conditionEvidence,'id','rebuildPool.selection:funding-branch');
 if(!input?.values||!clock(input.evaluatedAt)||input.evaluatedAt<context.receivedAt||
    input.evaluatedAt>archive.finishedAt||!Number.isFinite(score?.value)||score.value!==input.values.score||
    !Number.isFinite(score.threshold)||score.operator!=='>='||funding?.operator!=='==='||
    ![0,1].includes(funding.value)||funding.threshold!==1||
    [score,funding].some(c=>c.source!=='server.js#rebuildPool.selection'||c.updatedAt!==input.evaluatedAt))return null;
 return {signalId:row.signalId,inputHash:row.inputHash,snapshotVersion:context.snapshotVersion,
  strategyVersion:d.strategyVersion,ruleFingerprint:d.ruleFingerprint,quoteAt:raw.quoteAt,quoteSource:raw.quoteSource,
  receivedAt:raw.receivedAt,price:raw.price,evaluatedAt:input.evaluatedAt,score:score.value,threshold:score.threshold,
  fundingGate:funding.value,missingMultiDayAllowed:input.values.missingMultiDayAllowed===true,
  fallback:unique(raw.conditionInputs,'producer','rebuildPool.fallback-context')?.values?.fallbackTriggered??null,
  canTrade:false,canNotify:false};
}

// Historical scanCode readback: the in-memory latest stages die with the
// process, but each candidate-pool freeze already carries the full grouped
// archive in its sourceContext. Read the LATEST candidate-pool freeze for
// the requested day from the original private journal and look the code up
// in that exact archive. A latest freeze whose archive is legacy-absent,
// over-budget or conflicting fails closed to unknown -- an earlier freeze
// is never substituted, because it describes a different scan.
function readFrozenScanStage({root,day,code,now=Date.now()}={}){
 const base={code:typeof code==='string'?code:null,day:isAShareCalendarDate(day)?day:null,
  source:'frozen-candidate-pool-archive',rejectionCauseVerified:false,
  poolFunds:null,fundsArchive:null};
 if(!base.day)return {...base,stage:'unknown',status:'invalid-day',reason:'scan-day-invalid',finishedAt:null,stagesHash:null,freezeHash:null};
 if(!/^\d{6}$/.test(base.code||''))return {...base,stage:'unknown',status:'invalid-code',reason:'security-code-invalid',finishedAt:null,stagesHash:null,freezeHash:null};
 const events=store.readEvents(directory(root,day),{asOf:now});
 const freezes=events.filter(e=>e?.data?.type===TYPE&&e.data.producer==='candidate-pool');
 if(!freezes.length)return {...base,stage:'not-recorded',status:'unknown',
  reason:'no-candidate-pool-freeze-for-day',finishedAt:null,stagesHash:null,freezeHash:null};
 const latest=freezes.at(-1);
 if(latest.data.outOfOrder||!verifiedProducerPublications(freezes,day,now).includes(latest))return {...base,stage:'unknown',status:'conflict',
  reason:'invalid-candidate-pool-freeze',finishedAt:null,stagesHash:null,freezeHash:latest.hash,freezeCount:freezes.length};
 const archive=latest.data.sourceContext?.scanStages??null;
 const found=require('./candidate-scan-coverage').lookupScanStage(archive,code,{day});
 return {...base,stage:found.stage,status:found.status,reason:found.reason,
  ...(found.status==='valid'&&found.stage==='published'?{selection:frozenSelection(latest,code,day)}:{}),
  finishedAt:typeof archive?.finishedAt==='number'?archive.finishedAt:
   typeof latest.data.sourceContext?.finishedAt==='number'?latest.data.sourceContext.finishedAt:null,
  capturedAt:latest.data.capturedAt??null,stagesHash:found.stagesHash,freezeHash:latest.hash,
  freezeCount:freezes.length};
}
module.exports={verifiedProducerPublications,originalSelectionEligible,withClosingReceipts,producerTaskStatus,captureProducerPublication,freezeProducerPublication,reviewProducerPublications,matchesRegisteredProducerTask,frozenScanStageArchives,readFrozenScanStage};
