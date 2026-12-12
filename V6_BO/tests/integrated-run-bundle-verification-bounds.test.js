'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const child=String.raw`
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const kind=process.argv[1],name=process.argv[2],dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-archive-bound-'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),json=x=>JSON.stringify(x,null,2)+'\n';
const invalidJSON=value=>{const [before,after]=json({...value,boundaryNote:'PLACEHOLDER_INVALID_BYTE'}).split('PLACEHOLDER_INVALID_BYTE');return Buffer.concat([Buffer.from(before),Buffer.from([255]),Buffer.from(after)]);};
const bundle=require('./V6_BO/src/core/integrated-run-bundle');
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const history={source:'fixture',asOf:dates.at(-1),splitDay:32,stocks:[{code:'000001',bars:dates.map((date,i)=>({date,open:10+i*.1,high:11+i*.1,low:9+i*.1,close:10+i*.1,volume:10000}))}]};
const input=path.join(dir,'history.json'),out=path.join(dir,'runs');fs.writeFileSync(input,json(history));
const made=bundle.makeBundle({historyPath:input,outputRoot:out});let archive=made.directory,target=path.join(archive,name),error=null,returned=null,mutated=false;
const originals={},originalAlloc=Buffer.alloc;
function mutate(){if(mutated)return;mutated=true;if(kind==='replace'){fs.renameSync(target,target+'.old');fs.writeFileSync(target,fs.readFileSync(target+'.old'));}else fs.appendFileSync(target,' ');}
function targets(p){return typeof p==='string'&&path.resolve(p)===target;}
try{
 if(kind==='invalid-utf8'){
  const value=JSON.parse(fs.readFileSync(target,'utf8'));
  fs.writeFileSync(target,invalidJSON(value));
  const manifest=JSON.parse(fs.readFileSync(path.join(archive,'manifest.json'),'utf8'));
  if(name==='history.json'){
   const report=JSON.parse(fs.readFileSync(path.join(archive,'report.json'),'utf8'));
   report.datasetFingerprint=sha(JSON.stringify(JSON.parse(fs.readFileSync(target,'utf8'))));fs.writeFileSync(path.join(archive,'report.json'),json(report));
  }
  for(const file of Object.keys(manifest.files)){const raw=fs.readFileSync(path.join(archive,file));manifest.files[file]={bytes:raw.length,sha256:sha(raw)};}
  const id=sha(json({schemaVersion:1,inputs:manifest.files,pythonScriptSha256:manifest.pythonExecution?.scriptSha256||null})).slice(0,24);manifest.runId=id;
  let manifestRaw=Buffer.from(json(manifest));
  if(name==='manifest.json')manifestRaw=invalidJSON(manifest);
  fs.writeFileSync(path.join(archive,'manifest.json'),manifestRaw);
  const next=path.join(out,id);if(next!==archive){fs.renameSync(archive,next);archive=next;target=path.join(archive,name);}
 }
 if(kind==='grow'||kind==='replace'){
  originals.readFileSync=fs.readFileSync;fs.readFileSync=function(p,...args){const raw=originals.readFileSync.call(this,p,...args);if(targets(p))mutate();return raw;};
  originals.openSync=fs.openSync;let fd;
  fs.openSync=function(p,...args){const value=originals.openSync.call(this,p,...args);if(targets(p))fd=value;return value;};
  originals.readSync=fs.readSync;fs.readSync=function(f,...args){const n=originals.readSync.call(this,f,...args);if(f===fd&&n>0)mutate();return n;};
 }
 if(kind.startsWith('budget-')){
  const virtualBytes=kind==='budget-above-64'?65*1024*1024:256*1024*1024+(kind==='budget-over-256'?1:0);
  originals.lstatSync=fs.lstatSync;fs.lstatSync=function(p,...args){const s=originals.lstatSync.call(this,p,...args);if(targets(p))s.size=BigInt(virtualBytes);return s;};
  originals.openSync=fs.openSync;let fd;
  fs.openSync=function(p,...args){const f=originals.openSync.call(this,p,...args);if(targets(p))fd=f;return f;};
  originals.fstatSync=fs.fstatSync;fs.fstatSync=function(f,...args){const s=originals.fstatSync.call(this,f,...args);if(f===fd)s.size=BigInt(virtualBytes);return s;};
  Buffer.alloc=function(size,...args){if(size===virtualBytes+1)throw Error('ARCHIVE_BUDGET_ADMITTED_WITHOUT_ALLOCATION');return originalAlloc.call(this,size,...args);};
 }
 if(kind==='single-capture-replay'){
  originals.openSync=fs.openSync;const counts=new Map();
  fs.openSync=function(p,...args){if(typeof p==='string'&&path.dirname(p)===archive){const n=(counts.get(p)||0)+1;counts.set(p,n);if(n>1)throw Error('ARCHIVE_REOPENED_AFTER_CAPTURE');}return originals.openSync.call(this,p,...args);};
 }
 if(kind==='ops-post-verify-replacement'){
  fs.writeFileSync(path.join(out,'operations-status.json'),json({schemaVersion:1,mode:'offline-continuous-research',canTrade:false,lastSummary:{runId:made.runId},lastSuccess:null}));
  const verify=bundle.verifyBundle;bundle.verifyBundle=function(...args){const checked=verify(...args);const file=path.join(archive,'report.json'),report=JSON.parse(fs.readFileSync(file,'utf8'));report.gate={eligible:true,blockers:[]};fs.writeFileSync(file,json(report));mutated=true;return checked;};
  try{returned=require('./V6_BO/src/core/continuous-research-ops').makeOperations({historyPath:input,outputRoot:out}).status().lastSummary;}finally{bundle.verifyBundle=verify;}
 }else try{returned=bundle.verifyBundle(archive,{replay:kind==='single-capture-replay',includeReport:['include-report','single-capture-replay'].includes(kind)});}catch(e){error=e.message;}
 for(const [key,fn]of Object.entries(originals))fs[key]=fn;
 Buffer.alloc=originalAlloc;
 const rawReport=JSON.parse(fs.readFileSync(path.join(archive,'report.json'),'utf8'));
 console.log(JSON.stringify({kind,name,error,mutated,accepted:returned!==null,hasReport:returned?Object.hasOwn(returned,'report'):false,gateEligible:kind==='ops-post-verify-replacement'?returned?.gate?.eligible:null,reportMatches:returned?.report?JSON.stringify(returned.report)===JSON.stringify(rawReport):null}));
}finally{for(const [key,fn]of Object.entries(originals))fs[key]=fn;Buffer.alloc=originalAlloc;fs.rmSync(dir,{recursive:true,force:true});}
`;
function run(kind,name='report.json'){
 const env={...process.env};delete env.V6_OPTIONAL_RESEARCH_FILE;
 const r=spawnSync(process.execPath,['--max-old-space-size=256','-e',child,kind,name],{cwd:root,env,encoding:'utf8',timeout:8000,maxBuffer:256*1024});
 assert.equal(r.error,undefined,r.error?.message);assert.equal(r.signal,null);assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
}
for(const name of ['manifest.json','history.json','snapshots.json','python-evidence.json','report.json']){
 for(const kind of ['grow','replace','invalid-utf8'])test(`archive verification rejects ${kind} in ${name}`,()=>{
  const r=run(kind,name);assert.equal(r.accepted,false,JSON.stringify(r));assert.match(r.error||'',kind==='invalid-utf8'?/UTF-8/:/变化|修改/,JSON.stringify(r));
  if(kind!=='invalid-utf8')assert.equal(r.mutated,true);
 });
}
test('archive report stays private by default and is returned only by explicit includeReport',()=>{
 assert.equal(run('default-report').hasReport,false);
 const r=run('include-report');assert.equal(r.hasReport,true,JSON.stringify(r));assert.equal(r.reportMatches,true);
});
test('operations consumes the same verified report even if its path changes after verification',()=>{
 const r=run('ops-post-verify-replacement');assert.equal(r.mutated,true);assert.equal(r.gateEligible,false,JSON.stringify(r));
});
test('archive verification preserves the explicit 256MiB budget without a large allocation',()=>{
 for(const kind of ['budget-above-64','budget-at-256'])assert.equal(run(kind,'manifest.json').error,'ARCHIVE_BUDGET_ADMITTED_WITHOUT_ALLOCATION');
 const over=run('budget-over-256','manifest.json');assert.equal(over.accepted,false);assert.match(over.error,/256MiB/);
});
test('hash checks, parsing and deterministic replay succeed from one capture per archive file',()=>{
 const r=run('single-capture-replay');assert.equal(r.error,null,JSON.stringify(r));assert.equal(r.accepted,true);assert.equal(r.reportMatches,true);
});
