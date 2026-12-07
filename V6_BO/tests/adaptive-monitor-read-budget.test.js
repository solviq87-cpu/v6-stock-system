'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {createAdaptiveMonitor}=require('../src/core/adaptive-research-monitor');
const {readLatestAdaptiveReport}=require('../src/server/adaptive-monitor-view');
const {fixture}=require('./helpers/adaptive-fixture');
async function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'adaptive-read-budget-'));fs.chmodSync(dir,0o700);
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const inputFile=path.join(dir,'input.json'),outputRoot=path.join(dir,'runs');fs.writeFileSync(inputFile,JSON.stringify(fixture(65)),{mode:0o600});
 const saved=await createAdaptiveMonitor({inputFile,outputRoot}).runOnce();
 return {dir,outputRoot,saved,index:path.join(outputRoot,'manifest.json'),report:path.join(outputRoot,'reports',saved.reportFile),
  read:()=>readLatestAdaptiveReport({outputRoot,now:Date.parse('2026-08-04T08:00:00Z')})};
}
function releaseSyntheticFifo(file){
 // Only release a reader left by the old-code counterexample; never write data.
 try{const fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_NONBLOCK);fs.closeSync(fd);}catch(e){if(!['ENXIO','ENOENT'].includes(e.code))throw e;}
}
test('original adaptive HTTP rejects a FIFO index or referenced report while concurrent backend reads remain available',{skip:process.platform==='win32',timeout:30000},async t=>{
 const x=await setup(t),{createFixture}=require('./helpers/v6-studio-fixture');
 const previous=process.env.V6_ADAPTIVE_RUNS_DIR;let server;
 try{process.env.V6_ADAPTIVE_RUNS_DIR=x.outputRoot;server=await createFixture({count:0});}
 finally{if(previous===undefined)delete process.env.V6_ADAPTIVE_RUNS_DIR;else process.env.V6_ADAPTIVE_RUNS_DIR=previous;}
 try{
  const initial=await server.request('/api/research/adaptive-latest');assert.equal(initial.status,200,initial.raw);assert.equal(initial.body.status,'verified');assert.equal(initial.body.reportFingerprint,x.saved.reportFingerprint);
  const warm=await server.request('/api/research/workspace');assert.equal(warm.status,200,warm.raw);assert.equal(warm.body.ok,true);
  for(const file of [x.index,x.report]){
   const before=fs.readFileSync(file);fs.unlinkSync(file);assert.equal(spawnSync('mkfifo',['-m','600',file]).status,0);
   try{
    const anonymous=await server.request('/api/research/adaptive-latest','GET',null,'');assert.equal(anonymous.body.locked,true);assert.equal(anonymous.body.result,undefined);
    const viewer=await server.request('/api/research/adaptive-latest','GET',null,server.viewerToken);assert.equal(viewer.body.locked,true);assert.equal(viewer.body.readOnly,true);assert.equal(viewer.body.result,undefined);
    const [read,alive]=await Promise.allSettled([server.request('/api/research/adaptive-latest'),server.request('/api/research/workspace')]);
    assert.equal(read.status,'fulfilled','the original adaptive HTTP reader must reject the FIFO before the request deadline');
    assert.equal(alive.status,'fulfilled','the malformed report must not block the backend event loop');
    assert.equal(read.value.status,422,read.value.raw);assert.equal(read.value.body.ok,false);assert.equal(read.value.body.status,'invalid');assert.equal(read.value.body.result,undefined);
    assert.equal(read.value.headers['cache-control'],'no-store');assert.equal(read.value.raw.includes(x.dir),false);
    assert.equal(alive.value.status,200,alive.value.raw);assert.equal(alive.value.body.ok,true);assert.equal(fs.lstatSync(file).isFIFO(),true,'the read leaves the abnormal retained entry unchanged');
   }finally{releaseSyntheticFifo(file);fs.unlinkSync(file);fs.writeFileSync(file,before,{mode:0o600});}
   const restored=await server.request('/api/research/adaptive-latest');assert.equal(restored.status,200,restored.raw);assert.equal(restored.body.reportFingerprint,x.saved.reportFingerprint);
  }
 }finally{await server.close();}
});
test('a growing adaptive index is rejected with a nonempty descriptor read bounded by its inspected size',async t=>{
 const x=await setup(t),before=fs.readFileSync(x.index),ino=fs.statSync(x.index).ino;
 const fstat=fs.fstatSync,read=fs.readSync;let injected=false,readBytes=0;
 t.mock.method(fs,'fstatSync',(fd,...args)=>{const st=fstat(fd,...args);if(!injected&&st.ino===ino){injected=true;fs.appendFileSync(x.index,' '.repeat(500000));}return st;});
 t.mock.method(fs,'readSync',(fd,...args)=>{const count=read(fd,...args);if(fstat(fd).ino===ino)readBytes+=count;return count;});
 const result=x.read();assert.equal(injected,true);assert.ok(readBytes>0,'the actual descriptor read must be observed');
 assert.ok(readBytes<=before.length+1,`read ${readBytes} bytes after inspecting ${before.length}; expected at most size+1`);
 assert.equal(result.ok,false);assert.equal(result.status,'invalid');assert.equal(result.result,undefined);
 t.mock.restoreAll();assert.equal(fs.statSync(x.index).size,before.length+500000,'no read-side repair or truncation');
});
test('same-size metadata changes during an adaptive read cannot publish an apparently verified snapshot',async t=>{
 const x=await setup(t),before=fs.readFileSync(x.index),ino=fs.statSync(x.index).ino,fstat=fs.fstatSync;let injected=false;
 assert.equal(before.at(-1),10);const changed=Buffer.from(before);changed[changed.length-1]=32;
 t.mock.method(fs,'fstatSync',(fd,...args)=>{const st=fstat(fd,...args);if(!injected&&st.ino===ino){injected=true;fs.writeFileSync(x.index,changed);fs.utimesSync(x.index,st.atime,new Date(st.mtimeMs+2000));}return st;});
 const result=x.read();assert.equal(injected,true);assert.equal(result.ok,false);assert.equal(result.status,'invalid');assert.equal(result.result,undefined);
 t.mock.restoreAll();assert.deepEqual(fs.readFileSync(x.index),changed,'the changed original bytes remain available for investigation');
});
