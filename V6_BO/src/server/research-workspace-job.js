'use strict';
// Archive validation and aggregation must not block quote polling on the server.
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const workerBudget=require('./worker-admission-budget');
const {requestCommit,answerCommit}=require('./worker-commit-permit');
const observation=require('./worker-runtime-trace');
const {noticeAuthorityVersion}=require('../research/shortline-notice-scheduler');
const {archiveWorkerIssue}=require('../research/market-collection-issue');
// Desktop/mobile can open the same private archive concurrently. Share only
// identical reads. One private edit can wait behind a hydration read or
// foreground notification poll; its revision is still checked in the worker.
const reads=new Map();
let tail=null,waitingEdit=false,epoch=0,queuedReads=0;
const busyResult=()=>({ok:false,httpStatus:503,code:'WORKSPACE_BUSY',error:'研究档案任务正在运行，请稍后重试'});
const busy=()=>Promise.resolve(busyResult());
// Distinct, ordinary workspace views often arrive together on phone and PC.
// Wait outside the two admitted reads. No worker, grant or result is retained
// here. A completion wakes just one caller, which must pass admission again.
const viewWaiters=new Set();
function wakeView(){
 if(waitingEdit||reads.size>=2)return;
 for(const notify of viewWaiters)if(notify())break;
}
function waitForView(current,until){
 if(viewWaiters.size>=8||performance.now()>=until)return Promise.resolve(false);
 return new Promise(resolve=>{
  const finish=()=>{
   if(!viewWaiters.delete(finish))return false;
   clearTimeout(timer);
   let allowed=false;
   try{allowed=performance.now()<until&&current();}catch{}
   resolve(allowed);
   return allowed;
  };
  const timer=setTimeout(finish,Math.max(1,Math.ceil(until-performance.now())));
  viewWaiters.add(finish);
 });
}
// Diagnostics read private files and may receive native filesystem/JSON errors.
// Only fixed application messages may cross the worker's private HTTP boundary.
const diagnosticMessages=new Set([
 '同请求ID内容冲突','需要有效的研究请求ID','研究查询时点无效','研究时点无效','研究证券无效',
 '诊断截至时点无效','原生诊断档案输入无效','禁止保存未来研究',
 '研究历史目录损坏或超限','研究历史链缺失','研究历史完整性校验失败','研究文件权限或容量无效',
 '研究路径禁止符号链接','研究目录须为0700','私有研究档案校验失败，请检查受控备份',
 '研究档案达到容量，请归档后继续','单次研究记录超过2MiB','研究档案超过128MiB','研究记录时钟回退，未改写历史',
 '交互诊断最多 20 只、600 根且总计 6000 根历史'
]);
function diagnosticFailure(error){
 if(['WORKSPACE_AUTH_REVOKED','WORKSPACE_AUTHORIZATION'].includes(error?.code))return {ok:false,httpStatus:403,error:'编辑授权或主实例角色已变化，未保存诊断'};
 if(error?.code==='DIAGNOSTIC_IMPLEMENTATION_UNAVAILABLE')return {ok:false,httpStatus:422,error:'诊断实现版本不可核验，不能复用或保存旧诊断'};
 return {ok:false,httpStatus:422,error:diagnosticMessages.has(error?.message)?error.message:'研究诊断输入或私有档案校验失败，原记录保留'};
}
function nativeIoError(error){
 return Number.isInteger(error?.errno)&&error.errno<0&&typeof error?.syscall==='string'&&
  Object.hasOwn(require('node:os').constants.errno,error?.code);
}
function preferenceFailure(error){
 // Native I/O messages contain operator paths. Keep the original application
 // validation/authorization/conflict messages, but not OS syscall details.
 const systemError=nativeIoError(error);
 return {ok:false,httpStatus:systemError?422:['WORKSPACE_AUTH_REVOKED','WORKSPACE_AUTHORIZATION'].includes(error.code)?403:/版本冲突|conflict/i.test(error.message)?409:422,
  error:systemError?'研究偏好读取或保存失败，原档案保留':error.message};
}
// A guarded request must never inherit another caller's authorization or result,
// including when the caller supplies a plan but has not provided an input yet.
function requiresCommitPermit(payload){
 return payload.guardWorkspaceWrite===true||['shortline-manual-ledger','shortline-public-market','fund-batch-archive','research-disk','research-input','daily-pick-producer-freeze','intelligence-feedback','intelligence-history-collect','evolution-preferences','evolution-diagnostics','deep-import','deep-freeze','forecast','research-problem'].includes(payload.action)||
    payload.action==='shortline'&&(Boolean(payload.input)||Boolean(payload.decisionPlan))||['manual-loop','evidence-workbench'].includes(payload.action)&&Boolean(payload.input);
}
function runWorkspaceJob(payload,{authorize,connected}={}){
 const authority=noticeAuthorityVersion();
 const sameAuthority=()=>authority===noticeAuthorityVersion();
 const boundAuthorize=()=>{try{return sameAuthority()&&typeof authorize==='function'&&authorize()===true&&sameAuthority();}catch{return false;}};
 const revoked=()=>({ok:false,httpStatus:403,error:'原实例角色已撤销，本次研究结果不再用于当前请求，已存档案保留'});
 const readOnly=!requiresCommitPermit(payload)&&!payload.input&&['strategy-matches-read','home-account-read','daily-pick-read','scan-stage-read','radar-next-session-read','radar-strategy-cohort-read','shortline','manual-loop','intelligence-research','intelligence-history-pending','evidence-workbench','view','evolution','deep-research','capital-background','policy-source-read'].includes(payload.action);
 // Queue admission and commit authorization must classify the same writes.
 // In particular, review/preset requests carry guardWorkspaceWrite at HTTP entry.
 const edit=requiresCommitPermit(payload);
 const key=readOnly?authority+'/'+epoch+'/'+JSON.stringify(payload):null;
 const shared=key&&reads.get(key);
 if(shared){
  // One closed tab must not cancel another tab's identical request. Stop
  // retaining callbacks for internal consumers or large fan-outs.
  if(shared.waiters){
   if(typeof connected!=='function'||shared.waiters.size>=8)shared.waiters=null;
   else shared.waiters.add(connected);
  }
  return shared.task;
 }
 // The archive card requests these three distinct projections together.
 // Complete that set serially. Do not widen admission for duplicate queries,
 // writes, exports, an edit already waiting, or any other job combination.
 const archiveRead=readOnly&&!payload.workspaceWrite&&!payload.decisionPlan&&!payload.export&&
   ['view','shortline','evidence-workbench'].includes(payload.action)?payload.action:null;
 const trio=archiveRead&&!waitingEdit&&reads.size===2&&
   [...reads.values()].every(r=>r.archiveRead)&&
   new Set([archiveRead,...Array.from(reads.values(),r=>r.archiveRead)]).size===3;
 const canQueueEdit=edit&&!waitingEdit&&reads.size>0;
 if(tail&&(readOnly?reads.size>=2&&!trio:!canQueueEdit))return busy();
 if(edit){waitingEdit=true;epoch++;}
 const abandonable=archiveRead||readOnly&&!payload.export&&!payload.query?.export&&['strategy-matches-read','home-account-read','evolution'].includes(payload.action);
 const entry={archiveRead,waiters:abandonable&&typeof connected==='function'?new Set([connected]):null};
 // Count distinct accepted reads behind a predecessor. A second reader
 // sharing an existing promise consumes no additional queue position.
 const queued=readOnly&&tail!==null;
 if(queued)queuedReads++;
 const task=(tail||Promise.resolve()).then(()=>{
  if(queued)queuedReads--;
  if(!sameAuthority())return revoked();
  const pending=entry.waiters;
  entry.waiters=null;
  // Only skip before worker admission. Never cancel a started job or a write.
  if(pending&&[...pending].every(check=>{try{return check()===false;}catch{return false;}}))
   return {ok:false,httpStatus:499,code:'WORKSPACE_READ_ABANDONED',error:'排队读取的页面均已离开'};
  return runWorker(payload,boundAuthorize);
 })
 .then(result=>sameAuthority()?result:revoked()).finally(()=>{
  if(key)reads.delete(key);
  if(edit)waitingEdit=false;
  if(tail===task)tail=null;
  wakeView();
 });
 if(key){entry.task=task;reads.set(key,entry);}
 tail=task;
 return task;
}
function runWorker(payload,authorize){
 return observation.trace.async('research.worker-dispatch',span=>new Promise(resolve=>{let worker,timer,done=false;
  const guarded=requiresCommitPermit(payload);
  const allowed=()=>{try{return typeof authorize==='function'&&authorize()===true;}catch{return false;}};
  if(guarded&&!allowed()){span.mark('blocked','BUSINESS_REJECTED');return resolve({ok:false,httpStatus:403,error:'编辑授权或主实例角色已变化，未开始研究写入'});}
  const lease=workerBudget.tryAcquire('research-workspace');
  if(!lease){span.mark('skipped','ALREADY_RUNNING');return resolve(busyResult());}
  const permit=guarded?new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT):null;
  const finish=async (value,stopReason)=>{if(done)return;done=true;clearTimeout(timer);await lease.stop(stopReason);resolve(observation.receive(span.context,'research.worker-execute',value,span));};
  const failed=(error,code)=>({ok:false,httpStatus:503,error,...(payload.action==='shortline-public-market'?{code}:{})});
  try{worker=lease.watch(new Worker(__filename,lease.options(observation.payload({...payload,__v6ResearchWorkspaceJob:true,...(permit?{__v6CenterCommitPermit:permit}:{})}))));
   worker.on('message',value=>{
    if(guarded&&value?.__v6CenterCommitAuthorization===true){
      answerCommit(permit,!done&&allowed());return;
    }
    void finish(value);
   });worker.once('error',error=>finish(failed('研究档案任务未完成，原档案保留',
    error?.code==='ERR_WORKER_OUT_OF_MEMORY'?archiveWorkerIssue(error):'MARKET_ARCHIVE_WORKER_ERROR')));
   worker.once('exit',()=>finish(failed('研究档案任务已停止，原档案保留','MARKET_ARCHIVE_WORKER_EXIT')));
   timer=setTimeout(()=>finish(failed('研究档案任务超过55秒，原档案保留','MARKET_ARCHIVE_WORKER_TIMEOUT'),'timeout'),55000);
  }catch{void finish(failed('研究档案任务无法启动','MARKET_ARCHIVE_WORKER_START'),'start-failed');}
 }));
}
if(!isMainThread&&workerData?.__v6ResearchWorkspaceJob===true){const p=workerData,parent=observation.take(p);observation.execute(parent,'research.worker-execute',()=>require('../core/research-job-metadata').withResearchExecution(p,async()=>{
 try{
  const authorizedCheckpoint=()=>requestCommit(p.__v6CenterCommitPermit,parentPort);
  if(p.action==='fund-batch-archive'){
    if(p.replica||!authorizedCheckpoint())return {ok:false,httpStatus:403,error:'原主实例授权已变化，未保存资金批次'};
    try{
      const report=require('../core/fund-batch-archive').archiveFundBatch({root:p.root,rosterRoot:p.rosterRoot,
        eligible:p.eligible,rows:p.rows,coverage:p.coverage,consumers:p.consumers,beforeCommit:authorizedCheckpoint});
      // Only receipt identity and counts cross the worker boundary. Original
      // rows, private paths and provider errors remain in the private archive.
      const result={status:'archived'};
      for(const key of ['archiveHash','priorBatchHash','recordedAt','reused','day','asOf','adapterStatus','total'])result[key]=report[key];
      return {ok:true,result};
    }catch(error){
      const denied=['WORKSPACE_AUTH_REVOKED','WORKSPACE_AUTHORIZATION'].includes(error?.code);
      const conflict=error?.workspaceConflict!==undefined;
      return {ok:false,httpStatus:denied?403:conflict?409:422,
        error:denied?'原主实例授权已变化，未保存资金批次':conflict?'资金档案版本冲突，请重新核对原批次':'资金批次输入或私有档案未通过核验，原件保留'};
    }
  }
  if(p.action==='research-input')return require('./research-disk-operations').runInputOperation(p,{
    beforeCommit:authorizedCheckpoint,saveScreen:require('../core/research-workspace').saveScreen});
  if(p.action==='research-disk')return require('./research-disk-operations').runDiskOperation(p,{beforeCommit:authorizedCheckpoint,saveScreen:require('../core/research-workspace').saveScreen});
  if(p.action==='strategy-matches-read'){
    try{return {ok:true,result:require('../core/strategy-match-history').readStrategyMatches(p.options)};}
    catch{return {ok:false,httpStatus:503,error:'策略原档不可完整读取'};}
  }
  if(p.action==='home-account-read'){
    let manual=null,pickReview=null;
    try{const ledger=require('../core/manual-decision-loop').view(p.manualRoot);
      manual={revision:ledger.revision,positions:ledger.positions};}catch{}
    try{pickReview=require('../core/daily-pick-review').dailyReview({...p,includeAccountReview:false,summaryOnly:true});
      delete pickReview.rows;delete pickReview.diagnostics;}catch{}
    return {ok:true,result:{manual,pickReview}};
  }
  if(p.action==='radar-next-session-read')return {ok:true,result:require('../core/radar-next-session-review').readRadarNextSessionReview(p)};
  if(p.action==='radar-strategy-cohort-read')return {ok:true,result:require('../core/radar-strategy-cohort').readRadarStrategyCohort(p)};
  if(['daily-pick-read','scan-stage-read','daily-pick-freeze','daily-pick-producer-freeze','daily-pick-update'].includes(p.action)){
    const api=require('../core/daily-pick-review');
    if(p.action==='scan-stage-read'){
      return {ok:true,result:require('../core/pick-producer-freeze').readFrozenScanStage(
        {root:p.root,day:p.day,code:p.code,now:p.now})};
    }
    if(p.action==='daily-pick-read'){
      if(p.closeDay)return {ok:true,result:require('../core/pick-close-scorecard').readCloseScorecard(p)};
      if(p.centralOnly===true&&!p.revision&&!p.summaryOnly){
        const now=p.now??Date.now();
        const result=api.dailyReview({...p,now,save:false,includeAccountReview:false,centralOnly:true});
        return {ok:true,result:{...result,asOf:now,scope:'central-freeze-only',canTrade:false,canNotify:false}};
      }
      const result=p.revision?api.frozenRevision(p):p.summaryOnly?api.dailyReview(p):api.readPickReviewResearch(p);
      if(p.summaryOnly){delete result.rows;delete result.diagnostics;}
      return {ok:true,result};
    }
    if(!authorizedCheckpoint())return {ok:false,httpStatus:403};
    if(p.action==='daily-pick-producer-freeze'){
      const event=require('../core/pick-producer-freeze').freezeProducerPublication(p.root,p.publication,{authorize:authorizedCheckpoint,calendarFile:p.calendarFile});
      return {ok:true,result:{hash:event.hash,day:event.data.day,producer:event.data.producer,key:event.data.key,
        recordedAt:event.recordedAt,capturedAt:event.data.capturedAt,reused:event.reused===true,verifiedAt:Date.now(),sourceRowCount:event.data.sourceRowCount,taskIds:event.data.rows.flatMap(row=>row.tasks.map(task=>task.id))}};
    }
    if(p.action==='daily-pick-freeze'){
      const event=api.freezeBoard(p.root,p.board,{authorize:authorizedCheckpoint,calendarFile:p.calendarFile});
      return {ok:true,result:{hash:event.hash,day:event.data.day}};
    }
    const dates=require('../core/research-calendar-source').readResearchCalendar({asOf:Date.now(),calendarFile:p.calendarFile}).tradeDates;
    const availableDays=api.dateList(p.root);
    const {day,backlog}=api.dueReviewDay(availableDays,dates,p);
    let output={day:null};
    if(day){
      const result=api.dailyReview({...p,day,save:true,authorize:authorizedCheckpoint});
      // Corporate-action-unknown windows enter the same collection demand as
      // missing bars, or they can never self-heal: the collector declares
      // corporateActions unknown today, so only a re-collection that finally
      // carries the declaration can resolve them. Missing bars keep priority
      // for the single collection slot; the window stays unknown (never
      // promoted) until real evidence arrives.
      const demand=status=>result.rows.filter(row=>['tencent','eastmoney'].includes(row.source)&&
        row.windows.some(w=>w.status===status&&w.target<=p.through)).map(row=>({symbol:row.code,provider:row.source}));
      const needed=[...new Map([...demand('missing-bar'),...demand('corporate-action-unknown'),
        ...(result.producerReview?.needed||[]).filter(row=>row.target<=p.through).map(({symbol,provider})=>({symbol,provider}))]
        .map(row=>[row.provider+'/'+row.symbol,row])).values()];
      output={day,backlog,hash:result.reviewHash,needed,producerReview:result.producerReview?{status:result.producerReview.status,hash:result.producerReview.reviewHash,taskCount:result.producerReview.taskCount}:null};
    }
    // Optional bounded read in this same existing authorized worker. A failed
    // radar archive cannot suppress a valid original daily-pick review.
    if(p.radarRoot&&authorizedCheckpoint())try{
      output.radarReview=require('../core/radar-review-demand').readRadarReviewDemand({root:p.radarRoot,workspaceRoot:p.workspaceRoot,
        calendarFile:p.calendarFile,through:p.through,cursor:p.radarReviewCursor});
    }catch{output.radarReview={scope:'original-public-radar-review-demand-v1',status:'unavailable',needed:[]};}
    // Read-only horizon precheck shares this same calendar read, the same
    // frozen-day roster and the same request instant as dueReviewDay above.
    // It only describes due cohorts; it never appends, trades, claims an
    // external timer or changes the existing sweep/freeze/review decision.
    try{
      output.horizonPrecheck=require('../core/pick-review-precheck').pickReviewHorizonPrecheck(
        {tradeDates:dates,availableDays,through:p.through,prioritySlot:p.prioritySlot,after:p.after});
    }catch{output.horizonPrecheck=null;}
    return {ok:true,result:output};
  }
  if(p.action==='evolution'){
    try{return await require('../core/intelligence-evolution').readEvolutionReport(p);}
    catch(error){
      if(error?.code==='DIAGNOSTIC_IMPLEMENTATION_UNAVAILABLE')return diagnosticFailure(error);
      throw error;
    }
  }
  if(p.action==='evolution-preferences'){
    if(p.replica||!authorizedCheckpoint())return {ok:false,httpStatus:403,error:'编辑授权或主实例角色已变化，未保存偏好'};
    try{
      const result=require('../core/evolution-workflow').saveEvolutionPreferences(p.workspaceRoot,p.input,{now:Date.now(),beforeCommit:authorizedCheckpoint});
      return {ok:true,result,researchOnly:true};
    }catch(error){return preferenceFailure(error);}
  }
  if(p.action==='evolution-diagnostics'){
    if(p.replica||!authorizedCheckpoint())return {ok:false,httpStatus:403,error:'编辑授权或主实例角色已变化，未保存诊断'};
    try{return await require('../core/intelligence-evolution').runStoredEvolutionDiagnostics(p,{beforeCommit:authorizedCheckpoint});}
    catch(error){return diagnosticFailure(error);}
  }
  if(p.action==='shortline'){
    if(p.input&&!authorizedCheckpoint())return {ok:false,httpStatus:403,error:'编辑授权或主实例角色已变化，未保存短线研究'};
    try{return await (await import('../research/shortline/store.mjs')).shortlineJob({...p,
      ...(p.input?{beforeCommit:authorizedCheckpoint}:{}),
      ...(p.decisionPlan?{beforeDecisionCommit:authorizedCheckpoint}:{})});}
    catch(e){return {ok:false,httpStatus:e.httpStatus||503,error:e.httpStatus?e.message:'私有研究档案正忙或暂不可用，请重新读取'};}
  }
  if(p.action==='policy-source-read')return {ok:true,result:require('../core/capital-policy-readout').readPolicySources(p)};
  if(p.action==='capital-background')return {ok:true,result:require('../core/market-data-evidence')
    .readBackgroundOverview({root:p.backgroundRoot,asOf:p.now})};
  if(p.action==='deep-research')return {ok:true,result:await require('../core/deep-research-workspace').runDeepResearch(p)};
  if(p.action==='deep-import'||p.action==='deep-freeze'){
    if(p.replica||!authorizedCheckpoint())return {ok:false,httpStatus:403,error:'原主实例编辑授权已失效'};
    try{
      const deep=require('../core/deep-research-workspace'),decision=require('../core/deep-decision-research');
      let result;
      if(p.action==='deep-import')result=p.input?.type==='archive-market-mechanisms'?await deep.archiveMarketMechanisms(p,authorizedCheckpoint):deep.importDeepEvidence(p.root,p.input,{now:Date.now(),authorize:authorizedCheckpoint});
      else{
        result=decision.resolveFrozenRequest(p.root,p.input.requestId,p.input.publicIntent,{authorize:authorizedCheckpoint,beforeCommit:authorizedCheckpoint});
        if(!result){
          const input=deep.freezeInputFromSnapshot(p.root,{snapshot:p.snapshot,publicIntent:p.input.publicIntent,requestId:p.input.requestId,now:p.now});
          result=decision.freezeDecisionAlternatives(p.root,input,
            {requestId:p.input.requestId,expectedRevision:p.input.revision,now:Date.now(),authorize:authorizedCheckpoint,beforeCommit:authorizedCheckpoint});
        }
      }
      return {ok:true,result,revision:result.revision};
    }catch(error){const systemError=nativeIoError(error);return {ok:false,
      httpStatus:systemError?422:error.httpStatus||(/版本|冲突/.test(error.message)?409:422),
      error:systemError?'深度研究资料读取或保存失败，原档案保留':error.message};}
  }
  if(p.action==='intelligence-research'){
    const archive=await (await import('../research/shortline/store.mjs')).shortlineJob({root:p.root,book:'main',replica:p.replica});
    if(!archive.ok)return archive;
    const input=require('../core/center-history').composeCenterResearchInputs(archive.state,
      p.historyRoot||require('node:path').join(p.root,'center-history'),{day:p.day,now:p.now});
    let probabilityResearch;
    try{probabilityResearch=require('../core/probability-reliability-store').readProbabilityResearch(
      require('node:path').join(p.root,'probability-research'),{scope:'formal',asOf:p.now});}
    catch{probabilityResearch={schemaVersion:1,mode:'fayo-probability-journal-v1',scope:'formal',asOf:p.now,status:'unavailable',
      plans:[],reason:'概率研究存证不可读或完整性校验失败，不能判断校准效果',researchOnly:true,
      calibrationCertified:false,canTrade:false,canApprove:false,canNotify:false,productionWeightsChanged:false};}
    const result=await require('../core/intelligence-research').buildIntelligenceResearch({day:p.day,now:p.now,archive:archive.state,quotes:p.quotes,
      ...input.research,probabilityResearch});
    result.historySupply=input.historySupply;
    return {ok:true,result};
  }
  if(p.action==='intelligence-history-collect'){
    if(p.replica)return {ok:false,httpStatus:403,error:'副本不能采集或写入中心研究历史'};
    const archive=await (await import('../research/shortline/store.mjs')).shortlineJob({root:p.root,book:'main',replica:false});
    if(!archive.ok)return archive;
    const result=await require('../core/center-history').collectCenterHistory({root:p.historyRoot,code:p.code,day:p.day,
      historyDays:p.historyDays,replica:false,archive:archive.state},{canWrite:authorizedCheckpoint});
    return {ok:true,result};
  }
  if(p.action==='intelligence-history-pending'){
    const archive=await (await import('../research/shortline/store.mjs')).shortlineJob({root:p.root,book:'main',replica:p.replica});
    if(!archive.ok)return archive;
    return require('../core/center-history').readPendingCenterHistory({root:p.historyRoot,archive:archive.state,
      day:p.day,now:p.now,cursor:p.cursor});
  }
  if(p.action==='intelligence-feedback'){
    if(p.replica)return {ok:false,httpStatus:409,error:'副本不能验证中心提案'};
    const {shortlineJob}=await import('../research/shortline/store.mjs');
    try{
      const archive=await shortlineJob({root:p.root,book:'main',replica:false});
      if(!archive.ok)return archive;
      const input=require('../core/center-history').composeCenterResearchInputs(archive.state,
        p.historyRoot||require('node:path').join(p.root,'center-history'),{day:p.day,now:p.now});
      if(input.historySupply?.status==='invalid-history-store')return {ok:false,httpStatus:422,error:'中心历史证据链校验失败，拒绝提交反馈提案'};
      const saved=await shortlineJob({root:p.root,book:'main',replica:false,
        input:{revision:p.revision,action:'learn:center-feedback',payload:{}},
        centerFeedback:{day:p.day,now:p.now,proposalFingerprint:p.proposalFingerprint,...input.research},beforeCenterCommit:authorizedCheckpoint});
      return {ok:true,result:saved.result,revision:saved.state.revision};
    }catch(error){const systemError=nativeIoError(error);return {ok:false,httpStatus:systemError?422:error.httpStatus||422,
      error:systemError?'中心提案证据读取或保存失败，原档案保留':error.message||'中心提案证据未通过原验证'};}
  }
  if(p.action==='shortline-web-notices'){
    const {runBookNotices}=await import('../research/shortline/store.mjs');
    return {ok:true,result:await runBookNotices(p)};
  }
  if(p.action==='shortline-public-market'){
    try{
      const {saveRecoveredMarket}=await import('../research/shortline/store.mjs');
      return {ok:true,result:await saveRecoveredMarket(p.root,p.rows,p.day,{beforeCommit:authorizedCheckpoint})};
    }catch(error){
      const code=archiveWorkerIssue(error);
      return {ok:false,httpStatus:code==='MARKET_ARCHIVE_CAPACITY'?413:code==='MARKET_ARCHIVE_AUTHORITY'?403:
        ['MARKET_ARCHIVE_MEMORY_PRESSURE','MARKET_ARCHIVE_WORKER_OUT_OF_MEMORY'].includes(code)?503:422,
        code,...(code==='MARKET_ARCHIVE_MEMORY_PRESSURE'?{archiveMemoryPressure:require('../research/shortline-archive-capacity').safeMemoryPressure(error.archiveMemoryPressure)}:{}),...(code==='MARKET_ARCHIVE_CAPACITY'&&error?.archiveCapacityState==='over-limit'?{archiveCapacityState:'over-limit'}:{}),
        error:'公开市场研究归档未完成，原档案保留'};
    }
  }
  if(p.action==='shortline-manual-ledger'){
    const {syncManualLedger}=await import('../research/shortline/store.mjs');
    return {ok:true,result:await syncManualLedger(p.shortlineRoot,p.root,p.accountDir,{beforeCommit:authorizedCheckpoint})};
  }
  if(p.action==='manual-loop'){
    const M=require('../core/manual-decision-loop');
    try{
      const result=p.input?M.execute(p.root,p.input,{...p.options,beforeCommit:authorizedCheckpoint}):M.view(p.root,p.options);
      if(p.input&&p.shortlineRoot){
        // The source commit is durable even if the derived archive is busy.
        try{await (await import('../research/shortline/store.mjs')).syncManualLedger(p.shortlineRoot,p.root,undefined,{beforeCommit:authorizedCheckpoint});}
        catch{return {ok:true,result,shortlineSync:'待后台重试'};}
      }
      return {ok:true,result};
    }catch(e){return {ok:false,httpStatus:e.code==='WORKSPACE_AUTHORIZATION'?403:e.code==='LOOP_CONFLICT'?409:422,error:e.code==='WORKSPACE_AUTHORIZATION'?'编辑授权或主实例角色已变化，研究写入取消':/^LOOP_/.test(e.code||'')?e.message:'闭环输入或私有档案校验失败，原记录保留'};}
  }
  if(p.action==='evidence-workbench'){
    try{return {ok:true,result:await runWorkbenchRequest(p,authorizedCheckpoint)};}
    catch(e){return {ok:false,httpStatus:e.httpStatus||422,error:'研究证据请求未通过身份、时点、版本或档案校验；原记录保留'};}
  }
  if(p.action==='view'){
   const W=require('../core/research-workspace');
   try{
    // DTL detection projection producer: the original daily-pick review
    // entry (readPickReviewResearch, read-only, asOf-bounded) already
    // computes control cases, hypothesis drafts and multi-day diagnostics
    // history; hand them to workspaceView, which re-verifies eligibility
    // against registered problems. No thresholds or hypothesis text are
    // invented here: undeclared thresholds stay unknown/rejected in the
    // projection. A failed/absent review discloses sourceStatus instead
    // of suppressing the workspace view or fabricating signals.
    let detection=p.detection??null,detectionSourceStatus=null;
    // Lazy: workspaceView invokes this only after its storage snapshot
    // settles, so the review read below cannot consume the snapshot's
    // append-recovery accounting.
    if(detection===null&&p.detectionSource)detection=()=>{
     let produced=null,producedStatus=null;
     const at=p.query?.asOf??p.now;
     try{
      if(!Number.isSafeInteger(at)||at<=0||at>Date.now())
       throw Error('detection asOf invalid');
      const review=require('../core/daily-pick-review')
       .readPickReviewResearch({...p.detectionSource,now:at,save:false,
        includeAccountReview:false});
      if(review.controlCaseProjection||review.diagnosticsHistory||
         review.hypothesisDrafts){
       produced={cases:review.controlCaseProjection??[],
        hypothesisDrafts:review.hypothesisDrafts?.drafts??[],
        diagnosticsHistory:review.diagnosticsHistory??null,asOf:at};
       producedStatus='supplied';
      }else producedStatus=['no-freeze','calendar-unknown']
        .includes(review.status)?review.status:'source-unavailable';
     }catch{producedStatus='source-unavailable';}
     return {detection:produced,detectionSourceStatus:producedStatus};
    };
    const view=W.workspaceView(p.root,p.query,{accounts:p.accounts,quotes:new Map(p.quotes||[]),now:p.now,detection,detectionSourceStatus});return {ok:true,result:p.archive?W.archiveReceipt(view,p.query?.symbol):p.export?W.exportResearch(view):view};}
   catch(error){
    if(error?.code==='WORKSPACE_SNAPSHOT_CHANGED'&&error.retryable===true&&error.attempts===3)
     return {ok:false,httpStatus:409,error:'研究资料正在更新，请稍后重新读取',code:error.code,retryable:true,attempts:error.attempts};
    throw error;
   }
  }
  const commitOptions=p.guardWorkspaceWrite||['forecast','research-problem'].includes(p.action)?{beforeCommit:authorizedCheckpoint}:{};
  const W=require('../core/research-workspace');
  if(p.action==='review')return await W.reviewStored(p.input,p.options,commitOptions);
  if(p.action==='forecast')return W.saveModelForecast(p.root,p.input,commitOptions);
  if(p.action==='research-problem')return W.saveResearchProblem(p.root,p.input,commitOptions);
  if(p.action==='settings'){const e=await W.saveSettings(p.root,p.input,commitOptions);return {ok:true,revision:e.revision,recordId:e.hash,reused:e.reused,researchOnly:true};}
  throw Error('invalid job');
 }catch(e){return {ok:false,httpStatus:e?.code==='WORKSPACE_AUTHORIZATION'?403:p.action==='settings'||p.action==='research-problem'&&e?.code==='PROBLEM_CONFLICT'?409:422,
  error:e?.code==='WORKSPACE_AUTHORIZATION'?e.message:p.action==='forecast'&&/^FORECAST_/.test(e.code||'')?e.message:p.action==='research-problem'&&/^PROBLEM_/.test(e.code||'')?e.message:p.action==='settings'?'设置无效或版本冲突，请重新读取后再保存':'研究查询、输入或私有档案校验失败，原档案保留'};}
})).then(value=>parentPort.postMessage(value)).catch(()=>parentPort.postMessage({ok:false,httpStatus:503,error:'研究任务未完成，原档案保留'}));}
// Retry only the immutable input read, never the subsequent user action or a write.
async function readWorkspaceReceipt(payload,{active,read=runWorkspaceJob}){
 const templates=payload.action==='evidence-workbench'&&payload.query?.mode==='templates'&&
   Object.keys(payload.query).length===1&&Object.keys(payload).every(key=>['action','roots','query'].includes(key));
 const view=payload.action==='view'&&payload.export===false&&!requiresCommitPermit(payload)&&
   !payload.decisionPlan&&!payload.workspaceWrite&&payload.query&&typeof payload.query==='object'&&
   Object.keys(payload).every(key=>['action','root','query','archive','accounts','quotes','now','detectionSource','export'].includes(key));
 if(Object.hasOwn(payload,'input')||(!templates&&!view&&!['shortline','home-account-read','evolution','radar-next-session-read','radar-strategy-cohort-read'].includes(payload.action)))throw Error('只支持读取原档案');
 // A homepage projection can abandon its place in the queue, never a
 // running worker shared by another tab. Leave 1s for transport and rendering.
 const home=payload.action==='home-account-read'||payload.action==='evolution';
 const authority=noticeAuthorityVersion(),current=()=>noticeAuthorityVersion()===authority&&active();
 const revoked={ok:false,httpStatus:403,error:'读取期间身份已变化'};
 const timeout={ok:false,httpStatus:503,code:'WORKSPACE_HOME_TIMEOUT',error:'首页等待研究档案超时，请稍后重试'};
 const until=home?performance.now()+4000:Infinity;
 let expired=false;
 const connected=()=>!expired&&performance.now()<until&&current();
 const run=async()=>{
  const viewDeadline=view?performance.now()+6000:0;
  let reply;
  for(const delay of [0,150,350,700,1200]){
   if(delay&&view&&tail&&(reads.size>=2||waitingEdit)){
    if(!await waitForView(current,viewDeadline))return current()?reply:revoked;
   }else if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
   if(!current())return revoked;
   if(expired||performance.now()>=until)return timeout;
   reply=home?await read(payload,{connected}):await read(payload);
   if(!current())return revoked;
   if(expired||performance.now()>=until)return timeout;
   if(reply.code!=='WORKSPACE_BUSY')break;
  }
  return reply;
 };
 if(!home)return run();
 let timer;
 try{
  return await Promise.race([run(),new Promise(resolve=>{
   timer=setTimeout(()=>{
    expired=true;
    resolve(timeout);
   },4000);
  })]);
 }finally{clearTimeout(timer);}
}
async function runWorkbenchRequest({roots,query,input},authorize){
 const workbench=require('../core/research-interaction-workbench');
 const receipt=await workbench.run(roots,query,input,{authorize});
 if(!['save-template','delete-template'].includes(input?.action))return receipt;
 // A replayed receipt can precede a later deletion. Never overwrite its tombstone.
 if(!authorize())throw Object.assign(Error('设备授权已变化'),{httpStatus:403});
 let projection;
 try{projection={templates:workbench.readTemplates(roots.root).templates};}
 catch{projection={templates:null,readbackUnavailable:true};}
 // The journal may have changed or taken time to recover. A permit issued
 // before reading private settings is not authority to publish the result.
 if(!authorize())throw Object.assign(Error('读取模板期间授权已变化'),{httpStatus:403});
 return {...receipt,...projection};
}
module.exports={waitingReads:()=>queuedReads,runWorkspaceJob,readWorkspaceReceipt,runWorkbenchRequest};
