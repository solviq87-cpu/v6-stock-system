'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const repo=path.resolve(__dirname,'..');
if(process.argv[2]==='worker'){
 const [dir,id]=process.argv.slice(3);
 const S=require(path.join(repo,'src/core/research-workspace-store'));
 const W=require(path.join(repo,'src/core/research-workspace'));
 const {fixture}=require(path.join(repo,'tests/helpers/research-workspace-fixtures'));
 const append=S.appendEvent;
 // The parent uses the file's existence as the synchronization barrier.
 const publish=(suffix,value)=>{
  const file=path.join(dir,id+suffix);
  fs.writeFileSync(file+'.tmp',JSON.stringify(value));
  fs.renameSync(file+'.tmp',file);
 };
 S.appendEvent=(root,kind,data,options)=>{
  const {evaluationProtocol,...withoutProtocol}=data;
  publish('.ready.json',{registeredAt:evaluationProtocol?.registeredAt,
   codeVersion:data.codeVersion?.fingerprint,withoutProtocolHash:S.digest(withoutProtocol)});
  const deadline=Date.now()+10000;
  while(!fs.existsSync(path.join(dir,id+'.go'))){if(Date.now()>deadline)throw Error('review barrier timed out');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);}
  return append(root,kind,data,options);
 };
 let result;try{result={ok:true,...W.saveObservation(fixture(),{workspaceRoot:path.join(dir,'workspace')},{requestId:'same_original_capture'})};}
 catch(error){result={ok:false,message:error.message};}
 publish('.result.json',result);
}else{
 const test=require('node:test'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
 const wait=async filename=>{const deadline=Date.now()+12000;while(!fs.existsSync(filename)){if(Date.now()>deadline)throw Error('review child timed out');await new Promise(r=>setTimeout(r,10));}return JSON.parse(fs.readFileSync(filename,'utf8'));};
 test('same capture concurrently prepared before the lock should reuse the first frozen protocol',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-protocol-cross-review-'));
  const children=[];t.after(()=>{for(const c of children)c.kill();fs.rmSync(dir,{recursive:true,force:true});});
  const start=id=>children.push(spawn(process.execPath,[__filename,'worker',dir,id],{stdio:'ignore'}));
  start('first');const firstReady=await wait(path.join(dir,'first.ready.json'));
  start('second');const secondReady=await wait(path.join(dir,'second.ready.json'));
  assert.equal(firstReady.codeVersion,secondReady.codeVersion);assert.equal(firstReady.withoutProtocolHash,secondReady.withoutProtocolHash);
  assert.notEqual(firstReady.registeredAt,secondReady.registeredAt);
  fs.writeFileSync(path.join(dir,'first.go'),'release');const first=await wait(path.join(dir,'first.result.json'));
  fs.writeFileSync(path.join(dir,'second.go'),'release');const second=await wait(path.join(dir,'second.result.json'));
  assert.equal(first.ok,true);assert.equal(second.ok,true,second.message);assert.equal(second.reused,true);assert.equal(second.runId,first.runId);
 });
}
