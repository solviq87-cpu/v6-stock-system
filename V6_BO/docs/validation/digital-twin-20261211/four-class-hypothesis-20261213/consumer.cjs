'use strict';
// Opt-in DTL projection of the ORIGINAL verified journal. No K/forecast writer,
// model, producer, scheduler, trade permission or production strategy mutation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'../../../../..'),core=n=>require(path.join(ROOT,'V6_BO/src/core',n));
const S=core('research-workspace-store'),{withAccountLock}=core('account-process-lock');
const {classifyAnalysisReads}=core('research-storage-review');
const {workspaceStatisticalRows,commonCohorts,strategyCompetition}=core('evolution-research-statistics');
const {sourceObservation}=core('native-strategy-experiment'),{SYSTEMS}=core('independent-strategy-attribution');
const {validCalendar}=core('research-evaluation-protocol');
const METHOD='dtl54-four-class-hypothesis/non-adopted-v1',TYPE='dtl54-four-class-hypothesis-v1';
const FLAGS=Object.freeze({...S.FLAGS,canTrain:false,autoPromotion:false,productionApproved:false,
 sourceAuthenticated:false,effectVerified:false,statisticalIndependenceCertified:false});
const LIMITS=Object.freeze({events:2000,eventBytes:2*1024*1024,totalBytes:128*1024*1024});
const CLASSES=['selectedPositive','selectedNegative','rejectedPositive','rejectedNegative'];
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),isHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const stamp=x=>Number.isSafeInteger(x)&&x>0&&x<=Date.now();
const relative=(a,b)=>a===b||a.startsWith(b+path.sep);
function settingsFor(input={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['horizon','feeBps','slippageBps','sellTaxBps'].includes(k)))throw Error('四类假设配置字段无效');
 const v={horizon:5,feeBps:8,slippageBps:10,sellTaxBps:5,...input};
 if(![1,5,20,60].includes(v.horizon)||!['feeBps','slippageBps','sellTaxBps'].every(k=>typeof v[k]==='number'&&Number.isFinite(v[k])&&v[k]>=0&&v[k]<=1000))throw Error('四类假设配置超出原统计合同');
 return S.canonical(v);
}
function implementation(){return {method:METHOD,consumerSha256:hash(fs.readFileSync(__filename)),originalSourceFingerprint:sourceObservation().fingerprint};}
function sourceReceipt(root,asOf,settings){
 const r=S.readEventReceipt(root,{asOf}),events=r.rows,boundaries=new Set();
 for(const e of events){
  const d=e.data;if(e.kind!=='analysis'||!validCalendar(d.tradeDates))continue;
  const index=d.tradeDates.indexOf(d.tradeDate),target=index>=0?d.tradeDates[index+1+settings.horizon]:null;
  if(target){const due=Date.parse(target+'T15:10:00+08:00');if(Number.isSafeInteger(due)&&due<=asOf)boundaries.add(due);}
 }
 return {events,identity:{analysisPrefix:events.filter(e=>e.kind==='analysis').map(e=>({hash:e.hash,inputHash:e.inputHash,recordedAt:e.recordedAt,sequence:e.sequence})),
  passedOriginalMaturityBoundaries:[...boundaries].sort((a,b)=>a-b)},physicalEvents:r.records.length};
}
const memberKey=(r,system,version,runId)=>S.digest([r.symbol,r.signalDate,r.entryDate,r.exitDate,r.provider,r.horizon,r.scopeFingerprint,r.costFingerprint,system,version,runId]);
function derive(events,{asOf,settings}){
 // Caller cannot supply pre-labelled rows. They are always rebuilt by the original
 // scorecard from the selected immutable analysis prefix, with its gates/costs.
 const readClasses=classifyAnalysisReads(events),analyses=events.filter(e=>e.kind==='analysis');
 const admitted=analyses.filter(e=>readClasses.get(e.hash)?.numericalEvaluation==='available');
 const quarantined=analyses.filter(e=>readClasses.get(e.hash)?.numericalEvaluation!=='available');
 const rows=workspaceStatisticalRows(admitted,{asOf,...settings});
 const common=commonCohorts(rows,{asOf,horizon:settings.horizon});
 const competition=strategyCompetition(rows,{asOf,horizon:settings.horizon});
 const {hypotheses,unavailableGroups}=projectHypotheses(events,rows,common,competition);
 return {state:hypotheses.length?'unverified-candidates':'needs-data',reason:hypotheses.length?null:analyses.length?'NO_ELIGIBLE_REFERENCED_COMMON_COHORT':'NO_ANALYSIS_RECEIPTS',
  hypotheses,unavailableGroups,sourceAnalysisCount:analyses.length,admittedAnalysisCount:admitted.length,
  quarantinedAnalysisCount:quarantined.length,sourceReadQuarantine:quarantined.map(e=>({runId:e.hash,reasons:readClasses.get(e.hash)?.reasons??[]})),originalStatisticalRows:rows.length,
  originalCommonCandidates:common.candidateCount,commonMatureCandidates:competition.commonSamples,
  exclusions:common.exclusions,sourceExclusions:rows.sourceExclusions??null,
  uncertainty:'缺失、未知、未成熟、不可执行及缺成员共同样本沿原门禁排除，非四类失败样本'};
}
// Pure post-gate projection. The writable operations never accept injected rows,
// common groups or a replacement function; controls may inspect this pure mapper.
function projectHypotheses(events,rows,common,competition){
 const originals=new Map(events.map(e=>[e.hash,e])),indexed=new Map(),ambiguous=new Set();
 for(const r of rows){const k=memberKey(r,r.system,r.version,r.runId),old=indexed.get(k);if(old&&S.digest(old)!==S.digest(r))ambiguous.add(k);else indexed.set(k,r);}
 const hypotheses=[],unavailableGroups=[];
 for(const group of common.groups){
  const review=competition.groups.find(g=>g.id===group.id);
  if(!review){unavailableGroups.push({groupId:group.id,reason:'ORIGINAL_GROUP_REPORT_MISSING'});continue;}
  for(const system of SYSTEMS){
   const evidence=Object.fromEntries(CLASSES.map(k=>[k,[]])),flat={selected:[],rejected:[]};let invalid=false;
   for(const member of group.rows){
    const runId=member.evidence[SYSTEMS.indexOf(system)],k=memberKey({...member,...group},system,group.versions[system],runId),r=indexed.get(k),original=originals.get(runId);
    if(ambiguous.has(k)||!r||!isHash(runId)||!original||original.data.symbol!==member.symbol||original.data.provider!==group.provider||
     !isHash(r.entryOutcomeRunId)||!isHash(r.exitOutcomeRunId)||!originals.has(r.entryOutcomeRunId)||!originals.has(r.exitOutcomeRunId)) {invalid=true;break;}
    const reference={symbol:member.symbol,signalDate:member.signalDate,signalAt:r.signalAt,firstRecordedAt:r.recordedAt,
     originalVerdict:member.verdicts[system],runId,inputHash:original.inputHash,
     entryDate:member.entryDate,exitDate:member.exitDate,entryOutcomeRunId:r.entryOutcomeRunId,exitOutcomeRunId:r.exitOutcomeRunId,
     outcomeKnownAt:r.outcomeKnownAt,modeledNetReturnPct:member.netReturnPct,grossPriceReturnPct:member.priceReturnPct};
    const selected=member.verdicts[system]==='pass';
    if(member.netReturnPct===0)flat[selected?'selected':'rejected'].push(reference);
    else evidence[(selected?'selected':'rejected')+(member.netReturnPct>0?'Positive':'Negative')].push(reference);
   }
   if(invalid){unavailableGroups.push({groupId:group.id,system,reason:'ORIGINAL_MEMBER_REFERENCES_UNAVAILABLE'});continue;}
   const stats=review.systems.find(s=>s.system===system),counts=Object.fromEntries(CLASSES.map(k=>[k,evidence[k].length]));
   if(!stats||CLASSES.some(k=>stats.outcomeReview[k]!==counts[k]))throw Error('原四类计数与成员引用不一致');
   const missingClassSupport=CLASSES.filter(k=>counts[k]===0),scope={groupId:group.id,system,version:group.versions[system],versions:group.versions,
    provider:group.provider,regime:group.regime,horizon:group.horizon,priceBasis:'unadjusted',costFingerprint:group.costFingerprint,scopeFingerprint:group.scopeFingerprint};
   const selected=counts.selectedPositive+counts.selectedNegative+flat.selected.length,rejected=counts.rejectedPositive+counts.rejectedNegative+flat.rejected.length;
   hypotheses.push({candidateId:S.digest({method:METHOD,scope,evidence,flat}),status:'unverified-hypothesis-candidate',scope,
    question:'该冻结系统通过与拒绝的正纸面后效比例是否存在差异，并能否在后续同合同新窗口中保持？',
    proposedTest:{endpoint:'positive-paper-outcome-fraction-selected-minus-rejected',direction:'two-sided-predeclared-not-picked-by-return',
     baseline:'same-common-candidate-set-version-environment-window-and-cost',futureValidationRequired:true,experimentRegistered:false},
    descriptiveContrast:{selectedCount:selected,rejectedCount:rejected,selectedPositiveFraction:selected?counts.selectedPositive/selected:null,
     rejectedPositiveFraction:rejected?counts.rejectedPositive/rejected:null,
     difference:selected&&rejected?counts.selectedPositive/selected-counts.rejectedPositive/rejected:null},
    fourClassCounts:counts,fourClassEvidence:evidence,flat,commonMatureCandidates:group.rows.length,
    classCoverage:missingClassSupport.length?'incomplete-four-class-support':'all-four-classes-observed',missingClassSupport,
    zeroMeaning:'非空合格共同样本内的计数0是观察零；不能证明全市场没有该类，也不补未知样本为0',
    originalSampleStatus:review.status,descriptiveOutcomeReview:stats.outcomeReview,
    selectedErrorCertified:false,rejectedErrorCertified:false,correctRejectionCertified:false,
    interpretation:'冻结系统pass/fail与共同纸面后效的描述性分组；不是实际推荐、券商成交、选股错误或因果效应认证',...FLAGS});
  }
 }
 return {hypotheses,unavailableGroups};
}
function deriveBudget(root,source,settings,fixed){
 // Upper bounds, not a new market/sample threshold. No rows are truncated.
 // The original global scope/cost is fixed in this call; each possible group
 // uses one vector of the four versions, a provider and a regime.
 const receipt=S.readEventReceipt(root),classes=classifyAnalysisReads(source.events),versions=new Map(),providerRegimes=new Set(),quarantine=[];
 let analyses=0,slots=0;
 for(const e of source.events){if(e.kind!=='analysis')continue;analyses++;
  if(classes.get(e.hash)?.numericalEvaluation!=='available'){quarantine.push({runId:e.hash,reasons:classes.get(e.hash)?.reasons??[]});continue;}
  providerRegimes.add(S.digest([e.data.provider,e.data.regime||'unknown']));
  for(const s of e.data.systems||[]){if(!SYSTEMS.includes(s.id))continue;slots++;
   if(!versions.has(s.id))versions.set(s.id,new Set());versions.get(s.id).add(typeof s.version==='string'?s.version:'');}
 }
 let vectors=providerRegimes.size;
 for(const system of SYSTEMS)vectors=Math.min(analyses||0,vectors*(versions.get(system)?.size||0));
 const possibleHypotheses=Math.min(analyses,vectors)*SYSTEMS.length;
 const bytes=x=>Buffer.byteLength(JSON.stringify(S.canonical(x)));
 const envelope=bytes({sourceSnapshot:source.identity,implementation:fixed,settings,sourceReadQuarantine:quarantine})+32768;
 const maximumOutputBytes=envelope+slots*2048+possibleHypotheses*16384;
 return {ok:receipt.rows.length+1<=LIMITS.events&&maximumOutputBytes<=LIMITS.eventBytes&&receipt.bytes+maximumOutputBytes<=LIMITS.totalBytes,
  stage:'before-original-statistical-projection',possibleSystemMembers:slots,possibleHypotheses,maximumOutputBytes,
  existingEvents:receipt.rows.length,storedBytes:receipt.bytes,limits:LIMITS,meaning:'conservative complete-output bound, not actual full-journal or market qualification; never truncates input'};
}
function eventBudget(root,data){
 const r=S.readEventReceipt(root),reserve=Buffer.byteLength(JSON.stringify(S.canonical(data)))+4096;
 return {ok:r.rows.length+1<=LIMITS.events&&reserve<=LIMITS.eventBytes&&r.bytes+reserve<=LIMITS.totalBytes,
  events:r.rows.length,storedBytes:r.bytes,eventReserveBytes:reserve,limits:LIMITS};
}
function makeHypothesisOperations({workspaceRoot,journalRoot,settings={}}={}){
 const input=S.privateRoot(workspaceRoot),output=S.privateRoot(journalRoot),config=settingsFor(settings);
 if(relative(input,ROOT)||relative(output,ROOT)||relative(input,output)||relative(output,input))throw Error('原证据与候选日志须在程序树外并且彼此独立');
 const fixed=implementation();let running=false;
 const checkVersion=()=>{if(S.digest(implementation())!==S.digest(fixed))throw Error('假设消费者源码变化，请重启，未复用旧身份');};
 function runOnce({asOf=Date.now()}={}){
  if(!stamp(asOf))throw Error('假设证据截至时点无效');
  if(running)return {updated:false,reason:'busy',...FLAGS};running=true;
  try{S.privateRoot(output,true);return withAccountLock(output+'.dtl54-hypotheses',()=>{
   checkVersion();const source=sourceReceipt(input,asOf,config),identity=S.digest({method:METHOD,implementation:fixed,source:source.identity,settings:config});
   const same=()=>{checkVersion();if(S.digest(sourceReceipt(input,asOf,config).identity)!==S.digest(source.identity))throw Error('原证据前缀在处理期间变化，未发布候选');return true;};
   const requestId='dtl54_'+identity,old=S.readEvents(output).find(e=>e.requestId===requestId);
   if(old){if(old.kind!=='diagnostic'||old.data.type!==TYPE||old.data.identity!==identity)throw Error('旧候选身份冲突');
    const confirmed=S.appendEvent(output,old.kind,old.data,{requestId,now:old.recordedAt,beforeCommit:same});
    return {updated:false,reused:true,eventHash:confirmed.hash,requestedAsOf:asOf,result:confirmed.data,...FLAGS};}
   const upper=deriveBudget(output,source,config,fixed);if(!upper.ok)return {updated:false,reason:'capacity-backpressure',durable:false,budget:upper,statisticalProjectionCalls:0,...FLAGS};
   const projection=derive(source.events,{asOf,settings:config}),data={type:TYPE,method:METHOD,identity,asOf,settings:config,implementation:fixed,
    sourceSnapshot:source.identity,...projection,knowledgeIndexed:false,forecastProblemRegistered:false,formalReportConnected:false,...FLAGS};
   const budget=eventBudget(output,data);if(!budget.ok)return {updated:false,reason:'capacity-backpressure',durable:false,budget,...FLAGS};
   const event=S.appendEvent(output,'diagnostic',data,{requestId,beforeCommit:same,beforeCommitLocked:()=>{
    const fresh=eventBudget(output,data);if(!fresh.ok)throw Error('候选保存容量不足，原证据保留');return true;
   }});
   return {updated:true,reused:event.reused,eventHash:event.hash,result:event.data,...FLAGS};
  });}finally{running=false;}
 }
 function view({asOf=Date.now()}={}){
  if(!stamp(asOf))throw Error('假设查询截点无效');checkVersion();
  const current=sourceReceipt(input,asOf,config),rows=S.readEvents(output,{asOf}).filter(e=>e.kind==='diagnostic'&&e.data.type===TYPE);
  return {mode:TYPE,asOf,records:rows.slice(-50).reverse().map(e=>({eventHash:e.hash,recordedAt:e.recordedAt,
   sourceCurrent:S.digest(e.data.sourceSnapshot)===S.digest(current.identity)&&S.digest(e.data.implementation)===S.digest(fixed),result:e.data})),
   omitted:Math.max(0,rows.length-50),knowledgeIndexed:false,formalReportConnected:false,...FLAGS};
 }
 return {runOnce,view,status:()=>view(),automaticWatch:false,method:METHOD};
}
function main(args){
 if(args.length!==3||!['once','view','status'].includes(args[0]))throw Error('用法: consumer.cjs once|view|status <原私有workspace> <独立候选journal>');
 const ops=makeHypothesisOperations({workspaceRoot:args[1],journalRoot:args[2]});return args[0]==='once'?ops.runOnce():ops.view();
}
if(require.main===module){try{console.log(JSON.stringify(main(process.argv.slice(2)),null,2));}catch{console.error('四类假设原件、权限边界或保存核验失败；未写正式策略/知识/预测');process.exitCode=1;}}
module.exports={METHOD,TYPE,FLAGS,CLASSES,settingsFor,makeHypothesisOperations,derive,projectHypotheses,main};
