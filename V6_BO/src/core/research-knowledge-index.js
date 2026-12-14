'use strict';
// Knowledge is an index of the original private workspace, not another store.
// Editorial versions and withdrawals use its existing diagnostic chain/lock.
const S=require('./research-workspace-store');
const MODE='research-knowledge-v1',MAX_RECORDS=500,MAX_WITHDRAWALS=MAX_RECORDS,MAX_EVENTS=MAX_RECORDS+MAX_WITHDRAWALS;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>0&&x<=253402271999999;
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const only=(x,keys)=>plain(x)&&Reflect.ownKeys(x).every(k=>typeof k==='string'&&keys.includes(k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,k),'value'));
const flags={...S.FLAGS,canTrain:false,autoPromotion:false,sourceAuthenticityVerified:false};
function fail(code){throw Object.assign(Error(({INPUT:'知识登记需要原档案、明确有效期及当前版本',SOURCE:'原知识来源已变化、不可读取或不符合原研究合同',CONFLICT:'知识或档案版本已变化，请重新读取',ARCHIVE:'知识索引档案校验失败，原档案保留'})[code]),{code:'KNOWLEDGE_'+code,httpStatus:code==='CONFLICT'?409:422});}
function authority(beforeCommit){let allowed=false;try{allowed=typeof beforeCommit==='function'&&beforeCommit()===true;}catch{}if(!allowed)throw Object.assign(Error('编辑授权或主实例角色已变化，知识写入取消'),{code:'WORKSPACE_AUTHORIZATION',httpStatus:403});return true;}
function cutoff(asOf){if(!time(asOf)||asOf>Date.now())fail('INPUT');}
const visible=(events,asOf)=>events.filter(e=>time(e.recordedAt)&&e.recordedAt<=asOf&&(!time(e.data?.asOf)||e.data.asOf<=asOf));
function source(root,events,id,asOf){
 const e=events.find(e=>e.hash===id);if(!e)fail('SOURCE');
 if(e.kind==='diagnostic'&&['research-experiment-result-v1','research-experiment-failed-v1'].includes(e.data?.mode)){
  // Experiment validation results (including failed/refuted attempts) are
  // accumulated as research knowledge through the original experiment
  // entry's own linkage validation: orphan, duplicate-identity, duplicate
  // trial or over-budget attempts fail closed and never become knowledge.
  // Knowledge of a result is not certification and never decision input.
  const proj=require('./research-experiment-entry').projectExperimentKnowledgeSource(root,id,{asOf,events});
  if(!proj.source)fail('SOURCE');
  return proj.source;
 }
 if(e.kind==='diagnostic'&&e.data?.mode==='dtl-ablation500-experiment-failure-v1'){
  try{return require('./dtl-experiment-failure').validateSource(e,events);}catch{fail('SOURCE');}
 }
 if(e.kind==='analysis'){
  if(require('./research-storage-review').classifyAnalysisReads([e]).get(e.hash)?.numericalEvaluation!=='available')fail('SOURCE');
  // A knowledge citation can preserve an explicit unknown conclusion. It does
  // not require the stricter calendar/target contract for freezing a forecast.
  // Existing partial archives remain quarantined by the original read class.
  const d=e.data;
  if(!time(d.asOf)||d.asOf>e.recordedAt||!/^\d{6}$/.test(d.symbol)||!['eastmoney','tencent','sina'].includes(d.provider)||
   ['retracted','withdrawn','revoked','superseded','invalidated','sourceConflict','conflict'].some(k=>Object.hasOwn(d,k)&&d[k]!==false)||
   d.sourceRefs!==undefined&&(!Array.isArray(d.sourceRefs)||d.sourceRefs.some(r=>!plain(r)||!hash(r.hash)||typeof r.source!=='string'||!r.source.trim()||!time(r.receivedAt)||r.receivedAt>d.asOf)))fail('SOURCE');
  const originalGate=require('./research-workspace-decision').declaredObservationProblem,identity={symbol:d.symbol,provider:d.provider,source:d.provider,priceBasis:d.priceBasis,currency:'CNY'};
  if(originalGate(d,identity,d.asOf)||d.bars.some(row=>originalGate(row,identity,d.asOf)))fail('SOURCE');
  // A later revision of the same original observation invalidates current use;
  // the archived conclusion remains addressable at its original cutoff.
  if(events.some(n=>n.kind==='analysis'&&n.sequence>e.sequence&&n.data?.symbol===e.data.symbol&&n.data?.provider===e.data.provider&&n.data?.tradeDate===e.data.tradeDate))fail('SOURCE');
  const opposition=d.conditions.filter(c=>c.status==='fail').map(c=>({id:c.id,name:c.name,reason:c.reason??null,evidenceIds:c.evidenceIds}));
  return {type:'conclusion',identity:{symbol:d.symbol,provider:d.provider},sourceId:e.hash,sourceRevision:e.revision,sourceRecordedAt:e.recordedAt,sourceAsOf:d.asOf,sourceInputHash:e.inputHash,validUntil:null,
   summary:{symbol:d.symbol,provider:d.provider,tradeDate:d.tradeDate,assessment:d.decisionAssessment?.status??'unknown',systems:d.systems.map(r=>({id:r.id,verdict:r.verdict})),opposition,
    meaning:'原封存研究判断；未满足条件不等于交易错误或实际亏损'},
   references:[{kind:'analysis',id:e.hash,inputHash:e.inputHash},...(Array.isArray(d.sourceRefs)?d.sourceRefs:[]).map(r=>({kind:'source',id:r.hash,source:r.source,receivedAt:r.receivedAt,url:r.url??null}))]};
 }
 if(e.kind==='diagnostic'&&e.data?.mode==='forecast-problem-intake-v1'){
  const r=require('./research-problem-intake').reviewProblemEvidence(root,id,{asOf,events});
  if(r.status!=='source-current'||asOf>=r.validUntil)fail('SOURCE');
  return {type:'counterexample',identity:{problemKey:r.problemKey},sourceId:e.hash,sourceRevision:e.revision,sourceRecordedAt:e.recordedAt,sourceAsOf:e.data.asOf,sourceInputHash:e.inputHash,validUntil:r.validUntil,
   summary:{hypothesis:r.hypothesis,objective:r.objective,symbols:[...new Set(r.sourceEvidence.map(x=>x.symbol))],errors:r.sourceEvidence,
    meaning:'相同预测目标的成熟价格误差超过朴素参考；不认证策略失效、独立性或可成交收益'},
   references:[{kind:'research-problem',id:e.hash,inputHash:e.inputHash},...r.sourceEvidence.flatMap(x=>[{kind:'forecast',id:x.forecastId},{kind:'outcome-analysis',id:x.outcomeRunId}])]};
 }
 fail('SOURCE');
}
const keyOf=s=>S.digest({mode:MODE,type:s.type,identity:s.identity});
function records(events){
 const rows=events.filter(e=>e.kind==='diagnostic'&&e.data?.mode===MODE),latest=new Map(),byId=new Map();
 let withdrawalCount=0;
 if(rows.length>MAX_EVENTS)fail('ARCHIVE');
 for(const e of rows){
  const d=e.data,prior=latest.get(d.knowledgeKey);
  if(d.schemaVersion!==1||d.asOf!==e.recordedAt||!hash(d.knowledgeKey)||!hash(d.requestFingerprint)||Object.entries(flags).some(([k,v])=>d[k]!==v)||!['record','withdraw'].includes(d.operation))fail('ARCHIVE');
  if(d.operation==='record'){
   if(byId.size>=MAX_RECORDS||!hash(d.sourceId)||!time(d.validUntil)||d.validUntil<=d.asOf||d.version!==(prior?.data.version??0)+1||d.previousId!==(prior?.hash??null)||
    !d.source||d.source.sourceId!==d.sourceId||keyOf(d.source)!==d.knowledgeKey||d.sourceFingerprint!==S.digest(d.source)||
    !time(d.source.sourceRecordedAt)||d.source.sourceRecordedAt>d.asOf||!hash(d.source.sourceInputHash)||!Array.isArray(d.source.references)||
    d.requestFingerprint!==S.digest({action:'record-knowledge',value:{sourceId:d.sourceId,previousId:d.previousId,validUntil:d.validUntil}}))fail('ARCHIVE');
   latest.set(d.knowledgeKey,e);byId.set(e.hash,e);
  }else{
   if(++withdrawalCount>MAX_WITHDRAWALS||!prior||d.targetId!==prior.hash||d.version!==prior.data.version||rows.some(n=>n.sequence<e.sequence&&n.data.operation==='withdraw'&&n.data.targetId===d.targetId)||
    d.requestFingerprint!==S.digest({action:'withdraw-knowledge',value:{recordId:d.targetId}}))fail('ARCHIVE');
  }
 }
 return {rows,latest,byId,withdrawalCount};
}
function saveKnowledge(root,input,{beforeCommit,now=Date.now()}={}){
 authority(beforeCommit);cutoff(now);
 if(!only(input,['action','value','expectedRevision','requestId'])||!['record-knowledge','withdraw-knowledge'].includes(input.action)||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||typeof input.requestId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(input.requestId))fail('INPUT');
 const value=input.value;
 if(input.action==='record-knowledge'?(!only(value,['sourceId','previousId','validUntil'])||!hash(value.sourceId)||value.previousId!==null&&!hash(value.previousId)||!time(value.validUntil)||value.validUntil<=now):(!only(value,['recordId'])||!hash(value.recordId)))fail('INPUT');
 const events=S.readEvents(root,{asOf:now}),index=records(events),fingerprint=S.digest({action:input.action,value}),old=events.find(e=>e.requestId===input.requestId);
 if(old){
  if(old.data?.mode!==MODE||old.data.requestFingerprint!==fingerprint)fail('CONFLICT');
  return S.appendEvent(root,'diagnostic',old.data,{requestId:input.requestId,now,beforeCommit:()=>authority(beforeCommit),beforeCommitLocked:c=>c.reused&&c.existing?.hash===old.hash});
 }
 // Exhausted registration capacity must still leave one withdrawal per
 // existing version. The original workspace's total budget remains in force.
 if(index.rows.length>=MAX_EVENTS||(input.action==='record-knowledge'?index.byId.size>=MAX_RECORDS:index.withdrawalCount>=MAX_WITHDRAWALS))fail('INPUT');
 let data;
 if(input.action==='record-knowledge'){
  const src=source(root,events,value.sourceId,now),knowledgeKey=keyOf(src),prior=index.latest.get(knowledgeKey);
  if(value.previousId!==(prior?.hash??null)||prior?.data.sourceId===value.sourceId||index.rows.some(r=>r.data.operation==='withdraw'&&index.byId.get(r.data.targetId)?.data.sourceId===value.sourceId))fail('CONFLICT');
  if(src.validUntil!==null&&value.validUntil>src.validUntil)fail('INPUT');
  data={operation:'record',knowledgeKey,version:(prior?.data.version??0)+1,previousId:value.previousId,sourceId:value.sourceId,source:src,sourceFingerprint:S.digest(src),validUntil:value.validUntil};
 }else{
  const prior=index.byId.get(value.recordId);if(!prior||index.latest.get(prior.data.knowledgeKey)?.hash!==prior.hash||index.rows.some(r=>r.data.operation==='withdraw'&&r.data.targetId===prior.hash))fail('CONFLICT');
  data={operation:'withdraw',knowledgeKey:prior.data.knowledgeKey,version:prior.data.version,targetId:prior.hash};
 }
 data={schemaVersion:1,mode:MODE,asOf:now,requestFingerprint:fingerprint,...data,...flags};
 return S.appendEvent(root,'diagnostic',data,{requestId:input.requestId,expectedRevision:input.expectedRevision,now,beforeCommit:()=>authority(beforeCommit),beforeCommitLocked:()=>{
  const current=Date.now();if(!time(current)||current<now)fail('SOURCE');
  const fresh=S.readEvents(root,{asOf:current}),checked=records(fresh),latest=checked.latest.get(data.knowledgeKey);
  if(data.operation==='record'){
   if(latest?.hash!==(data.previousId??undefined)||current>=data.validUntil||S.digest(source(root,fresh,data.sourceId,current))!==data.sourceFingerprint)fail('SOURCE');
  }else if(latest?.hash!==data.targetId||checked.rows.some(r=>r.data.operation==='withdraw'&&r.data.targetId===data.targetId))fail('CONFLICT');
  return true;
 }});
}
function readKnowledgeIndex(root,{asOf=Date.now(),events,symbol}={}){
 cutoff(asOf);if(symbol!==undefined&&!/^\d{6}$/.test(symbol))fail('INPUT');
 const all=visible(events||S.readEvents(root,{asOf}),asOf),index=records(all),withdrawals=new Map(index.rows.filter(e=>e.data.operation==='withdraw').map(e=>[e.data.targetId,e]));
 const byId=new Map(all.map(e=>[e.hash,e]));let forecasts;
 // Older knowledge journals did not copy priceBasis into their source summary.
 // Derive it from the immutable source records at read time, without changing
 // either their persisted shape or the original source fingerprint.
 const sourcePriceBasis=src=>{
  const supported=value=>['unadjusted','qfq','hfq'].includes(value);
  if(src.type==='experiment-failure'){
   const original=byId.get(src.sourceId);
   return original?.kind==='diagnostic'&&original.data.mode==='dtl-ablation500-experiment-failure-v1'&&
    original.data.symbol===src.summary.symbol&&original.data.provider===src.summary.provider&&
    original.data.priceBasis==='unadjusted'?'unadjusted':null;
  }
  if(src.type==='conclusion'){
   const original=byId.get(src.sourceId);
   return original?.kind==='analysis'&&original.data.symbol===src.summary.symbol&&original.data.provider===src.summary.provider&&supported(original.data.priceBasis)?original.data.priceBasis:null;
  }
  if(src.type!=='counterexample'||!src.summary.errors.length)return null;
  try{forecasts??=new Map(S.readEvents(require('./model-forward-evaluation').rootFor(root),{asOf}).map(e=>[e.hash,e]));}
  catch{return null;}
  const bases=src.summary.errors.map(error=>{
   const forecast=forecasts.get(error.forecastId),origin=byId.get(forecast?.data?.runId),outcome=byId.get(error.outcomeRunId);
   if(![forecast,origin,outcome].every(e=>e?.kind==='analysis'&&e.data.symbol===error.symbol&&e.data.provider===error.provider&&supported(e.data.priceBasis))||
    forecast.data.mode!=='frozen-model-forecast'||forecast.data.priceBasis!==origin.data.priceBasis||forecast.data.priceBasis!==outcome.data.priceBasis)return null;
   return forecast.data.priceBasis;
  });
  return bases.every(value=>value!==null&&value===bases[0])?bases[0]:null;
 };
 const rows=[...index.byId.values()].map(e=>{
  const d=e.data,withdrawal=withdrawals.get(e.hash);let status=index.latest.get(d.knowledgeKey)?.hash===e.hash?'current-research':'superseded';
  // Check the frozen source against the immutable prefix that existed at the
  // knowledge commit. Hashing a caller-authored summary is not source binding.
  let frozen;try{frozen=source(root,all.filter(n=>n.sequence<e.sequence),d.sourceId,e.recordedAt);}catch{fail('ARCHIVE');}
  if(S.digest(frozen)!==d.sourceFingerprint||frozen.validUntil!==null&&d.validUntil>frozen.validUntil)fail('ARCHIVE');
  if(withdrawal)status='withdrawn';else if(asOf>=d.validUntil)status='expired';
  if(status==='current-research'){try{if(S.digest(source(root,all,d.sourceId,asOf))!==d.sourceFingerprint)status='source-unavailable';}catch{status='source-unavailable';}}
  const priceBasis=sourcePriceBasis(d.source);if(status==='current-research'&&priceBasis===null&&d.source.type!=='experiment-result')status='source-unavailable';
  return {recordId:e.hash,knowledgeKey:d.knowledgeKey,version:d.version,previousId:d.previousId,recordedAt:e.recordedAt,validFrom:e.recordedAt,validUntil:d.validUntil,
   type:d.source.type,status,currentVersion:index.latest.get(d.knowledgeKey)?.hash===e.hash,usableForResearch:status==='current-research',sourceId:d.sourceId,sourceRevision:d.source.sourceRevision,sourceRecordedAt:d.source.sourceRecordedAt,sourceAsOf:d.source.sourceAsOf,
   sourceFingerprint:d.sourceFingerprint,priceBasis,summary:d.source.summary,references:d.source.references,withdrawal:withdrawal?{id:withdrawal.hash,recordedAt:withdrawal.recordedAt}:null,
   ...(d.source.type==='experiment-failure'?{engineeringOnly:true,decisionEligible:false,canPredict:false}:{}),
   ...(d.source.type==='experiment-result'?{researchOnly:true,decisionEligible:false,canPredict:false}:{}),...flags};
 }).filter(r=>!symbol||r.summary.symbol===symbol||r.summary.code===symbol||r.summary.symbols?.includes(symbol)).reverse();
 return {schemaVersion:1,mode:MODE,asOf,status:'available',total:rows.length,diagnosticRevision:all.filter(e=>e.kind==='diagnostic').length,rows,
  current:rows.filter(r=>r.usableForResearch).map(r=>({recordId:r.recordId,type:r.type,sourceId:r.sourceId,version:r.version,validUntil:r.validUntil})),
  scope:'original-workspace-analysis-matured-forecast-problems-engineering-failures-and-experiment-results',maxRecords:MAX_RECORDS,maxWithdrawals:MAX_WITHDRAWALS,maxEvents:MAX_EVENTS,...flags};
}
// The existing explanation consumer needs knowledge that was available at the
// original decision, and still valid at the requested replay cutoff. A later
// registration cannot backfill an earlier decision; withdrawals never delete
// the archived version or its historical projection.
function readKnowledgeForDecision(root,{symbol,provider,priceBasis,decisionAt,asOf=Date.now()}={}){
 cutoff(asOf);if(!/^\d{6}$/.test(symbol)||!['eastmoney','tencent','sina'].includes(provider)||!['unadjusted','qfq','hfq'].includes(priceBasis)||!time(decisionAt)||decisionAt>asOf)fail('INPUT');
 const events=S.readEvents(root,{asOf}),historical=readKnowledgeIndex(root,{asOf:decisionAt,events,symbol}),current=readKnowledgeIndex(root,{asOf,events,symbol});
 const currentById=new Map(current.rows.map(r=>[r.recordId,r]));
 // Engineering failure records are searchable evidence, NEVER decision context.
 const matching=r=>r.priceBasis===priceBasis&&(r.type==='conclusion'?r.summary.symbol===symbol&&r.summary.provider===provider:
  r.type==='counterexample'&&r.summary.errors.length>0&&r.summary.errors.every(e=>e.provider===provider&&e.symbol===symbol));
 const candidates=historical.rows.filter(r=>r.usableForResearch&&matching(r));
 const rows=candidates.filter(r=>currentById.get(r.recordId)?.usableForResearch===true).map(r=>({
  recordId:r.recordId,version:r.version,type:r.type,priceBasis:r.priceBasis,sourceId:r.sourceId,sourceFingerprint:r.sourceFingerprint,
  knownAt:r.recordedAt,validUntil:r.validUntil,references:r.references,
  oppositionCount:r.type==='conclusion'?r.summary.opposition.length:null,
  counterexampleCount:r.type==='counterexample'?r.summary.errors.length:null
 }));
 const basis={symbol,provider,priceBasis,decisionAt,asOf,candidates:candidates.map(r=>({recordId:r.recordId,sourceFingerprint:r.sourceFingerprint,status:currentById.get(r.recordId)?.status??'unavailable'})),rows};
 return {mode:'original-knowledge-decision-context-v1',symbol,provider,priceBasis,decisionAt,asOf,rows,
  available:rows.length,excludedAfterDecision:current.rows.filter(r=>r.recordedAt>decisionAt&&matching(r)).length,
  invalidatedSinceDecision:candidates.length-rows.length,fingerprint:S.digest(basis),...flags};
}
module.exports={saveKnowledge,readKnowledgeIndex,readKnowledgeForDecision};
