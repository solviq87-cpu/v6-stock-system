'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {backup,restore}=require('../scripts/disaster-recovery');
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-recovery-owner-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const input=path.join(dir,'state.json');fs.writeFileSync(input,'synthetic-private-state');
 return {dir,input};
}
function creates(flags){return typeof flags==='string'?/[wax]/.test(flags):Boolean(flags&fs.constants.O_CREAT);}
const stateOutput=(file,flags)=>typeof file==='string'&&creates(flags)&&/^state\.json(?:\..*\.tmp)?$/.test(path.basename(file));
test('failed plain backup cleanup never removes a directory that replaced its own output',t=>{
 const {dir,input}=setup(t),dest=path.join(dir,'backup'),moved=path.join(dir,'owned-before-race');
 const open=fs.openSync;let injected=false,failure;
 t.mock.method(fs,'openSync',function(file,...args){
  if(!injected&&stateOutput(file,args[0])){
   injected=true;fs.renameSync(dest,moved);fs.mkdirSync(dest);fs.writeFileSync(path.join(dest,'foreign.txt'),'untouched');
   throw Object.assign(Error('synthetic write failure'),{code:'EIO'});
  }
  return open.call(fs,file,...args);
 });
 try{backup([input],dest);}catch(error){failure=error;}finally{t.mock.restoreAll();}
 assert.equal(injected,true);assert.ok(failure);assert.equal(fs.readFileSync(path.join(dest,'foreign.txt'),'utf8'),'untouched');
 assert.equal(fs.readFileSync(input,'utf8'),'synthetic-private-state');
});
test('failed plain restore cleanup never removes a directory that replaced its own stage',t=>{
 const {dir,input}=setup(t),saved=path.join(dir,'backup'),dest=path.join(dir,'out'),moved=path.join(dir,'owned-before-race');
 backup([input],saved);const open=fs.openSync,mkdir=fs.mkdirSync;let stage,injected=false,failure;
 t.mock.method(fs,'mkdirSync',function(file,...args){
  const result=mkdir.call(fs,file,...args);
  if(typeof file==='string'&&/^\.out\.restore-/.test(path.basename(file)))stage=path.join(dir,path.basename(file));
  return result;
 });
 t.mock.method(fs,'openSync',function(file,...args){
  if(!injected&&stage&&stateOutput(file,args[0])){
   injected=true;fs.renameSync(stage,moved);fs.mkdirSync(stage);fs.writeFileSync(path.join(stage,'foreign.txt'),'untouched');
   throw Object.assign(Error('synthetic write failure'),{code:'EIO'});
  }
  return open.call(fs,file,...args);
 });
 try{restore(saved,dest,{apply:true});}catch(error){failure=error;}finally{t.mock.restoreAll();}
 assert.equal(injected,true);assert.ok(failure);assert.equal(fs.readFileSync(path.join(stage,'foreign.txt'),'utf8'),'untouched');
 assert.equal(fs.existsSync(dest),false);
});
test('a late parent swap cannot redirect a plain backup into another existing directory',{skip:process.platform!=='linux'},t=>{
 const {dir,input}=setup(t),parent=path.join(dir,'target'),moved=path.join(dir,'owned-parent'),other=path.join(dir,'other'),dest=path.join(parent,'backup');
 fs.mkdirSync(parent);fs.mkdirSync(other);fs.mkdirSync(path.join(other,'backup'));fs.writeFileSync(path.join(other,'backup','foreign.txt'),'untouched');
 const open=fs.openSync;let injected=false,failure;
 t.mock.method(fs,'openSync',function(file,...args){
  if(!injected&&stateOutput(file,args[0])){injected=true;fs.renameSync(parent,moved);fs.symlinkSync(other,parent);}
  return open.call(fs,file,...args);
 });
 try{backup([input],dest);}catch(error){failure=error;}finally{t.mock.restoreAll();}
 assert.equal(injected,true);assert.ok(failure,'substituted parents cannot be reported as a successful backup');
 assert.deepEqual(fs.readdirSync(path.join(other,'backup')),['foreign.txt']);
 assert.equal(fs.readFileSync(path.join(other,'backup','foreign.txt'),'utf8'),'untouched');
});
test('a late parent swap cannot redirect a plain restore into a foreign staging path',{skip:process.platform!=='linux'},t=>{
 const {dir,input}=setup(t),saved=path.join(dir,'backup'),parent=path.join(dir,'target'),moved=path.join(dir,'owned-parent'),other=path.join(dir,'other'),dest=path.join(parent,'out');
 backup([input],saved);fs.mkdirSync(parent);fs.mkdirSync(other);
 const open=fs.openSync,mkdir=fs.mkdirSync;let stageName,injected=false,failure;
 t.mock.method(fs,'mkdirSync',function(file,...args){
  const result=mkdir.call(fs,file,...args);if(typeof file==='string'&&/^\.out\.restore-/.test(path.basename(file)))stageName=path.basename(file);return result;
 });
 t.mock.method(fs,'openSync',function(file,...args){
  if(!injected&&stageName&&stateOutput(file,args[0])){
   injected=true;fs.renameSync(parent,moved);fs.mkdirSync(path.join(other,stageName));
   fs.writeFileSync(path.join(other,stageName,'foreign.txt'),'untouched');fs.symlinkSync(other,parent);
  }
  return open.call(fs,file,...args);
 });
 try{restore(saved,dest,{apply:true});}catch(error){failure=error;}finally{t.mock.restoreAll();}
 assert.equal(injected,true);assert.ok(failure);
 assert.deepEqual(fs.readdirSync(path.join(other,stageName)),['foreign.txt']);
 assert.equal(fs.readFileSync(path.join(other,stageName,'foreign.txt'),'utf8'),'untouched');
 assert.equal(fs.existsSync(path.join(other,'out')),false);
});
test('a newly arrived empty restore target is not silently replaced as if it were the caller original target',t=>{
 const {dir,input}=setup(t),saved=path.join(dir,'backup'),dest=path.join(dir,'out');backup([input],saved);
 const mkdir=fs.mkdirSync;let foreign,injected=false,failure;
 t.mock.method(fs,'mkdirSync',function(file,...args){
  const result=mkdir.call(fs,file,...args);
  if(!injected&&typeof file==='string'&&/^\.out\.restore-/.test(path.basename(file))){
   injected=true;mkdir.call(fs,dest);foreign=fs.lstatSync(dest);
  }
  return result;
 });
 try{restore(saved,dest,{apply:true});}catch(error){failure=error;}finally{t.mock.restoreAll();}
 assert.equal(injected,true);assert.ok(failure);assert.equal(fs.lstatSync(dest).ino,foreign.ino);assert.deepEqual(fs.readdirSync(dest),[]);
});
test('plain backup and restore retain normal behavior when directory descriptors are unsupported',t=>{
 const {dir,input}=setup(t),saved=path.join(dir,'backup'),dest=path.join(dir,'restored'),open=fs.openSync;
 let denied=0,kernelPaths=0;
 t.mock.method(fs,'openSync',function(file,...args){
  if(typeof file==='string'&&file.startsWith('/proc/self/fd/'))kernelPaths++;
  if(typeof file==='string'&&fs.existsSync(file)&&fs.statSync(file).isDirectory()){
   denied++;throw Object.assign(Error('synthetic unsupported directory descriptor'),{code:'EPERM'});
  }
  return open.call(fs,file,...args);
 });
 try{assert.equal(backup([input],saved).files.length,1);assert.equal(restore(saved,dest,{apply:true}).restored,true);}
 finally{t.mock.restoreAll();}
 assert.ok(denied>0);assert.equal(kernelPaths,0);assert.equal(fs.readFileSync(path.join(dest,'state.json'),'utf8'),'synthetic-private-state');
});
for(const phase of ['stage','published'])test('plain restore rejects an unlisted member arriving during '+phase+' byte verification',{skip:process.platform!=='linux'},t=>{
 const {dir,input}=setup(t),saved=path.join(dir,'backup'),dest=path.join(dir,'out');backup([input],saved);
 const read=fs.readSync;let injected=false,failure;
 t.mock.method(fs,'readSync',function(fd,...args){
  const count=read.call(fs,fd,...args);let file;
  try{file=fs.readlinkSync('/proc/self/fd/'+fd);}catch{}
  const container=file&&path.dirname(file),name=container&&path.basename(container);
  if(!injected&&count&&path.basename(file||'')==='state.json'&&
    (phase==='stage'?/^\.out\.restore-/.test(name):container===dest)){
   injected=true;fs.writeFileSync(path.join(container,'unlisted.json'),'unexpected');
  }
  return count;
 });
 try{restore(saved,dest,{apply:true});}catch(error){failure=error;}finally{t.mock.restoreAll();}
 assert.equal(injected,true);assert.ok(failure,'unexpected members must invalidate the claimed complete restore');
 assert.equal(fs.existsSync(dest),false);assert.equal(fs.readFileSync(path.join(saved,'state.json'),'utf8'),'synthetic-private-state');
});
