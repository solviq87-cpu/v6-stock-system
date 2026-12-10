'use strict';
// Execution metadata for the original registered worker and immutable store.
// No request body, path, credential, account or model seed is copied here.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{AsyncLocalStorage}=require('node:async_hooks');
const {isMainThread,threadId,workerData}=require('node:worker_threads');
const {readBoundedEvidenceBytes}=require('./bounded-evidence-json');
const storage=new AsyncLocalStorage(),HASH=/^[a-f0-9]{64}$/,ID=/^[a-f0-9]{32}$/;
const ACTIONS=new Set(['home-account-read','daily-pick-read','radar-next-session-read','radar-strategy-cohort-read','daily-pick-freeze','daily-pick-producer-freeze','daily-pick-update','evolution','evolution-preferences','evolution-diagnostics','shortline','capital-background','deep-research','deep-import','deep-freeze','intelligence-research','intelligence-history-collect','intelligence-history-pending','intelligence-feedback','shortline-web-notices','shortline-public-market','shortline-manual-ledger','manual-loop','evidence-workbench','view','review','forecast','research-problem','settings']);
const PARAMS=new Set(['symbol','provider','asOf','now','day','tradeDate','historyDays','expectedRevision','revision','settingsAction','horizonDays','maxPositionPct','excludedSymbolCount','avoidSectorCount','unresolvedCount','nativeEvidenceKinds','eventKind','sourceRowCount']);
const NATIVE=new Set(['pythonEvidence','gptEvidence','fourteenEvidence','benchmarkEvidence','marketLinkageEvidence']);
const KINDS=new Set(['analysis','screen','preferences','preset','diagnostic','manual-loop','evolution-preferences','candidate-lifecycle']);
const settingsActions=new Set(['preferences','restore-preferences','save-preset','restore-preset']);
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(stable(v))).digest('hex');
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const own=(o,k)=>o&&typeof o==='object'?Object.getOwnPropertyDescriptor(o,k)?.value:undefined;
const hash=v=>typeof v==='string'&&HASH.test(v)?v:null;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(Date.parse(v+'T00:00:00Z')).toISOString().slice(0,10)===v;
function parameter(k,v){
 if(!PARAMS.has(k))return false;
 if(k==='symbol')return typeof v==='string'&&/^\d{6}$/.test(v);
 if(k==='provider')return ['auto','tencent','eastmoney','sina'].includes(v);
 if(k==='day'||k==='tradeDate')return day(v);
 if(k==='settingsAction')return settingsActions.has(v);
 if(k==='eventKind')return KINDS.has(v);
 if(k==='nativeEvidenceKinds')return Array.isArray(v)&&v.length<=5&&new Set(v).size===v.length&&v.every(x=>NATIVE.has(x));
 if(k==='maxPositionPct')return typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=100;
 if(k==='horizonDays')return [1,5,20,60].includes(v);
 if(k==='asOf'||k==='now')return Number.isSafeInteger(v)&&v>0&&v<=8e15;
 return Number.isSafeInteger(v)&&v>=0&&v<=1000000;
}
function pick(o,keys){const out={};for(const k of keys){const v=own(o,k);if(parameter(k,v))out[k]=v;}return out;}
function requested(p){
 const input=own(p,'input'),query=own(p,'query'),value=own(input,'value');
 const out={...pick(p,['symbol','day','asOf','now','historyDays']),...pick(query,['symbol','asOf']),...pick(input,['symbol','provider','expectedRevision','revision']),...pick(value,['horizonDays','maxPositionPct'])};
 if(parameter('settingsAction',own(input,'action')))out.settingsAction=input.action;
 for(const [name,key]of [['excludedSymbols','excludedSymbolCount'],['avoidSectors','avoidSectorCount'],['unresolved','unresolvedCount']]){
  const v=own(value,name);if(Array.isArray(v)&&v.length<=50)out[key]=v.length;
 }
 const native=own(input,'nativeEvidence');if(native&&typeof native==='object')out.nativeEvidenceKinds=Object.keys(native).filter(k=>NATIVE.has(k)).sort();
 return out;
}
const MODULES=[['worker','../server/research-workspace-job.js'],['metadata','research-job-metadata.js'],['store','research-workspace-store.js']];
const identity=s=>[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':');let cached=null;
function observeImplementation(){
 try{
  const files=MODULES.map(([id,name])=>({id,file:path.join(__dirname,name)}));
  const identities=files.map(x=>{const s=fs.lstatSync(x.file,{bigint:true});if(!s.isFile()||s.isSymbolicLink()||fs.realpathSync(x.file)!==x.file||s.size>1024n*1024n)throw Error();return identity(s);});
  const key=identities.join('|');
  // Reuse only while descriptor/path identity, size and nanosecond mtime/ctime
  // remain unchanged. Never serve the old fingerprint after a changed source.
  if(cached?.key===key)return cached.value;
  const modules=files.map((x,i)=>{const r=readBoundedEvidenceBytes(x.file,{maxBytes:1024*1024});if(identity(r.stat)!==identities[i])throw Error();return{id:x.id,sha256:crypto.createHash('sha256').update(r.raw).digest('hex')};});
  if(files.some((x,i)=>identity(fs.lstatSync(x.file,{bigint:true}))!==identities[i]))throw Error();
  for(const row of modules)Object.freeze(row);Object.freeze(modules);
  const value=Object.freeze({status:'observed-runtime-module-files',implementationFingerprint:digest(modules),modules});cached={key,value};return value;
 }catch{cached=null;return{status:'unavailable',implementationFingerprint:null,modules:[]};}
}
function withResearchExecution(p,fn){
 if(isMainThread||p!==workerData||p.__v6ResearchWorkspaceJob!==true||!ACTIONS.has(p.action))return fn();
 const trace=require('./runtime-trace').workerContext(),startedAt=Date.now();
 const worker={kind:'node-worker-thread',protocol:'research-workspace-job-v1',threadId,nodeVersion:process.version,
  traceId:ID.test(trace?.traceId||'')?trace.traceId:null,spanId:ID.test(trace?.spanId||'')?trace.spanId:null};
 const parameters=requested(p);if(parameters.nativeEvidenceKinds)Object.freeze(parameters.nativeEvidenceKinds);Object.freeze(parameters);
 const context={action:p.action,startedAt,worker,requested:parameters};
 context.jobId=digest({action:context.action,startedAt,worker});return storage.run(context,fn);
}
function createExecutionReceipt({kind,data,inputHash}){
 const c=storage.getStore();if(!c||!KINDS.has(kind)||!hash(inputHash))return null;
 const source=observeImplementation(),effective={...pick(data,['symbol','provider','asOf','tradeDate','horizonDays','maxPositionPct']),eventKind:kind};
 if(Array.isArray(data.rows)&&data.rows.length<=10000)effective.sourceRowCount=data.rows.length;
 const body={schemaVersion:1,scope:'research-workspace-worker-execution',capturedAt:Date.now(),job:{id:c.jobId,action:c.action,startedAt:c.startedAt},worker:{...c.worker},
  parameters:{scope:'allowlisted-actual-fields-only',completeRequestRecorded:false,requested:{...c.requested},effective},
  inputs:{observationHash:hash(data.observationHash),bundleHash:hash(data.bundleHash),requestFingerprint:hash(data.requestFingerprint)},outputDataHash:inputHash,
  source:{...source,runtimeReleaseSha:null,runtimeReleaseStatus:'unknown-no-verified-runtime-release-receipt'},
  randomness:{seed:null,status:'no-seed-in-registered-job-contract'}};
 const receipt={...body,fingerprint:digest(body)};
 if(Buffer.byteLength(JSON.stringify(receipt))>8192)throw Error('研究执行元数据超过上限');
 return receipt;
}
function readExecutionReceipt(value,{inputHash,asOf}={}){
 if(value==null)return{status:'unknown',receipt:null};
 try{
  const {fingerprint,...body}=value;
  if(Buffer.byteLength(JSON.stringify(value))>8192||!hash(fingerprint)||digest(body)!==fingerprint||body.schemaVersion!==1||body.scope!=='research-workspace-worker-execution'||
   !Number.isSafeInteger(body.capturedAt)||body.capturedAt<=0||!Number.isSafeInteger(body.job?.startedAt)||body.job.startedAt>body.capturedAt||!ACTIONS.has(body.job.action)||!hash(body.job.id)||
   body.worker?.kind!=='node-worker-thread'||body.worker.protocol!=='research-workspace-job-v1'||!Number.isSafeInteger(body.worker.threadId)||body.worker.threadId<=0||!/^v\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(body.worker.nodeVersion)||
   ![body.worker.traceId,body.worker.spanId].every(x=>x===null||ID.test(x))||body.parameters?.scope!=='allowlisted-actual-fields-only'||body.parameters.completeRequestRecorded!==false||
   Object.values(body.parameters).some(x=>x===undefined)||!['requested','effective'].every(k=>body.parameters[k]&&typeof body.parameters[k]==='object'&&!Array.isArray(body.parameters[k])&&Object.entries(body.parameters[k]).every(([k,v])=>parameter(k,v)))||
   !body.inputs||Object.keys(body.inputs).some(k=>!['observationHash','bundleHash','requestFingerprint'].includes(k))||Object.values(body.inputs).some(x=>x!==null&&!hash(x))||
   body.outputDataHash!==inputHash||!hash(body.outputDataHash)||body.source?.runtimeReleaseSha!==null||body.source.runtimeReleaseStatus!=='unknown-no-verified-runtime-release-receipt'||
   body.randomness?.seed!==null||body.randomness.status!=='no-seed-in-registered-job-contract')throw Error();
  if(!exact(body,['schemaVersion','scope','capturedAt','job','worker','parameters','inputs','outputDataHash','source','randomness'])||
   !exact(body.job,['id','action','startedAt'])||!exact(body.worker,['kind','protocol','threadId','nodeVersion','traceId','spanId'])||
   !exact(body.parameters,['scope','completeRequestRecorded','requested','effective'])||!exact(body.inputs,['observationHash','bundleHash','requestFingerprint'])||
   !exact(body.source,['status','implementationFingerprint','modules','runtimeReleaseSha','runtimeReleaseStatus'])||!exact(body.randomness,['seed','status'])||
   body.job.id!==digest({action:body.job.action,startedAt:body.job.startedAt,worker:body.worker}))throw Error();
  if(body.source.status==='observed-runtime-module-files'){
   if(!Array.isArray(body.source.modules)||body.source.modules.length!==3||body.source.modules.some((x,i)=>x.id!==MODULES[i][0]||!hash(x.sha256)||Object.keys(x).length!==2)||digest(body.source.modules)!==body.source.implementationFingerprint)throw Error();
  }else if(body.source.status!=='unavailable'||body.source.implementationFingerprint!==null||!Array.isArray(body.source.modules)||body.source.modules.length)throw Error();
  if(Number.isSafeInteger(asOf)&&body.capturedAt>asOf)return{status:'not-known-by-cutoff',receipt:null};
  return{status:'observed-local-worker',receipt:value};
 }catch{return{status:'invalid-execution-receipt',receipt:null};}
}
module.exports={withResearchExecution,createExecutionReceipt,readExecutionReceipt,observeImplementation};
