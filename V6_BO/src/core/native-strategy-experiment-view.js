'use strict';
// Read the ORIGINAL journal and original archived reports. Never execute an
// evaluator, observe current code, recalculate a return, or mutate a record.
const S=require('./research-workspace-store');
const {REGISTER,RESULT,FAILED,PAUSED,RESUMED,projectDiagnostic,experimentLifecycle,archivePermissionSafe:permissionSafe,archiveReportReadable:reportReadable}=require('./native-strategy-experiment');
const flags={...S.FLAGS,historicalOnly:true,rankingAuthorized:false,autoPromotion:false,verifiedLive:false};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const idOK=x=>typeof x==='string'&&/^\w[\w-]{0,47}$/.test(x);
const sealed=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function queryOptions(value={}){
 if(!plain(value)||Object.keys(value).some(k=>!['asOf','experimentId','symbol','offset','limit','includeReport'].includes(k)))throw Error('实验历史查询参数无效');
 const q={asOf:Date.now(),offset:0,limit:20,includeReport:false,...value};
 if(!Number.isSafeInteger(q.asOf)||q.asOf<=0||q.asOf>Date.now()||
  !Number.isSafeInteger(q.offset)||q.offset<0||q.offset>2000||!Number.isSafeInteger(q.limit)||q.limit<1||q.limit>50||
  typeof q.includeReport!=='boolean'||q.experimentId!==undefined&&!idOK(q.experimentId)||
  q.symbol!==undefined&&(typeof q.symbol!=='string'||!/^\d{6}$/.test(q.symbol))||q.includeReport&&(!q.experimentId||q.offset!==0))
  throw Error('实验历史时点、分页、身份或完整报告选择无效');
 return q;
}
const knownScope=e=>plain(e.data.scope)&&Array.isArray(e.data.scope.symbols)&&e.data.scope.symbols.length>0&&e.data.scope.symbols.every(s=>typeof s==='string'&&/^\d{6}$/.test(s));
function projectExperimentHistory(events,options={}){
 const q=queryOptions(options);
 if(!Array.isArray(events)||events.length>2000)throw Error('实验历史超过原日志在线预算');
 const visible=events.filter(e=>e?.kind==='diagnostic'&&Number.isSafeInteger(e.recordedAt)&&e.recordedAt>0&&e.recordedAt<=q.asOf);
 const registrations=visible.filter(e=>e.data?.type===REGISTER),byHash=new Map(registrations.map(e=>[e.hash,e]));
 const ids=new Map(),terminals=new Map();
 for(const e of registrations)if(idOK(e.data.experimentId))ids.set(e.data.experimentId,(ids.get(e.data.experimentId)||0)+1);
 let orphanTerminalCount=0,orphanLifecycleCount=0;
 for(const e of visible.filter(e=>[RESULT,FAILED,PAUSED,RESUMED].includes(e.data?.type))){
  const reg=byHash.get(e.data.registrationId);
  if(!reg||!sealed(e.data.registrationId)||e.sequence<=reg.sequence||e.recordedAt<reg.recordedAt){
   if([RESULT,FAILED].includes(e.data.type))orphanTerminalCount++;else orphanLifecycleCount++;continue;
  }
  if(![RESULT,FAILED].includes(e.data.type))continue;
  if(!terminals.has(reg.hash))terminals.set(reg.hash,[]);terminals.get(reg.hash).push(e);
 }
 const unsupportedRecordCount=visible.filter(e=>typeof e.data?.type==='string'&&e.data.type.startsWith('native-strategy-experiment-')&&![REGISTER,RESULT,FAILED,PAUSED,RESUMED].includes(e.data.type)).length;
 const matchingIdentity=registrations.filter(e=>q.experimentId===undefined||e.data.experimentId===q.experimentId);
 const unresolvedScopeCount=q.symbol===undefined?0:matchingIdentity.filter(e=>!knownScope(e)).length;
 const all=matchingIdentity.filter(e=>q.symbol===undefined||knownScope(e)&&e.data.scope.symbols.includes(q.symbol)).sort((a,b)=>b.sequence-a.sequence);
 let selectedReport=null,selected=null;
 const rows=all.slice(q.offset,q.offset+q.limit).map(reg=>{
  const linked=terminals.get(reg.hash)||[],completed=linked.filter(e=>e.data.type===RESULT),failed=linked.filter(e=>e.data.type===FAILED);
  const lifecycle=experimentLifecycle(visible,reg);
  let status='registered-no-terminal-evidence',reason='原登记之后未见完整结果，不推断运行中、成功或失败原因';
  if(!idOK(reg.data.experimentId)||!sealed(reg.hash)){status='invalid-registration-identity';reason='原登记身份不可核对';}
  else if(ids.get(reg.data.experimentId)!==1){status='ambiguous-experiment-identity';reason='同一实验ID存在多个登记，保留冲突，不选择有利结果';}
  else if(!knownScope(reg)){status='registration-scope-unknown';reason='原登记证券范围缺失或无效，不能借当前股票池补齐';}
  else if(!permissionSafe(reg.data)||lifecycle.error==='contradictory-research-authority'){status='contradictory-research-authority';reason='原记录研究权限声明或时序缺失、冲突';}
  else if(completed.length>1||failed.length>1||completed.length&&failed.length){status='conflicting-terminal-evidence';reason='原完成/失败回执冲突，不覆盖或偏选';}
  else if(lifecycle.error){status='conflicting-lifecycle-evidence';reason='原暂停、恢复与完成回执身份或顺序冲突，不恢复或展示结果';}
  else if(failed.length){status='failed-stop-and-review';reason='原失败记录保留，不重新运行';}
  else if(completed.length){
   if(reportReadable(completed[0].data.report,reg.data,completed[0].data.matches)){status='archived-result-not-recomputed';reason='原完整报告只读展示，未按当前代码重算或认证收益';}
   else{status='stored-result-unavailable-or-contradictory';reason='原报告缺失、权限或冻结输入身份冲突，不用默认值补齐';}
  }
  else if(lifecycle.resume){status='resumed-no-terminal-evidence';reason='已见显式恢复回执，但未见完整结果；不推断运行中或自动重试';}
  else if(lifecycle.pause){status='paused-before-replay';reason='原冻结实验暂停在同步回放之前，需使用相同输入显式恢复';}
  const row={...projectDiagnostic(reg),status,reason,
   terminalCounts:{completed:completed.length,failed:failed.length},
   terminalReferences:linked.slice(0,3).map(e=>({id:e.hash,type:e.data.type,recordedAt:e.recordedAt})),omittedTerminalReferenceCount:Math.max(0,linked.length-3),
   lifecycleReferences:lifecycle.linked.filter(e=>[PAUSED,RESUMED].includes(e.data.type)).slice(0,3).map(e=>({id:e.hash,type:e.data.type,recordedAt:e.recordedAt})),
   resultId:status==='archived-result-not-recomputed'?completed[0].hash:null,
   sourceScope:'original-private-journal-visible-at-cutoff',reportValidity:'not-independently-assessed',...flags};
  if(q.experimentId&&all.length===1){selected=row;if(q.includeReport&&row.resultId)selectedReport=completed[0].data.report;}
  return row;
 });
 return {schemaVersion:1,mode:'native-experiment-history-readonly',asOf:q.asOf,
  status:all.length?'observed-stored-experiments':orphanTerminalCount||orphanLifecycleCount||unsupportedRecordCount||unresolvedScopeCount?'unresolved-experiment-evidence':'no-registration-evidence-at-cutoff',
  total:all.length,offset:q.offset,limit:q.limit,hasMore:q.offset+rows.length<all.length,
  orphanTerminalCount,orphanLifecycleCount,unsupportedRecordCount,unresolvedScopeCount,requestedSymbol:q.symbol??null,rows,selected,report:selectedReport,
  reportStatus:q.includeReport?selectedReport?'original-stored-report-not-recomputed':'unavailable-at-cutoff-or-conflicted':'not-requested',...flags};
}
function readNativeExperiment(root,options={}){
 const q=queryOptions(options),receipt=S.readEventReceipt(root,{asOf:q.asOf});
 return {...projectExperimentHistory(receipt.rows,q),storageAvailability:receipt.availability,
  visibleRecordCount:receipt.rows.length,configurationSource:'stored-registration-only',...flags};
}
function readExperimentConfig(value){
 if(!plain(value)||Object.keys(value).some(k=>!['root','experimentId','seed','portfolioConfig','action','asOf'].includes(k))||typeof value.root!=='string'||!idOK(value.experimentId))throw Error('只读实验配置需要私有目录和字符串实验ID');
 return readNativeExperiment(value.root,{experimentId:value.experimentId,includeReport:true,...(Object.hasOwn(value,'asOf')?{asOf:value.asOf}:{})});
}
module.exports={projectExperimentHistory,readNativeExperiment,readExperimentConfig};
