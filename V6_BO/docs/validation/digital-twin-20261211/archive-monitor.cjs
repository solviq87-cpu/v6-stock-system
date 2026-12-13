'use strict';
// Original DTL archive -> existing research operations. One original server
// timer, no provider transport, no new budget, no changes to incoming originals.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const core=path.resolve(__dirname,'../../../src/core');
const store=require(path.join(core,'research-workspace-store'));
const {readBoundedJsonEvidence,readBoundedEvidenceBytes}=require(path.join(core,'bounded-evidence-json'));
const history=require(path.join(core,'history-receipt-projection'));
const backfill=require(path.join(core,'../strategy/history-receipt-backfill'));
const {makeOperations,createResearchOpsServer}=require(path.join(core,'continuous-research-ops'));
const {atomicWrite,validateImport}=require(path.join(core,'market-data-center'));
const {writeImmutable}=require(path.join(core,'forward-tracking-store'));
const {writeNew}=require('../../../scripts/factor-shadow-evolution');
const {acquireAccountGuard}=require(path.join(core,'account-process-lock'));
const {symbolExchange}=require(path.join(core,'research-calendar-source'));
const {validateSourceCommit}=require('./daily-archive-study.cjs');
const observations=require(path.join(core,'stock-observation-store'));
const workspace=require(path.join(core,'research-workspace'));
const knowledgeIndex=require(path.join(core,'research-knowledge-index'));
const {sourceObservation}=require(path.join(core,'native-strategy-experiment'));
const {createFailureImporter}=require(path.join(core,'dtl-experiment-failure'));
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const json=value=>JSON.stringify(store.canonical(value),null,2)+'\n';
const policy={localOnly:true,rejectPublic:true,requireMode600:true,maxBytes:30*1024*1024};
const FLAGS={researchOnly:true,canTrade:false,canNotify:false,training:false,pointInTimeCertified:false,sourceAuthenticated:false};
const POLL_MS=5*60000,MODE='dtl-archive-monitor-v1';
const monitorFiles=()=>[__filename,path.join(__dirname,'daily-archive-study.cjs'),
 path.join(__dirname,'cap-size-consumer-20261212/consumer.cjs'),
 path.join(__dirname,'four-class-hypothesis-20261213/consumer.cjs'),
 'history-receipt-projection.js','history-session-inventory.js','research-workspace-store.js',
 'data-archive-append.js','research-calendar-source.js','trading-calendar.js','continuous-research-ops.js',
 'market-data-center.js','forward-tracking-store.js','../../scripts/factor-shadow-evolution.js','account-process-lock.js','bounded-evidence-json.js',
 '../strategy/history-receipt-backfill.js','../strategy/history-backfill-budget.js','../server/settings-paths.js',
 'stock-observation-store.js','research-workspace.js','research-workspace-decision.js','research-knowledge-index.js','research-storage-review.js','dtl-experiment-failure.js']
 .map(n=>path.isAbsolute(n)?n:path.resolve(core,n));
function observeMonitorImplementation(){
 const root=path.resolve(__dirname,'../../../..'),publicCorpus=sourceObservation();
 // Preserve every path/hash in the original complete bounded corpus. Explicit
 // caller/helper bytes outside it are bound too; no Git HEAD enters this ID.
 const helpers=monitorFiles().map(file=>({path:path.relative(root,file).split(path.sep).join('/'),
  sha256:sha(readBoundedEvidenceBytes(file,{maxBytes:1024*1024}).raw)})).sort((a,b)=>a.path.localeCompare(b.path));
 const body={schemaVersion:1,mode:'dtl-archive-implementation-bytes-v1',publicCorpus,helpers};
 return {...body,fingerprint:store.digest(body)};
}
function diagnosticMessage(error){
 return String(error?.message??'unknown error').slice(0,4096)
  .replace(/[\x00-\x1f\x7f]/g,' ')
  .replace(/\bBearer\s+\S+/gi,'Bearer [redacted]')
  .replace(/\b(token|password|passwd|api[_-]?key|sharecode|authorization|cookie)\s*[:=]\s*(?:"[^"]*"|'[^']*'|\S+)/gi,'$1=[redacted]')
  .replace(/https?:\/\/[^\s"'<>]+/gi,'[url]')
  .replace(/(?:[A-Za-z]:[\\/]|\/)[^\s"'<>;,]*/g,'[path]').slice(0,1024);
}
function privateDirectory(dir,create=false){
 const full=store.privateRoot(dir,create);
 if(!fs.existsSync(full)||!fs.statSync(full).isDirectory())throw Error('需要已存在的私有目录');
 return full;
}
function fileBytes(file){return readBoundedEvidenceBytes(file,policy).raw;}
function planAt(root){
 const r=readBoundedJsonEvidence(path.join(root,'plan.json'),{...policy,maxBytes:1024*1024}),p=r.data;
 if(p.schemaVersion!==1||!['tencent','eastmoney','sina'].includes(p.provider)||
    !Array.isArray(p.tasks)||!p.tasks.length||p.tasks.length>60||
    p.tasks.some(t=>!/^[0-9]{6}$/.test(t?.symbol))||new Set(p.tasks.map(t=>t.symbol)).size!==p.tasks.length)
  throw Error('监控只接受1至60只明确且不重复证券的原私有计划');
 return {plan:p,hash:sha(r.raw),symbols:p.tasks.map(t=>t.symbol).sort(),provider:p.provider};
}
// CLI identity includes the new caller and original archive/scheduler/writers,
// as well as the bounded source corpus checked by the original daily driver.
function validateMonitorSource(sourceCommit){
 if(process.env.V6_SOURCE_COMMIT!==undefined&&process.env.V6_SOURCE_COMMIT!==''&&process.env.V6_SOURCE_COMMIT!==sourceCommit)
  throw Error('V6_SOURCE_COMMIT与固定实际源码不一致');
 validateSourceCommit(sourceCommit);
 const root=path.resolve(__dirname,'../../../..');
 const git=args=>execFileSync('git',args,{cwd:root,stdio:['ignore','pipe','ignore'],maxBuffer:4*1024*1024});
 if(git(['status','--porcelain','--untracked-files=all']).length)throw Error('监控CLI需要干净的固定源码检出');
 for(const file of monitorFiles()){
  const rel=path.relative(root,file).split(path.sep).join('/');
  if(!git(['show',sourceCommit+':'+rel]).equals(fs.readFileSync(file)))throw Error('监控依赖字节不匹配固定源码');
 }
 return sourceCommit;
}
function createArchiveMonitor({archiveRoot,monitorRoot,sourceCommit,knowledge=false,knowledgeSymbols,failureManifestFile,capacityManifestFile,hypothesesManifestFile,
 sourceGuard=()=>validateMonitorSource(sourceCommit),dependencies={}}={}){
 if(!/^[a-f0-9]{40}$/.test(sourceCommit||''))throw Error('需要完整固定源码commit');
 if(typeof knowledge!=='boolean'||knowledgeSymbols!==undefined&&(!knowledge||!Array.isArray(knowledgeSymbols)||
    !knowledgeSymbols.length||knowledgeSymbols.some(s=>!/^\d{6}$/.test(s))))throw Error('知识范围需要显式开关和六位证券代码');
 const selectedKnowledge=knowledgeSymbols===undefined?null:[...new Set(knowledgeSymbols)].sort();
 if(typeof sourceGuard!=='function')throw Error('需要源码身份核验器');
 sourceGuard();
 const archive=privateDirectory(archiveRoot),output=store.privateRoot(monitorRoot);
 if(archive===output||output.startsWith(archive+path.sep)||archive.startsWith(output+path.sep))
  throw Error('监控输出必须与原输入和档案目录独立');
 privateDirectory(output,true);
 const versions=privateDirectory(path.join(output,'datasets'),true),runs=privateDirectory(path.join(output,'runs'),true);
 const diagnostics=privateDirectory(path.join(output,'diagnostics'),true);
 const current=path.join(output,'current-history.json');
 const guard=acquireAccountGuard(path.join(output,'archive-monitor'),'同一监控目录已有运行者');
 let stopped=false,inFlight=null,lastError=null,lastResult=null,lastTick=null,lastFailure=null,stage='source';
 let cache=null,pendingCache=null,lastKnowledge=null,knowledgeStopped=false;
 let lastCapacity=null,capacityOperations=null,capacityManifestHash=null;
 let lastHypotheses=null,hypothesisOperations=null,hypothesesManifestHash=null;
 const dep={runHistoryTick:backfill.runHistoryTick,readHistoryStatus:backfill.readHistoryStatus,
  readEvents:store.readEvents,consumeHistory:history.consumeHistory,makeOperations,createResearchOpsServer,
  implementationObservation:observeMonitorImplementation,
  retainStockObservation:observations.retainStockObservation,readObservedStock:observations.readObservedStock,
  saveObservation:workspace.saveObservation,saveKnowledge:knowledgeIndex.saveKnowledge,codeVersion:workspace.codeVersion,
  sourceObservation,readEventReceipt:store.readEventReceipt,appendEvent:store.appendEvent,
  makeHypothesisOperations:options=>require('./four-class-hypothesis-20261213/consumer.cjs').makeHypothesisOperations(options),...dependencies};
 let ops;
 try{
  const config=planAt(archive);
  if(selectedKnowledge?.some(s=>!config.symbols.includes(s)))throw Error('知识证券必须属于当前显式整组');
  if(fs.existsSync(current)){
   const saved=readBoundedJsonEvidence(current,policy).data;
   if(saved.archiveMonitor?.mode!==MODE||saved.archiveMonitor.archiveIdentity!==sha(archive))
    throw Error('拒绝采用已有的非本监控输入');
  }
  ops=dep.makeOperations({historyPath:current,outputRoot:runs,pollMs:POLL_MS,maxInputBytes:30*1024*1024});
 }catch(error){fs.closeSync(guard);throw error;}
 const observationRoot=path.join(output,'observations'),workspaceRoot=path.join(output,'workspace');
 let failureImporter;
 try{
  failureImporter=failureManifestFile===undefined?null:createFailureImporter({workspaceRoot,diagnosticsRoot:diagnostics,
   manifestFile:failureManifestFile,sourceGuard,beforeCommit:()=>{
    const config=planAt(archive);return !config.plan.paused&&config.plan.dailyLimit>0;
   }});
 }catch(error){fs.closeSync(guard);throw error;}
 const knowledgeHaltFile=path.join(diagnostics,'knowledge-halt.json');
 if(knowledge&&fs.existsSync(knowledgeHaltFile)){
  // A damaged halt diagnostic is also a stop, never permission to retry.
  try{readBoundedJsonEvidence(knowledgeHaltFile,{...policy,maxBytes:4096});}catch{}
  knowledgeStopped=true;
 }
 // Fixed opt-in DTL consumer only. Existing server/timer and four-system report stay unchanged.
 function consumeCapacity(publication){
  if(capacityManifestFile===undefined)return;
  if(publication.reason==='paused-by-plan'){lastCapacity={status:'paused-by-plan',...FLAGS};return;}
  sourceGuard();
  try{
   if(typeof capacityManifestFile!=='string'||!path.isAbsolute(capacityManifestFile))throw Error('容量输入清单需要私有绝对路径');
   const record=readBoundedJsonEvidence(capacityManifestFile,{...policy,maxBytes:1024*1024}),m=record.data;
   if(!m||m.schemaVersion!==1||m.mode!=='dtl40-capacity-monitor-input'||
      Object.keys(m).some(k=>!['schemaVersion','mode','captureDir','signalDay','liquidityFile','settings'].includes(k)))throw Error('容量输入清单合同无效');
   const digest=sha(record.raw);
   if(capacityManifestHash!==digest){
    const {makeCapacityOperations}=require('./cap-size-consumer-20261212/consumer.cjs');
    capacityOperations=makeCapacityOperations({captureDir:m.captureDir,signalDay:m.signalDay,liquidityFile:m.liquidityFile,
     settings:m.settings,journalRoot:path.join(output,'capacity-workspace')});
    capacityManifestHash=digest;
   }
   const r=capacityOperations.runOnce();
   lastCapacity={status:r.result?.state??r.reason,updated:r.updated,reused:r.reused??false,eventHash:r.eventHash??null,
    identity:r.result?.identity??r.identity??null,reasons:r.result?.reasons??[],capacityModelCalls:r.result?.capacityModelCalls??r.capacityModelCalls??0,
    originalModelConsumesSize:false,sizeGrouping:'out-of-model',scope:'explicit-feature-episode-not-archive-dataset-identity',...FLAGS};
  }catch(error){
   lastCapacity={status:'blocked-input-or-consumer-failure',...diagnose(error,'capacity'),capacityModelCalls:null,...FLAGS};
  }finally{sourceGuard();}
 }
 // Same original tick, fixed opt-in consumer; no generic runner/module path.
 function consumeHypotheses(publication){
  if(hypothesesManifestFile===undefined)return;
  if(publication.reason==='paused-by-plan'){lastHypotheses={status:'paused-by-plan',...FLAGS,canTrain:false,autoPromotion:false,productionApproved:false};return;}
  sourceGuard();
  try{
   if(typeof hypothesesManifestFile!=='string'||!path.isAbsolute(hypothesesManifestFile))throw Error('假设输入清单需要私有绝对路径');
   const record=readBoundedJsonEvidence(hypothesesManifestFile,{...policy,maxBytes:1024*1024}),m=record.data;
   if(!m||m.schemaVersion!==1||m.mode!=='dtl54-hypotheses-monitor-input'||
    Object.keys(m).some(k=>!['schemaVersion','mode','workspaceRoot','settings'].includes(k)))throw Error('假设输入清单合同无效');
   const digest=sha(record.raw);
   if(hypothesesManifestHash!==digest){
    hypothesisOperations=dep.makeHypothesisOperations({workspaceRoot:m.workspaceRoot,settings:m.settings,journalRoot:path.join(output,'hypotheses-workspace')});
    hypothesesManifestHash=digest;
   }
   const r=hypothesisOperations.runOnce(),d=r.result;
   lastHypotheses={status:d?.state??r.reason,updated:r.updated,reused:r.reused??false,eventHash:r.eventHash??null,identity:d?.identity??null,
    counts:{hypotheses:Array.isArray(d?.hypotheses)?d.hypotheses.length:null,sourceAnalyses:d?.sourceAnalysisCount??null,commonMatureCandidates:d?.commonMatureCandidates??null},
    ...FLAGS,canTrain:false,autoPromotion:false,productionApproved:false};
  }catch(error){lastHypotheses={status:'blocked-input-or-consumer-failure',...diagnose(error,'hypotheses'),counts:null,...FLAGS,canTrain:false,autoPromotion:false,productionApproved:false};}
  finally{sourceGuard();}
 }
 function diagnose(error,failedStage){
  const code='DTL_MONITOR_'+failedStage.toUpperCase()+'_FAILED';let diagnosticSaved=false;
  try{
   privateDirectory(output);privateDirectory(diagnostics);
   if(fs.readdirSync(diagnostics).length<256){
    writeImmutable(path.join(diagnostics,Date.now()+'-'+crypto.randomBytes(8).toString('hex')+'.json'),
     json({schemaVersion:1,sourceCommit,stage:failedStage,code,at:Date.now(),message:diagnosticMessage(error)}));
    diagnosticSaved=true;
   }
  }catch{/* Failed diagnostic persistence cannot leak or replace the cause. */}
  return {stage:failedStage,code,diagnosticSaved};
 }
 function accumulateKnowledge(publication){
  if(knowledgeStopped)return {status:'stopped-after-unrecorded-failure',...FLAGS,canTrain:false};
  privateDirectory(observationRoot,true);privateDirectory(workspaceRoot,true);
  const bytes=fileBytes(current);
  if(sha(bytes)!==publication.datasetHash)throw Error('知识输入不再对应已验证dataset');
  const dataset=JSON.parse(bytes),config=planAt(archive),symbols=selectedKnowledge??config.symbols;
  if(symbols.some(s=>!config.symbols.includes(s)))throw Error('知识范围不属于当前整组');
  const beforeCommit=()=>{
   sourceGuard();privateDirectory(observationRoot);privateDirectory(workspaceRoot);
   const selected=selection();
   return !selected.config.plan.paused&&selected.config.plan.dailyLimit>0&&
    sha(fileBytes(current))===publication.datasetHash&&
    dataset.archiveMonitor.securities.every(s=>selected.rows.some(r=>r.symbol===s.symbol&&r.status==='projected'&&
     r.resultHash===s.projectionHash&&r.seriesHead===s.seriesHead));
  };
  const result={status:'completed',processed:0,reused:0,skippedExistingCoverage:0,skippedByScope:config.symbols.length-symbols.length,
   scope:{mode:selectedKnowledge?'explicit-source-coverage-subset':'entire-validated-group',symbols,groupSymbols:config.symbols,
    priorWorkspaceCoverageVerified:false},capacity:{workspaceEvents:2000,knowledgeRecords:500,
     workspaceBytes:128*1024*1024,workspaceEventBytes:2*1024*1024,policy:'backpressure-preserve-old-no-unlimited-retention',
     normalEventsPerSecurity:6,fourSecurityGroupsBeforeOtherEvents:83},
   rows:[],...FLAGS,canTrain:false};
  const version={publicCorpus:dep.sourceObservation().fingerprint,callerSha256:sha(fs.readFileSync(__filename)),
   workspace:dep.codeVersion().fingerprint};
  for(const symbol of symbols){
   const input=dataset.stocks.find(s=>s.symbol===symbol),security=dataset.archiveMonitor.securities.find(s=>s.symbol===symbol);
   if(!input||!security)throw Error('知识范围缺少已验证证券');
   // The case names ONE security's exact evidence and actual implementation
   // bytes. Group refreshes and documentation-only commits do not rename it.
   const identity={mode:'dtl-post-receipt-knowledge-v2',symbol,provider:dataset.provider,priceBasis:input.priceBasis,
    projectionHash:security.projectionHash,seriesHead:security.seriesHead,calendarHash:security.calendarHash,
    consumerHash:security.consumerHash,stockHash:store.digest(input),version};
   const id=store.digest(identity),analysisId='ak_a_'+id,kId='ak_k_'+id;
   const observedPartition=privateDirectory(path.join(observationRoot,id),true);
   const ids={start:'ak_s_'+id,observation:'ak_o_'+id,analysisAttempt:'ak_aa_'+id,knowledgeAttempt:'ak_ka_'+id,blocked:'ak_b_'+id};
   const read=()=>store.readEvents(workspaceRoot);
   const confirm=prior=>{
    const checked=dep.appendEvent(workspaceRoot,prior.kind,prior.data,{requestId:prior.requestId,now:prior.recordedAt,beforeCommit,
     beforeCommitLocked:c=>c.reused===true&&c.existing?.hash===prior.hash});
    if(checked.reused!==true||checked.hash!==prior.hash)throw Error('原知识提交未完成耐久确认');
    return checked;
   };
   const capacity=(blockedOnly=false)=>{
    const receipt=dep.readEventReceipt(workspaceRoot),has=requestId=>receipt.rows.some(e=>e.requestId===requestId);
    // Reserve worst-case original event bytes, including one failure record.
    // Recheck before EVERY phase; the original writer keeps its own final cap.
    const remaining=blockedOnly?(has(ids.blocked)?0:1):has(kId)||has(ids.blocked)?0:
     (has(analysisId)?0:Number(!has(ids.start))+Number(!has(ids.observation))+Number(!has(ids.analysisAttempt))+1)+
     Number(!has(ids.knowledgeAttempt))+2;
    const availableEvents=2000-receipt.records.length,availableBytes=128*1024*1024-receipt.bytes;
    if(availableEvents<remaining||availableBytes<remaining*2*1024*1024)
     throw Object.assign(Error('原工作区事件或字节容量背压，未进入知识业务'),{code:'DTL_KNOWLEDGE_CAPACITY',
      capacity:{requiredEvents:remaining,availableEvents,requiredBytes:remaining*2*1024*1024,availableBytes}});
   };
   const mark=(phase,value={})=>{
    const prior=read().find(e=>e.requestId===ids[phase]);
    if(prior){
     if(prior.kind!=='diagnostic'||prior.data.phase!==phase||store.digest(prior.data.identity)!==store.digest(identity))
      throw Error('知识预留与固定案例不一致');
     return confirm(prior);
    }
    capacity(phase==='blocked');
    return dep.appendEvent(workspaceRoot,'diagnostic',
     {mode:'dtl-post-receipt-knowledge-v2',phase,identity,sourceCommit,groupDatasetHash:publication.datasetHash,
      asOf:Date.now(),...value,...FLAGS,canTrain:false},{requestId:ids[phase],beforeCommit});
   };
   try{
    let events=read(),existing=events.find(e=>e.requestId===kId);
    let analysis=events.find(e=>e.requestId===analysisId);
    if(existing){
     const observed=dep.readObservedStock(observedPartition,symbol,{provider:dataset.provider,priceBasis:'unadjusted'});
     if(!analysis||observed.stock?.bars[0]?.provenance?.caseId!==id||
        !observed.observations.some(r=>r.observationHash===analysis.data.observationHash))
      throw Error('已保存知识的原观察链缺失或不匹配');
     const row=knowledgeIndex.readKnowledgeIndex(workspaceRoot,{symbol}).rows.find(r=>r.recordId===existing.hash);
     if(!row)throw Error('已保存知识无法由原索引读取');
     confirm(analysis);confirm(existing);
     result.reused++;result.skippedExistingCoverage++;result.rows.push({symbol,caseId:id,status:'reused',recordId:row.recordId,knowledgeStatus:row.status});continue;
    }
    const blocked=events.find(e=>e.requestId===ids.blocked);
    if(blocked){
     confirm(blocked);
     result.status='partial-or-blocked';result.rows.push({symbol,caseId:id,status:'blocked-needs-new-input'});continue;
    }
    capacity();
    if(analysis)confirm(analysis);
    if(!analysis){
     let checkpoint=events.find(e=>e.requestId===ids.observation);
     if(checkpoint)checkpoint=confirm(checkpoint);
     if(!checkpoint){
      mark('start',{datasetAvailableAt:dataset.archiveMonitor.availableAt,sourceObservedAt:dataset.stocks.find(s=>s.symbol===symbol)?.observedAt,
       knowledgeScope:result.scope});
      // This is a NEW local observation, never an earlier causal decision.
      // Preserve every upstream clock and archive reference in provenance.
      const stock={symbol,provider:dataset.provider,source:dataset.provider,priceBasis:'unadjusted',
       bars:input.bars.map((b,i)=>({...Object.fromEntries(['date','open','high','low','close','volume','amount','priceBasis']
        .filter(k=>b[k]!==undefined).map(k=>[k,b[k]])),provenance:{knownAt:b.knownAt,retrievedAt:b.retrievedAt,
         archiveHash:b.archiveLineage.archiveHash,rawHash:b.archiveLineage.rawHash,recordedAt:b.archiveLineage.recordedAt,...(!i?{caseId:id}:{})}}))};
      // A verified original-store read proves whether an atomic commit exists.
      // Reuse the matching observation after a crash before its workspace hint.
      let stored=dep.readObservedStock(observedPartition,symbol,{provider:dataset.provider,priceBasis:'unadjusted'});
      if(stored.stock){
       if(stored.stock.bars.length!==stock.bars.length||stock.bars.some((b,i)=>
         Object.keys(b).some(k=>store.digest(b[k])!==store.digest(stored.stock.bars[i][k]))))
        throw Error('原观察链不属于当前固定来源案例');
      }else{
       capacity();
       dep.retainStockObservation(observedPartition,{stock,observedAt:Date.now(),
       context:{identity,sourceCommit,groupDatasetHash:publication.datasetHash,classification:'post-receipt-research-not-historical-decision',sourceObservedAt:input.observedAt,
        datasetAvailableAt:dataset.archiveMonitor.availableAt,training:false}},()=>{
         if(beforeCommit()!==true)throw Object.assign(Error('当前知识来源授权已变化'),{code:'WORKSPACE_AUTHORIZATION'});
        });
       stored=dep.readObservedStock(observedPartition,symbol,{provider:dataset.provider,priceBasis:'unadjusted'});
      }
      const ref=stored.observations.at(-1);
      if(!ref)throw Error('新观察缺少原验证链引用');
      checkpoint=mark('observation',{observationHash:ref.observationHash,observationRecordedAt:ref.recordedAt});
     }
     const stored=dep.readObservedStock(observedPartition,symbol,{provider:dataset.provider,priceBasis:'unadjusted',
      asOf:checkpoint.data.observationRecordedAt});
     if(!stored.stock||stored.stock.bars[0]?.provenance?.caseId!==id||
        stored.observations.at(-1)?.observationHash!==checkpoint.data.observationHash)
      throw Error('恢复观察与原封存引用不一致');
     mark('analysisAttempt');
     capacity();
     dep.saveObservation({stock:stored.stock,asOf:Date.now(),observation:{observationHash:checkpoint.data.observationHash}},
      {observationRoot,workspaceRoot},{requestId:analysisId,beforeCommit,
       stages:[{stage:'当前收件后研究',classification:'not-historical-decision',datasetHash:publication.datasetHash,
        sourceObservedAt:dataset.stocks.find(s=>s.symbol===symbol).observedAt,datasetAvailableAt:dataset.archiveMonitor.availableAt,
        knowledgeScope:result.scope}]});
     analysis=read().find(e=>e.requestId===analysisId);
     if(!analysis)throw Error('原分析保存未形成可读取事件');
    }
    mark('knowledgeAttempt');
    capacity();
    events=read();
    const previous=events.findLast(e=>e.kind==='diagnostic'&&e.data.mode==='research-knowledge-v1'&&
     e.data.operation==='record'&&e.data.source?.summary?.symbol===symbol&&e.data.source?.summary?.provider===dataset.provider);
    const saved=dep.saveKnowledge(workspaceRoot,{action:'record-knowledge',requestId:kId,
     expectedRevision:events.filter(e=>e.kind==='diagnostic').length,
     value:{sourceId:analysis.hash,previousId:previous?.hash??null,validUntil:analysis.recordedAt+24*3600000}},
     {now:Date.now(),beforeCommit});
    result.processed++;result.rows.push({symbol,caseId:id,status:'saved',recordId:saved.hash,analysisId:analysis.hash});
   }catch(error){
    if(error.code==='DTL_KNOWLEDGE_CAPACITY'){
     result.status='capacity-backpressure';result.rows.push({symbol,caseId:id,status:'capacity-backpressure',capacity:error.capacity});continue;
    }
    let failureRecorded=false;
    try{mark('blocked',{code:'DTL_MONITOR_KNOWLEDGE_FAILED'});failureRecorded=true;}catch{}
    if(!failureRecorded){
     knowledgeStopped=true;
     try{
      writeImmutable(knowledgeHaltFile,json({mode:'dtl-knowledge-halted-v1',caseId:id,sourceCommit,at:Date.now(),
       code:'UNRECORDED_KNOWLEDGE_FAILURE',message:diagnosticMessage(error)}));
     }catch{/* The in-process stop remains even if physical storage is broken. */}
    }
    result.status='partial-or-blocked';result.rows.push({symbol,caseId:id,status:'blocked-needs-new-input',...diagnose(error,'knowledge')});
    if(knowledgeStopped){result.status='stopped-after-unrecorded-failure';break;}
   }
  }
  return result;
 }
 function runtimeAudit(datasetHash,datasetSourceCommit,implementationFingerprint){
  const body={schemaVersion:1,mode:'dtl-monitor-runtime-audit-v1',sourceCommit,datasetSourceCommit,
   datasetHash,implementationFingerprint,meaning:'verified-input-identity-not-research-success',...FLAGS};
  const file=path.join(diagnostics,'runtime-'+sourceCommit+'-'+datasetHash+'.json');
  if(fs.existsSync(file)){
   const saved=readBoundedJsonEvidence(file,{...policy,maxBytes:4096}).data,{recordedAt,...prior}=saved;
   if(store.digest(prior)!==store.digest(body)||!Number.isSafeInteger(recordedAt)||recordedAt<=0||recordedAt>Date.now())
    throw Error('原运行身份回执不一致，保留旧件');
  }else{
   if(fs.readdirSync(diagnostics).length>=256)throw Error('原有界诊断目录已满，保留旧运行身份回执');
   writeImmutable(file,json({...body,recordedAt:Date.now()}));
  }
  return {...body,receiptHash:sha(fileBytes(file))};
 }
 function selection(){
  const config=planAt(archive),status=dep.readHistoryStatus(archive);
  const rows=[...status.rows].sort((a,b)=>a.symbol.localeCompare(b.symbol));
  if(rows.length!==config.symbols.length||rows.some((r,i)=>r.symbol!==config.symbols[i]))
   throw Error('监控计划与原状态不一致');
  return {config,status,rows,key:store.digest([config.hash,rows.map(r=>[r.symbol,r.status,r.resultHash,r.seriesHead])])};
 }
 function derive(){
  stage='source';sourceGuard();
  stage='projection';
  privateDirectory(archive);privateDirectory(output);privateDirectory(versions);privateDirectory(runs);
  const selected=selection(),{config,status,rows}=selected;
  if(config.plan.paused||config.plan.dailyLimit===0)return {updated:false,reason:'paused-by-plan'};
  if(rows.some(row=>row.status!=='projected'))return {updated:false,reason:'awaiting-current-projection',
   projectionStatus:rows.map(row=>({symbol:row.symbol,status:row.status}))};
  const projections=dep.readEvents(path.join(archive,'projections'),{asOf:status.asOf});
  const archivePath=path.join(archive,'receipts');
  const pins=rows.map(row=>{
   const event=projections.find(e=>e.hash===row.resultHash),p=event?.data;
   if(!event||event.kind!=='diagnostic'||p.protocol!=='history-receipt-backfill-v1'||
      p.task?.symbol!==row.symbol||p.task.provider!==config.provider||
      (p.seriesHead??p.archiveHash)!==row.seriesHead||!Number.isSafeInteger(p.asOf)||p.asOf>event.recordedAt)
    throw Error('当前投影缺少精确原件身份');
   const candidate=path.join(archive,symbolExchange(row.symbol)+'-calendar.json');
   const calendarFile=fs.existsSync(candidate)?candidate:undefined;
   const calendarBytes=calendarFile?readBoundedEvidenceBytes(calendarFile,{...policy,maxBytes:1024*1024}).raw:
    readBoundedEvidenceBytes(path.resolve(core,'../../config/research-calendar-2026.json'),{maxBytes:1024*1024,localOnly:true}).raw;
   if(sha(calendarBytes)!==p.calendarHash)throw Error('当前日历字节与投影不一致');
   return {row,p,event,scope:{...p.task,root:archivePath,calendarFile,asOf:p.asOf,seriesHead:row.seriesHead}};
  });
  // Every poll verifies both complete durable chains. Cache only consumers
  // for the entire aligned group, never a smaller subset.
  const originals=dep.readEvents(archivePath,{asOf:status.asOf});
  const chainId=events=>[events.length,events.at(-1)?.hash??null];
  const identities=pins.map(({row,p,event})=>({symbol:row.symbol,provider:config.provider,projectionHash:event.hash,
   seriesHead:row.seriesHead,calendarHash:p.calendarHash,projectionAsOf:p.asOf,consumerHash:p.consumerHash}));
  const implementation=dep.implementationObservation();
  const cacheKey=store.digest([selected.key,identities,implementation,chainId(projections),chainId(originals)]);
  const assertCurrent=()=>{
   sourceGuard();
   if(store.digest(dep.implementationObservation())!==store.digest(implementation))throw Error('发布前实际实现字节已变化');
   privateDirectory(output);privateDirectory(versions);privateDirectory(runs);
   if(selection().key!==selected.key)throw Error('发布前当前投影或计划已变化');
  };
  const resultIds={projectionHashes:identities.map(x=>({symbol:x.symbol,hash:x.projectionHash}))};
  stage='publication';
  if(cache&&(!fs.existsSync(cache.version)||sha(fileBytes(cache.version))!==cache.datasetHash))
   throw Error('不可变dataset版本缺失或内容不一致');
  if(cache?.key===cacheKey&&fs.existsSync(current)&&sha(fileBytes(current))===cache.datasetHash){
   assertCurrent();pendingCache=cache;
   return {updated:false,reused:true,consumerReused:true,datasetHash:cache.datasetHash,...resultIds,
    runtimeAudit:runtimeAudit(cache.datasetHash,cache.datasetSourceCommit,implementation.fingerprint)};
  }
  stage='projection';
  const byHash=new Map(originals.map(e=>[e.hash,e]));
  const securities=[],stocks=[],universeHistory=[];
  for(const {row,p,scope} of pins){
   const consumer=dep.consumeHistory(scope),h=consumer.history;
   if(h.generation!==p.generation||h.calendarHash!==p.calendarHash||h.seriesHead!==row.seriesHead||
      consumer.consumerHash!==p.consumerHash||h.symbol!==row.symbol||h.provider!==config.provider||
      h.asOf!==p.asOf||h.from!==p.task.from||h.to!==p.task.to)
    throw Error('投影与固定截点消费者不一致');
   if(!h.sessions.length||h.sessions.some(s=>s.status!=='observed'||!s.bar)||h.missing.length)
    throw Error('原投影含未提供成交日，未发布压缩行情');
   const refs=new Map();
   for(const ref of h.lineage){if(refs.has(ref.date))throw Error('日线lineage重复');refs.set(ref.date,ref);}
   if(refs.size!==h.sessions.length)throw Error('日线lineage数量不符');
   const bars=h.sessions.map(({date,bar})=>{
    const ref=refs.get(date),original=byHash.get(ref?.archiveHash),r=original?.data.receipt;
    const rawBar=r?.stock?.bars?.find(b=>b.date===date);
    if(!ref||!original||original.kind!=='diagnostic'||original.data.protocol!==history.historyReceiptProtocol||
       original.data.provider!==config.provider||original.data.symbol!==row.symbol||
       r.provider!==config.provider||r.stock.symbol!==row.symbol||r.rawHash!==ref.rawHash||
       original.data.rawHash!==ref.rawHash||original.recordedAt!==ref.recordedAt||
       original.recordedAt>p.asOf||r.retrievedAt>original.recordedAt||bar.knownAt!==r.retrievedAt||
       store.digest(rawBar)!==store.digest(bar))throw Error('日线lineage未绑定原取得时间及原件');
    return {...bar,priceBasis:'unadjusted',retrievedAt:r.retrievedAt,
     archiveLineage:{archiveHash:ref.archiveHash,receiptHash:original.data.receiptHash,
      rawHash:ref.rawHash,recordedAt:ref.recordedAt,availableAt:ref.recordedAt,retrievedAt:r.retrievedAt}};
   });
   stocks.push({symbol:row.symbol,priceBasis:'unadjusted',observedAt:bars.at(-1).retrievedAt,bars});
   universeHistory.push(...(p.task.universeHistory??[]));
   securities.push({...identities.find(x=>x.symbol===row.symbol),missingAmount:h.missingAmount,
    unknownMembership:h.unknown,coverageFrom:h.from,coverageTo:h.to,observedAt:bars.at(-1).retrievedAt,
    availableAt:Math.max(...bars.map(b=>b.archiveLineage.availableAt))});
  }
  const identity={mode:MODE,archiveIdentity:sha(archive),sourceCommit,implementation,securities:identities};
  // Dataset ID names the logical collection used by long-lived captured
  // cohorts. Exact observations, caller source and bytes remain versioned
  // separately; a new receipt must not rename that same collection.
  const collectionIdentity={mode:'dtl-archive-collection-v1',archiveIdentity:sha(archive),
   provider:config.provider,symbols:config.symbols,from:config.plan.from,priceBasis:'unadjusted'};
  const dataset={schemaVersion:1,source:'imported',provider:config.provider,datasetId:MODE+':'+store.digest(collectionIdentity),
   // Source clocks never advance merely because old bytes entered the local
   // archive later. One refreshed stock cannot refresh the whole collection.
   asOf:stocks[0].bars.at(-1).date,observedAt:Math.min(...stocks.map(s=>s.observedAt)),
   volumeUnit:'shares',
   priceAdjustment:{mode:'unadjusted',provider:config.provider},priceBasis:'unadjusted',...FLAGS,
   ...(config.provider==='eastmoney'?{amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover'}:{}),
   stocks,...(universeHistory.length?{universeHistory}:{}),archiveMonitor:{...identity,collectionIdentity,securities,
    availableAt:Math.max(...securities.map(s=>s.availableAt))}};
  // Original importer rejects unequal date vectors. No intersection or
  // minimum-length truncation can authorize a group publication.
  validateImport(dataset,{provider:dataset.provider,datasetId:dataset.datasetId,now:Math.max(...pins.map(x=>x.p.asOf))});
  // A restart still consumes the verified complete chains/calendar. Reuse old
  // bytes only after comparing the ENTIRE expected dataset, allowing solely
  // its original generation HEAD to remain historical audit metadata.
  if(fs.existsSync(current)){
   const previous=fileBytes(current),saved=JSON.parse(previous),origin=saved.archiveMonitor?.sourceCommit;
   const previousVersion=path.join(versions,sha(previous)+'.json');
   if(fs.existsSync(previousVersion)&&!fileBytes(previousVersion).equals(previous))throw Error('不可变dataset版本内容不一致');
   if(/^[a-f0-9]{40}$/.test(origin||'')&&saved.archiveMonitor?.implementation&&
      store.digest(saved.archiveMonitor.implementation)===store.digest(implementation)){
    const expected={...dataset,archiveMonitor:{...dataset.archiveMonitor,sourceCommit:origin}};
    if(previous.equals(Buffer.from(json(expected)))){
     const datasetHash=sha(previous),version=path.join(versions,datasetHash+'.json');
     if(!fs.existsSync(version)||!fileBytes(version).equals(previous))throw Error('不可变dataset版本缺失或内容不一致');
     stage='publication';assertCurrent();pendingCache={key:cacheKey,datasetHash,version,datasetSourceCommit:origin};
     return {updated:false,reused:true,consumerReused:false,datasetHash,...resultIds,
      runtimeAudit:runtimeAudit(datasetHash,origin,implementation.fingerprint)};
    }
   }
  }
  const bytes=json(dataset),datasetHash=sha(bytes),version=path.join(versions,datasetHash+'.json');
  if(Buffer.byteLength(bytes)>30*1024*1024)throw Error('整组输入超过原研究30MiB预算');
  stage='publication';
  assertCurrent();
  // Reuse the immutable JSON writer within original ops' 30MiB input budget.
  // The forward writer retains its original, separate 4MiB ceiling.
  if(fs.existsSync(version)){
   if(!fileBytes(version).equals(Buffer.from(bytes)))throw Error('不可变dataset版本内容不一致');
  }else writeNew(version,store.canonical(dataset));
  pendingCache={key:cacheKey,datasetHash,version,datasetSourceCommit:sourceCommit};
  if(fs.existsSync(current)&&fileBytes(current).equals(Buffer.from(bytes))){
   assertCurrent();return {updated:false,reused:true,consumerReused:false,datasetHash,...resultIds,
    runtimeAudit:runtimeAudit(datasetHash,sourceCommit,implementation.fingerprint)};
  }
  atomicWrite(current,bytes,{beforeRename:assertCurrent});
  return {updated:true,reused:false,consumerReused:false,datasetHash,...resultIds,
   runtimeAudit:runtimeAudit(datasetHash,sourceCommit,implementation.fingerprint)};
 }
 async function cycle(){
  pendingCache=null;stage='source';
  sourceGuard();
  stage='backfill';
  lastTick=await dep.runHistoryTick(archive);
  // Existing single-slot lock also excludes a second history scheduler during
  // synchronous pin/derive/publication. It does not reserve extra provider work.
  const fd=acquireAccountGuard(path.join(archive,'history-tick'));
  try{
   const publication=derive();
   consumeCapacity(publication);
   consumeHypotheses(publication);
   if(publication.reason)return {...publication,tickStatus:lastTick.status,
    ...(capacityManifestFile===undefined?{}:{capacity:lastCapacity}),
    ...(hypothesesManifestFile===undefined?{}:{hypotheses:lastHypotheses}),
    ...(failureImporter?{experimentFailure:publication.reason==='paused-by-plan'?{status:'paused'}:failureImporter.runOnce()}: {})};
   stage='research';
   const research=ops.runOnce();
   if(research.error)throw Error('原研究消费者未完成: '+research.error);
   cache=pendingCache;
   if(knowledge){
    try{lastKnowledge=accumulateKnowledge(publication);}
    catch(error){lastKnowledge={status:'blocked-needs-new-input',...diagnose(error,'knowledge'),...FLAGS,canTrain:false};}
   }
   return {...publication,research,...(capacityManifestFile===undefined?{}:{capacity:lastCapacity}),...(hypothesesManifestFile===undefined?{}:{hypotheses:lastHypotheses}),...(knowledge?{knowledge:lastKnowledge}:{}),
    ...(failureImporter?{experimentFailure:failureImporter.runOnce()}:{}),tickStatus:lastTick.status};
  }finally{fs.closeSync(fd);}
 }
 function runOnce(){
  if(stopped)return {updated:false,reason:'stopped'};
  if(inFlight)return {updated:false,reason:'busy'};
  // Deferring entry makes inFlight visible before even a synchronous dependency
  // throws. The original server intentionally ignores this method's return.
  lastError=null;lastFailure=null;
  inFlight=Promise.resolve().then(cycle).then(r=>{lastResult=r;return r;})
   .catch(error=>{
    cache=null;pendingCache=null;
    lastFailure=diagnose(error,stage);
    lastError='归档监控未完成；原输入与历史档案保留';
    lastResult={updated:false,error:lastError,...lastFailure};return lastResult;
   })
   .finally(()=>{inFlight=null;});
  return {updated:false,reason:'started'};
 }
 const drain=()=>inFlight??Promise.resolve(lastResult);
 const status=()=>{
  const original=ops.status();
  return {...original,running:original.running||!!inFlight,lastError,
   archiveMonitor:{mode:MODE,running:!!inFlight,stopped,lastError,lastFailure,lastResult,lastTick,lastKnowledge,...(capacityManifestFile===undefined?{}:{lastCapacity}),...(hypothesesManifestFile===undefined?{}:{lastHypotheses})}};
 };
 const facade={runOnce,status,pollMs:POLL_MS};
 let service=null,closing=null;
 const listen=options=>{
  if(service||stopped)throw Error('监控服务已启动或停止');
  service=dep.createResearchOpsServer({...options,operations:facade});
  return service.listen();
 };
 const close=()=>{
  if(closing)return closing;
  stopped=true;
  // close() synchronously stops the sole original timer before awaiting I/O.
  let serverClosed;
  try{serverClosed=service?service.close():Promise.resolve();}catch(error){serverClosed=Promise.reject(error);}
  closing=(async()=>{try{
   // A server-close error cannot release the single-writer guard while a
   // successful or failed archive slot is still draining.
   const settled=await Promise.allSettled([serverClosed,drain()]);
   const failure=settled.find(r=>r.status==='rejected');if(failure)throw failure.reason;
  }finally{fs.closeSync(guard);}})();
  return closing;
 };
 return {runOnce,drain,status,listen,close,paths:{current,versions,runs,diagnostics,observationRoot,workspaceRoot}};
}
async function main(argv=process.argv.slice(2)){
 const [archiveRoot,monitorRoot,sourceCommit,...extra]=argv;
 let once=false,knowledge=false,knowledgeSymbols,failureManifestFile,capacityManifestFile,hypothesesManifestFile;
 for(let i=0;i<extra.length;i++){
  if(extra[i]==='--once'&&!once){once=true;continue;}
  if(extra[i]==='--knowledge'&&!knowledge){knowledge=true;continue;}
  if(extra[i]==='--knowledge-symbols'&&knowledgeSymbols===undefined&&extra[i+1]){
   knowledgeSymbols=extra[++i].split(',');continue;
  }
  if(extra[i]==='--experiment-failure-manifest'&&failureManifestFile===undefined&&extra[i+1]){
   failureManifestFile=extra[++i];continue;
  }
  if(extra[i]==='--capacity-input-manifest'&&capacityManifestFile===undefined&&extra[i+1]){
   capacityManifestFile=extra[++i];continue;
  }
  if(extra[i]==='--hypotheses-input-manifest'&&hypothesesManifestFile===undefined&&extra[i+1]){
   hypothesesManifestFile=extra[++i];continue;
  }
  throw Error('知识、容量或假设监控选项无效或重复');
 }
 if(!archiveRoot||!monitorRoot||knowledgeSymbols&&!knowledge)
  throw Error('用法: archive-monitor.cjs 原计划 新监控 完整commit [--once] [--knowledge] [--knowledge-symbols 代码,代码] [--experiment-failure-manifest 私有文件] [--capacity-input-manifest 私有文件] [--hypotheses-input-manifest 私有文件]');
 const sourceGuard=()=>validateMonitorSource(sourceCommit);sourceGuard();
 const monitor=createArchiveMonitor({archiveRoot,monitorRoot,sourceCommit,sourceGuard,knowledge,knowledgeSymbols,failureManifestFile,capacityManifestFile,hypothesesManifestFile});
 if(once){
  try{monitor.runOnce();const r=await monitor.drain();console.log(JSON.stringify(r));if(r?.error)process.exitCode=1;return r;}
  finally{await monitor.close();}
 }
 try{
  const token=process.env.V6_RESEARCH_TOKEN,port=Number(process.env.V6_RESEARCH_PORT||8789);
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('研究端口无效');
  const address=await monitor.listen({token,port});
  console.log(JSON.stringify({mode:MODE,host:'127.0.0.1',port:address.port,pollMs:POLL_MS,...FLAGS}));
  const stop=()=>{monitor.close().then(()=>process.exit(0),()=>{process.exitCode=1;});};
  process.once('SIGTERM',stop);process.once('SIGINT',stop);
  return monitor;
 }catch(error){await monitor.close();throw error;}
}
if(require.main===module)main().catch(()=>{console.error('归档监控启动失败；核验固定源码和私有计划');process.exitCode=1;});
module.exports={createArchiveMonitor,validateMonitorSource,observeMonitorImplementation,main,POLL_MS};
