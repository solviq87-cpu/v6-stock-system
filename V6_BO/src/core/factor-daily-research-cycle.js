'use strict';
/**
 * Opt-in single-shot factor research orchestration for already-imported data.
 * No provider login/network, no broker/paper account, no automatic scheduling.
 * "Preview" is strictly zero-write. "Apply" can only write independently
 * guarded private research artifacts, stage by stage. A partial failure is
 * replayed safely under each module's immutable evidence / append guards.
 */
const fs=require('node:fs'),path=require('node:path');
const {readJson}=require('./forward-tracking-store');
const {adaptAuthorizedHistory}=require('./factor-authorized-market-bridge');
const {discoverCaptures,hash}=require('./factor-maturity-manifest');
const {inspectResearchChain}=require('./factor-chain-readiness');
const {safeNew}=require('../../scripts/factor-shadow-evolution');
const {acquireAccountGuard}=require('./account-process-lock');
const {inspect:preflight}=require('../../scripts/factor-source-preflight');
const {runOnce:marketOnce}=require('../../scripts/authorized-factor-market');
const {runOnce:captureOnce}=require('../../scripts/factor-eod-capture');
const {runOnce:maturityOnce}=require('../../scripts/factor-maturity-link');
const {runOnce:neutralOnce}=require('../../scripts/factor-horizon-neutral');
const {runOnce:shadowOnce}=require('../../scripts/factor-shadow-worker');
const DAY=86400000;
const currentDay=t=>new Date(t+8*3600000).toISOString().slice(0,10);
const FIELDS=['historyFile','picksFile','factorsFile','marketFile','captureDir',
 'trackingDir','manifestFile','neutralDir','modelDir'];
const DIRS=new Set(['captureDir','trackingDir','neutralDir','modelDir']);
const ROOT={captureDir:'capture',trackingDir:'tracking',neutralDir:'neutral',modelDir:'models'};
function validatePaths(config){
 if(!config||config.schemaVersion!==1||
    config.mode!=='v6-factor-daily-research-cycle'||
    config.researchOnly!==true||config.canTrade!==false)
  throw Error('必须使用显式不可交易的研究流程配置');
 const known=new Set(['schemaVersion','mode','researchOnly','canTrade',...FIELDS]);
 if(Object.keys(config).some(k=>!known.has(k)))
  throw Error('配置中出现未批准字段或潜在凭据');
 const files=new Set();
 for(const key of FIELDS){
  const value=config[key];
  if(typeof value!=='string'||!path.isAbsolute(value)||
     value.includes('\u0000'))throw Error('研究链配置缺少私有绝对路径: '+key);
  const check=DIRS.has(key)?path.join(value,'.factor-cycle-path-guard'):value;
  safeNew(check);
  const canonical=path.resolve(value);
  if(files.has(canonical))throw Error('研究链输入、输出路径重合');
  files.add(canonical);
 }
 // Research artifacts are never allowed in a child of their own input or in
 // another research writer's output directory, even under a renamed alias.
 for(const a of Object.keys(ROOT)){
  const dir=path.resolve(config[a])+path.sep;
  for(const b of Object.keys(ROOT))if(a!==b&&
    (path.resolve(config[b])+path.sep).startsWith(dir))
   throw Error('研究写入目录不能嵌套或相互覆盖');
  for(const b of FIELDS)if(!DIRS.has(b)&&path.resolve(config[b]).startsWith(dir))
   throw Error('研究写入目录不能包含独立输入文件');
 }
 return config;
}
function publicStatus(stage,status,extra={}){
 return {schemaVersion:1,mode:'v6-factor-daily-research-cycle',
  stage,status,readOnly:status!=='research-cycle-completed-not-certified',
  providerRightsIndependentlyVerified:false,liveQuotesVerified:false,
  deploymentVerified:false,canTrade:false,productionWeightsChanged:false,
  ...extra};
}
function checkSource(config,mode,now){
 const history=readJson(config.historyFile),
  market=adaptAuthorizedHistory(history,{now});
 const day=currentDay(now);
 if(market.asOf!==day)return {status:'skip-no-closed-session-today',
  asOf:market.asOf,nowDay:day,calendar:market.calendar};
 // Operator arrival time is not an exchange quote timestamp. Requiring the
 // same day and bounded age avoids silently processing yesterday's EOD input.
 const maxAge=mode==='capture'?15*60000:8*3600000;
 if(now-market.observedAt>maxAge)
  return {status:'skip-source-observation-too-old',asOf:market.asOf,calendar:market.calendar};
 if(mode==='capture'){
  const report=preflight({historyFile:config.historyFile,
   picksFile:config.picksFile,factorsFile:config.factorsFile,now});
  if(!report.contractReady)
   return {status:'blocked-source-or-signal-evidence',calendar:market.calendar,
    failedStages:report.checks.filter(c=>!c.ok).map(c=>c.stage)};
  return {status:'ready',asOf:market.asOf,calendar:market.calendar,
   signalDays:1,expectedSignals:report.checks.at(-1).signals,
   selectedFactors:report.checks.at(-1).availableFactorIds};
 }
 if(!fs.existsSync(config.captureDir))
  return {status:'skip-no-captured-signal-days',asOf:market.asOf,calendar:market.calendar};
 const capture=discoverCaptures(config.captureDir,{now});
 if(capture.length===0)
  return {status:'skip-no-captured-signal-days',asOf:market.asOf,calendar:market.calendar};
 const mismatched=capture.some(e=>
  e.cohort.feed.provider!==market.feed.provider||
  e.cohort.feed.datasetId!==market.feed.datasetId||
  e.cohort.feed.priceBasis!==market.feed.priceBasis);
 if(mismatched)throw Error('历史冻结的价格供应商或数据集与当次行情来源不同');
 return {status:'ready',asOf:market.asOf,calendar:market.calendar,signalDays:capture.length};
}

// DTL 41/44/45/09: apply 模式漏跑落痕。preview 零写；休市 skip 不落痕
// （避免假漏跑）；同日同状态不可变，重复尝试返回既有记录不覆盖。
function recordCaptureAttempt(config,check,now){
 const day=check.asOf||currentDay(now);
 const body={schemaVersion:1,mode:'v6-factor-capture-attempt',signalDay:day,
  status:check.status,failedStages:check.failedStages??[],attemptedAt:now,canTrade:false};
 const file=path.join(config.captureDir,`capture-attempt-${day}-${check.status}.json`);
 fs.mkdirSync(config.captureDir,{recursive:true,mode:0o700});
 try{fs.writeFileSync(file,JSON.stringify({...body,integrity:hash(body)},null,2),{flag:'wx',mode:0o600});
  return {recorded:true,file};}
 catch(e){if(e.code!=='EEXIST')throw e;
  const existing=readJson(file);const {integrity,...rest}=existing;
  if(integrity!==hash(rest)||existing.signalDay!==day||existing.status!==check.status)
   throw Error('既有捕获漏跑记录完整性不一致');
  return {recorded:false,file,existing:true};}
}

// DTL 41/44/45/09: 缺口检测接原自动运行链。expectedDays 只来自授权行情
// calendar（不按星期推算）；积累起点 = 最早已有捕获证据日（receipt/
// partial/attempt），起点之前不伪造漏跑；无证据且 capture 模式时起点为
// 当日（尚未捕获即缺口），observe 无证据则起点未知、coverage 明示 unknown。
function evidenceDays(captureDir){
 if(!fs.existsSync(captureDir))return [];
 const days=new Set();
 for(const n of fs.readdirSync(captureDir)){
  const m=/^(?:receipt|cohort|features|capture-attempt)-(\d{4}-\d{2}-\d{2})(?:-|\.json$)/.exec(n);
  if(m)days.add(m[1]);}
 return [...days].sort();
}
function expectedCaptureDays(config,check,mode){
 const calendar=Array.isArray(check.calendar)?check.calendar:[];
 if(!calendar.length||!check.asOf)return null;
 const evidence=evidenceDays(config.captureDir);
 const start=evidence.length?evidence[0]:(mode==='capture'?check.asOf:null);
 if(!start)return [];
 return calendar.filter(d=>d>=start&&d<=check.asOf);
}
function captureNextAction(coverage,check,mode){
 if(!coverage)return null;
 const missing=coverage.missingCaptureDays??[];
 if(coverage.partialCaptureDays?.length)return 'inspect-partial-capture';
 if(missing.length&&missing.at(-1)===check.asOf&&mode==='capture'&&check.status==='ready')
  return 'run-capture-apply';
 if(missing.length)return 'backfill-missing-capture-days-or-record-gap';
 if(coverage.attemptDays?.length)return 'retry-capture-after-source-fix';
 if(coverage.status!=='enumerated')return 'establish-capture-accumulation-start';
 return null;
}
function captureCoverageFor(config,check,mode,now){
 try{
  const r=inspectResearchChain({captureDir:config.captureDir,
   trackingDir:config.trackingDir,manifestFile:config.manifestFile,
   modelDir:config.modelDir},
   {now,expectedDays:expectedCaptureDays(config,check,mode)});
  return r.captureCoverage;
 }catch(e){
  return {expectedDays:null,capturedDays:null,missingCaptureDays:null,
   partialCaptureDays:[],attemptDays:[],
   status:'unknown-inspect-failed',reason:e.message};
 }
}
function inspectResult(config,now,check=null,mode='observe'){
 const r=inspectResearchChain({captureDir:config.captureDir,
  trackingDir:config.trackingDir,manifestFile:config.manifestFile,
  modelDir:config.modelDir},
  {now,expectedDays:check?expectedCaptureDays(config,check,mode):null});
 return {chainStatus:r.status,captureCoverage:r.captureCoverage,
  signalDays:r.signalDays,
  maturedH5Days:r.maturedH5Days,manifestDays:r.manifestDays,
  independentTradingDaysNeeded:r.independentTradingDaysNeeded,
  shadowModelVersion:r.shadowModelVersion??null};
}
function runProspectiveShadowResearch(config,now){
 // Automatic daily runs must use the same prospective/operator boundary as
 // strict watch. Missing bootstrap evidence is a wait, never permission to
 // inspect a fresh holdout and create an unregistered challenger.
 return shadowOnce({manifestFile:config.manifestFile,
  outputDir:config.modelDir,captureDir:config.captureDir,now,operatorMode:true,
  requirePreRegistration:true,autoRegisterCandidate:true});
}
function shadowNextAction(status){
 if(status==='skipped-auto-prereg-needs-sealed-history')
  return 'provide-sealed-prior-research-or-explicit-preregistration';
 if(status==='skipped-awaiting-preregistered-prefix-maturity')
  return 'await-preregistered-prefix-h5-maturity';
 if(['candidate-auto-preregistered','skipped-awaiting-post-prereg-signals']
    .includes(status))return 'await-signals-frozen-after-preregistration';
 if(['skipped-no-new-trial-holdout','skipped-awaiting-post-prereg-matured-days','skipped-insufficient-independent-h5-days'].includes(status))
  return 'await-independent-matured-h5-days';
 if(status==='skipped-model-no-change')return 'await-next-source-or-research-lineage';
 if(status==='skipped-global-trial-budget-exhausted')
  return 'await-global-trial-budget';
 return null;
}
function runDailyCycle(config,{mode='observe',apply=false,now=Date.now()}={}){
 validatePaths(config);
 if(!['capture','observe'].includes(mode)||typeof apply!=='boolean'||
    !Number.isSafeInteger(now)||now<=0)
  throw Error('模式必须为capture或observe，apply必须为显式布尔值');
 const check=checkSource(config,mode,now);
 if(check.status!=='ready'){
  let attempt=null;
  if(mode==='capture'&&apply&&['skip-source-observation-too-old','blocked-source-or-signal-evidence'].includes(check.status))
   attempt=recordCaptureAttempt(config,check,now);
  const coverage=captureCoverageFor(config,check,mode,now);
  return publicStatus('preflight',check.status,{
   sourceDay:check.asOf??null,
   blockedStages:check.failedStages??[],applied:false,
   captureCoverage:coverage,
   captureNextAction:captureNextAction(coverage,check,mode),
   captureAttemptRecorded:attempt?attempt.recorded:null});}
 if(!apply){const coverage=captureCoverageFor(config,check,mode,now);
  return publicStatus('preflight','preview-'+mode+'-ready',
  {sourceDay:check.asOf,signals:check.expectedSignals??null,
   selectedFactors:check.selectedFactors??[],
   archivedSignalDays:check.signalDays,applied:false,
   captureCoverage:coverage,
   captureNextAction:captureNextAction(coverage,check,mode)});}
 // Single orchestrator writer. The underlying modules have independent,
 // fail-closed locks and immutable event stores for interrupted restarts.
 // A stable kernel guard releases with the process. Never remove an old wx
 // sentinel or reuse it as the new guard: its owner cannot be inferred here.
 const lock=safeNew(path.join(path.dirname(config.manifestFile),'.factor-research-cycle.lock'));
 const stem=safeNew(path.join(path.dirname(lock),'.factor-research-cycle-kernel-v1')),guard=safeNew(stem+'.guard');
 const checkLegacy=()=>{
  try{fs.lstatSync(lock);}catch(e){if(e.code==='ENOENT')return;throw e;}
  throw Error('研究链上一运行尚未结束或旧版残留锁未核实');
 };
 checkLegacy();fs.mkdirSync(path.dirname(lock),{recursive:true,mode:0o700});safeNew(guard);
 const fd=acquireAccountGuard(stem,'研究链上一运行尚未结束');
 const opened=fs.fstatSync(fd);
 const checkLock=()=>{
  checkLegacy();safeNew(guard);
  const held=fs.fstatSync(fd),current=fs.lstatSync(guard);
  if(!held.isFile()||!current.isFile()||held.nlink!==1||current.nlink!==1||
     (held.mode&0o777)!==0o600||(current.mode&0o777)!==0o600||held.size!==0||current.size!==0||
     held.ino!==opened.ino||held.dev!==opened.dev||current.ino!==opened.ino||current.dev!==opened.dev)
   throw Error('研究链锁身份变化');
 };
 try{checkLock();}catch(e){fs.closeSync(fd);throw e;}
 const stages=[];
 const failure=(stage,e)=>{const error=new Error('研究链已停在'+stage+'，需检查部分私有归档并核实后重试: '+e.message);error.stage=stage;error.completedStages=stages;return error;};
 const phase=(stage,call)=>{
  const success=out=>{checkLock();stages.push({stage,status:out.status||'ok'});return out;};
  try{checkLock();const out=call();return out&&typeof out.then==='function'?out.then(success,e=>{throw failure(stage,e);}):success(out);}
  catch(e){throw failure(stage,e);}
 };
 let released=false;
 const release=()=>{if(released)return;released=true;try{checkLock();}finally{fs.closeSync(fd);}};
 try{
  phase('authorized-market-sync',()=>marketOnce({sourceFile:config.historyFile,outputFile:config.marketFile,mode:'sync',now}));
  if(mode==='capture')phase('immutable-eod-capture',()=>captureOnce({picksFile:config.picksFile,marketFile:config.marketFile,factorFile:config.factorsFile,outputDir:config.captureDir,now}));
  const maturity=phase('maturity-pinned-history',()=>maturityOnce({captureDir:config.captureDir,marketFile:config.marketFile,trackingDir:config.trackingDir,manifestFile:config.manifestFile,now}));
  phase('neutral-multihorizon-report',()=>neutralOnce({captureDir:config.captureDir,trackingDir:config.trackingDir,outDir:config.neutralDir,now}));
  const finish=shadow=>{
   if(shadow){if(shadow.candidateMethod==='ollama-native-structured'){stages.at(-1).modelName=shadow.modelName;stages.at(-1).modelDigest=shadow.modelDigest;}const nextAction=shadowNextAction(shadow.status);if(nextAction)stages.at(-1).nextAction=nextAction;
    if(Number.isSafeInteger(shadow.pendingPrefixDays)&&shadow.pendingPrefixDays>0)stages.at(-1).pendingPrefixDays=shadow.pendingPrefixDays;}
   const state=phase('read-only-chain-audit',()=>({status:'checked',...inspectResult(config,now,check,mode)}));
   return publicStatus('finished','research-cycle-completed-not-certified',{applied:true,sourceDay:check.asOf,stages,
    chainStatus:state.chainStatus,captureCoverage:state.captureCoverage,
    captureNextAction:captureNextAction(state.captureCoverage,check,mode),
    archivedSignalDays:state.signalDays,maturedH5Days:state.maturedH5Days,
    manifestDays:state.manifestDays,independentTradingDaysNeeded:state.independentTradingDaysNeeded,shadowModelVersion:state.shadowModelVersion});
  };
  if(maturity.maturedDays>=36){
   const shadow=phase('independent-shadow-model',()=>runProspectiveShadowResearch(config,now));
   if(shadow&&typeof shadow.then==='function')return shadow.then(finish).finally(release);
   const result=finish(shadow);release();return result;
  }
  stages.push({stage:'independent-shadow-model',status:'skipped-insufficient-matured-h5-days'});
  const result=finish(null);release();return result;
 }catch(e){release();throw e;}
}
module.exports={validatePaths,checkSource,runDailyCycle,expectedCaptureDays,captureNextAction,
 runProspectiveShadowResearch};
