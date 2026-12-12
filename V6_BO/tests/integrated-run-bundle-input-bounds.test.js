'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
// Exercise the original public API in fresh children. A throwing evaluator spy
// proves rejection happened before any strategy/replay, directory or report.
const child=String.raw`
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const kind=process.argv[1],field=process.argv[2],dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-bundle-input-'));
const inputs={historyPath:path.join(dir,'history.json'),snapshotsPath:path.join(dir,'snapshots.json'),evidencePath:path.join(dir,'evidence.json')};
for(const p of Object.values(inputs))fs.writeFileSync(p,'{}');
const target=inputs[field],output=path.join(dir,'runs'),original={};let calls=0,mutated=false,error=null,parsedInput=null;
const evaluator=require.resolve('./V6_BO/src/core/unified-strategy-project');
require.cache[evaluator]={id:evaluator,filename:evaluator,loaded:true,exports:{runUnifiedStrategyProject(history,options){calls++;parsedInput={historyPath:history,snapshotsPath:options.snapshots,evidencePath:options.pythonEvidence}[field];throw Error('EVALUATION_STARTED');}}};
const {makeBundle}=require('./V6_BO/src/core/integrated-run-bundle');
const mutate=()=>{if(mutated)return;mutated=true;if(kind.startsWith('replace')){fs.renameSync(target,target+'.before');fs.writeFileSync(target,'{"different":true}');}else fs.appendFileSync(target,' ');};
const targets=p=>typeof p==='string'&&path.resolve(p)===target;
try{
 if(kind==='valid-utf8')fs.writeFileSync(target,JSON.stringify({note:'中文🚀\uFFFD',zero:0,unknown:null,nested:{usable:false}}));
 if(kind==='invalid-utf8')fs.writeFileSync(target,Buffer.concat([Buffer.from('{"value":"'),Buffer.from([255]),Buffer.from('"}')]));
 if(kind==='over-budget'){const fd=fs.openSync(target,'r+');try{fs.ftruncateSync(fd,30*1024*1024+1);}finally{fs.closeSync(fd);}}
 if(kind==='directory'){fs.unlinkSync(target);fs.mkdirSync(target);}
 if(kind.endsWith('after-stat'))for(const name of ['statSync','lstatSync']){
  original[name]=fs[name];fs[name]=function(p,...args){const value=original[name].call(this,p,...args);if(targets(p))mutate();return value;};
 }
 if(kind.endsWith('during-read')){
  original.readFileSync=fs.readFileSync;fs.readFileSync=function(p,...args){const value=original.readFileSync.call(this,p,...args);if(targets(p))mutate();return value;};
  original.openSync=fs.openSync;let targetFd;
  fs.openSync=function(p,...args){const fd=original.openSync.call(this,p,...args);if(targets(p))targetFd=fd;return fd;};
  original.readSync=fs.readSync;fs.readSync=function(fd,...args){const n=original.readSync.call(this,fd,...args);if(fd===targetFd&&n>0)mutate();return n;};
 }
 try{makeBundle({...inputs,outputRoot:output});}catch(e){error=e.message;}
 for(const [name,fn] of Object.entries(original))fs[name]=fn;
 console.log(JSON.stringify({kind,field,calls,error,mutated,parsedInput,outputExists:fs.existsSync(output)}));
}finally{for(const [name,fn] of Object.entries(original))fs[name]=fn;fs.rmSync(dir,{recursive:true,force:true});}
`;
for(const field of ['historyPath','snapshotsPath','evidencePath']){
 for(const kind of ['invalid-utf8','grow-after-stat','replace-after-stat','grow-during-read','replace-during-read','over-budget','directory']){
  test(`bundle ${field} rejects ${kind} before evaluation or archive creation`,()=>{
   const env={...process.env};delete env.V6_OPTIONAL_RESEARCH_FILE;
   const r=spawnSync(process.execPath,['--max-old-space-size=128','-e',child,kind,field],{cwd:root,env,encoding:'utf8',timeout:5000,maxBuffer:128*1024});
   assert.equal(r.error,undefined,r.error?.message);assert.equal(r.signal,null);assert.equal(r.status,0,r.stderr);
   const receipt=JSON.parse(r.stdout);
   assert.equal(receipt.calls,0,JSON.stringify(receipt));assert.equal(receipt.outputExists,false);
   const expected=kind==='invalid-utf8'?/UTF-8/:kind==='over-budget'?/30MiB|大小受限/:kind==='directory'?/普通.*文件/:/变化|修改/;
   assert.match(receipt.error||'',expected,JSON.stringify(receipt));
   if(kind.includes('stat')||kind.includes('read'))assert.equal(receipt.mutated,true);
  });
 }
 test(`bundle ${field} preserves legal UTF-8 and parsed values at the evaluator boundary`,()=>{
  const r=spawnSync(process.execPath,['--max-old-space-size=128','-e',child,'valid-utf8',field],{cwd:root,encoding:'utf8',timeout:5000,maxBuffer:128*1024});
  assert.equal(r.error,undefined,r.error?.message);assert.equal(r.signal,null);assert.equal(r.status,0,r.stderr);
  const receipt=JSON.parse(r.stdout);assert.equal(receipt.calls,1);assert.equal(receipt.error,'EVALUATION_STARTED');assert.equal(receipt.outputExists,false);
  assert.deepEqual(receipt.parsedInput,{note:'中文🚀\uFFFD',zero:0,unknown:null,nested:{usable:false}});
 });
}
