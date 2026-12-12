'use strict';
// Narrow receipt adapter for ONE already-published DTL independent failure.
// No market calculation, arbitrary-file importer, prediction or new store.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const S=require('./research-workspace-store'),K=()=>require('./research-knowledge-index');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const {writeImmutable}=require('./forward-tracking-store');
const MODE='dtl-ablation500-experiment-failure-v1',STATE='dtl-experiment-failure-source-state-v1';
const CASE=Object.freeze({id:'dtl-ablation500-20261212',sourceCommit:'e1e85c130e95005e0fed3c1382c8e0f478ba6b6c',
 symbol:'600000',provider:'tencent',priceBasis:'unadjusted',from:'2024-11-21',to:'2026-12-11',
 files:Object.freeze({
  plan:Object.freeze({bytes:1425,sha256:'64e08adb2baf33a069cc60b0a90aa38943447735dc54cf8ed9c158792e78f6f2'}),
  result:Object.freeze({bytes:617216,sha256:'7a8e7aeee3d507ab4b09e152fe8a38760cfd2e6aa63ea1189e0081f0d702dd34'}),
  independent:Object.freeze({bytes:9828,sha256:'3e23badddf57afd9d4695c00367d42a0397a3cc9d818464a50f6d3b8a38ddfec'}),
  receipt:Object.freeze({bytes:355,sha256:'fdc0741411da8243f8e864710cd4860c2e1fd6b27fa780a7c10ef7d6710cb238'})})});
const ROLES=Object.keys(CASE.files),EVIDENCE=S.digest(CASE);
const FLAGS={...S.FLAGS,canTrain:false,canPredict:false,decisionEligible:false,rankingAuthorized:false,
 sourceAuthenticityVerified:false,pointInTimeCertified:false,marketEffectVerified:false};
const policy={maxBytes:1024*1024,localOnly:true,rejectPublic:true,requireMode600:true};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const only=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k));
const fail=()=>{throw Object.assign(Error('原DTL失败证据、范围或时钟不符合固定合同'),{code:'DTL_FAILURE_EVIDENCE'});};
const sourceRequest='dtx_source_'+EVIDENCE,knowledgeRequest='dtx_knowledge_'+EVIDENCE;
function manifest(file){
 const r=readBoundedJsonEvidence(file,{...policy,maxBytes:16384}),m=r.data;
 if(!only(m,['schemaVersion','mode','caseId','sourceCommit','symbol','provider','priceBasis','from','to',
  'active','independentCompletedAt','marketEnvironment','files','requestId'])||m.schemaVersion!==1||m.mode!==MODE||
  ['caseId','sourceCommit','symbol','provider','priceBasis','from','to'].some(k=>m[k]!==CASE[k==='caseId'?'id':k])||
  typeof m.active!=='boolean'||m.independentCompletedAt!==null||m.marketEnvironment!=='unknown'||
  m.requestId!==undefined&&(!/^[A-Za-z0-9_-]{8,100}$/.test(m.requestId))||
  !Array.isArray(m.files)||m.files.length!==4||new Set(m.files.map(x=>x.role)).size!==4)fail();
 for(const f of m.files){
  const pin=CASE.files[f.role];
  if(!pin||!only(f,['role','path','bytes','sha256'])||f.bytes!==pin.bytes||f.sha256!==pin.sha256||
   typeof f.path!=='string'||!path.isAbsolute(f.path)||path.basename(f.path)!==f.role+'.json')fail();
 }
 return {...r,hash:sha(r.raw)};
}
function artifacts(m,workspaceRoot,diagnosticsRoot){
 return ROLES.map(role=>{
  const f=m.files.find(x=>x.role===role);
  if([workspaceRoot,diagnosticsRoot].some(root=>f.path===root||f.path.startsWith(root+path.sep)))fail();
  const r=readBoundedJsonEvidence(f.path,policy),pin=CASE.files[role];
  if(r.raw.length!==pin.bytes||sha(r.raw)!==pin.sha256)fail();
  return {role,...pin,encoding:'base64',data:r.raw.toString('base64')};
 });
}
function validateSource(e,events=[]){
 const d=e?.data;
 if(e?.kind!=='diagnostic'||e.requestId!==sourceRequest||!d||d.schemaVersion!==1||d.mode!==MODE||
  !only(d,['schemaVersion','mode','caseId','evidenceIdentity','asOf','registeredAt','sourceCommit','symbol','provider','priceBasis','from','to',
   'sourceFirstKnownAt','experimentCompletedAt','independentCompletedAt','marketEnvironment','artifacts',...Object.keys(FLAGS)])||
  d.caseId!==CASE.id||d.evidenceIdentity!==EVIDENCE||d.asOf!==e.recordedAt||d.registeredAt!==e.recordedAt||
  d.independentCompletedAt!==null||d.marketEnvironment!=='unknown'||
  ['sourceCommit','symbol','provider','priceBasis','from','to'].some(k=>d[k]!==CASE[k])||
  Object.entries(FLAGS).some(([k,v])=>d[k]!==v)||!Array.isArray(d.artifacts)||d.artifacts.length!==4||
  new Set(d.artifacts.map(x=>x.role)).size!==4)fail();
 const decoded={};
 for(const a of d.artifacts){
  const pin=CASE.files[a.role];
  if(!pin||!only(a,['role','bytes','sha256','encoding','data'])||a.bytes!==pin.bytes||a.sha256!==pin.sha256||a.encoding!=='base64'||typeof a.data!=='string')fail();
  const b=Buffer.from(a.data,'base64');
  if(b.length!==pin.bytes||b.toString('base64')!==a.data||sha(b)!==pin.sha256)fail();
  decoded[a.role]=JSON.parse(b.toString('utf8'));
 }
 const {plan,result,independent,receipt}=decoded;
 if(plan.sourceCommit!==CASE.sourceCommit||result.sourceCommit!==CASE.sourceCommit||receipt.sourceCommit!==CASE.sourceCommit||
  receipt.planSha256!==CASE.files.plan.sha256||receipt.resultSha256!==CASE.files.result.sha256||
  independent.resultSha256!==CASE.files.result.sha256||independent.comparisons!==3132||independent.differences!==65||
  d.sourceFirstKnownAt!==plan.sourceFirstKnownAt||d.experimentCompletedAt!==receipt.completedAt||
  !Number.isSafeInteger(d.experimentCompletedAt)||d.experimentCompletedAt>d.registeredAt||
  d.sourceFirstKnownAt>d.experimentCompletedAt)fail();
 if(events.some(n=>n.sequence>e.sequence&&n.kind==='diagnostic'&&n.data?.mode===STATE&&n.data.sourceId===e.hash))fail();
 return {type:'experiment-failure',identity:{caseId:CASE.id,symbol:CASE.symbol,provider:CASE.provider},
  sourceId:e.hash,sourceRevision:e.revision,sourceRecordedAt:e.recordedAt,sourceAsOf:d.asOf,sourceInputHash:e.inputHash,validUntil:null,
  summary:{symbol:CASE.symbol,provider:CASE.provider,priceBasis:CASE.priceBasis,tradeDate:null,
   assessment:'独立核验未通过',meaning:'原四反事实独验保留65处差异：1个谓词边界和64处统计传播，并非65个独立缺陷。仅供工程核验；不表示亏损、原生预测反例或策略失效，不作为交易、预测及训练依据。',
   systems:[],opposition:[],errors:[],caseId:CASE.id,from:CASE.from,to:CASE.to,marketEnvironment:'unknown',
   independentCompletedAt:null,sourceCommit:CASE.sourceCommit,comparisons:3132,differences:65,predicateDifferences:1,propagatedDifferences:64},
  references:[{kind:'experiment-failure',id:e.hash,inputHash:e.inputHash},
   ...ROLES.map(role=>({kind:'experiment-artifact',role,id:CASE.files[role].sha256,bytes:CASE.files[role].bytes}))]};
}
function createFailureImporter({workspaceRoot,manifestFile,diagnosticsRoot,beforeCommit,sourceGuard,dependencies={}}={}){
 if(typeof beforeCommit!=='function'||typeof sourceGuard!=='function')fail();
 const root=S.privateRoot(workspaceRoot),diagnostics=S.privateRoot(diagnosticsRoot);
 if(root===diagnostics||diagnostics.startsWith(root+path.sep)||root.startsWith(diagnostics+path.sep))fail();
 if(typeof manifestFile!=='string'||!path.isAbsolute(manifestFile)||
  [root,diagnostics].some(p=>manifestFile===p||manifestFile.startsWith(p+path.sep)))fail();
 const haltFile=path.join(diagnostics,'experiment-failure-halt.json');
 let stopped=fs.existsSync(haltFile),last=null;
 const dep={appendEvent:S.appendEvent,saveKnowledge:K().saveKnowledge,...dependencies};
 const allowed=()=>{sourceGuard();return beforeCommit()===true;};
 const read=()=>S.readEvents(root);
 const confirm=(e,guard=allowed)=>{
  const r=dep.appendEvent(root,e.kind,e.data,{requestId:e.requestId,now:e.recordedAt,beforeCommit:guard,
   beforeCommitLocked:c=>c.reused===true&&c.existing?.hash===e.hash});
  if(r.hash!==e.hash||r.reused!==true)fail();return r;
 };
 function capacity(count){
  const r=S.readEventReceipt(root);
  if(r.records.length+count>2000||r.bytes+count*2*1024*1024>128*1024*1024)
   throw Object.assign(Error('原失败知识导入容量背压'),{code:'DTL_FAILURE_CAPACITY'});
 }
 function runOnce(){
  if(stopped)return {status:'stopped',...FLAGS};
  let m,origin,sourceChanged=false;
  try{
   S.privateRoot(root,true);S.privateRoot(diagnostics,true);
   if(!allowed())throw Error('失败知识导入授权已变化');
   let events=read();origin=events.find(e=>e.requestId===sourceRequest);
   try{m=manifest(manifestFile);}catch(error){sourceChanged=true;throw error;}
   const existing=events.find(e=>e.requestId===knowledgeRequest);
   const errorId='dtx_error_'+m.hash;
   const guarded=()=>{
    if(!allowed())return false;
    try{
     const fresh=manifest(manifestFile);
     if(fresh.data.active!==m.data.active){sourceChanged=true;return false;}
     if(fresh.data.active)artifacts(fresh.data,root,diagnostics);
    }catch(error){sourceChanged=true;throw error;}
    return true;
   };
   if(!m.data.active){
    if(!existing)return {status:'inactive',...FLAGS};
    const current=K().readKnowledgeIndex(root).rows.find(r=>r.recordId===existing.hash);
    if(current.status==='withdrawn'){confirm(existing);return {status:'withdrawn',reused:true,...FLAGS};}
    capacity(2);
    dep.saveKnowledge(root,{action:'withdraw-knowledge',requestId:'dtx_withdraw_'+EVIDENCE,
     expectedRevision:events.filter(e=>e.kind==='diagnostic').length,value:{recordId:existing.hash}},
     {now:Date.now(),beforeCommit:guarded});
    return {status:'withdrawn',...FLAGS};
   }
   const savedFailure=events.find(e=>e.requestId===errorId);
   let rawArtifacts;
   try{rawArtifacts=artifacts(m.data,root,diagnostics);}catch(error){sourceChanged=true;throw error;}
   if(existing){
    confirm(origin,guarded);confirm(existing,guarded);
    const row=K().readKnowledgeIndex(root).rows.find(r=>r.recordId===existing.hash);
    return {status:'reused',knowledgeStatus:row.status,recordId:row.recordId,newRecords:0,...FLAGS};
   }
   if(savedFailure){confirm(savedFailure);return {status:'blocked',...FLAGS};}
   capacity(origin?2:3);
   if(!origin){
    const now=Date.now(),plan=JSON.parse(Buffer.from(rawArtifacts.find(a=>a.role==='plan').data,'base64')),
     receipt=JSON.parse(Buffer.from(rawArtifacts.find(a=>a.role==='receipt').data,'base64'));
    const data={schemaVersion:1,mode:MODE,caseId:CASE.id,evidenceIdentity:EVIDENCE,
     asOf:now,registeredAt:now,...Object.fromEntries(['sourceCommit','symbol','provider','priceBasis','from','to'].map(k=>[k,CASE[k]])),
     sourceFirstKnownAt:plan.sourceFirstKnownAt,experimentCompletedAt:receipt.completedAt,independentCompletedAt:null,
     marketEnvironment:'unknown',artifacts:rawArtifacts,...FLAGS};
    // Validate the exact immutable envelope before the original atomic append.
    validateSource({kind:'diagnostic',requestId:sourceRequest,recordedAt:now,data});
    origin=dep.appendEvent(root,'diagnostic',data,{requestId:sourceRequest,now,beforeCommit:guarded});
   }else confirm(origin,guarded);
   capacity(2);events=read();
   const previous=events.findLast(e=>e.kind==='diagnostic'&&e.data.mode==='research-knowledge-v1'&&
    e.data.operation==='record'&&e.data.source?.type==='experiment-failure'&&e.data.source.identity.caseId===CASE.id);
   const saved=dep.saveKnowledge(root,{action:'record-knowledge',requestId:knowledgeRequest,
    expectedRevision:events.filter(e=>e.kind==='diagnostic').length,
    value:{sourceId:origin.hash,previousId:previous?.hash??null,validUntil:origin.recordedAt+86400000}},
    {now:Date.now(),beforeCommit:guarded});
   return {status:'saved',sourceId:origin.hash,recordId:saved.hash,...FLAGS};
  }catch(error){
   if(error.code==='DTL_FAILURE_CAPACITY')return {status:'capacity-backpressure',...FLAGS};
   try{
    const events=read();
    if(sourceChanged&&origin&&!events.some(e=>e.data?.mode===STATE&&e.data.sourceId===origin.hash)){
     capacity(1);const now=Date.now();
     dep.appendEvent(root,'diagnostic',{schemaVersion:1,mode:STATE,sourceId:origin.hash,caseId:CASE.id,
      asOf:now,status:'unavailable',...FLAGS},{requestId:'dtx_state_'+origin.hash,now,beforeCommit:allowed});
    }
    const id='dtx_error_'+(m?.hash??S.digest({manifestFile}));
    if(!read().some(e=>e.requestId===id)){
     capacity(1);const now=Date.now();
     dep.appendEvent(root,'diagnostic',{mode:'dtl-experiment-failure-import-error-v1',asOf:now,code:'DTL_FAILURE_IMPORT_BLOCKED',...FLAGS},
      {requestId:id,now,beforeCommit:allowed});
    }
   }catch{
    stopped=true;
    try{writeImmutable(haltFile,JSON.stringify({mode:'dtl-experiment-failure-import-stopped-v1',at:Date.now(),code:'UNRECORDED_IMPORT_FAILURE'})+'\n');}catch{}
   }
   return {status:stopped?'stopped':'blocked',code:'DTL_FAILURE_IMPORT_BLOCKED',...FLAGS};
  }
 }
 return {runOnce:()=>{last=runOnce();return last;},status:()=>({stopped,last}),workspaceRoot:root};
}
module.exports={MODE,CASE,EVIDENCE,FLAGS,validateSource,createFailureImporter};
