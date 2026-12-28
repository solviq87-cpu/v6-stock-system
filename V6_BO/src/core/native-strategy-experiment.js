'use strict';
// Immutable, opt-in historical experiments on the ORIGINAL workspace journal
// and unified runner. No new account engine, collector, scheduler or authority.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const S=require('./research-workspace-store');
const {withAccountLock}=require('./account-process-lock');
const {readBoundedEvidenceBytes}=require('./bounded-evidence-json');
const {comparisonConfig,comparisonProtocol,describeStrategyComparison}=require('./strategy-portfolio-lab');
const {SYSTEMS}=require('./independent-strategy-attribution');
const {buildRunAudit}=require('./unified-run-audit');
const {validateDataset}=require('./historical-validation');
const {projectStrategyRegistryEvidence,strategyRegistryEvidenceConsistent,STRATEGY_REGISTRY_EVIDENCE_KEYS}=require('./strategy-registry-coverage');
const REGISTER='native-strategy-experiment-registration-v1',RESULT='native-strategy-experiment-result-v1',FAILED='native-strategy-experiment-failed-v1';
const PAUSED='native-strategy-experiment-paused-v1',RESUMED='native-strategy-experiment-resumed-v1';
const EXECUTION_BOUNDARY='before-original-synchronous-replay';
const flags={...S.FLAGS,historicalOnly:true,rankingAuthorized:false,autoPromotion:false,verifiedLive:false};
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const jsonHash=x=>sha(JSON.stringify(x));
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
function experimentOptions(history,options,validation){
 const e=options.experiment;
 if(!plain(e)||Object.keys(e).some(k=>!['root','experimentId','seed','portfolioConfig','action'].includes(k))||
  typeof e.root!=='string'||typeof e.experimentId!=='string'||!/^\w[\w-]{0,47}$/.test(e.experimentId)||
  e.seed!==undefined&&(!Number.isSafeInteger(e.seed)||e.seed<0||e.seed>0xffffffff)||
  e.action!==undefined&&!['run','pause','resume'].includes(e.action))throw Error('实验需要私有目录、唯一ID、可选32位种子与有效操作');
 const location=S.privateRoot(e.root),programRoot=path.resolve(__dirname,'../..');
 if(location===programRoot||location===path.dirname(programRoot)||['src','scripts','config','strategies','node_modules'].some(dir=>{
  const protectedDir=path.join(programRoot,dir);return location===protectedDir||location.startsWith(protectedDir+path.sep);
 }))throw Error('实验目录不得写入程序、配置或依赖目录');
 if(validation.stocks*validation.barsPerStock>20000)throw Error('注册实验限制总K线20000条，不截断实验输入');
 const endAt=Date.parse(history.stocks[0].bars.at(-1).date+'T15:00:00+08:00'),asOfAt=Date.parse(history.asOf+'T15:00:00+08:00');
 const now=options.now??Date.parse(history.asOf+'T15:10:00+08:00');
 if(!Number.isSafeInteger(now)||now<=0||now>Date.now()||!Number.isSafeInteger(endAt)||!Number.isSafeInteger(asOfAt)||now<Math.max(endAt,asOfAt))throw Error('实验研究时钟无效、位于未来或早于输入窗口及声明截至日收盘');
 if(Object.hasOwn(e,'portfolioConfig')&&options.portfolioConfig!==undefined)throw Error('实验资金与成本配置只能有一个来源');
 const requested=Object.hasOwn(e,'portfolioConfig')?e.portfolioConfig:options.portfolioConfig;
 if(requested!==undefined&&!plain(requested))throw Error('实验资金与成本配置无效');
 const portfolioConfig=comparisonConfig({initialCash:1000000,...requested},history);
 if(portfolioConfig.startDay>=validation.barsPerStock)throw Error('实验起点超过历史覆盖');
 return {...options,now,portfolioConfig,experiment:{root:e.root,experimentId:e.experimentId,seed:e.seed??0,action:e.action??'run'}};
}
function sourceObservation(){
 const root=path.resolve(__dirname,'../..'),modules=[];let bytes=0;
 function observe(file){
  const receipt=readBoundedEvidenceBytes(file,{maxBytes:1024*1024});bytes+=receipt.raw.length;
  if(modules.length>=1024||bytes>16*1024*1024)throw Error('实验源码观察超过预算');
  modules.push({path:path.relative(root,file).split(path.sep).join('/'),sha256:sha(receipt.raw)});
 }
 // Hash the bounded source corpus, not the require cache: lazy dependencies
 // may load during replay without any source edit. No private data/config read.
 function walk(dir,json=false){
  const entries=fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  for(const entry of entries){
   const file=path.join(dir,entry.name);
   if(entry.isSymbolicLink())throw Error('实验源码路径禁止符号链接');
   if(entry.isDirectory())walk(file,json);
   else if(entry.isFile()&&(/\.(?:c?js|mjs)$/.test(entry.name)||json&&entry.name.endsWith('.json')))observe(file);
  }
 }
 walk(path.join(root,'src'));walk(path.join(root,'strategies'),true);
 for(const relative of ['myrules.js','bazi.js','analysis.js','scripts/unified-strategy-project.js',
  'config/data-source-registry-2026.json','config/data-source-catalog.json'])observe(path.join(root,relative));
 modules.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 return {status:'observed-research-program-files-not-memory-or-release-certification',fingerprint:S.digest(modules),modules};
}
function singleVersionBindings(native){
 return SYSTEMS.map(id=>{
  const values=[...new Set(native.signals.filter(s=>s.system===id).map(s=>s.evaluatorVersion))];
  if(values.length!==1||typeof values[0]!=='string'||!values[0])throw Error('每个实验体系须为单一评估版本，混合版本不能共用资金');
  return {id,version:values[0]};
 });
}
function manifest(history,options){
 const implementation=sourceObservation(),dates=history.stocks[0].bars.map(b=>b.date);
 const symbols=history.stocks.map(s=>String(s.symbol||s.code)),config=options.portfolioConfig;
 // The journal sorts keys. Preserve the ordered producer digest before sorting
 // and independently bind the source declarations and validated date range.
 const comparisonBinding={schemaVersion:1,protocolFingerprint:jsonHash({config,dates,symbols}),
  datasetReceipt:S.digest({dataset:validateDataset(history),provider:history.provider||null,retrievedAt:history.retrievedAt??null}),
  splitDay:options.splitDay??history.splitDay??null};
 // Only the pre-computable input fields/run ID are registered here. No
 // placeholder strategy evidence or outcome is written as observed data.
 const audit=buildRunAudit(history,options,{details:[]},options.pythonExecution);
 return {schemaVersion:1,type:REGISTER,experimentId:options.experiment.experimentId,
  classification:'historical-replay-not-blind-or-prospective-certification',seed:options.experiment.seed,
  randomness:'no-random-draws-in-native-replay; seed-is-registration-metadata',researchAt:options.now,
  scope:{systems:SYSTEMS.map(id=>({id,programFingerprint:implementation.fingerprint})),symbols,dates},comparisonBinding,
  configuration:options.portfolioConfig,unifiedRunId:audit.runId,inputFingerprints:audit.inputFingerprints,
  implementation,...flags};
}
// Both replay reuse and archive readback consume the same stored permission
// and frozen-input identity checks; neither certifies actual market returns.
function archivePermissionSafe(data){
 return plain(data)&&data.researchOnly===true&&data.canTrade===false&&data.canNotify===false&&data.productionWeightsChanged===false&&
  ['rankingAuthorized','autoPromotion','verifiedLive','accountMutated'].every(k=>!Object.hasOwn(data,k)||data[k]===false);
}
const count=n=>Number.isSafeInteger(n)&&n>=0;
function archivedComparisonConsistent(report,registered){
 const {configuration:cfg,scope:{dates,symbols},comparisonBinding:binding}=registered;
 const {strategyComparison:c,independentPortfolios:p,asOf}=report,d=c.dataset;
 const {isAShareCalendarDate:day}=require('./a-share-calendar');
 if(!Array.isArray(dates)||!Array.isArray(symbols)||!symbols.length||symbols.length*dates.length>20000||
    dates.some((v,i)=>!day(v)||i>0&&dates[i-1]>=v)||new Set(symbols).size!==symbols.length||
    !count(cfg.startDay)||cfg.startDay<1||cfg.startDay>=dates.length||
    !day(asOf)||asOf<dates.at(-1)||Date.parse(asOf+'T15:00:00+08:00')>registered.researchAt||
    p.mode!=='four-independent-native-evidence-paper-portfolios'||c.mode!=='native-strategy-protocol-comparison'||
    c.scope!=='existing-four-native-systems-only'||c.source!==p.source||c.source!==d.source||
    [c.asOf,p.asOf,d.asOf].some(x=>x!==asOf)||d.firstDate!==dates[0]||d.lastDate!==dates.at(-1)||
    d.stocks!==symbols.length||d.barsPerStock!==dates.length||d.verifiedExternal!==false||
    S.digest(c.protocol)!==S.digest(comparisonProtocol(cfg,dates)))return false;
 if(Object.hasOwn(registered,'comparisonBinding')){
  if(!plain(binding)||binding.schemaVersion!==1||binding.protocolFingerprint!==c.protocolFingerprint||
     binding.datasetReceipt!==S.digest({dataset:d,provider:c.provider,retrievedAt:c.retrievedAt})||
     binding.splitDay!==report.audit.splitDay||registered.inputFingerprints.portfolioConfig!==p.inputFingerprints?.config)return false;
 }
 const total=symbols.length*(dates.length-cfg.startDay),all=dates.length*symbols.length;
 const common=c.commonEvaluatedSignals,pairs=c.complementarity;
 if(!count(common)||common>total||c.totalCandidateSignals!==total||c.systems.length!==SYSTEMS.length||
    pairs.expectedCandidates!==total||pairs.independentEvidenceCertified!==false||pairs.canTrade!==false||
    pairs.productionWeightsChanged!==false||pairs.pairs.length!==SYSTEMS.length*(SYSTEMS.length-1)/2||
    pairs.pairs.some(x=>!count(x.commonEvaluated)||x.commonEvaluated<common||x.commonEvaluated+x.unknownEither!==total))return false;
 let missing=0,unavailable=false;
 for(const [i,id] of SYSTEMS.entries()){
  const s=c.systems[i],a=p.systems[id],v=s.coverage,full=report.coverage[id];
  if(s.id!==id||!count(full.evaluated)||!count(full.unknown)||full.evaluated+full.unknown!==all||
     v.total!==total||!count(v.evaluated)||!count(v.unknown)||v.evaluated+v.unknown!==total||
     !count(v.passed)||!count(v.failed)||v.passed+v.failed!==v.evaluated||v.missing!==0||
     v.evaluated>full.evaluated||v.unknown>full.unknown||v.evaluated<common||
     a.metrics.initialCash!==cfg.initialCash||s.orderCount!==a.orders.length||
     s.blockedOrders!==a.metrics.blockedOrders||s.openPositions!==a.metrics.openPositions)return false;
  missing+=v.unknown;
  if(s.status==='account-evidence-unavailable'){
   unavailable=true;
   if([s.buyFills,s.accountMetrics,s.versionAttribution,s.paperReturnPct,s.paperDrawdownPct].some(x=>x!==null))return false;
  }else{
   const bought=a.fills.filter(f=>f.side==='buy').length,assessed=v.evaluated>0;
   if(s.status!==(!assessed?'not-evaluated':!bought?'no-buy-fills':'paper-estimate')||s.buyFills!==bought||
      S.digest(s.accountMetrics)!==S.digest(a.metrics)||S.digest(s.versionAttribution)!==S.digest(a.versionAttribution)||
      s.paperReturnPct!==(assessed&&bought?a.metrics.returnPct:null)||
      s.paperDrawdownPct!==(assessed&&bought?a.metrics.maxDrawdownPct:null))return false;
  }
 }
 return common>=total-missing&&c.status===(unavailable?'unavailable':common?'shared-protocol-descriptive-only':'insufficient-common-evaluated-signals');
}
// A stored outer report is not authority to change the inner fair group.
function archiveComparisonIdentitySafe(report,registered){
 const c=report.strategyComparison,p=report.independentPortfolios,inputs=registered.inputFingerprints;
 const sealed=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 if(!plain(c)||!plain(p)||['canTrain','verifiedLive','weightsChanged','pointInTimeCertified','rankingAuthorized','productionCertified'].some(k=>Object.hasOwn(c,k)&&c[k]!==false))return false;
 if(!archivedComparisonConsistent(report,registered)||Object.hasOwn(c,'datasetFingerprint')&&c.datasetFingerprint!==inputs.history)return false;
 if(Object.hasOwn(p,'inputFingerprints')){
  const f=p.inputFingerprints;
  if(!plain(f)||f.dataset!==inputs.history||!sealed(f.signals)||c.signalsFingerprint!==f.signals)return false;
 }
 // Legacy reports lacking the group are still historical, not certified.
 if(!Object.hasOwn(c,'fairComparisonGroup'))return true;
 const g=c.fairComparisonGroup;
 if(!plain(g)||g.schemaVersion!==1||g.productionCertified!==false||g.rankingAuthorized!==false)return false;
 if(g.status==='input-identity-missing')return g.inputs===null&&g.fingerprint===null;
 if(g.status!=='input-identity-bound-not-certified'||!plain(g.inputs))return false;
 const expected={datasetFingerprint:inputs.history,snapshotsFingerprint:inputs.snapshots,
  pythonEvidenceFingerprint:inputs.pythonEvidence,protocolFingerprint:c.protocolFingerprint,
  executionModelVersion:p.executionModelVersion};
 if(![expected.datasetFingerprint,expected.snapshotsFingerprint,expected.pythonEvidenceFingerprint,expected.protocolFingerprint].every(sealed)||
  typeof expected.executionModelVersion!=='string'||!expected.executionModelVersion)return false;
 // Reconstruct the original producer's key order; the journal sorts keys.
 return S.digest(g.inputs)===S.digest(expected)&&g.fingerprint===jsonHash(expected);
}
function archiveReportReadable(report,registered,matches){
 const sealed=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 if(!plain(report)||!plain(registered)||report.mode!=='unified-offline-strategy-project'||report.gate?.eligible!==false||
  report.independentPortfolios?.canTrade!==false||report.independentPortfolios?.verifiedLive!==false||
  report.strategyComparison?.canTrade!==false||report.strategyComparison?.canNotify!==false||report.strategyComparison?.eligibleForPromotion!==false||
  ['canTrade','canNotify','productionWeightsChanged','rankingAuthorized','autoPromotion','verifiedLive','accountMutated'].some(k=>Object.hasOwn(report,k)&&report[k]!==false)||
  !sealed(registered.unifiedRunId)||!plain(registered.inputFingerprints)||!sealed(registered.inputFingerprints.history)||
  report.datasetFingerprint!==registered.inputFingerprints.history||report.audit?.runId!==registered.unifiedRunId||
  report.audit?.assertions?.realOrdersPlaced!==false||!plain(report.audit?.inputFingerprints)||
  !plain(registered.configuration)||!plain(report.independentPortfolios?.config))return false;
 const evidenceKeys=STRATEGY_REGISTRY_EVIDENCE_KEYS.filter(k=>Object.hasOwn(report,k));
 if(evidenceKeys.length&&evidenceKeys.length!==STRATEGY_REGISTRY_EVIDENCE_KEYS.length)return false;
 if(evidenceKeys.length&&!strategyRegistryEvidenceConsistent(Object.fromEntries(STRATEGY_REGISTRY_EVIDENCE_KEYS.map(k=>[k,report[k]]))))return false;
 try{return (matches===undefined||plain(matches)&&matches.reportHash===S.digest(report))&&
  archiveComparisonIdentitySafe(report,registered)&&
  require('./strategy-health-monitor').archivedHealthConsistent(report,registered.scope.dates)&&
  S.digest(report.audit.inputFingerprints)===S.digest(registered.inputFingerprints)&&
  S.digest(report.independentPortfolios.config)===S.digest(registered.configuration);}
 catch{return false;}
}
function registration(events,id){
 const matches=events.filter(e=>e.kind==='diagnostic'&&e.data?.type===REGISTER&&e.data.experimentId===id);
 if(matches.length>1)throw Error('实验登记身份冲突，禁止复用或自动重放');
 return matches[0];
}
// A pause is durable only before the original bounded synchronous replay.
// Resume consumes that exact receipt once; it cannot restart failed, running
// or interrupted work or replace a completed account. Readers use this same
// state validation, so a contradictory pause cannot expose a favorable result.
function experimentLifecycle(events,reg){
 const linked=events.filter(e=>e.kind==='diagnostic'&&[RESULT,FAILED,PAUSED,RESUMED].includes(e.data?.type)&&e.data.registrationId===reg.hash);
 const terminal=linked.filter(e=>[RESULT,FAILED].includes(e.data.type)),pauses=linked.filter(e=>e.data.type===PAUSED),resumes=linked.filter(e=>e.data.type===RESUMED);
 const out={linked,terminal,pause:pauses[0]??null,resume:resumes[0]??null,error:null};
 if(!archivePermissionSafe(reg.data)||linked.some(e=>!archivePermissionSafe(e.data)||e.sequence<=reg.sequence||e.recordedAt<reg.recordedAt))out.error='contradictory-research-authority';
 else if(terminal.length>1)out.error='conflicting-terminal-evidence';
 else if(pauses.length>1||resumes.length>1||
  pauses.some(e=>e.data.executionBoundary!==EXECUTION_BOUNDARY)||
  resumes.some(e=>!out.pause||e.data.executionBoundary!==EXECUTION_BOUNDARY||e.data.pauseId!==out.pause.hash||e.sequence<=out.pause.sequence||e.recordedAt<out.pause.recordedAt)||
  terminal.some(e=>out.pause&&!out.resume||out.resume&&(e.data.resumeId!==out.resume.hash||e.sequence<=out.resume.sequence||e.recordedAt<out.resume.recordedAt)||!out.resume&&Object.hasOwn(e.data,'resumeId')))out.error='conflicting-lifecycle-evidence';
 return out;
}
function requireLifecycle(events,reg){
 const state=experimentLifecycle(events,reg);
 if(state.error==='contradictory-research-authority')throw Error('实验原回执权限或时序冲突，禁止复用');
 if(state.error==='conflicting-terminal-evidence')throw Error('实验原完成/失败回执冲突，禁止复用或自动重放');
 if(state.error)throw Error('实验暂停/恢复回执身份或时序冲突，禁止执行或复用');
 return state;
}
function reusableExperiment(events,reg,history){
 const {terminal:prior,pause,resume}=requireLifecycle(events,reg);
 if(prior[0]?.data.type===FAILED)throw Error('实验失败记录已保留，禁止自动重试或覆盖；请审查后使用新实验ID');
 if(!prior.length&&pause&&!resume)return pausedResponse(reg,pause,true);
 if(!prior.length&&resume)throw Error('实验恢复记录之后无完整结果，需审查中断状态；禁止自动重试');
 if(!prior.length)throw Error('实验只有登记而无完整结果，需先审查中断状态；禁止自动重放或补造结果');
 const result=prior[0],report=result.data.report;
 if(!archiveReportReadable(report,reg.data,result.data.matches)||report.asOf!==history.asOf)throw Error('实验原报告权限、冻结身份或截至日不一致，禁止复用');
 return response(reg,result,true);
}
function response(reg,result,reused){return {schemaVersion:1,mode:'registered-native-strategy-experiment',
 experiment:{id:reg.data.experimentId,registrationId:reg.hash,resultId:result.hash,registeredAt:reg.recordedAt,
  completedAt:result.recordedAt,state:'completed-research-not-certified',reused},report:result.data.report,...flags};}
function pausedResponse(reg,pause,reused){return {schemaVersion:1,mode:'registered-native-strategy-experiment',
 experiment:{id:reg.data.experimentId,registrationId:reg.hash,registeredAt:reg.recordedAt,pauseId:pause.hash,
  pausedAt:pause.recordedAt,resultId:null,completedAt:null,state:'paused-before-replay',executionBoundary:EXECUTION_BOUNDARY,reused},report:null,...flags};}
function projectDiagnostic(event){
 const d=event?.data;if(![REGISTER,RESULT,FAILED,PAUSED,RESUMED].includes(d?.type))return null;
 const fingerprint=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)?x:null;
 const id=typeof d.experimentId==='string'&&/^\w[\w-]{0,47}$/.test(d.experimentId)?d.experimentId:null;
 const capital=d.configuration?.initialCash;
 // The original workspace diagnostics are a summary, not an unbounded second
 // delivery of four accounts and hundreds of source hashes on every read.
 return {id:fingerprint(event.hash),type:d.type,recordedAt:Number.isSafeInteger(event.recordedAt)&&event.recordedAt>0&&event.recordedAt<=8e15?event.recordedAt:null,
  registrationId:fingerprint(d.type===REGISTER?event.hash:d.registrationId),
  experimentId:d.type===REGISTER?id:null,
  status:d.type===REGISTER?'registered-historical-experiment':d.type===RESULT?'completed-research-not-certified':d.type===FAILED?'failed-research-experiment':d.type===PAUSED?'paused-before-replay':'resumed-awaiting-terminal-evidence',
  initialCash:d.type===REGISTER&&typeof capital==='number'&&Number.isFinite(capital)&&capital>0&&capital<=1e15?capital:null,
  programFingerprint:d.type===REGISTER?fingerprint(d.implementation?.fingerprint):null,
  reportReference:d.type===RESULT&&plain(d.report)?fingerprint(event.hash):null,...flags};
}
function runRegisteredExperiment({history,options},execute){
 // Keep the writer boundary safe for future internal consumers as well as CLI.
 options=experimentOptions(history,options,validateDataset(history));
 const clean=manifest(history,options),id=clean.experimentId,action=options.experiment.action,root=S.privateRoot(options.experiment.root,true);
 // Reuse the existing interprocess lock in a sibling guard; no extra file is
 // placed in the strict workspace journal or any personal account ledger.
 return withAccountLock(root+'.native-experiment-'+id,()=>{
  const events=S.readEvents(root),old=registration(events,id),requestId='arena_register_'+id;
  if(old&&S.digest(old.data)!==S.digest(clean))throw Error('实验ID已冻结，不能更改数据、参数、版本、种子或源码观察');
  if(!old&&action==='resume')throw Error('实验没有原暂停登记，不能恢复或创建替代实验');
  if(!old&&events.some(e=>e.requestId===requestId))throw Error('实验请求ID已被其他研究占用');
  const reg=old||S.appendEvent(root,'diagnostic',clean,{requestId,beforeCommitLocked:ctx=>{
   const found=registration(ctx.events,id);if(found&&found.requestId!==requestId)throw Error('实验身份并发冲突');
   return true;
  }});
  // The original journal can return an idempotently reused registration
  // even if the pre-append snapshot did not see it. Never replay that trial.
  let resume=null;
  if(old||reg.reused){
   const current=old?events:S.readEvents(root),found=registration(current,id);
   if(!found||found.hash!==reg.hash||S.digest(found.data)!==S.digest(clean))throw Error('实验登记身份冲突，禁止复用或自动重放');
   const state=requireLifecycle(current,found);
   if(action==='pause'&&(state.terminal.length||state.resume))throw Error('原实验已执行或完成，不能倒退为暂停');
   if(action!=='resume'||!state.pause||state.resume||state.terminal.length)return reusableExperiment(current,found,history);
   resume=S.appendEvent(root,'diagnostic',{type:RESUMED,registrationId:reg.hash,pauseId:state.pause.hash,executionBoundary:EXECUTION_BOUNDARY,...flags},
    {requestId:'arena_resume_'+id,beforeCommitLocked:ctx=>{
     const latest=requireLifecycle(ctx.events,reg);
     if(latest.pause?.hash!==state.pause.hash||latest.terminal.length||latest.resume&&!ctx.reused)throw Error('实验暂停状态已变化，禁止重复恢复');
     return true;
    }});
   if(resume.reused)return reusableExperiment(S.readEvents(root),reg,history);
  }else if(action==='pause'){
   const pause=S.appendEvent(root,'diagnostic',{type:PAUSED,registrationId:reg.hash,executionBoundary:EXECUTION_BOUNDARY,...flags},
    {requestId:'arena_pause_'+id,beforeCommitLocked:ctx=>{
     const state=requireLifecycle(ctx.events,reg);
     if(state.terminal.length||state.resume||state.pause&&!ctx.reused)throw Error('实验已执行或暂停身份冲突');
     return true;
    }});
   return pausedResponse(reg,pause,Boolean(pause.reused));
  }
  try{
   const experimentPasses=new Map(),executed=execute(experimentPasses);if(executed?.then)throw Error('实验须使用原有界同步回放器');
   const {value,native}=executed||{},versions=singleVersionBindings(native);
   if(S.digest(sourceObservation())!==S.digest(clean.implementation))throw Error('实验执行期间源码观察发生变化');
   if(value?.mode!=='unified-offline-strategy-project'||value.canTrade!==false||value.verifiedLive!==false||value.gate?.eligible!==false||
    value.datasetFingerprint!==jsonHash(history)||value.asOf!==history.asOf||S.digest(value.coverage)!==S.digest(native.coverage)||
    value.audit?.runId!==clean.unifiedRunId||S.digest(value.audit?.inputFingerprints)!==S.digest(clean.inputFingerprints)||
    S.digest(value.audit)!==S.digest(buildRunAudit(history,options,native,options.pythonExecution))||
    S.digest(value.independentPortfolios?.config)!==S.digest(clean.configuration))throw Error('原回放身份、参数或研究权限边界不一致');
   const comparison=describeStrategyComparison(history,native,value.independentPortfolios);
   if(S.digest(comparison)!==S.digest(value.strategyComparison))throw Error('原完整账户证据与比较报告不一致');
   const health=require('./strategy-health-monitor').strategyHealth(native,value.independentPortfolios,{
    ...(options.strategyHealth||{}),sessionDates:clean.scope.dates,universeCount:clean.scope.symbols.length,
    marketQuality:require('./market-data-quality').auditMarketData(history,options.marketQuality||{})});
   if(S.digest(health)!==S.digest(value.strategyDiagnostics))throw Error('诊断与原评估器、逐笔证据或独立账户不一致');
   // Preserve the report's original whitelist and fingerprints. Compact
   // pass evidence is a sibling in this same atomic, 2 MiB-bounded receipt.
   // A failed append never leaves a partial index or changes an old report.
   const evidence=projectStrategyRegistryEvidence(native);
   if(STRATEGY_REGISTRY_EVIDENCE_KEYS.some(k=>!Object.hasOwn(value,k)||S.digest(value[k])!==S.digest(evidence[k])))
    throw Error('子策略注册清单或覆盖证据与原生逐日结果不一致，拒绝归档');
   const report=Object.fromEntries(['mode','datasetFingerprint','asOf','coverage','audit','independentPortfolios','strategyDiagnostics','strategyComparison','gate','warnings',...STRATEGY_REGISTRY_EVIDENCE_KEYS].map(k=>[k,value[k]]));
   report.nativeEvaluatorVersions=versions;
   if(!archiveReportReadable(report,reg.data))throw Error('原归档报告权限或冻结身份不一致');
   const matches=require('./native-experiment-matches').archiveExperimentMatches(reg,report,native,history,experimentPasses);
   const result=S.appendEvent(root,'diagnostic',{type:RESULT,registrationId:reg.hash,...(resume?{resumeId:resume.hash}:{}),report,matches,...flags},{requestId:'arena_result_'+id});
   return response(reg,result,false);
  }catch(error){
   // Fixed reason avoids copying stack paths, provider URLs or credentials.
   // The original exception still reaches the authorized local caller.
   try{S.appendEvent(root,'diagnostic',{type:FAILED,registrationId:reg.hash,...(resume?{resumeId:resume.hash}:{}),
    reason:'原统一回放或完整结果归档未完成；未删失败、未截断证据、未编造成交',...flags},{requestId:'arena_failed_'+id});}
   catch{if(error&&typeof error==='object')error.experimentFailureArchive='unavailable';}
   throw error;
  }
 });
}
module.exports={sourceObservation,experimentOptions,runRegisteredExperiment,projectDiagnostic,experimentLifecycle,archivePermissionSafe,archiveReportReadable,REGISTER,RESULT,FAILED,PAUSED,RESUMED};
