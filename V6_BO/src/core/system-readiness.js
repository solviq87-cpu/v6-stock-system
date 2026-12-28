'use strict';
// Only project already-observed runtime receipts. Never authorize an order,
// start a supplier request, persist a journal, or expose private error strings.
const {quoteObservationView,quoteSourceAllowsUse}=require('./quote-observation-view');
const {projectRuntimeIssues,projectScheduledTrace}=require('./runtime-trace');
const {buildEvidenceGapLedger}=require('./evidence-gap-ledger');
const {assessDtlDataReceiptReadiness}=require('./dtl-data-receipt-readiness');
function publicDtlReadiness(asOf,evidence){
 const {unknownEvidenceKeys,...view}=assessDtlDataReceiptReadiness({asOf,evidence});
 return {...view,unknownEvidenceKeyCount:unknownEvidenceKeys.length};
}
// WB-99: the registry's per-key gaps are the original catalogue rows already
// reported to the scheduled rerun. Only an exact seven-field allowlist is
// projected; any forged key, enum, duplicate or fixed string fails the whole
// registry closed instead of inventing a consumer, a row or a zero.
const DTL_RERUN_GAP_KEYS=['key','conditionIds','owner','kind','missingActions','gap','resolution'];
const DTL_RERUN_GAP='no-original-consumer-in-repo';
const DTL_RERUN_GAP_RESOLUTION='catalog owner registers consume/withdraw in code review';
const dtlRerunGapText=v=>typeof v==='string'&&v.length>0&&v.length<=200&&
 !/[\x00-\x1f\x7f]/.test(v)&&!/^[a-f0-9]{64}$/.test(v);
function projectDtlRerunGapRows(gaps){
 if(!Array.isArray(gaps)||gaps.length>128)return null;
 const seen=new Set(),rows=[];
 for(const g of gaps){
  if(!g||typeof g!=='object'||Array.isArray(g)||
   Object.keys(g).length!==DTL_RERUN_GAP_KEYS.length||
   !DTL_RERUN_GAP_KEYS.every(k=>Object.hasOwn(g,k))||
   !dtlRerunGapText(g.key)||seen.has(g.key)||
   !Array.isArray(g.conditionIds)||g.conditionIds.length<1||g.conditionIds.length>32||
   !g.conditionIds.every(dtlRerunGapText)||
   new Set(g.conditionIds).size!==g.conditionIds.length||
   !dtlRerunGapText(g.owner)||!dtlRerunGapText(g.kind)||
   !Array.isArray(g.missingActions)||g.missingActions.length<1||g.missingActions.length>2||
   !g.missingActions.every(a=>a==='consume'||a==='withdraw')||
   new Set(g.missingActions).size!==g.missingActions.length||
   g.gap!==DTL_RERUN_GAP||g.resolution!==DTL_RERUN_GAP_RESOLUTION)return null;
  seen.add(g.key);
  rows.push({key:g.key,conditionIds:[...g.conditionIds],owner:g.owner,kind:g.kind,
   missingActions:[...g.missingActions],gap:g.gap,resolution:g.resolution});
 }
 return rows;
}
// DTL rerun consumer-registration completeness rides on the same in-repo
// registry the scheduled rerun already uses; this read boundary only projects
// an allowlisted, fail-closed summary of that original report. A require that
// throws, an invalid registry, or any field that is not the exact original
// shape/enum projects null instead of a zero-filled or accepted-looking row.
// The lazy require keeps the registry engine single and avoids a load cycle.
function projectDtlRerunConsumerRegistry(){
 let report;
 try{report=require('./dtl-rerun-schedule').dtlRerunRegistryReport();}
 catch{return null;}
 if(!report||typeof report!=='object'||Array.isArray(report))return null;
 const{schemaVersion,scope,registryValid,totalKeys,registeredConsume,
  registeredWithdraw,fullyRegistered,gaps,acceptanceClaimed,canTrade,
  researchOnly}=report;
 const gapRows=Array.isArray(gaps)?projectDtlRerunGapRows(gaps):null;
 const nat=value=>Number.isSafeInteger(value)&&value>=0;
 if(schemaVersion!==1||scope!=='dtl-rerun-consumer-registry-report'||
   registryValid!==true||![totalKeys,registeredConsume,registeredWithdraw,
   fullyRegistered].every(nat)||!Array.isArray(gaps)||!nat(gaps.length)||
   acceptanceClaimed!==false||canTrade!==false||researchOnly!==true||
   fullyRegistered+gaps.length!==totalKeys||
   registeredConsume>totalKeys||registeredWithdraw>totalKeys||
   fullyRegistered>registeredConsume||fullyRegistered>registeredWithdraw||!gapRows)
  return null;
 return{schemaVersion:1,scope:'dtl-rerun-consumer-registry-report',
  registryValid:true,totalKeys,registeredConsume,registeredWithdraw,
  fullyRegistered,gapCount:gaps.length,acceptanceClaimed:false,canTrade:false,
  researchOnly:true,gaps:gapRows};
}
const PROTOCOL='fayo-system-readiness-v1';
// Static requirements are separate from live component receipts. Build once from
// the existing read-only registry; a missing deployment file remains unknown.
function projectLocalWorkflowReceipts(report,{observedAt=Date.now()}={}){
 const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=51;
 if(!Number.isSafeInteger(observedAt)||observedAt<=0||observedAt>8e15||report?.scope!=='offline-inventory-not-runtime-or-license-verification'||
  report.profile!=='zero-cost'||report.maxNewExternalFeeCny!==0||!Array.isArray(report.candidates)||report.candidates.length!==51||
  !count(report.localWorkflowReviewRecordedCount)||!count(report.localWorkflowReviewFileMatchCount))return null;
 const numbers=new Set(),pending=[];let recorded=0,matching=0;
 for(const c of report.candidates){
  if(!Number.isInteger(c?.number)||c.number<1||c.number>51||numbers.has(c.number))return null;
  numbers.add(c.number);
  if(c.localWorkflowReview===undefined)continue;
  const e=c.localWorkflowEvidence,r=c.localWorkflowReview;
  if(!Array.isArray(r?.files)||!Number.isInteger(e?.fileCount)||e.fileCount<1||e.fileCount>32||e.fileCount!==r.files.length||
   !Number.isInteger(e.matchingFiles)||e.matchingFiles<0||e.matchingFiles>e.fileCount||
   !['workflow-files-match','workflow-files-changed-or-unavailable','recorded-not-checked'].includes(e.status)||
   (e.status==='workflow-files-match')!==(e.matchingFiles===e.fileCount)||
   ['complete','productionVerified','currentTreeTested','externalApproved'].some(k=>e[k]!==false))return null;
  recorded++;if(e.status==='workflow-files-match')matching++;else pending.push(c.number);
 }
 if(recorded!==report.localWorkflowReviewRecordedCount||matching!==report.localWorkflowReviewFileMatchCount)return null;
 return {schemaVersion:1,scope:'local-workflow-file-receipts-not-acceptance',observedAt,
  recordedGroups:recorded,matchingGroups:matching,pendingGroups:recorded-matching,pendingCandidateNumbers:pending.sort((a,b)=>a-b),
  complete:false,currentTreeTested:false,productionCertified:false};
}
const {requirementMapping,localWorkflowReceipts}=(()=>{
 try{
  const report=require('../../scripts/system-governance').run(['status']),m=report.v3ScopeMapping;
  return {localWorkflowReceipts:projectLocalWorkflowReceipts(report.skills),requirementMapping:m?{schemaVersion:1,scope:'static-v3-requirements-not-acceptance',source:m.source,
   moduleCount:m.moduleCount,effectiveTaskDenominator:null,completionRate:null,
   originalManagementDenominatorChanged:false,productionCertified:false,
   rows:m.modules.map(({id,title,chapter,governanceIds,linkageIds,requiredEvidence})=>
    ({id,title,chapter,governanceIds,linkageIds,requiredEvidence,status:'ACCEPTANCE_NOT_ESTABLISHED'}))}:null};
 }catch{return {requirementMapping:null,localWorkflowReceipts:null};}
})();

const TASKS={ztpre:'涨停前形态扫描',trendScan:'全市场趋势扫描',steadyUp:'连续收涨',bigmoney:'大单流入',similar:'相似走势跟随',pre:'启动前埋伏',learnall:'学习库入库',ztpreIngest:'涨停前入库',kbf:'K线回填'};
const cap=10000;
const ts=(value,now)=>Number.isSafeInteger(value)&&value>0&&value<=now?value:null;
const maxTime=(values,now)=>{const times=values.map(v=>ts(v,now)).filter(v=>v!==null);return times.length?Math.max(...times):null;};
const day=at=>new Date(at+28800000).toISOString().slice(0,10);
const STATUS={
 normal:['OBSERVED','已取得本项原回执；仍须按原门禁核对交易与完整覆盖','继续沿原流程观察'],
 'missing-data':['DATA_GAP','原始证据或覆盖仍有缺项','查看原来源与缺失原因'],
 unconfigured:['NOT_CONFIGURED','当前能力未配置或此实例不负责写入','核对原配置和实例角色'],
 failed:['RUN_FAILED','最近原任务报告失败；不复制内部错误或私有路径','查看原授权诊断和重试状态'],
 'historical-snapshot':['HISTORICAL_ONLY','仅有带原日期的历史观察，不作为实时信号','开市后等待原行情链更新'],
 unverified:['NO_VERIFIED_RECEIPT','尚无本项真实运行回执','等待原任务实际执行并核对证据']
};
const backgroundReasons={
 FINANCIAL_ARCHIVE_VALIDATION_UNAVAILABLE:['failed','原档案校验器未完成有效读回','核对本机校验工作器状态'],
 FINANCIAL_ARCHIVE_QUEUE_FULL:['unverified','校验工作器的本地队列已满','等待原校验名额释放'],
 FINANCIAL_ARCHIVE_VALIDATION_PENDING:['unverified','原档案仍在校验','等待原工作器完成'],
 FINANCIAL_ARCHIVE_NOT_FOUND:['missing-data','采集回调结束后，决策读取器仍未找到封存回执','核对工作区写入与读取的私有档案'],
 FINANCIAL_ARCHIVE_CONFLICT:['missing-data','同一时点有不同财报版本','核对两份已归档来源及版本'],
 FINANCIAL_ARCHIVE_REJECTED:['failed','原档案或来源回执未通过校验','核对封存链及原始响应'],
 FINANCIAL_ARCHIVE_RECEIPT_MISMATCH:['missing-data','读回的证据与采集回执版本不一致','核对来源哈希及原始接收时间'],
 COLLECTION_CONTEXT_CHANGED:['unverified','原采集时段、时钟或授权已变化','等待当前时段与权限下的新任务'],
 COLLECTION_QUEUE_BUSY:['unverified','研究工作器未取得队列名额','等待原任务退避结束'],
 HISTORY_RETRY_BUDGET:['unverified','原历史归档限制当前重试','按已登记的时点或下一交易日复核'],
 COLLECTION_PERMISSION_DENIED:['unverified','原工作器返回授权拒绝','核对当前实例与原始编辑授权'],
 COLLECTOR_RECEIPT_INCOMPLETE:['missing-data','原采集结果未达到证据准入条件','核对原供应商回执或任务诊断'],
};
function component(id,label,status,affects,now,{attempt=null,success=null,reason,missing,nextAction,extra={}}={}){
 const def=STATUS[status]||STATUS.unverified;
 return {id,label,status,reasonCodes:[reason||def[0]],missing:missing??(status==='normal'?[]:[def[1]]),
  affects,lastAttemptAt:ts(attempt,now),lastSuccessAt:ts(success,now),nextAction:nextAction||def[2],...extra};
}
function quotes(rows,session,now){
 const list=Array.isArray(rows)?rows:[],observed=Math.min(cap,list.length);
 const stats={receivedRows:list.length,inspectedRows:observed,recentOriginal:0,observationOnly:0,datedHistorical:0,invalidOrUnknown:0,conflictingRows:0,duplicateRows:0,scope:'original-in-memory-stock-rows',universeCoverage:null};
 const reasonCounts=Object.fromEntries(['conflicting-quote-evidence','duplicate-security','invalid-price','missing-source','missing-original-time','future-original-time','invalid-reception-time','stale-original-time','missing-received-time','different-trade-date','observation-only-source','unknown'].map(key=>[key,0]));
 let latestQuoteAt=null,latestReceiptAt=null;
 // Explicit security identities must be unique even when a duplicate has
 // an invalid price or a different provider. Legacy identity-free receipts
 // remain observations; the full universe denominator is still unknown.
 const idsOf=row=>[...new Set([row?.code,row?.symbol].filter(x=>typeof x==='string'&&/^\d{6}$/.test(x)))];
 const counts=new Map();
 for(let i=0;i<observed;i++)for(const code of idsOf(list[i]))counts.set(code,(counts.get(code)||0)+1);
 for(let i=0;i<observed;i++){
  const row=list[i];let view;
  if(idsOf(row).some(code=>counts.get(code)>1)){stats.duplicateRows++;stats.conflictingRows++;stats.invalidOrUnknown++;reasonCounts['duplicate-security']++;continue;}
  if(row?.code!=null&&row?.symbol!=null&&row.code!==row.symbol){
   stats.conflictingRows++;stats.invalidOrUnknown++;reasonCounts['conflicting-quote-evidence']++;continue;
  }
  try{view=quoteObservationView(row,now);}catch{stats.invalidOrUnknown++;reasonCounts.unknown++;continue;}
  // Classify the shared conflict reason before generic invalid/unknown coverage.
  if(view.missingReason==='conflicting-quote-evidence'){
   stats.conflictingRows++;stats.invalidOrUnknown++;reasonCounts['conflicting-quote-evidence']++;continue;
  }
  const valid=view.quoteAt!==null&&view.receivedAt!==null&&view.quoteSource&&view.quoteAt<=view.receivedAt&&view.receivedAt<=now&&
   ['recent-unverified','stale'].includes(view.quoteStatus);
  if(!valid){stats.invalidOrUnknown++;const reason=view.receivedAt===null&&view.missingReason==='stale-original-time'?'missing-received-time':view.missingReason;
   reasonCounts[Object.hasOwn(reasonCounts,reason)?reason:'unknown']++;continue;}
  // Read-only observations can be dated evidence but must never count as a fresh
  // execution-ready source. Source permissions and cross-feed independence are separate.
  if(!quoteSourceAllowsUse(row)){stats.observationOnly++;reasonCounts['observation-only-source']++;continue;}
  latestQuoteAt=maxTime([latestQuoteAt,view.quoteAt],now);latestReceiptAt=maxTime([latestReceiptAt,view.receivedAt],now);
  if(view.quoteStatus==='recent-unverified'&&view.tradeDate===day(now))stats.recentOriginal++;
  else {stats.datedHistorical++;reasonCounts[view.missingReason==='different-trade-date'||view.quoteStatus!=='stale'?'different-trade-date':'stale-original-time']++;}
 }
 const all=observed>0&&observed===list.length&&stats.recentOriginal===observed;
 const status=session?.trading===true?(all?'normal':observed?'missing-data':'unverified'):
  session?.trading===false&&(stats.recentOriginal+stats.datedHistorical)>0?'historical-snapshot':observed?'missing-data':'unverified';
 return component('quotes','原始行情时点',status,['盘面','策略输入','风控报价'],now,{success:latestReceiptAt,
  reason:stats.conflictingRows?'QUOTE_SOURCE_CONFLICT':status==='normal'?'ORIGINAL_TIME_OBSERVED':status==='historical-snapshot'?'ORIGINAL_DATED_SNAPSHOT':'QUOTE_COVERAGE_OR_TIME_GAP',
  ...(stats.conflictingRows?{missing:['原报价证据存在明确来源冲突；冲突行不计入当前或历史有效观察'],nextAction:'核对原来源与原始时间，等待无冲突的新证据'}:{}),
  extra:{coverage:stats,diagnosticReasonCounts:reasonCounts,diagnosticScope:'inspected-original-rows-only',latestOriginalQuoteAt:latestQuoteAt,lastSuccessAtKind:'observed-receipt',tradePermissionCertified:false}});
}
function marketPersistenceComponent(receipt,now){
 const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)?value:null;
 const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
 const persistedVersion=hash(receipt.persistedVersion),consumerVersion=hash(receipt.consumerVersion);
 const saved=ts(receipt.lastSaveSuccessAt,now),saveAttempt=ts(receipt.lastSaveAttemptAt,now);
 const matched=persistedVersion!==null&&persistedVersion===consumerVersion;
 const validReceipt=receipt.scope==='original-universe-acquisition-save-publication';
 const collected=ts(receipt.lastCollectionSuccessAt,now),original=ts(receipt.latestOriginalQuoteAt,now);
 const contradictsLive=receipt.consumerKind==='historical-recovery'||receipt.lastCollectionSuccessAt!=null&&(!collected||saved&&collected>saved)||receipt.latestOriginalQuoteAt!=null&&(!original||collected&&original>collected);
 const status=!validReceipt?'unverified':receipt.status==='failed'?'failed':receipt.inFlight===true?'unverified':
  receipt.status==='normal'&&matched&&saved&&saveAttempt&&saved>=saveAttempt&&!contradictsLive?'normal':
  receipt.status==='historical-snapshot'&&matched?'historical-snapshot':receipt.status==='missing-data'?'missing-data':'unverified';
 const reasons=['MARKET_UNIVERSE_INCOMPLETE','MARKET_SNAPSHOT_SAVE_FAILED','MARKET_CONSUMER_PUBLICATION_FAILED',
  'MARKET_SOURCE_UNAVAILABLE','RECOVERED_SNAPSHOT_REQUIRES_CURRENT_SOURCE'];
 return component('market-storage','全A采集、保存与消费版本',status,['行情快照','策略输入','价格缓存'],now,{
  attempt:receipt.lastAttemptAt,success:saved,reason:reasons.includes(receipt.reasonCode)?receipt.reasonCode:undefined,
  extra:{lastCollectionSuccessAt:ts(receipt.lastCollectionSuccessAt,now),lastSaveAttemptAt:saveAttempt,lastSaveSuccessAt:saved,
   lastFailureAt:ts(receipt.lastFailureAt,now),recoveredAt:ts(receipt.recoveredAt,now),
   latestOriginalQuoteAt:ts(receipt.latestOriginalQuoteAt,now),unknownOriginalRows:count(receipt.unknownOriginalRows),
   persistedVersion,consumerVersion,consumerKind:['live-collection','historical-recovery'].includes(receipt.consumerKind)?receipt.consumerKind:null,
   consumerScope:'stocks-and-price-ingest-publication',consecutiveFailures:count(receipt.consecutiveFailures),
   pendingFetches:count(receipt.pendingFetches),queuedFetches:count(receipt.queuedFetches),
   coalescedRequests:count(receipt.coalescedRequests),acceptedRows:count(receipt.acceptedRows),
   tradePermissionCertified:false,productionDurabilityCertified:false}});
}
// A bounded, read-only overview of the original component receipts. These
// groups are not a second health collector or a certificate of production.
const SELF_CHECK_GROUPS=[
 ['market','行情数据',['quotes']],
 ['strategy','策略与扫描',Object.keys(TASKS).map(id=>'task/'+id)],
 ['risk','账户风险观察',['risk-observation']],
 ['plans','冻结计划与执行观察',['plan-observer']],
 ['history','历史与财报',['history-financial']],
 ['research','研究反馈与模型',['feedback','model-evidence']],
 ['notifications','通知通道',['notification']],
 ['resources','计算资源',['worker-budget']]
];
const SELF_CHECK_STATES=['normal','degraded','fault','unconfigured','unchecked'];
function selfCheckState(states){
 if(states.includes('fault'))return 'fault';
 if(states.includes('degraded'))return 'degraded';
 if(states.includes('unchecked'))return 'unchecked';
 if(states.every(s=>s==='unconfigured'))return 'unconfigured';
 if(states.includes('unconfigured'))return 'degraded';
 return states.length&&states.every(s=>s==='normal')?'normal':'unchecked';
}
function buildSelfCheck(components){
 const modules=SELF_CHECK_GROUPS.map(([id,label,originalIds])=>{
  const componentIds=id==='market'&&components.some(row=>row.id==='market-storage')?[...originalIds,'market-storage']:
   id==='resources'&&components.some(row=>row.id==='scheduler')?[...originalIds,'scheduler']:originalIds;
  const states=componentIds.map(key=>{
   const matches=components.filter(row=>row.id===key);
   if(matches.length!==1)return 'unchecked';
   const row=matches[0];
   if(row.status==='failed'||(key==='quotes'&&row.reasonCodes.includes('QUOTE_SOURCE_CONFLICT')))return 'fault';
   if(['missing-data','historical-snapshot'].includes(row.status))return 'degraded';
   if(['normal','unconfigured'].includes(row.status))return row.status;
   return 'unchecked';
  });
  return {id,label,status:selfCheckState(states),componentIds:[...componentIds],expected:componentIds.length,
   observedNormal:states.filter(s=>s==='normal').length};
 });
 const counts=Object.fromEntries(SELF_CHECK_STATES.map(s=>[s,modules.filter(m=>m.status===s).length]));
 return {scope:'original-runtime-receipts-only',status:selfCheckState(modules.map(m=>m.status)),
  modules,counts,productionCertified:false,tradePermissionCertified:false};
}
// Nominal callback deadlines only. A callback can skip collection outside trading
// hours or on a busy producer. Never derive publication success from its return.
function callbackDeadlines(trace,now){
 if(!['warming','callbacks-observed','fault'].includes(trace.status))return [];
 const {countdownState,REFRESH_LAYERS}=require('./refresh-cadence');
 const rows=[];
 for(const layer of ['focus','sectorFlow','allMarket']){
  const spec=REFRESH_LAYERS[layer];
  const task=trace.tasks.find(t=>t.id===spec.producer.toLowerCase());
  if(!task||task.intervalMs!==spec.producerMs||task.dropped||
     !['callback-returned','callback-running','callback-rejected'].includes(task.status))continue;
  const {lastStartedAt,nextDueAt}=countdownState(layer,{lastStartedAt:task.lastCallbackAt,now});
  if(!Number.isSafeInteger(nextDueAt))continue;
  rows.push({layer,lastStartedAt,nextDueAt,status:task.status,businessSuccessCertified:false});
 }
 return rows;
}
// Exact pre-existing cadence keys, never arbitrary caller-supplied metadata.
const cadenceKeys=['limit-up-clock','cls-review-pool','industry-flow','concept-flow','limit-down-count'];
function projectSourceCadenceHealth(input,now){
 if(input===null)return null;
 const states=['queued','collecting','callback-fulfilled','callback-rejected','clock-unverified'];
 const rows=cadenceKeys.map(key=>{
  const raw=input?.[key];
  const at=v=>Number.isSafeInteger(v)&&v>=0&&v<=now?v:null;
  const dispatchedAt=at(raw?.dispatchedAt),finishedAt=at(raw?.finishedAt);
  const status=states.includes(raw?.status)?raw.status:null;
  const valid=status&&typeof raw?.session==='string'&&/^\d{8}:(?:close|session)$/.test(raw.session)&&
   Number.isSafeInteger(raw.minIntervalMs)&&raw.minIntervalMs>=0&&
   (status==='queued'?dispatchedAt===null&&finishedAt===null:status==='collecting'?dispatchedAt!==null&&finishedAt===null:
    status==='clock-unverified'?finishedAt===null:dispatchedAt!==null&&finishedAt!==null&&finishedAt>=dispatchedAt);
  const nextRetryAt=valid&&dispatchedAt!==null&&Number.isSafeInteger(dispatchedAt+raw.minIntervalMs)?dispatchedAt+raw.minIntervalMs:null;
  return {key,status:valid?status:'unverified',session:valid?raw.session:null,dispatchedAt:valid?dispatchedAt:null,
   finishedAt:valid?finishedAt:null,nextRetryAt,evidenceVerified:false,canTrade:false};
 });
 return {scope:'existing-process-cadence-only',rows,sourceHealthCertified:false,completeSourceCoverage:false,canTrade:false};
}

function buildSystemReadiness({now=Date.now(),version=null,replica=false,session=null,quoteRows,taskRows,marketPersistence=null,
 risk=null,plans=null,background=null,feedback=null,model=null,worker=null,notificationConfigured=null,trace=null,schedules=null,sourceHealth=null,dtlEvidence=null,dtlEvidenceStatus=null}={}){
 if(!Number.isSafeInteger(now)||now<=0||now>8e15)throw Error('运行就绪度查询时钟无效');
 const components=[quotes(quoteRows,session,now)];
 const sourceCadenceHealth=projectSourceCadenceHealth(sourceHealth,now);
 if(marketPersistence)components.push(marketPersistenceComponent(marketPersistence,now));
 for(const [id,label] of Object.entries(TASKS)){
  const row=taskRows?.[id],attempt=ts(row?.lastAttemptAt,now);
  // taskSet records attempt and successful yield at the same writer time.
  // A retained earlier success is useful history but cannot certify a newer
  // attempt; a future or later-than-attempt success is inconsistent evidence.
  const rawSuccess=row?.lastSuccessAt,validSuccess=ts(rawSuccess,now);
  const timeConflict=rawSuccess!=null&&(!attempt||!validSuccess||validSuccess>attempt);
  const success=timeConflict?null:validSuccess;
  const yielded=row?.ok===true&&row.done==='yield';
  const status=!attempt?'unverified':row.ok===false?'failed':yielded&&success===attempt?'normal':row.ok===true&&row.done==='empty'?'missing-data':'unverified';
  components.push(component('task/'+id,label,status,['原周期任务','相关策略或研究'],now,{attempt,success,
   reason:status==='failed'?undefined:timeConflict?'TASK_RECEIPT_TIME_CONFLICT':yielded&&status==='unverified'?'TASK_CURRENT_SUCCESS_UNVERIFIED':status==='missing-data'?'NO_OUTPUT_OR_COVERAGE_UNKNOWN':undefined,
   ...(timeConflict?{missing:['原任务尝试与成功回执时点不一致，不能认证当前成功'],nextAction:'核对原任务的实际完成回执和运行时钟'}:{})}));
 }
 const riskError=Boolean(risk?.lastError||risk?.status==='unavailable'||Object.values(risk?.accountErrors||{}).some(Boolean));
 // The runtime seals lastObservedAt only after both original accounts were
 // checked without error. During a subsequent partial pass or after a clock
 // inconsistency, retain history without claiming the current pass is healthy.
 const currentSequence=value=>value?.running===false&&Number.isSafeInteger(value.attemptSequence)&&
  value.attemptSequence>0&&value.completedSequence===value.attemptSequence;
 const riskSuccess=ts(risk?.lastObservedAt,now),riskAttempt=ts(risk?.lastAttemptAt,now);
 const completeRiskChecks=currentSequence(risk)&&riskAttempt!==null&&riskSuccess!==null&&['pool','pre'].every(id=>{
  const at=ts(risk?.accountChecks?.[id],now);return at!==null&&at>=riskAttempt&&at<=riskSuccess;
 });
 const riskStatus=replica?'unconfigured':riskError?'failed':completeRiskChecks?'normal':'unverified';
 components.push(component('risk-observation','原风险观察流程',riskStatus,['账户风险显示','风险提醒'],now,{
  attempt:riskAttempt??maxTime(Object.values(risk?.accountChecks||{}),now),success:riskSuccess,
  ...(riskStatus==='unverified'&&riskSuccess?{reason:'RISK_ACCOUNT_RECEIPTS_UNVERIFIED',missing:['两类原账户检查未与本轮完成回执共同核验'],nextAction:'等待原风险观察完成，并核对两类账户回执'}:{}),
  extra:{riskSafetyCertified:false}}));
 const planAttempt=ts(plans?.lastAttemptAt,now),planDone=ts(plans?.lastCompletedAt,now),planSuccess=ts(plans?.lastSuccessAt,now);
 const planCurrent=currentSequence(plans)&&planAttempt!==null&&planDone!==null&&planSuccess!==null&&planDone>=planAttempt&&planDone>=planSuccess;
 const pstatus=replica?'unconfigured':plans?.status==='evidence-unavailable'||plans?.lastError?'failed':
  plans?.status==='observing'&&planCurrent?'normal':plans?.status==='missing-current-evidence'?'missing-data':'unverified';
 components.push(component('plan-observer','冻结计划原观察',pstatus,['计划','风险动作','观察通知'],now,{
  attempt:plans?.lastAttemptAt,success:plans?.lastSuccessAt}));
 const last=background?.lastResult,backgroundAttempt=background?.lastAttempt;
 const backgroundAt=ts(backgroundAttempt?.at,now),backgroundDone=ts(last?.completedAt,now);
 const matchingBackground=background?.running===false&&backgroundAt!==null&&backgroundDone!==null&&backgroundDone>=backgroundAt&&
  ['kind','code','day','at'].every(key=>backgroundAttempt[key]!=null&&backgroundAttempt[key]===last?.[key]);
 const diagnostic=matchingBackground&&!replica&&['deferred','incomplete','superseded'].includes(last.status)&&
  typeof last.reasonCode==='string'&&Object.hasOwn(backgroundReasons,last.reasonCode)?backgroundReasons[last.reasonCode]:null;
 const backgroundCurrent=matchingBackground&&backgroundDone===ts(background?.lastSuccessAt,now);
 const bstatus=replica?'unconfigured':diagnostic?.[0]||(
  matchingBackground&&last?.status==='unavailable'||background?.status==='unavailable'?'failed':
  matchingBackground&&last?.status==='incomplete'?'missing-data':last?.status==='collected'&&backgroundCurrent?'normal':'unverified');
 components.push(component('history-financial','原历史与财报后台采集',bstatus,['研究证据','历史回验'],now,{
  attempt:background?.lastAttempt?.at,success:background?.lastSuccessAt,extra:{lastResultAt:ts(last?.completedAt,now)},
  ...(diagnostic?{reason:last.reasonCode,missing:[diagnostic[1]],nextAction:diagnostic[2]}:{})}));
 const feedbackAttempt=feedback?.lastAttempt,feedbackResult=feedback?.lastResult;
 const feedbackAt=ts(feedbackAttempt?.recordedAt,now),feedbackDone=ts(feedbackResult?.recordedAt,now);
 const feedbackCurrent=feedback?.running===false&&feedbackAt!==null&&feedbackDone!==null&&feedbackDone>=feedbackAt&&
  feedbackDone===ts(feedback.lastSuccessAt,now)&&feedbackResult?.status==='submitted'&&
  /^[a-f0-9]{64}$/.test(feedbackAttempt?.attemptHash||'')&&feedbackAttempt.attemptHash===feedbackResult.attemptHash&&feedbackAttempt.day===feedbackResult.day;
 const fstatus=replica||feedback?.status==='disabled-or-replica'?'unconfigured':feedback?.status==='unavailable'?'failed':
  feedback?.status==='submitted'&&feedbackCurrent?'normal':
  ['insufficient-evidence','missing-calendar','missing-session','validation-rejected'].includes(feedback?.status)?'missing-data':'unverified';
 components.push(component('feedback','原反馈送验',fstatus,['模型研究','人工审批'],now,{
  attempt:feedback?.lastAttempt?.recordedAt,success:feedback?.lastSuccessAt,extra:{approvalCertified:false,lastResultAt:ts(feedbackResult?.recordedAt,now)}}));
 components.push(component('model-evidence','获批模型证据',model?.lastError?'failed':model?.loadedAt?'missing-data':'unverified',['策略研究'],now,{
  reason:'MODEL_APPROVAL_AND_COVERAGE_SEPARATE',missing:['缓存读取不证明独立成熟样本、效果或实际审批'],extra:{lastProjectionAt:ts(model?.loadedAt,now)}}));
 components.push(component('notification','原私密通知',notificationConfigured===false?'unconfigured':'unverified',['风险提醒','用户实际接收'],now,{
  reason:notificationConfigured===true?'CHANNEL_CONFIGURED_DELIVERY_UNVERIFIED':'DELIVERY_NOT_VERIFIED',
  missing:[notificationConfigured===true?'原私密通道已配置，尚无本摘要可认证的真实接收回执':'配置或真实接收回执未核验'],extra:{configured:typeof notificationConfigured==='boolean'?notificationConfigured:null,deliveryCertified:false}}));
 const lanes={};
 for(const [name,maxWorkers,maxOldGenerationSizeMb] of [['background',2,768],['risk',1,128]]){
  const v=worker?.[name],ok=v?.maxWorkers===maxWorkers&&v?.maxOldGenerationSizeMb===maxOldGenerationSizeMb&&
   Number.isSafeInteger(v.active)&&v.active>=0&&v.active<=maxWorkers&&Number.isSafeInteger(v.declaredOldGenerationSizeMb)&&v.declaredOldGenerationSizeMb>=0&&v.declaredOldGenerationSizeMb<=maxOldGenerationSizeMb;
  // Occupancy and declared memory must be jointly possible under the original
  // admission limits. Unknown measurements are not resource exhaustion.
  const possible=ok&&(name==='risk'?v.declaredOldGenerationSizeMb===128*v.active:
   (v.active===0?v.declaredOldGenerationSizeMb===0:v.declaredOldGenerationSizeMb>=96*v.active&&v.declaredOldGenerationSizeMb<=384*v.active));
  lanes[name]={maxWorkers,maxOldGenerationSizeMb,active:possible?v.active:null,declaredOldGenerationSizeMb:possible?v.declaredOldGenerationSizeMb:null};
 }
 const workerOk=worker?.available===true&&Object.values(lanes).every(x=>x.active!==null);
 const declaredAdmissionPressure=workerOk?Object.fromEntries(Object.entries(lanes).map(([name,lane])=>[name,lane.active===lane.maxWorkers?'full':'slots-available'])):null;
 const adaptiveAdmission=projectAdaptiveAdmission(worker,lanes,workerOk);
 const optionalKinds=['research','adaptive-research','research-workspace','public-factor','linked-intelligence','learning-runtime'];
 const pause=worker?.optionalAdmission;
 const pauseValid=workerOk&&pause&&pause.scope==='process-start-optional-research-admission-only'&&['default','paused','invalid-configuration'].includes(pause.status)&&Array.isArray(pause.pausedKinds)&&Array.from(pause.pausedKinds).every(k=>optionalKinds.includes(k))&&new Set(pause.pausedKinds).size===pause.pausedKinds.length&&pause.riskReservationChanged===false&&pause.existingLeasesCancelled===false&&pause.restartRequiredToChange===true&&(pause.status==='default'?pause.pausedKinds.length===0:pause.status==='invalid-configuration'?pause.pausedKinds.length===optionalKinds.length:pause.pausedKinds.length>0);
 const optionalAdmission={status:pauseValid?pause.status:pause===undefined?'not-observed':'invalid-evidence',pausedKinds:pauseValid?[...pause.pausedKinds]:[],scope:'process-start-optional-research-admission-only',riskReservationChanged:false,restartRequiredToChange:true};
 const livePause=worker?.runtimeOptionalAdmission;
 const livePauseValid=workerOk&&livePause?.scope==='live-process-optional-research-admission-only'&&
  ['default','paused'].includes(livePause.status)&&Array.isArray(livePause.pausedKinds)&&
  livePause.pausedKinds.every(kind=>optionalKinds.includes(kind))&&new Set(livePause.pausedKinds).size===livePause.pausedKinds.length&&
  livePause.riskReservationChanged===false&&livePause.existingLeasesCancelled===false&&
  (livePause.status==='default'?livePause.pausedKinds.length===0:livePause.pausedKinds.length>0);
 const runtimeOptionalAdmission={status:livePauseValid?livePause.status:livePause===undefined?'not-observed':'invalid-evidence',
  scope:'live-process-optional-research-admission-only',pausedKinds:livePauseValid?[...livePause.pausedKinds]:[],
  existingLeasesCancelled:false,riskReservationChanged:false};
 const admissionPressure=adaptiveAdmission.status==='invalid-evidence'?null:
  adaptiveAdmission.backgroundLimit===null?declaredAdmissionPressure:
  {...declaredAdmissionPressure,background:adaptiveAdmission.backgroundState==='slots-available'?'slots-available':'full'};
 components.push(component('worker-budget','共享研究线程声明预算',workerOk&&adaptiveAdmission.status!=='invalid-evidence'&&optionalAdmission.status!=='invalid-evidence'&&optionalAdmission.status!=='invalid-configuration'&&runtimeOptionalAdmission.status!=='invalid-evidence'?'normal':'unverified',['后台研究','独立账户风险查询'],now,{
  extra:{scope:'declared-worker-v8-old-generation-only',lanes,declaredAdmissionPressure,admissionPressure,adaptiveAdmission,optionalAdmission,runtimeOptionalAdmission,
   admissionPressureBasis:adaptiveAdmission.backgroundLimit===null?'fixed-declared-lanes-or-unverified':'observed-shared-admission-limit',
   processRssCertified:false,productionLoadCertified:false}}));
 // Only allowlisted process-local counts and monotonic durations cross this read boundary.
 const hookNames=['task.tick','task.pool','market.snapshot','market.universe','market.history','factor.evaluate','strategy.evaluate','candidate.publish','risk.entry','risk.notification','paper.transaction','paper.publish','paper.buy','paper.sell','notification.digest','notification.queue','notification.attempt','notification.delivery','research.stage','research.worker-dispatch','research.worker-execute','factor.worker-dispatch','factor.worker-execute','task.decision-background','task.decision-evidence','market.financials','risk.plan-context','risk.plan-observation','risk.plan-persist','notification.dispatch'];
 const count=(x,max=1024)=>Number.isSafeInteger(x)&&x>=0&&x<=max?x:null;
 const duration=x=>Number.isFinite(x)&&x>=0?x:null;
 const hooks=hookNames.map(stage=>{
  const matches=Array.isArray(trace?.hooks)?trace.hooks.slice(0,hookNames.length).filter(r=>r?.stage===stage):[];
  const r=trace?.scope==='this-process-observed-stages'&&matches.length===1?matches[0]:null;
  const samples=count(r?.samples),completed=count(r?.completed),failed=count(r?.failed),blocked=count(r?.blocked),unknown=count(r?.unknown),skipped=count(r?.skipped),timedSamples=count(r?.timedSamples);
  const valid=[samples,completed,failed,blocked,unknown,skipped,timedSamples].every(v=>v!==null)&&completed+failed+blocked+unknown+skipped===samples&&timedSamples<=samples;
  const p50Ms=valid&&timedSamples?duration(r.p50Ms):null,p95Ms=valid&&timedSamples?duration(r.p95Ms):null;
  return {stage,status:valid&&samples?'observed':'not-observed',samples:valid?samples:0,completed:valid?completed:0,failed:valid?failed:0,blocked:valid?blocked:0,unknown:valid?unknown:0,skipped:valid?skipped:0,timedSamples:valid?timedSamples:0,p50Ms:p50Ms!==null&&p95Ms!==null&&p50Ms<=p95Ms?p50Ms:null,p95Ms:p50Ms!==null&&p95Ms!==null&&p50Ms<=p95Ms?p95Ms:null};
 });
 // Preserve legacy combined percentiles for existing consumers, but publish
 // the original separate timing populations only when the counts reconcile.
 const timingBreakdown=projectTimingBreakdown(trace,hooks);
 const runtimeTrace={scope:'this-process-observed-stages',hooks,legacyDurationBasis:'mixed-elapsed-and-batch-totals',timingBreakdown,marketPublicationTiming:projectMarketPublication(trace,hooks),diagnosticIssues:projectRuntimeIssues(trace,now,hooks),active:count(trace?.active,128),dropped:count(trace?.dropped,Number.MAX_SAFE_INTEGER),evicted:count(trace?.evicted,Number.MAX_SAFE_INTEGER),endToEndCertified:false,receiverDeliveryCertified:false};
 const scheduleTrace=projectScheduledTrace(schedules,now);
 if(schedules!==null)components.push(component('scheduler','原后台调度回调',scheduleTrace.status==='fault'?'failed':'unverified',['行情、研究、持仓与后台任务'],now,{
  reason:scheduleTrace.status==='fault'?'SCHEDULER_CALLBACK_MISSING_OR_STALLED':'SCHEDULER_CALLBACK_ONLY',
  missing:['调度回调与实际业务成功独立判断；服务完全失联须外部监督确认'],extra:{scheduleTrace}}));
 const dependencies=[
  {id:'authorized-live-data-and-full-coverage',ready:false,missing:['尚需实际线路、独立上游、用途授权及全市场覆盖回执']},
  {id:'original-account-external-reconciliation',ready:false,missing:['原账户内部证据不能代替外部权威账本与真实对账']},
  {id:'mature-model-validation',ready:false,missing:['实际成熟独立样本、费用、五关及人工批准须另核']},
  {id:'actual-notification-delivery',ready:false,missing:['配置或网关受理不等于接收端送达']},
  {id:'production-and-runtime-acceptance',ready:false,missing:['目标部署和5/20/60真实交易日证据尚须独立核验']}
 ];
 return {schemaVersion:1,protocol:PROTOCOL,asOf:now,version:typeof version==='string'?version.slice(0,80):null,
  instanceRole:replica?'replica':'primary',components,dependencies,runtimeTrace,scheduleTrace,selfCheck:buildSelfCheck(components),
  sourceCadenceHealth,callbackDeadlines:callbackDeadlines(scheduleTrace,now),
  requirementMapping:requirementMapping?JSON.parse(JSON.stringify(requirementMapping)):null,
  localWorkflowReceipts:localWorkflowReceipts&&localWorkflowReceipts.observedAt<=now?JSON.parse(JSON.stringify(localWorkflowReceipts)):null,
  evidenceGapLedger:buildEvidenceGapLedger({components,dependencies,asOf:now,replica:Boolean(replica)}),
  // DTL data-cycle/receipt preparation projection: the formal caller always
  // supplies dtlEvidence ({} = waiting, non-object = invalid-receipt);
  // dtlEvidence===null keeps the legacy no-projection shape for direct
  // library callers. Supplied owner receipts are validated fail-closed and
  // never counted as condition acceptance. Status is allowlisted so a
  // caller cannot smuggle private paths or free text onto this surface.
  dtlEvidenceStatus:['evidence-unconfigured','evidence-missing',
   'evidence-invalid','evidence-loaded'].includes(dtlEvidenceStatus)
   ?dtlEvidenceStatus:null,
  dtlDataReceiptReadiness:dtlEvidence===null?null:publicDtlReadiness(now,dtlEvidence),
  dtlRerunConsumerRegistry:projectDtlRerunConsumerRegistry(),
  readOnly:true,canTrade:false,canNotify:false,writesAccount:false};
}
// A fixed declared lane is not necessarily an available admission slot.
// Preserve the current shared limit, even when the last resource sample is
// unknown or a previously admitted worker is still draining.
function projectAdaptiveAdmission(worker,lanes,workerOk){
 const base={scope:'declared-shared-worker-admission-only',hostCapacityCertified:false,riskReservationChanged:false,
  currentResourceSampleCertified:false};
 const unavailable=status=>({...base,status,enabled:null,mode:null,backgroundLimit:null,backgroundState:null,localObservation:null});
 const a=worker?.adaptiveAdmission;
 if(a===undefined)return unavailable('not-observed');
 if(!workerOk||worker.scope!=='declared-worker-v8-old-generation-only'||!a||
   a.hostCapacityCertified!==false||a.riskReservationChanged!==false)return unavailable('invalid-evidence');
 const active=lanes.background.active;
 if(a.enabled===false&&a.mode==='disabled-or-unavailable'&&a.maxNewBackgroundWorkers===2&&a.localObservation===null){
  return {...base,status:'disabled',enabled:false,mode:'fixed',backgroundLimit:2,
   backgroundState:active===2?'at-limit':'slots-available',localObservation:null};
 }
 if(a.enabled!==true||!['normal','limited'].includes(a.mode)||a.maxNewBackgroundWorkers!==(a.mode==='limited'?1:2))
  return unavailable('invalid-evidence');
 const v=a.localObservation;let localObservation=null;
 if(v!==null){
  if(!v||v.mode!==a.mode||v.cooldownMs!==60000||!['observed','not-observed','clock-unverified'].includes(v.status))
   return unavailable('invalid-evidence');
  const s=v.sample;
  const known=Number.isSafeInteger(s?.logicalCpus)&&s.logicalCpus>=1&&Number.isSafeInteger(s.availableBytes)&&s.availableBytes>=0;
  if(v.status==='observed'?!known:s!==null)return unavailable('invalid-evidence');
  if(known&&a.mode==='normal'&&(s.logicalCpus<2||s.availableBytes<512*1024*1024))return unavailable('invalid-evidence');
  localObservation={status:v.status,logicalCpus:known?s.logicalCpus:null,availableBytes:known?s.availableBytes:null,cooldownMs:v.cooldownMs,
   sampleBasis:'last-admission-observation-not-current-host-load'};
 }
 const limit=a.maxNewBackgroundWorkers;
 return {...base,status:'observed-shared-limit',enabled:true,mode:a.mode,backgroundLimit:limit,
  backgroundState:active>limit?'draining':active===limit?'at-limit':'slots-available',localObservation};
}
function projectMarketPublication(trace,hooks){
 const base={scope:'retained-original-pool-acquisition-publication-spans-only',endToEndCertified:false,rankingChangeCertified:false,externalMarketChangeAt:null,realRerankLatencyMs:null};
 const raw=trace?.marketPublicationTiming;
 if(raw===undefined||raw?.scope==='retained-original-sibling-spans-only')return {...base,status:'not-observed',marketSpans:null,candidateSpans:null,pairedSamples:null,unpairedCandidateSpans:null,p50Ms:null,p95Ms:null};
 const m=hooks.find(x=>x.stage==='market.universe'),c=hooks.find(x=>x.stage==='candidate.publish');
 const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=1024;
 const ms=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=8e15;
 const valid=trace?.scope==='this-process-observed-stages'&&raw?.scope===base.scope&&raw.clockBasis==='local-monotonic'&&
  [raw.marketSpans,raw.candidateSpans,raw.pairedSamples,raw.unpairedCandidateSpans].every(count)&&
  raw.marketSpans===m?.samples&&raw.candidateSpans===c?.samples&&raw.pairedSamples<=m.completed&&raw.pairedSamples<=c.completed&&
  raw.pairedSamples+raw.unpairedCandidateSpans===raw.candidateSpans&&
  (raw.pairedSamples?ms(raw.p50Ms)&&ms(raw.p95Ms)&&raw.p50Ms<=raw.p95Ms:raw.p50Ms===null&&raw.p95Ms===null);
 if(!valid)return {...base,status:'invalid-evidence',marketSpans:null,candidateSpans:null,pairedSamples:null,unpairedCandidateSpans:null,p50Ms:null,p95Ms:null};
 return {...base,status:raw.pairedSamples?'observed':'not-observed',clockBasis:'local-monotonic',
  marketSpans:raw.marketSpans,candidateSpans:raw.candidateSpans,pairedSamples:raw.pairedSamples,
  unpairedCandidateSpans:raw.unpairedCandidateSpans,p50Ms:raw.p50Ms,p95Ms:raw.p95Ms};
}
function projectTimingBreakdown(trace,hooks){
 const result=(status,rows=[])=>({scope:'bounded-original-trace-timing',status,hooks:rows,
  endToEndCertified:false,receiverDeliveryCertified:false});
 const raw=trace?.timingBreakdown;
 if(raw===undefined)return result('not-observed');
 if(trace?.scope!=='this-process-observed-stages'||!Array.isArray(raw)||raw.length!==hooks.length||
    !Array.isArray(trace.hooks)||trace.hooks.length!==hooks.length||
    !Number.isSafeInteger(trace.observedSpanCount)||trace.observedSpanCount<0||trace.observedSpanCount>1024)
  return result('invalid-evidence');
 const knownCount=n=>Number.isSafeInteger(n)&&n>=0&&n<=1024;
 const knownMs=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
 const timing=value=>{
  if(!knownCount(value?.samples)||!knownCount(value?.timedSamples)||value.timedSamples>value.samples)return null;
  if(value.timedSamples===0?value.p50Ms!==null||value.p95Ms!==null:
    !knownMs(value.p50Ms)||!knownMs(value.p95Ms)||value.p50Ms>value.p95Ms)return null;
  return {samples:value.samples,timedSamples:value.timedSamples,p50Ms:value.p50Ms,p95Ms:value.p95Ms};
 };
 const byStage=new Map(),source=new Map(),rows=[];
 for(const row of raw){if(!row||byStage.has(row.stage))return result('invalid-evidence');byStage.set(row.stage,row);}
 for(const row of trace.hooks){if(!row||source.has(row.stage))return result('invalid-evidence');source.set(row.stage,row);}
 let samples=0;
 for(const hook of hooks){
  const original=source.get(hook.stage),row=byStage.get(hook.stage);
  if(!original||!row||!knownCount(original.samples)||!knownCount(original.timedSamples)||
    original.samples!==hook.samples||original.timedSamples!==hook.timedSamples||
    original.status!==(original.samples?'observed':'not-observed')||
    !['completed','failed','blocked','unknown','skipped'].every(k=>knownCount(original[k])&&original[k]===hook[k])||
    ['completed','failed','blocked','unknown','skipped'].reduce((n,k)=>n+original[k],0)!==original.samples)
   return result('invalid-evidence');
  const elapsedSpan=timing(row.elapsedSpan),sumOfActualCalls=timing(row.sumOfActualCalls);
  if(!elapsedSpan||!sumOfActualCalls||elapsedSpan.samples+sumOfActualCalls.samples!==hook.samples||
    elapsedSpan.timedSamples+sumOfActualCalls.timedSamples!==hook.timedSamples)return result('invalid-evidence');
  samples+=hook.samples;rows.push({stage:hook.stage,elapsedSpan,sumOfActualCalls});
 }
 if(samples!==trace.observedSpanCount)return result('invalid-evidence');
 return result(samples?'observed':'not-observed',rows);
}
module.exports={buildSystemReadiness,projectSourceCadenceHealth,projectLocalWorkflowReceipts,PROTOCOL};
