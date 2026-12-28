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
const {checkStage}=require('./factor-research-boundary');
const {adaptAuthorizedHistory}=require('./factor-authorized-market-bridge');
const {discoverCaptures,hash}=require('./factor-maturity-manifest');
const {inspectResearchChain}=require('./factor-chain-readiness');
const {planDtlIncrementalRerun,executeDtlIncrementalRerun}=require('./dtl-data-receipt-readiness');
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
function recordCaptureAttempt(config,check,now,statusOverride=null){
 const day=check.asOf||currentDay(now);
 const status=statusOverride||check.status;
 const body={schemaVersion:1,mode:'v6-factor-capture-attempt',signalDay:day,
  status,failedStages:check.failedStages??[],attemptedAt:now,canTrade:false};
 const file=path.join(config.captureDir,`capture-attempt-${day}-${status}.json`);
 fs.mkdirSync(config.captureDir,{recursive:true,mode:0o700});
 try{fs.writeFileSync(file,JSON.stringify({...body,integrity:hash(body)},null,2),{flag:'wx',mode:0o600});
  return {recorded:true,file};}
 catch(e){if(e.code!=='EEXIST')throw e;
  const existing=readJson(file);const {integrity,...rest}=existing;
  if(integrity!==hash(rest)||existing.signalDay!==day||existing.status!==status)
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
  const m=/^(?:receipt|cohort|features|capture-attempt|capture-gap)-(\d{4}-\d{2}-\d{2})(?:-|\.json$)/.exec(n);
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
// DTL 补跑闭环: 缺口识别 -> 恢复决策 -> 实际补跑 -> coverage 复验。
// 因果冻结只能补跑当日 (同日信号/因子/行情窗口内); 历史缺口回填即
// 用事后数据伪造当日冻结, 只能不可变落痕保留在分母中, 不得擦除。
function captureRecoveryPlan(coverage,check,mode){
 const empty={action:null,rerunDays:[],historicalGapDays:[],
  unrecordedGapDays:[],recordedGapDays:[],partialCaptureDays:[],
  blockedAttemptDays:[],remainingMissingDays:null};
 if(!coverage)return empty;
 const partial=[...(coverage.partialCaptureDays??[])];
 const recorded=[...(coverage.recordedGapDays??[])];
 if(coverage.status!=='enumerated'||!Array.isArray(coverage.missingCaptureDays))
  return {...empty,action:partial.length?'inspect-partial-capture'
   :'establish-capture-accumulation-start',partialCaptureDays:partial,
   recordedGapDays:recorded};
 const missing=[...coverage.missingCaptureDays];
 const asOf=check?.asOf??null;
 const rerunDays=asOf&&missing.includes(asOf)&&check.status==='ready'?[asOf]:[];
 const historical=missing.filter(d=>!asOf||d<asOf);
 const unrecorded=historical.filter(d=>!recorded.includes(d));
 // Attempt traces for days since captured are history, not a retry demand.
 const blocked=(coverage.attemptDays??[]).filter(a=>missing.includes(a.day));
 const action=partial.length?'inspect-partial-capture'
  :rerunDays.length?'run-capture-apply'
  :unrecorded.length?'record-historical-capture-gaps'
  :blocked.length?'retry-capture-after-source-fix'
  :historical.length?'historical-capture-gaps-recorded':null;
 return {action,rerunDays,historicalGapDays:historical,
  unrecordedGapDays:unrecorded,recordedGapDays:recorded,
  partialCaptureDays:partial,blockedAttemptDays:blocked,
  remainingMissingDays:missing};
}
function captureNextAction(coverage,check,mode){
 return captureRecoveryPlan(coverage,check,mode).action;
}
// 历史缺口不可变落痕: 幂等 (既有同内容返回 existing), 内容冲突 fail-closed。
// 落痕不改变 missingCaptureDays 分母, 只证明缺口已被决策保留而非遗忘。
function recordCaptureGaps(config,days,now){
 const recorded=[],existing=[];
 if(!days.length)return {recorded,existing};
 fs.mkdirSync(config.captureDir,{recursive:true,mode:0o700});
 for(const day of days){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('捕获缺口日期无效');
  const body={schemaVersion:1,mode:'v6-factor-capture-gap',signalDay:day,
   reason:'missed-causal-capture-window',recordedAt:now,canTrade:false};
  const file=path.join(config.captureDir,`capture-gap-${day}.json`);
  try{fs.writeFileSync(file,JSON.stringify({...body,integrity:hash(body)},null,2),
   {flag:'wx',mode:0o600});recorded.push(day);}
  catch(e){if(e.code!=='EEXIST')throw e;
   const prior=readJson(file);const {integrity,...rest}=prior;
   if(integrity!==hash(rest)||prior.mode!=='v6-factor-capture-gap'||
      prior.signalDay!==day||prior.reason!==body.reason)
    throw Error('既有捕获缺口记录完整性不一致');
   existing.push(day);}}
 return {recorded,existing};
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
   partialCaptureDays:[],attemptDays:[],recordedGapDays:[],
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
// DTL incremental rerun consumption at the original entry: preview only
// plans (zero dispatch); apply with explicit research-only admission
// actually invokes the registered original consumers and the per-key
// result/failure evidence rides on every status this run returns. Without
// dtlRerun the entry stays synchronous exactly as before.
function runDailyCycle(config,{mode='observe',apply=false,now=Date.now(),dtlRerun=null,recentMarket=null}={}){
 if(dtlRerun===null)
  return runDailyCycleInternal(config,{mode,apply,now,recentMarket},null);
 if(!dtlRerun||typeof dtlRerun!=='object'||Array.isArray(dtlRerun))
  throw Error('dtlRerun 必须为对象或 null');
 // Validate before any dispatch: an invalid config/mode must not consume.
 validatePaths(config);
 if(!['capture','observe'].includes(mode)||typeof apply!=='boolean'||
    !Number.isSafeInteger(now)||now<=0)
  throw Error('模式必须为capture或observe，apply必须为显式布尔值');
 const dispatch=apply
  ?executeDtlIncrementalRerun(dtlRerun)
  :Promise.resolve({status:'preview-plan-only',actualDispatch:false,
    plan:planDtlIncrementalRerun(dtlRerun.previous??null,dtlRerun.current),
    results:[],canTrade:false,researchOnly:true});
 return dispatch.then(dtlDispatch=>
  runDailyCycleInternal(config,{mode,apply,now,recentMarket},dtlDispatch));
}
function runDailyCycleInternal(config,{mode='observe',apply=false,now=Date.now(),recentMarket=null}={},dtlDispatch=null){
 validatePaths(config);
 if(!['capture','observe'].includes(mode)||typeof apply!=='boolean'||
    !Number.isSafeInteger(now)||now<=0)
  throw Error('模式必须为capture或observe，apply必须为显式布尔值');
 const check=checkSource(config,mode,now);
 // DTL recent-market consumer in the original daily entry: calendar only
 // from the authorized history check; snapshots are owner-supplied via
 // recentMarket (private config caller), absent => unknown gaps with a
 // concrete next action on every status this run returns.
 const recentMarketCoverage=projectRecentMarketCoverage({
  calendar:(Array.isArray(check.calendar)?check.calendar:[])
   .filter(d=>d>=(recentMarket?.windowStart||'2026-12-01')),
  snapshots:Array.isArray(recentMarket?.snapshots)?recentMarket.snapshots:[],
  windowStart:recentMarket?.windowStart||'2026-12-01',asOf:now});
 const recentFields={recentMarketCoverage,
  recentMarketNextAction:recentMarketCoverage.nextAction};
 if(check.status!=='ready'){
  let attempt=null;
  if(mode==='capture'&&apply&&['skip-source-observation-too-old','blocked-source-or-signal-evidence'].includes(check.status))
   attempt=recordCaptureAttempt(config,check,now);
  let coverage=captureCoverageFor(config,check,mode,now);
  // 恢复决策实际执行: apply 时历史缺口立即落痕保留 (当日缺口不落 gap,
  // 仍可同日修复源后补跑); 落痕后复验 coverage, 缺口不从分母消失。
  let gapsRecorded=null;
  if(apply&&mode==='capture'){
   const plan=captureRecoveryPlan(coverage,check,mode);
   if(plan.unrecordedGapDays.length){
    gapsRecorded=recordCaptureGaps(config,plan.unrecordedGapDays,now);
    coverage=captureCoverageFor(config,check,mode,now);}}
  const recovery=captureRecoveryPlan(coverage,check,mode);
  return publicStatus('preflight',check.status,{
   sourceDay:check.asOf??null,
   blockedStages:check.failedStages??[],applied:false,
   captureCoverage:coverage,
   captureNextAction:recovery.action,captureRecovery:recovery,
   captureGapsRecorded:gapsRecorded,dtlDispatch,...recentFields,
   captureAttemptRecorded:attempt?attempt.recorded:null});}
 if(!apply){const coverage=captureCoverageFor(config,check,mode,now);
  return publicStatus('preflight','preview-'+mode+'-ready',
  {sourceDay:check.asOf,signals:check.expectedSignals??null,
   selectedFactors:check.selectedFactors??[],
   archivedSignalDays:check.signalDays,applied:false,
   captureCoverage:coverage,dtlDispatch,
   captureNextAction:captureNextAction(coverage,check,mode),
   captureRecovery:captureRecoveryPlan(coverage,check,mode),...recentFields});}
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
  const success=out=>{
   checkLock();
   checkStage(stage,out);
   stages.push({stage,status:out.status||'ok'});
   return out;
  };
  try{checkLock();const out=call();return out&&typeof out.then==='function'?out.then(success).catch(e=>{throw failure(stage,e);}):success(out);}
  catch(e){throw failure(stage,e);}
 };
 let released=false;
 const release=()=>{if(released)return;released=true;try{checkLock();}finally{fs.closeSync(fd);}};
 const planBefore=captureRecoveryPlan(
  captureCoverageFor(config,check,mode,now),check,mode);
 // 阶段失败保留缺口: 当日未冻结时落 attempt 痕, 缺口仍在分母中待补跑;
 // 落痕本身失败不掩盖原始失败, 下一轮 coverage 仍会枚举该缺口。
 const recordFailureAttempt=e=>{
  if(mode!=='capture')return;
  try{if(!fs.existsSync(path.join(config.captureDir,
    `receipt-${check.asOf}.json`)))
   recordCaptureAttempt(config,check,now,
    'failed-'+String(e?.stage||'unknown').replace(/[^a-z0-9-]/gi,'-'));}
  catch{/* 原始失败优先 */}};
 try{
  phase('authorized-market-sync',()=>marketOnce({sourceFile:config.historyFile,outputFile:config.marketFile,mode:'sync',now}));
  if(mode==='capture')phase('immutable-eod-capture',()=>captureOnce({picksFile:config.picksFile,marketFile:config.marketFile,factorFile:config.factorsFile,outputDir:config.captureDir,now}));
  const maturity=phase('maturity-pinned-history',()=>maturityOnce({captureDir:config.captureDir,marketFile:config.marketFile,trackingDir:config.trackingDir,manifestFile:config.manifestFile,now}));
  phase('neutral-multihorizon-report',()=>neutralOnce({captureDir:config.captureDir,trackingDir:config.trackingDir,outDir:config.neutralDir,now}));
  const finish=shadow=>{
   if(shadow){if(shadow.candidateMethod==='ollama-native-structured'){stages.at(-1).modelName=shadow.modelName;stages.at(-1).modelDigest=shadow.modelDigest;}const nextAction=shadowNextAction(shadow.status);if(nextAction)stages.at(-1).nextAction=nextAction;
    if(Number.isSafeInteger(shadow.pendingPrefixDays)&&shadow.pendingPrefixDays>0)stages.at(-1).pendingPrefixDays=shadow.pendingPrefixDays;}
   let state=phase('read-only-chain-audit',()=>({status:'checked',...inspectResult(config,now,check,mode)}));
   // 补跑后复验: 历史缺口落痕保留后重算 coverage; 当日捕获后仍缺失
   // 说明捕获未真正落盘, fail-closed 不报完成。
   let gapsRecorded=null;
   const afterPlan=captureRecoveryPlan(state.captureCoverage,check,mode);
   if(afterPlan.unrecordedGapDays.length){
    gapsRecorded=recordCaptureGaps(config,afterPlan.unrecordedGapDays,now);
    state={...state,...inspectResult(config,now,check,mode)};}
   const recovery=captureRecoveryPlan(state.captureCoverage,check,mode);
   const verified=state.captureCoverage.status==='enumerated'&&
    state.captureCoverage.reconciled===true&&
    recovery.unrecordedGapDays.length===0&&
    (mode!=='capture'||!recovery.remainingMissingDays.includes(check.asOf));
   if(mode==='capture'&&!verified)
    throw failure('capture-recovery-verification',
     Error('补跑后 coverage 复验未通过, 当日缺口仍保留'));
   return publicStatus('finished','research-cycle-completed-not-certified',{applied:true,sourceDay:check.asOf,stages,dtlDispatch,...recentFields,
    chainStatus:state.chainStatus,captureCoverage:state.captureCoverage,
    captureNextAction:recovery.action,
    captureRecovery:{...recovery,planBefore:planBefore,verified,
     gapsRecorded},
    archivedSignalDays:state.signalDays,maturedH5Days:state.maturedH5Days,
    manifestDays:state.manifestDays,independentTradingDaysNeeded:state.independentTradingDaysNeeded,shadowModelVersion:state.shadowModelVersion});
  };
  if(maturity.maturedDays>=36){
   const shadow=phase('independent-shadow-model',()=>runProspectiveShadowResearch(config,now));
   if(shadow&&typeof shadow.then==='function')
   return shadow.then(finish).catch(e=>{recordFailureAttempt(e);throw e;}).finally(release);
   const result=finish(shadow);release();return result;
  }
  stages.push({stage:'independent-shadow-model',status:'skipped-insufficient-matured-h5-days'});
  const result=finish(null);release();return result;
 }catch(e){recordFailureAttempt(e);release();throw e;}
}
module.exports={validatePaths,checkSource,runDailyCycle,expectedCaptureDays,captureNextAction,
 captureRecoveryPlan,recordCaptureGaps,
 runProspectiveShadowResearch};

// DTL 09.a-f/h consumer, wired into runDailyCycle: recent-window market
// coverage over the authorized trading calendar from checkSource. Missing
// dimensions stay unknown (never interpolated or zero-filled); fund flow
// is only read from an explicit scoped net-flow field, never inferred
// from price/volume. Snapshots must carry source/licence scope, close
// scope, receipt hash and recordedAt; self-reported counts that exceed
// the declared universe, future calendar days, duplicates and intraday
// snapshots never become observed close structure. This projects
// coverage/facts only and certifies no source licence or conclusion.
function projectRecentMarketCoverage({calendar=[],snapshots=[],windowStart='2026-12-01',asOf=Date.now()}={}){
 const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&
  Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x;
 const fin=x=>typeof x==='number'&&Number.isFinite(x);
 const count=x=>Number.isSafeInteger(x)&&x>=0;
 const str=(x,n=160)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
 const hash64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 const stamp=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
 const base={schemaVersion:1,kind:'dtl-recent-market-coverage',originalConditions:['09.a','09.b','09.c','09.d','09.e','09.f','09.h'],
  windowStart,asOf,canTrade:false,canNotify:false,productionWeightsChanged:false,autoPromotion:false,
  sourceLicenceCertified:false,fundsInferredFromPrice:false,interpolation:false};
 if(!validDay(windowStart)||!stamp(asOf)||!Array.isArray(calendar)||calendar.length>500||
    !Array.isArray(snapshots)||snapshots.length>500||calendar.some(d=>!validDay(d)||d<windowStart)||
    new Set(calendar).size!==calendar.length||calendar.some((d,i)=>i>0&&d<=calendar[i-1]))
  return {...base,status:'invalid',reason:'calendar-or-window-invalid',days:[],denominator:0,
   nextAction:'provide-authorized-trading-calendar'};
 const asOfDay=currentDay(asOf);
 const futureCalendarDays=calendar.filter(d=>d>asOfDay);
 const expected=calendar.filter(d=>d<=asOfDay);
 const byDay=new Map(),duplicateDays=[];let invalidSnapshots=0;
 for(const s of snapshots){
  if(!s||typeof s!=='object'||Array.isArray(s)||!validDay(s.tradeDate)){invalidSnapshots++;continue;}
  if(byDay.has(s.tradeDate))duplicateDays.push(s.tradeDate);else byDay.set(s.tradeDate,s);}
 const dup=new Set(duplicateDays);
 const days=expected.map(day=>{
  const s=byDay.get(day);
  const unknown={tradeDate:day,status:'unknown',indexChangePct:null,advancers:null,decliners:null,flat:null,
   universeCount:null,limitUp:null,limitDown:null,brokenLimit:null,turnoverAmount:null,fundNetFlow:null,fundScope:null,
   complete:false};
  if(!s||dup.has(day))return {...unknown,reason:dup.has(day)?'duplicate-snapshot-identity':'snapshot-missing'};
  const closeAt=Date.parse(day+'T15:00:00+08:00');
  const originalClockInvalid=['firstKnownAt','availableAt','receivedAt','retrievedAt','sourceTimestamp','quoteAt']
   .some(k=>Object.hasOwn(s,k)&&s[k]!=null&&(!stamp(s[k])||s[k]>asOf||s[k]<closeAt||s[k]>s.recordedAt));
  const withdrawn=['retracted','withdrawn','revoked','sourceConflict','quoteSourceConflict','conflict'].some(k=>s[k]===true)||
   ['conflict','retracted','withdrawn','revoked','invalid'].includes(s.status);
  if(withdrawn||originalClockInvalid||!str(s.source)||!str(s.licenseScope)||s.snapshotScope!=='close'
     ||!hash64(s.receiptHash)||!stamp(s.knownAt)||!stamp(s.recordedAt)
     ||s.knownAt>asOf||s.recordedAt<s.knownAt||s.recordedAt>asOf
     ||s.knownAt<Date.parse(day+'T15:00:00+08:00')||!str(s.universeBasis))
   return {...unknown,reason:'source-licence-scope-receipt-or-known-at-invalid'};
  const row={...unknown,status:'observed',source:s.source,licenseScope:s.licenseScope,
   receiptHash:s.receiptHash,knownAt:s.knownAt,recordedAt:s.recordedAt,universeBasis:s.universeBasis,
   indexId:str(s.indexId,80)?s.indexId:null,
   indexChangePct:str(s.indexId,80)&&fin(s.indexChangePct)&&s.indexChangePct>=-100&&s.indexChangePct<=100?s.indexChangePct:null,
   advancers:count(s.advancers)?s.advancers:null,decliners:count(s.decliners)?s.decliners:null,
   flat:count(s.flat)?s.flat:null,universeCount:count(s.universeCount)&&s.universeCount>0?s.universeCount:null,
   limitUp:count(s.limitUp)?s.limitUp:null,limitDown:count(s.limitDown)?s.limitDown:null,
   brokenLimit:count(s.brokenLimit)?s.brokenLimit:null,
   turnoverAmount:fin(s.turnoverAmount)&&s.turnoverAmount>=0&&str(s.turnoverScope)&&str(s.turnoverUnit,40)?s.turnoverAmount:null,
   turnoverScope:fin(s.turnoverAmount)&&str(s.turnoverScope)?s.turnoverScope:null,
   turnoverUnit:fin(s.turnoverAmount)&&str(s.turnoverUnit,40)?s.turnoverUnit:null,
   fundNetFlow:fin(s.fundNetFlow)&&str(s.fundScope)?s.fundNetFlow:null,
   fundScope:fin(s.fundNetFlow)&&str(s.fundScope)?s.fundScope:null};
  const breadth=[row.advancers,row.decliners,row.flat];
  if(row.universeCount!=null&&((breadth.every(x=>x!=null)&&breadth.reduce((a,b)=>a+b,0)>row.universeCount)||
     [row.limitUp,row.limitDown,row.brokenLimit].some(x=>x!=null&&x>row.universeCount)||
     (row.limitUp!=null&&row.limitDown!=null&&row.limitUp+row.limitDown>row.universeCount)))
   return {...unknown,reason:'counts-exceed-declared-universe'};
  row.breadthCoveragePct=row.universeCount&&breadth.every(x=>x!=null)?
   100*breadth.reduce((a,b)=>a+b,0)/row.universeCount:null;
  row.complete=['indexChangePct','advancers','decliners','flat','universeCount',
   'limitUp','limitDown','turnoverAmount','fundNetFlow'].every(k=>row[k]!=null)
   &&row.breadthCoveragePct===100;
  return row;});
 const dims=['indexChangePct','advancers','decliners','flat','limitUp','limitDown','turnoverAmount','fundNetFlow'];
 const dimensionCoverage=Object.fromEntries(dims.map(k=>[k,{
  knownDays:days.filter(d=>d[k]!=null).length,denominator:days.length,
  unknownDays:days.filter(d=>d[k]==null).length}]));
 const completeDays=days.filter(d=>d.complete).length;
 return {...base,status:days.some(d=>d.status==='observed')?'descriptive-only':'unknown',
  denominator:days.length,observedDays:days.filter(d=>d.status==='observed').length,
  completeDays,futureCalendarDays,
  missingDays:days.filter(d=>d.reason==='snapshot-missing').map(d=>d.tradeDate),
  duplicateDays:[...dup],invalidSnapshots,
  ignoredSnapshots:snapshots.filter(s=>s&&validDay(s.tradeDate)&&!expected.includes(s.tradeDate)).length,
  dimensionCoverage,days,
  nextAction:!days.length?'await-authorized-calendar-sessions-in-window'
   :completeDays===days.length?'review-recent-market-coverage-with-dat-c'
   :'obtain-licensed-close-snapshots-for-missing-days-or-dimensions',
  limitations:['日历来自授权行情calendar；快照来源/许可范围由DAT/C声明，本层不认证来源许可或全市场完整性',
   '缺失维度保持unknown，不插值、不补零；资金流不由价格/成交量推断；盘中快照不冒充收盘结构',
   '覆盖投影不等于近期行情结论，验收待真实同窗原件与独立复核']};
}
module.exports.projectRecentMarketCoverage=projectRecentMarketCoverage;

// Optional private close evidence for the existing daily research driver.
// The file's actual bytes are pinned; declared receipt/licence/QS fields are
// retained as declarations, never promoted to independent certification.
function readCloseMarketResearchEvidence(filename,{asOf=Date.now(),includeOriginalMeasurements=false}={}){
 if(!Number.isSafeInteger(asOf)||asOf<946684800000||asOf>=4102444800000)throw Error('收盘研究时钟无效');
 let receipt;
 try{receipt=require('./bounded-evidence-json').readBoundedJsonEvidence(filename,
  {maxBytes:5*1024*1024,rejectPublic:true,localOnly:true,requireMode600:true});}
 catch{throw Error('私有收盘研究原件无法通过有界读取或权限核验');}
 const d=receipt.data;
 if(d?.schemaVersion!==1||d.mode!=='v6-dtl-close-market-research-evidence'||
  d.researchOnly!==true||d.canTrade!==false)throw Error('私有收盘研究原件合同无效');
 const coverage=projectRecentMarketCoverage({calendar:d.calendar,snapshots:d.snapshots,
  windowStart:d.windowStart??'2026-12-01',asOf});
 const unknownDays=coverage.days.filter(r=>r.status!=='observed').map(r=>r.tradeDate);
 const known=coverage.days.filter(r=>r.status==='observed');
 const regime=require('./observed-market-regime'),mechanism=require('./market-mechanism-risk');
 const uniform=(rows,key)=>rows.length>0&&rows.every(r=>r[key]!=null&&r[key]===rows[0][key]);
 const amountsComparable=uniform(known,'turnoverScope')&&uniform(known,'turnoverUnit')&&known[0].turnoverUnit==='CNY';
 const sessions=coverage.days.map(r=>({date:r.tradeDate,advancers:r.advancers,decliners:r.decliners,
  flat:r.flat,universeCount:r.universeCount,limitUp:r.limitUp,limitDown:r.limitDown,
  turnover:amountsComparable?r.turnoverAmount:null}));
 const extreme=mechanism.projectExtremeSessions(sessions,{thresholds:d.qs?.extremeThresholds??null});
 const rebound=unknownDays.length?{status:'unknown',classification:'unknown',reason:'market-days-missing'}:
  regime.projectReboundDeclineClassification({sessions:known.map(r=>({tradeDate:r.tradeDate,
   indexChangePct:r.indexChangePct,amount:amountsComparable?r.turnoverAmount:null,
   advancers:r.advancers,decliners:r.decliners,firstKnownAt:r.knownAt})),qs:d.qs?.reboundThresholds??null,asOf});
 const normalized=new Map(known.map(r=>[r.tradeDate,r]));
 const snapshots=Array.isArray(d.snapshots)?d.snapshots:[];
 const stateRows=[];let stateGap=false,definition=null;
 for(const day of coverage.days){
  const row=normalized.get(day.tradeDate),raw=snapshots.find(s=>s?.tradeDate===day.tradeDate),e=raw?.regimeEvidence;
  if(!row||!e||!regime.REGIMES.includes(e.regime)||typeof e.source!=='string'||!e.source.trim()||
   !/^[a-f0-9]{64}$/.test(e.definitionFingerprint||'')||!Number.isSafeInteger(e.knownAt)||
   e.knownAt<row.knownAt||e.knownAt>asOf||definition&&definition!==e.definitionFingerprint){stateGap=true;continue;}
  definition=e.definitionFingerprint;
  stateRows.push({date:day.tradeDate,knownAt:currentDay(e.knownAt),regime:e.regime});
 }
 const regimes=stateGap?{status:'unknown',reason:'original-regime-evidence-missing-or-inconsistent'}:
  regime.projectRegimeTransitions(stateRows,{tradeDates:coverage.days.map(r=>r.tradeDate),asOf:currentDay(asOf)});
 const commonBreadth=uniform(known,'universeBasis')&&known.every(r=>r.breadthCoveragePct===100);
 // The receipt hash identifies the declared snapshot version. It does not
 // authenticate the source; the private file itself is pinned separately.
 const receiptClockFields=['firstKnownAt','receivedAt','availableAt','retrievedAt','quoteAt','sourceTimestamp'];
 const originalClocks=(raw,knownTimestamp,recordedTimestamp)=>includeOriginalMeasurements?{
  knownTimestamp,recordedTimestamp,knownAtDay:currentDay(knownTimestamp),
  originalClocks:Object.fromEntries(receiptClockFields.filter(k=>raw?.[k]!=null).map(k=>[k,raw[k]]))}:{};
 const volumes=known.map(r=>({row:r,raw:snapshots.find(s=>s?.tradeDate===r.tradeDate)}));
 const measurement=(row,raw,value,scope,unit)=>({date:row.tradeDate,value,knownAt:currentDay(row.knownAt),
  source:row.source,version:row.receiptHash,scope,unit,
  ...originalClocks(raw,row.knownAt,row.recordedAt),
  ...(includeOriginalMeasurements?{receiptHash:row.receiptHash}:{})});
 const breadth=commonBreadth?volumes.map(({row,raw})=>measurement(row,raw,row.advancers/row.universeCount,row.universeBasis,'ratio')):[];
 const volumeComparable=volumes.length>0&&volumes.every(x=>Number.isFinite(x.raw?.volume)&&x.raw.volume>=0&&
  ['shares','lots'].includes(x.raw.volumeUnit)&&typeof x.raw.volumeScope==='string'&&x.raw.volumeScope.trim()&&
  x.raw.volumeUnit===volumes[0].raw.volumeUnit&&x.raw.volumeScope===volumes[0].raw.volumeScope);
 const volume=volumeComparable?volumes.map(({row,raw})=>measurement(row,raw,raw.volume,raw.volumeScope,raw.volumeUnit)):[];
 const dimensions={breadth,volume};
 // These series must come from explicit measurements in the accepted daily
 // snapshot. Neither a market proxy nor a threshold supplies a missing value.
 for(const dim of ['sector','coreStocks','strategySignals']){
  const rows=[];
  for(const {row,raw} of volumes){
   const e=raw?.recoveryDimensions?.[dim];
   if(!e||!Number.isFinite(e.value)||!Number.isSafeInteger(e.knownAt))continue;
   const close=Date.parse(row.tradeDate+'T15:00:00+08:00');
   const recorded=e.recordedAt??row.recordedAt;
   if(!Number.isSafeInteger(recorded)||recorded>row.recordedAt||e.knownAt<close||e.knownAt>recorded||
      receiptClockFields.some(k=>
       e[k]!=null&&(!Number.isSafeInteger(e[k])||e[k]<close||e[k]>recorded))||
      ['tradeDate','date'].some(k=>e[k]!==undefined&&e[k]!==row.tradeDate)||
      ![e.source,e.version,e.scope,e.unit].every(v=>typeof v==='string'&&v.trim()&&v.length<=160)||
      ['conflict','retracted','withdrawn','revoked','sourceConflict','quoteSourceConflict','synthetic','simulated','mock','fixture'].some(k=>e[k]===true)||
      ['conflict','retracted','withdrawn','revoked','invalid'].includes(e.status))continue;
   rows.push({date:row.tradeDate,knownAt:currentDay(e.knownAt),source:e.source,version:e.version,
    scope:e.scope,unit:e.unit,value:e.value,receiptHash:row.receiptHash,
    ...originalClocks(e,e.knownAt,recorded)});
  }
  if(rows.every(r=>r.scope===rows[0].scope&&r.unit===rows[0].unit&&r.source===rows[0].source))
   dimensions[dim]=rows;
 }
 const calendar=coverage.days.map(r=>r.tradeDate);
 const recovery=regime.projectRecoveryOrder({tradeDates:calendar,troughDate:d.qs?.troughDate,
  dimensions,thresholds:d.qs?.recoveryThresholds??{},asOf:currentDay(asOf)});
 const fundUnits=known.map(r=>snapshots.find(s=>s?.tradeDate===r.tradeDate)?.fundUnit);
 const fundsComparable=uniform(known,'fundScope')&&fundUnits.length>0&&fundUnits.every(u=>u==='CNY');
 const capital=regime.projectCapitalRecoveryOrder({tradeDates:calendar,troughDate:d.qs?.troughDate,
  capital:fundsComparable?{scope:known[0].fundScope,rows:known.map(r=>({tradeDate:r.tradeDate,
   netFlow:r.fundNetFlow,scope:r.fundScope,firstKnownAt:r.knownAt}))}:null,
  qs:d.qs?.capitalThresholds??null,asOf});
 const supplied=[d,...snapshots.filter(x=>normalized.has(x?.tradeDate))];
 const artificial=supplied.some(x=>['synthetic','simulated','mock','fixture'].some(k=>x[k]===true));
 const formed=regime.projectRecoveryResearchCandidate({recovery:artificial?null:recovery,
  capital:artificial?null:capital,declaration:d.qs?.recoveryDeclaration??null});
 // Internal original rerun consumer only. The normal daily research view
 // continues to expose the existing projections, never the measurement rows.
 const originalMeasurements=includeOriginalMeasurements?{dimensions,
  snapshots:Object.fromEntries(volumes.map(({row,raw})=>[row.tradeDate,{
   version:raw.version??raw.dataVersion??raw.sourceVersion??row.receiptHash,
   ...originalClocks(raw,row.knownAt,row.recordedAt)}])),
  eligible:!artificial&&!['retracted','withdrawn','revoked','conflict','sourceConflict','quoteSourceConflict'].some(k=>d[k]===true)&&
   !['conflict','retracted','withdrawn','revoked','invalid'].includes(d.status)}:null;
 return {schemaVersion:1,mode:d.mode,inputSha256:require('node:crypto').createHash('sha256').update(receipt.raw).digest('hex'),asOf,
  coverage,extreme,rebound,regimes,recovery,capital,
  recoveryCandidate:{status:formed.status,dimensions:formed.candidate?.dimensions??[],reason:formed.reason??null,evidenceFingerprint:formed.evidenceFingerprint??null},
  units:{turnoverComparable:amountsComparable,volumeComparable,fundsComparable},
  ...(originalMeasurements?{originalMeasurements}:{}),
  canTrade:false,canNotify:false,acceptanceClaimed:false,
  sourceAuthenticityVerified:false,qsRulingVerified:false};
}
module.exports.readCloseMarketResearchEvidence=readCloseMarketResearchEvidence;
