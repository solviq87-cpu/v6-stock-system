'use strict';
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const store=require('./research-workspace-store'),decision=require('./research-workspace-decision'),analytics=require('./research-workspace-analytics');
const checks=require('./research-workspace-diagnostics');
const modelForecast=require('./model-forward-evaluation');
const researchProblems=require('./research-problem-intake');
const marketLinkage=require('./market-sector-stock-linkage');
const {enrichMarketLinkageHistory}=require('./market-linkage-history');
const {selectedRunReview,terminalOverview}=require('./research-review-metrics');
const {buildDailyConclusion}=require('./research-daily-conclusion');
const {buildDailyResearchAttachment}=require('./research-daily-notice');
const array=x=>Array.isArray(x)?x:[];
const rootOf=options=>options.workspaceRoot||path.join(path.dirname(options.observationRoot),'research-workspace');
function codeVersion(){
 const files=['research-workspace.js','research-storage-review.js','runtime-trace.js','research-workspace-store.js','research-workspace-decision.js','screening-research-context.js','research-workspace-analytics.js','research-evaluation-protocol.js','research-daily-conclusion.js','research-daily-notice.js','research-workspace-diagnostics.js','market-sector-stock-linkage.js','market-linkage-history.js','model-forward-evaluation.js','research-problem-intake.js','research-problem-signal-projection.js','market-regime.js','multi-strategy-engine.js','../strategy/rule-comparison.js','../strategy/strategy-service.js','../strategy/universe-scanner.js','../strategy/strategy-run.js','../strategy/candidate-rationale.js','../strategy/research-context-evidence.js'];
 return {fingerprint:store.digest(files.map(f=>({file:f,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,f))).digest('hex')}))),
  commit:/^[a-f0-9]{40}$/.test(process.env.V6_SOURCE_COMMIT||'')?process.env.V6_SOURCE_COMMIT:null};
}
function trace(){return require('./runtime-trace').createStageTrace();}
function saveObservation(result,options,{requestId,stages=[],beforeCommit}={}){
 const data=decision.buildWorkspaceDecision(result),root=rootOf(options);
 data.codeVersion=codeVersion();data.diagnostics=[...stages,...data.diagnostics];
 const identity=requestId||'capture_'+store.digest({observation:data.observationHash,bundle:data.bundleHash,asOf:data.asOf});
 const prior=store.readEvents(root).find(e=>e.requestId===identity),recordedAt=prior?.recordedAt??Date.now();
 // The original receipt owns the protocol. Repeating the same capture must
 // not silently register another cost/window contract at the later read time.
 data.evaluationProtocol=analytics.buildEvaluationProtocol(data,{recordedAt});
 let e;
 try{e=store.appendEvent(root,'analysis',data,{requestId:identity,now:recordedAt,beforeCommit});}
 catch(error){
  // Another capture can publish this identical input after our unlocked read.
  // Rebuild only at the winner's original receipt, then let the same append
  // lock/inputHash check prove exact equivalence. Never ignore a changed input,
  // code version, diagnostic, corrupt chain or an unrelated storage failure.
  if(error.message!=='同请求ID内容冲突')throw error;
  const original=store.readEvents(root).find(x=>x.requestId===identity);
  if(!original||original.kind!=='analysis')throw error;
  const sameInput={...data,evaluationProtocol:analytics.buildEvaluationProtocol(data,{recordedAt:original.recordedAt})};
  if(store.digest({kind:'analysis',data:sameInput})!==original.inputHash)throw error;
  e=store.appendEvent(root,'analysis',sameInput,{requestId:identity,now:original.recordedAt,beforeCommit});
 }
 return {runId:e.hash,sequence:e.sequence,reused:e.reused,status:'saved',...store.FLAGS};
}
function saveDiagnostic(options,data,beforeCommit){
 try{return store.appendEvent(rootOf(options),'diagnostic',{...data,asOf:Date.now()},{requestId:'job_'+crypto.randomBytes(16).toString('hex'),beforeCommit}).hash;}catch{return null;}
}
async function reviewStored(input,options,{read,beforeCommit}={}){
 const {symbol,provider,requestId,nativeEvidence}=input||{};
 if(!/^\d{6}$/.test(symbol||'')||!['eastmoney','tencent'].includes(provider)||typeof requestId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(requestId))throw Error('需要六位代码、明确档案来源和请求ID');
 if(nativeEvidence!==undefined&&(!nativeEvidence||Array.isArray(nativeEvidence)||Object.keys(nativeEvidence).some(k=>!['pythonEvidence','gptEvidence','fourteenEvidence','benchmarkEvidence','marketLinkageEvidence'].includes(k))))throw Error('原生策略证据字段无效');
 const root=rootOf(options),fingerprint=store.digest({symbol,provider,nativeEvidence:nativeEvidence||null}),prior=store.readEvents(root).find(e=>e.requestId===requestId);
 if(prior){
  if(prior.kind!=='analysis'||prior.data.requestFingerprint!==fingerprint)throw Error('请求ID与内容冲突');
  const saved=store.appendEvent(root,'analysis',prior.data,{requestId,beforeCommit,
   beforeCommitLocked:context=>context.reused&&context.existing?.hash===prior.hash});
  return {ok:true,runId:saved.hash,reused:true,...store.FLAGS};
 }
 const t=trace();
 try{
  const result=await t.asyncStage('读取封存行情',async()=>{
   const reply=await (read||require('../server/stock-observation-job').runStockObservationJob)({symbol,provider},{...options,action:'read'});
   if(!reply?.ok||!reply.result?.stock)throw Error('没有可用的已存股票观察');return reply.result;
  });
  const data=t.syncStage('分析原有策略与证据',()=>decision.buildWorkspaceDecision(result,nativeEvidence||{}));
  data.codeVersion=codeVersion();data.requestFingerprint=fingerprint;data.diagnostics=t.stages;
  const recordedAt=Date.now();data.evaluationProtocol=analytics.buildEvaluationProtocol(data,{recordedAt});
  const event=t.syncStage('封存研究结果',()=>store.appendEvent(root,'analysis',data,{requestId,beforeCommit,now:recordedAt}));
  let diagnosticsSaved=true;
  try{store.appendEvent(root,'diagnostic',{symbol,provider,asOf:Date.now(),runId:event.hash,status:'completed',stages:t.stages},{requestId:'diag_'+requestId,beforeCommit});}catch{diagnosticsSaved=false;}
  return {ok:true,runId:event.hash,reused:event.reused,diagnostics:t.stages,diagnosticsSaved,...store.FLAGS};
 }catch(error){
  let receipt=null,denied=error?.code==='WORKSPACE_AUTHORIZATION';
  try{receipt=store.appendEvent(root,'diagnostic',{symbol,provider,asOf:Date.now(),status:'failed',stages:t.stages,
    retry:'原观察档案保留；重新读取后用新请求ID继续，不执行交易或通知'}, {requestId:'failed_'+requestId,beforeCommit}).hash;}catch(e){denied=denied||e?.code==='WORKSPACE_AUTHORIZATION';}
  return {ok:false,...(denied?{httpStatus:403}:{}),runId:receipt,error:denied?'编辑授权或主实例角色已变化，原档案保留':
    '研究未完成：'+(t.stages.at(-1)?.stage||'读取设置')+'失败；原档案保留',diagnostics:t.stages,...store.FLAGS};
 }
}
function saveScreen(root,result,provenance,{beforeCommit}={}){
 try{const data=decision.screeningRecord(result,{provenance});data.codeVersion=codeVersion();
  const e=store.appendEvent(root,'screen',data,{requestId:'scan_'+crypto.randomBytes(16).toString('hex'),beforeCommit});
  // The original screen is the source of truth, including every rejected row.
  // A failed optional projection cannot erase the frozen screening evidence.
  let lifecycleStatus='saved';
  try{require('./evolution-workflow').recordCandidateTransitions(root,{sourceId:e.hash},{beforeCommit});}catch{lifecycleStatus='source-retained';}
  return {status:'saved',runId:e.hash,sequence:e.sequence,lifecycleStatus,...store.FLAGS};
 }catch{return {status:'failed',error:'筛选结果封存未完成，原扫描结果保留',...store.FLAGS};}
}
function saveSettings(root,input,{beforeCommit}={}){
 const {action,requestId,expectedRevision}=input;
 if(['record-knowledge','withdraw-knowledge'].includes(action))return require('./research-knowledge-index').saveKnowledge(root,input,{beforeCommit});
 // Draft adoption goes through the original experiment entry and requires
 // the same writer authority; without a QS/C receipt it writes nothing and
 // the draft stays pending-owner-ruling. Adoption registers research only.
 if(action==='adopt-hypothesis-draft')return require('./research-experiment-entry').adoptHypothesisDraft(root,input.value,{beforeCommit});
 // Original experiment entry actions: registration freezes hypothesis+budget
 // before any run; run-ablation executes only a registered subcondition
 // ablation (driver identity/budget enforced inside, result archived and
 // surfaced via workspaceView experimentResults). Writer authority is
 // fail-closed like draft adoption: no authority, nothing is registered,
 // no driver process is spawned and no trial budget is consumed.
 if(action==='register-research-experiment'||action==='run-ablation-experiment'){
  let allowed=false;try{allowed=typeof beforeCommit==='function'&&beforeCommit()===true;}catch{}
  if(!allowed)throw Object.assign(Error('编辑授权或主实例角色已变化，实验登记/运行取消'),{code:'WORKSPACE_AUTHORIZATION',httpStatus:403});
  const entry=require('./research-experiment-entry');
  if(action==='register-research-experiment'&&input.value?.kind==='review-case-hypothesis')
   throw Error('复盘假设需通过 adopt-hypothesis-draft 核验原始采纳回执');
  const result=action==='register-research-experiment'
   ?entry.registerExperiment(root,input.value,{beforeCommit})
   :entry.runAblationExperiment(root,input.value?.experimentId,{beforeCommit});
  const hash=result.registrationId&&action==='register-research-experiment'?result.registrationId:result.resultId;
  return {...result,hash,reused:result.reused===true};
 }
 if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('设置写入需要预期版本');
 if(action==='preferences')return store.appendEvent(root,'preferences',store.preferenceInput(input.value),{requestId,expectedRevision,beforeCommit});
 if(action==='restore-preferences'){
  const old=store.readEvents(root).find(e=>e.kind==='preferences'&&e.revision===input.revision);
  if(!old)throw Error('约束恢复版本不存在');
  const {scope,...value}=old.data;return store.appendEvent(root,'preferences',store.preferenceInput(value),{requestId,expectedRevision,beforeCommit});
 }
 if(action==='restore-preset'){
  const old=store.readEvents(root).find(e=>e.kind==='preset'&&e.data.name===input.name&&e.revision===input.revision);
  if(!old)throw Error('模板恢复版本不存在');
  return store.appendEvent(root,'preset',old.data,{requestId,expectedRevision,beforeCommit});
 }
 if(action==='preset'){
  const v=input.value;if(!v||Object.keys(v).some(k=>!['name','symbol','status','minScore','horizon'].includes(k))||
    typeof v.name!=='string'||!/^[\p{L}\p{N} _-]{1,40}$/u.test(v.name)||v.symbol!==undefined&&!/^\d{6}$/.test(v.symbol)||
    !['all','selected','rejected','unknown'].includes(v.status??'all')||
    v.minScore!==undefined&&(!Number.isFinite(v.minScore)||v.minScore<0||v.minScore>100)||![1,5,20,60].includes(v.horizon??5))throw Error('筛选模板无效');
  return store.appendEvent(root,'preset',{name:v.name,symbol:v.symbol??null,status:v.status??'all',minScore:v.minScore??0,horizon:v.horizon??5},{requestId,expectedRevision,beforeCommit});
 }throw Error('未知研究设置操作');
}
function saveModelForecast(root,input,{beforeCommit}={}){return modelForecast.freezeForecast(root,store.readEvents(root),input,{beforeCommit});}
function saveResearchProblem(root,input,{beforeCommit}={}){return researchProblems.registerResearchProblem(root,input,{beforeCommit});}
function workspaceView(root,query={}, {accounts={},quotes=new Map(),now=Date.now(),detection=null,detectionSourceStatus=null}={}){
 const asOf=query.asOf??now,storageReceipt=store.readEventReceipt(root,{asOf}),events=storageReceipt.rows;
 if(query.symbol!==undefined&&!/^\d{6}$/.test(query.symbol)||query.offset!==undefined&&(!Number.isSafeInteger(query.offset)||query.offset<0)||
   query.experimentOffset!==undefined&&(!Number.isSafeInteger(query.experimentOffset)||query.experimentOffset<0||query.experimentOffset>2000)||
   query.limit!==undefined&&(!Number.isSafeInteger(query.limit)||query.limit<1||query.limit>100)||
   query.runId!==undefined&&!/^[a-f0-9]{64}$/.test(query.runId)||query.compareId!==undefined&&!/^[a-f0-9]{64}$/.test(query.compareId)||query.screenId!==undefined&&!/^[a-f0-9]{64}$/.test(query.screenId)||
   query.status!==undefined&&!['all','selected','rejected','unknown'].includes(query.status)||
   query.minScore!==undefined&&(!Number.isFinite(query.minScore)||query.minScore<0||query.minScore>100))throw Error('研究查询无效');
 const storageReview=require('./research-storage-review'),readClasses=storageReview.classifyAnalysisReads(events);
 const numericalEvents=events.filter(e=>e.kind!=='analysis'||readClasses.get(e.hash)?.numericalEvaluation==='available');
 const all=events.filter(e=>e.kind==='analysis').sort((a,b)=>(Number.isSafeInteger(a.data?.asOf)?a.data?.asOf:a.recordedAt)-(Number.isSafeInteger(b.data?.asOf)?b.data?.asOf:b.recordedAt)||a.sequence-b.sequence),runs=all.filter(e=>!query.symbol||e.data?.symbol===query.symbol),latest=query.runId?runs.find(e=>e.hash===query.runId):runs.at(-1);
 if(query.runId&&!latest)throw Error('研究版本不存在或晚于回放时点');
 const compared=query.compareId?runs.find(e=>e.hash===query.compareId):null;
 if(query.compareId&&!compared)throw Error('对照版本不存在或晚于回放时点');
 const latestForCalculation=latest&&readClasses.get(latest.hash)?.numericalEvaluation==='available'?latest:null;
 const comparedForCalculation=compared&&readClasses.get(compared.hash)?.numericalEvaluation==='available'?compared:null;
 const quarantined=events.filter(e=>e.kind==='analysis'&&readClasses.get(e.hash)?.numericalEvaluation!=='available');
 const symbol=query.symbol||latest?.data?.symbol||null,preferences=events.filter(e=>e.kind==='preferences').at(-1),presetMap=new Map();
 for(const e of events.filter(e=>e.kind==='preset'))presetMap.set(e.data.name,e);
 const screen=query.screenId?events.find(e=>e.kind==='screen'&&e.hash===query.screenId):events.filter(e=>e.kind==='screen').at(-1);
 if(query.screenId&&!screen)throw Error('筛选版本不存在或晚于回放时点');
 let screenRows=screen?.data.rows||[];
 // Older writers also emitted an empty list when the original input was missing.
 const inputTotal=Array.isArray(screen?.data.rows)&&screen.data.total===screenRows.length&&
  (screenRows.length>0||screen.data.inputListRecorded===true)?screenRows.length:null;
 const evaluated=!query.symbol||screenRows.some(r=>r.symbol===query.symbol);
 if(query.symbol)screenRows=screenRows.filter(r=>r.symbol===query.symbol);
 if(query.status&&query.status!=='all')screenRows=screenRows.filter(r=>r.status===query.status);
 if(query.minScore>0)screenRows=screenRows.filter(r=>r.score!==null&&r.score>=query.minScore);
 const offset=query.offset??0,limit=query.limit??20;
 const history=symbol?analytics.timeline(numericalEvents,symbol,asOf):[];
 const scorecard=analytics.scorecards(numericalEvents,{asOf}),outcomes=scorecard.observations.filter(o=>!query.symbol||o.symbol===query.symbol),attempts=scorecard.attempts.filter(o=>!query.symbol||o.symbol===query.symbol);
 const linkageView=enrichMarketLinkageHistory(marketLinkage.buildMarketSectorStockLinkage(numericalEvents,{selectedEvent:latestForCalculation,asOf}),numericalEvents,{selectedEvent:latestForCalculation,asOf});
 const dailyReview=selectedRunReview(latestForCalculation,scorecard.attempts,{asOf});
 const researchOverview=terminalOverview(linkageView,dailyReview);
 const dailyConclusion=buildDailyConclusion(numericalEvents,{screenEvent:screen,selectedEvent:latest,marketLinkage:linkageView,asOf});
 const dailyResearchNotice=buildDailyResearchAttachment(dailyConclusion,{now,screenEvent:screen,analysisEvent:latest,projectionEvents:numericalEvents,historical:query.asOf!==undefined});
 const forecastEvaluation=modelForecast.evaluationView(root,numericalEvents,{asOf,symbol:query.symbol,runId:query.runId,offset,limit});
 try{forecastEvaluation.input=latestForCalculation?modelForecast.prepareInput(latestForCalculation):null;
  if(latest&&!latestForCalculation)forecastEvaluation.inputReason='所选旧记录结构不完整，保留原记录但不能进行数值评估';}catch{forecastEvaluation.input=null;forecastEvaluation.inputReason='所选研究缺少可核对的闭合价格、证券身份或交易日历';}
 forecastEvaluation.outputTemplate=forecastEvaluation.input?modelForecast.outputTemplate(forecastEvaluation.input):null;
 forecastEvaluation.freezeAllowed=query.asOf===undefined&&forecastEvaluation.status==='available'&&!!forecastEvaluation.input&&now<forecastEvaluation.input.freezeDeadline;
 const defense=query.asOf===undefined?analytics.holdingDefense(numericalEvents,accounts,quotes,asOf,preferences?.data):{rows:[],exposures:[],reason:'历史回放不借用当前持仓；原账本没有该时点快照'};
 if(query.asOf===undefined&&quarantined.length){
  const knownProvider=value=>['eastmoney','tencent','sina'].includes(value)?value:null;
  const numericalById=new Map(numericalEvents.filter(e=>e.kind==='analysis').map(e=>[e.hash,e]));
  defense.rows=defense.rows.map(row=>{
   const readable=numericalById.get(row.currentRunId),provider=knownProvider(readable?.data.provider);
   const newer=quarantined.filter(e=>e.data?.symbol===row.symbol&&
    (!provider||!knownProvider(e.data?.provider)||knownProvider(e.data.provider)===provider)&&
    (!readable||e.recordedAt>readable.recordedAt||e.recordedAt===readable.recordedAt&&e.sequence>readable.sequence)&&
    (!Number.isSafeInteger(e.data?.asOf)||!readable||e.data.asOf>=readable.data.asOf))
    .sort((a,b)=>a.recordedAt-b.recordedAt||a.sequence-b.sequence).at(-1);
   if(!newer)return row;
   // Keep prior opposing evidence, but never call a previous normal assessment current.
   return {...row,status:'research-structure-unavailable',conditionsEvaluation:'unavailable',
    latestReadableRunId:row.currentRunId,latestReadableEvidenceAt:row.currentEvidenceAt,
    currentRunId:newer.hash,currentEvidenceAt:newer.recordedAt,currentTradeDate:readClasses.get(newer.hash).reasons.includes('tradeDate-missing-or-invalid')?null:newer.data.tradeDate,
    researchReadCompatibility:readClasses.get(newer.hash),missing:[...new Set([...array(row.missing),'最新研究记录结构不完整，当前条件未知'])]};
  });
 }

 // DTL detection-signal intake projection (#1079), consumed here so it is
 // not an orphan: the caller supplies the original detection results
 // (review cases / hypothesis drafts / diagnostics history / stratified
 // degradation, produced by the original daily-pick review entry) and this
 // view re-verifies eligibility against the already-registered forecast
 // problems in the same event archive. Read-only, pending QS/C ruling,
 // never registers, trains or promotes. Absent input is an explicit
 // no-eligible-signal with sourceStatus disclosure, not a silent omission;
 // malformed or future-dated input fails closed as invalid instead of
 // being treated as empty.
 const detectionSignalIntake=(()=>{
  // A lazy producer runs only here, after the storage snapshot above has
  // settled: producing detection evidence may itself read this archive,
  // and that read must not consume or mask the snapshot's append-recovery
  // accounting (readCost.attempts / exhausted-contention 409 contract).
  if(typeof detection==='function'){
   try{const produced=detection();
    if(produced&&typeof produced==='object'&&
       ('detection' in produced||'detectionSourceStatus' in produced)){
     detection=produced.detection??null;
     if(detectionSourceStatus===null)
      detectionSourceStatus=produced.detectionSourceStatus??null;
    }else detection=produced??null;
   }catch{detection=null;detectionSourceStatus='source-unavailable';}
  }
  const sourceStatus=['supplied','not-supplied','source-unavailable',
   'no-freeze','calendar-unknown'].includes(detectionSourceStatus)
   ?detectionSourceStatus:(detection===null?'not-supplied':'supplied');
  const empty=status=>({schemaVersion:1,
   kind:'dtl-detection-signal-intake-readiness',asOf,status,sourceStatus,
   signals:[],rejected:[],retained:[],
   counts:{accepted:0,rejected:0,retained:0},
   registeredForecastProblems:null,registeredProblemsStatus:'not-read',
   writesPerformed:false,canTrain:false,autoPromotion:false,...store.FLAGS});
  if(detection===null)return empty('no-eligible-signal');
  if(!detection||typeof detection!=='object'||Array.isArray(detection)||
     Object.keys(detection).some(k=>!['cases','hypothesisDrafts',
      'diagnosticsHistory','stratified','asOf'].includes(k))||
     (detection.asOf!==undefined&&
      (!Number.isSafeInteger(detection.asOf)||detection.asOf>asOf)))
   return empty('invalid-detection-input-fail-closed');
  try{
   const {asOf:_detectionAsOf,...input}=detection;
   return {...researchProblems.reviewDetectionSignalIntake(root,input,
    {asOf,events}),sourceStatus};
  }catch{return empty('unavailable-fail-closed');}
 })();
 return {schemaVersion:1,mode:'research-workspace',asOf,...store.FLAGS,
  selectedRun:latest?{...latest.data,id:latest.hash,sequence:latest.sequence,recordedAt:latest.recordedAt}:null,
  runs:{total:runs.length,offset,limit,rows:runs.slice().reverse().slice(offset,offset+limit).map(e=>({id:e.hash,recordedAt:e.recordedAt,symbol:e.data?.symbol,name:e.data?.name,provider:e.data?.provider,tradeDate:e.data?.tradeDate,regime:e.data?.regime,codeVersion:e.data?.codeVersion,readCompatibility:readClasses.get(e.hash)}))},
  timeline:history.slice().reverse().slice(offset,offset+limit),timelineTotal:history.length,marketPosition:latest&&!latestForCalculation?{status:'unknown',role:'unknown',phase:'unknown',boards:[],reason:'所选旧记录结构不完整，不能回退为此前正常判断',...store.FLAGS}:symbol?analytics.marketPosition(numericalEvents,symbol,latest?.recordedAt||asOf):null,
  screenRuns:events.filter(e=>e.kind==='screen').slice().reverse().slice(0,100).map(e=>({id:e.hash,asOf:e.data.asOf,total:e.data.total,provenance:e.data.provenance})),
  screening:{runId:screen?.hash||null,strategyBinding:screen?.data.strategyBinding??null,total:screenRows.length,inputTotal,offset,limit,rows:screenRows.slice(offset,offset+limit),
    funnel:screen?.data.funnel||null,lookupStatus:!screen?'no-screen-run':!evaluated?'not-evaluated-in-this-run':!screenRows.length?'filtered-out':'available',provenance:screen?.data.provenance||null},
  scorecard:{...scorecard,observations:outcomes.slice(offset,offset+limit),observationTotal:outcomes.length,attempts:attempts.slice(offset,offset+limit),attemptTotal:attempts.length,
   scope:{groups:'supported-shape-retained-visible-analyses',quarantinedAnalyses:quarantined.length,rowsSymbol:query.symbol??null,rows:'original-attempts-paginated',asOf},offset,limit,stress:[{feeBps:16,slippageBps:30,sellTaxBps:5},{feeBps:32,slippageBps:50,sellTaxBps:5}].map(cost=>({assumptions:cost,groups:analytics.scorecards(numericalEvents,{asOf,...cost}).groups}))},quality:latest&&!latestForCalculation?{status:'unavailable',reason:'所选旧记录结构不完整',sources:[],gaps:[],...store.FLAGS}:analytics.qualityReport(latestForCalculation?.data),
  inputAudit:latest&&!latestForCalculation?{status:'unavailable',reason:'所选旧记录结构不完整',...store.FLAGS}:checks.inputAudit(latestForCalculation?.data),pairedComparison:latest&&!latestForCalculation||compared&&!comparedForCalculation?{status:'unavailable',reason:'旧记录结构不完整，不能比较数值',...store.FLAGS}:checks.pairedComparison(latestForCalculation?.data,comparedForCalculation?.data),drift:checks.driftReport(numericalEvents,asOf),
  forecastEvaluation,detectionSignalIntake,researchProblems:researchProblems.readResearchProblems(root,{asOf,events}),knowledgeIndex:require('./research-knowledge-index').readKnowledgeIndex(root,{asOf,events,symbol:query.symbol}),marketLinkage:linkageView,researchOverview,dailyConclusion,dailyResearchNotice,
  storageReview:storageReview.buildStorageReview(storageReceipt,{symbol:query.symbol,offset,limit},readClasses),
  readCompatibility:{selected:latest?readClasses.get(latest.hash):null,quarantinedAnalysisCount:quarantined.length,originalAnalysisCount:all.length,numericalAnalysisCount:all.length-quarantined.length,
   scope:'all-cutoff-visible-analysis-records; original identities and contents remain in the run catalog and storage review',
   quarantinePreview:quarantined.slice(-20).map(e=>({runId:e.hash,...readClasses.get(e.hash)})),previewOmitted:Math.max(0,quarantined.length-20),
   numericalScope:'only supported original record shapes; source evidence still requires each original calculation gate'},
  publicModelComparison:new Date(asOf+28800000).toISOString().slice(0,10)>='2026-11-14'?require('../../config/public-model-comparison-20261114.json'):{models:[],reason:'对照目录晚于回放时点，不作为当时已知资料'},
  defense,
  preferences:{revision:preferences?.revision||0,configured:!!preferences,researchScope:preferences?'configured-research':'general-research',riskBudgetConfigured:typeof preferences?.data?.maxPositionPct==='number'&&Number.isFinite(preferences.data.maxPositionPct),value:preferences?.data||store.preferenceInput({}),history:events.filter(e=>e.kind==='preferences').map(e=>({revision:e.revision,recordedAt:e.recordedAt,objective:e.data.objective}))},
  presets:[...presetMap.values()].map(e=>({revision:e.revision,...e.data,history:events.filter(p=>p.kind==='preset'&&p.data.name===e.data.name).map(p=>({revision:p.revision,recordedAt:p.recordedAt,...p.data}))})),
  diagnostics:events.filter(e=>e.kind==='diagnostic'&&(!symbol||e.data?.symbol===symbol)).slice(-20).map(e=>require('./native-strategy-experiment').projectDiagnostic(e)||require('./research-experiment-entry').projectDiagnostic(e,events)||({id:e.hash,...e.data})),
  experimentResults:(()=>{const r=require('./research-experiment-entry').readExperimentResults(root,{asOf,events});
   return {registrations:r.registrations,reservations:r.reservations,invalid:r.invalid,
    results:r.results.slice(-20),omittedResults:Math.max(0,r.results.length-20),
    readOnly:true,autoPromotion:false};})(),
  hypothesisAdoptions:(()=>{const r=require('./research-experiment-entry').readHypothesisAdoptions(root,{asOf,events});
   return {adoptions:r.adoptions.slice(-20),invalid:r.invalid,
    omittedAdoptions:Math.max(0,r.adoptions.length-20),readOnly:true,autoPromotion:false};})(),
  nativeExperiments:{...require('./native-strategy-experiment-view').projectExperimentHistory(events,{asOf,...(query.symbol!==undefined?{symbol:String(query.symbol)}:{}),...(query.experimentOffset!==undefined?{offset:query.experimentOffset}:{})}),storageAvailability:storageReceipt.availability,pagingSupported:true},
  limits:{events:2000,maxEventBytes:2*1024*1024,totalBytes:128*1024*1024},
  note:'持久化研究记录与原账本隔离；回放只读取当时已封存版本，不联网、不下单、不推送'};
}
// The archive card is a receipt for a committed analysis. Unlike the full
// workbook, its contract does not ask the user to have enabled messaging.
function archiveReceipt(view,symbol){
 const r=view.selectedRun,notice=view.dailyResearchNotice?.delivery;
 // The workspace projects the journal receipt onto the original run. A later
 // write is valid, but cannot extend the cutoff of the price observation.
 const {recordedAt,...observation}=r??{};
 const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
 const entry=view.runs?.rows?.find(x=>x.id===r?.id);
 const flags=x=>x?.researchOnly===true&&x.canTrade===false&&x.canNotify===false&&x.productionWeightsChanged===false;
 // A verified empty query has no run, no price and no delivery receipt.
 // Never mask an unreadable store, a missing requested version or a damaged row.
 if(flags(view)&&view.selectedRun===null&&view.runs?.total===0&&Array.isArray(view.runs.rows)&&
    view.runs.rows.length===0&&['not-present','verified'].includes(view.storageReview?.availability)&&
    typeof symbol==='string'&&/^\d{6}$/.test(symbol)&&Number.isSafeInteger(view.asOf)&&view.asOf>0&&view.asOf<=Date.now())
  return {schemaVersion:1,mode:'research-workspace',view:'archive',...store.FLAGS,
    status:'empty',symbol,asOf:view.asOf,total:0,availability:view.storageReview.availability};
 if(!flags(view)||!flags(r)||view.storageReview?.availability!=='verified'||!entry||
    typeof r.symbol!=='string'||!/^\d{6}$/.test(r.symbol)||symbol!==undefined&&r.symbol!==symbol||
    !['tencent','eastmoney'].includes(r.provider)||r.priceBasis!=='unadjusted'||
    !Number.isSafeInteger(view.runs.total)||view.runs.total<1||
    entry.readCompatibility?.numericalEvaluation!=='available'||entry.recordedAt!==r.recordedAt||
    entry.symbol!==r.symbol||entry.provider!==r.provider||entry.tradeDate!==r.tradeDate||
    !hash(r.id)||!hash(r.observationHash)||!hash(r.codeVersion?.fingerprint)||!notice||
    ![r.asOf,recordedAt,view.asOf].every(Number.isSafeInteger)||r.asOf>recordedAt||recordedAt>view.asOf||view.asOf>Date.now()||
    !decision.workspacePriceReceipt(observation,r,r.asOf)||
    !Array.isArray(r.bars)||!r.bars.length||r.bars.at(-1)?.date!==r.tradeDate||
    r.bars.some((b,i)=>b?.provider!==r.provider||b.priceBasis!==r.priceBasis||
      !decision.workspacePriceReceipt(b,r,r.asOf,{daily:true})||i&&b.date<=r.bars[i-1].date))
   throw Error('未找到可核实的已封存研究及原始价格');
 return {schemaVersion:1,mode:'research-workspace',view:'archive',...store.FLAGS,asOf:view.asOf,
  runId:r.id,recordedAt:r.recordedAt,analysisAt:r.asOf,symbol:r.symbol,provider:r.provider,
  tradeDate:r.tradeDate,observationHash:r.observationHash,version:r.codeVersion.fingerprint,
  total:view.runs.total,priceBasis:r.priceBasis,bars:r.bars.length,lastBar:r.bars.at(-1),
  attributionState:view.marketLinkage?.attribution?.status??null,
  comparisonState:view.marketLinkage?.mainlineComparison?.status??null,
  deliveryStage:notice.status,gatewayAccepted:notice.gatewayAccepted,receiverConfirmed:notice.receiverConfirmed};
}
function exportResearch(view){
 return {schemaVersion:1,mode:'research-reproducible-export',...store.FLAGS,asOf:view.asOf,run:view.selectedRun,
  timeline:view.timeline,timelineScope:{offset:view.runs.offset,limit:view.runs.limit,total:view.timelineTotal},marketPosition:view.marketPosition,marketLinkage:view.marketLinkage,researchOverview:view.researchOverview,dailyConclusion:view.dailyConclusion,dailyResearchNotice:view.dailyResearchNotice,scorecard:view.scorecard,quality:view.quality,preferences:view.preferences.value,preferencesConfiguration:{configured:view.preferences.configured??false,researchScope:view.preferences.researchScope??'general-research',riskBudgetConfigured:view.preferences.riskBudgetConfigured??false},
  ...(view.screening?.strategyBinding?{screeningParameters:{runId:view.screening.runId,strategyBinding:view.screening.strategyBinding}}:{}),
  inputAudit:view.inputAudit,pairedComparison:view.pairedComparison,drift:view.drift,
  forecastEvaluation:view.forecastEvaluation,detectionSignalIntake:view.detectionSignalIntake??null,researchProblems:view.researchProblems,knowledgeIndex:view.knowledgeIndex,
  nativeExperiments:view.nativeExperiments,
  omitted:['实际账户持仓、成本、令牌、Webhook和私有文件路径'],scope:'selected-private-research-evidence-only'};
}
module.exports={archiveReceipt,rootOf,codeVersion,trace,saveObservation,saveDiagnostic,reviewStored,saveScreen,saveSettings,saveModelForecast,saveResearchProblem,workspaceView,exportResearch};
