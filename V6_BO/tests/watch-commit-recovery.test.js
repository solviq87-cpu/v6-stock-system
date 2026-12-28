'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const modulePath=require.resolve('../src/core/fast-stock-watch');
const {createFastStockWatch}=require(modulePath);
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'watch-commit-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'fast-stock-watch.json');
 return {file,store:createFastStockWatch(file)};
}
for(const mode of ['create','replace','remove','rewrite']){
 test('watch commit refuses changed authority: '+mode,t=>{
  const {file,store}=fixture(t);
  if(mode!=='create')store.set('600276',true,'恒瑞医药');
  const next=JSON.stringify({schemaVersion:1,items:[{code:'600884',name:'杉杉股份'}]});
  const sync=fs.fsyncSync;
  let staged=false;
  t.mock.method(fs,'fsyncSync',fd=>{
   sync(fd);
   if(staged)return;
   staged=true;
   if(mode==='remove')return fs.unlinkSync(file);
   if(mode==='replace')fs.unlinkSync(file);
   fs.writeFileSync(file,next,{mode:0o600});
  });
  assert.throws(()=>store.set('688008',true,'澜起科技'),/watch changed/);
  assert.equal(staged,true);
  if(mode==='remove')assert.equal(fs.existsSync(file),false);
  else assert.equal(fs.readFileSync(file,'utf8'),next);
 });
}
test('watch never commits a payload its bounded reader cannot reopen',t=>{
 const {store}=fixture(t);
 const condition={direction:'above',price:12,approachDistance:0,expiresAt:1800000000000};
 for(let i=0;i<20;i++){
  const before=store.read();
  try{store.set(String(600000+i),true,'\u0001'.repeat(50),condition);}
  catch(e){assert.match(e.message,/watch size/);assert.deepEqual(store.read(),before);return;}
  assert.equal(store.read().length,i+1);
 }
 assert.fail('expected oversized escaped payload');
});
for(const point of ['stage','backup','rename','directory']){
 test('watch process killed after '+point+' recovers one complete generation',{skip:process.platform==='win32'},t=>{
  const {file,store}=fixture(t);
  const old=store.set('600276',true,'恒瑞医药');
  const child=spawnSync(process.execPath,['-e',`
   const fs=require('node:fs'),store=require(process.argv[1]).createFastStockWatch(process.argv[2]);
   function stop(at){if(process.argv[3]===at)process.kill(process.pid,'SIGKILL');}
   const {fsyncSync,linkSync,renameSync}=fs;
   fs.fsyncSync=fd=>{fsyncSync(fd);stop(fs.fstatSync(fd).isDirectory()?'directory':'stage');};
   fs.linkSync=(...args)=>{linkSync(...args);stop('backup');};
   const dataSync=fs.fdatasyncSync;
   fs.fdatasyncSync=fd=>{dataSync(fd);stop('backup');};
   fs.renameSync=(...args)=>{renameSync(...args);stop('rename');};
   store.set('600884',true,'杉杉股份');
  `,modulePath,file,point],{timeout:8000});
  assert.equal(child.signal,'SIGKILL',child.stderr.toString());
  const reopened=createFastStockWatch(file);
  const expected=['stage','backup'].includes(point)?old:old.concat({code:'600884',name:'杉杉股份'});
  assert.deepEqual(reopened.read(),expected);
  assert.deepEqual(reopened.set('600884',true,'杉杉股份'),old.concat({code:'600884',name:'杉杉股份'}));
  assert.equal(fs.statSync(file).mode&0o077,0);
 });
}
