'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const cache=require('../src/strategy/persistent-research-cache');
const {snapshotInputs}=require('../src/server/research-disk-operations');
const {runWorkspaceJob}=require('../src/server/research-workspace-job');
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-disk-worker-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const codes=['600000'],cachedAt=Date.now()-1000;
 const rows=Array.from({length:40},(_,i)=>({date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),
  open:10,high:12,low:9,close:11,volume:1000}));
 const snapshot={rows,frequency:'1d',adjust:'qfq',receivedAt:cachedAt,finalized:true};
 const entries=snapshotInputs(codes,new Map(codes.map(code=>[code,snapshot])),new Map(codes.map(code=>[code,cachedAt])));
 return {root,codes,entries,action:'research-disk',operation:'save',workspaceRoot:path.join(root,'workspace')};
}
test('original admitted disk worker rechecks authority before publication and retains prior bytes',async t=>{
 const p=setup(t),file=path.join(p.root,'600000.json');
 assert.equal((await runWorkspaceJob(p,{authorize:()=>false})).httpStatus,403);
 assert.equal(fs.existsSync(file),false);
 const first=await runWorkspaceJob(p,{authorize:()=>true});
 assert.equal(first.saved.length,1);const before=fs.readFileSync(file),stat=fs.statSync(file);
 p.entries[0].cachedAt+=1;p.entries[0].snapshot.receivedAt+=1;p.entries[0].snapshot.name='later';
 let checks=0;
 const denied=await runWorkspaceJob(p,{authorize:()=>++checks<3});
 assert.equal(denied.ok,false);assert.equal(denied.httpStatus,403);assert.ok(checks>=3);
 assert.deepEqual(fs.readFileSync(file),before);assert.equal(fs.statSync(file).ino,stat.ino);
 assert.equal(fs.readdirSync(p.root).some(name=>name.endsWith('.tmp')),false);
});
test('cache receipt requires file and directory sync, with no publication on a failed file flush',t=>{
 const p=setup(t),entry=p.entries[0],events=[],originalSync=fs.fsyncSync,originalLink=fs.linkSync;
 fs.fsyncSync=fd=>{events.push(fs.fstatSync(fd).isDirectory()?'directory-sync':'file-sync');return originalSync(fd);};
 fs.linkSync=(...args)=>{events.push('publish');return originalLink(...args);};
 try{cache.store(p.root,{...entry,origin:'imported'},{beforeCommit:()=>true});}
 finally{fs.fsyncSync=originalSync;fs.linkSync=originalLink;}
 assert.deepEqual(events,['file-sync','publish','directory-sync']);
 const missing=path.join(p.root,'600001.json');
 fs.fsyncSync=()=>{throw Object.assign(Error('synthetic flush failure'),{code:'EIO'});};
 try{assert.throws(()=>cache.store(p.root,{...entry,code:'600001',origin:'imported'}),/flush failure/);}
 finally{fs.fsyncSync=originalSync;}
 assert.equal(fs.existsSync(missing),false);
 assert.equal(fs.readdirSync(p.root).some(name=>name.endsWith('.tmp')),false);
});
test('same-byte replay fsyncs the verified inode without writes or republication',t=>{
 const p=setup(t),entry={...p.entries[0],origin:'imported'},file=path.join(p.root,'600000.json');
 const first=cache.store(p.root,entry),before=fs.readFileSync(file),inode=fs.statSync(file).ino;
 const open=fs.openSync,close=fs.closeSync,sync=fs.fsyncSync,writeFile=fs.writeFileSync,write=fs.writeSync,link=fs.linkSync,rename=fs.renameSync;
 const active=new Map();let syncedFlags=null,fileSyncs=0,directorySyncs=0,writes=0,publications=0;
 fs.openSync=function(target,flags,...args){const fd=open.call(fs,target,flags,...args);if(typeof target==='string'&&path.resolve(target)===file)active.set(fd,flags);return fd;};
 fs.closeSync=function(fd){active.delete(fd);return close.call(fs,fd);};
 fs.fsyncSync=function(fd){
  if(active.has(fd)){fileSyncs++;syncedFlags=active.get(fd);}
  else if(fs.fstatSync(fd).isDirectory())directorySyncs++;
  return sync.call(fs,fd);
 };
 fs.writeFileSync=function(target,...args){if(active.has(target))writes++;return writeFile.call(fs,target,...args);};
 fs.writeSync=function(target,...args){if(active.has(target))writes++;return write.call(fs,target,...args);};
 fs.linkSync=(...args)=>{publications++;return link(...args);};
 fs.renameSync=(...args)=>{publications++;return rename(...args);};
 try{
  const replay=cache.store(p.root,entry);
  assert.equal(replay.hash,first.hash);assert.equal(fileSyncs,1);assert.equal(directorySyncs,1);
  assert.equal(writes,0);assert.equal(publications,0);
  if(process.platform==='win32')assert.ok(syncedFlags&fs.constants.O_RDWR,'Windows replay needs a writable handle solely for mandatory fsync');
  else assert.equal(syncedFlags&fs.constants.O_RDWR,0,'non-Windows retains the original read-only replay handle');
  assert.deepEqual(fs.readFileSync(file),before);assert.equal(fs.statSync(file).ino,inode);
 }finally{
  fs.openSync=open;fs.closeSync=close;fs.fsyncSync=sync;fs.writeFileSync=writeFile;fs.writeSync=write;fs.linkSync=link;fs.renameSync=rename;
 }
 let replaySyncFaults=0;
 fs.fsyncSync=function(fd){if(fs.fstatSync(fd).isFile()){replaySyncFaults++;throw Object.assign(Error('WB17_REPLAY_FILE_FSYNC'),{code:'EPERM'});}return sync.call(fs,fd);};
 try{
  assert.throws(()=>cache.store(p.root,entry),e=>e.code==='CACHE_PUBLICATION_UNCONFIRMED');
  assert.equal(replaySyncFaults,1,'the injected file flush fault must be reached without exposing its private marker');
 }finally{fs.fsyncSync=sync;}
 assert.deepEqual(fs.readFileSync(file),before);assert.equal(fs.statSync(file).ino,inode);
});

test('100 slow saves stay in the existing worker while main-loop timer and busy rejection progress',async t=>{
 const p=setup(t),preload=path.join(p.root,'synthetic-slow-storage.cjs');
 // Inject only into the test child's worker. No production flag, real provider,
 // network or account is involved. The original admission and worker run intact.
 fs.writeFileSync(preload,`if(!require('node:worker_threads').isMainThread){
  const c=require(${JSON.stringify(require.resolve('../src/strategy/persistent-research-cache'))}),store=c.store;
  c.store=(...args)=>{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5);return store(...args);};
 }`);
 const job=require.resolve('../src/server/research-workspace-job');
 const script=`const {runWorkspaceJob}=require(${JSON.stringify(job)}),p=JSON.parse(process.argv[1]);
 p.codes=Array.from({length:100},(_,i)=>String(600000+i));p.entries=p.codes.map(code=>({...p.entries[0],code}));
 let timer=false,finished=false;const task=runWorkspaceJob(p,{authorize:()=>true});
 setTimeout(()=>{timer=!finished;},20);
 Promise.all([task.then(result=>{finished=true;return result;}),runWorkspaceJob(p,{authorize:()=>true})]).then(([a,b])=>{
  if(a.saved?.length!==100||b.code!=='WORKSPACE_BUSY'||!timer)throw Error(JSON.stringify({a,b,timer}));
  process.stdout.write(JSON.stringify({saved:a.saved.length,mainTimerProgressed:timer,busy:b.code}));
 }).catch(e=>{console.error(e.message);process.exitCode=1;});`;
 const child=spawn(process.execPath,['--require',preload,'-e',script,JSON.stringify(p)],{stdio:['ignore','pipe','pipe']});
 let stdout='',stderr='';child.stdout.on('data',x=>stdout+=x);child.stderr.on('data',x=>stderr+=x);
 const timeout=setTimeout(()=>child.kill('SIGKILL'),15000);t.after(()=>{clearTimeout(timeout);if(child.exitCode===null)child.kill('SIGKILL');});
 const status=await new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));
 clearTimeout(timeout);assert.equal(status.code,0,stderr);assert.equal(status.signal,null);
 assert.deepEqual(JSON.parse(stdout),{saved:100,mainTimerProgressed:true,busy:'WORKSPACE_BUSY'});
 assert.equal(cache.list(p.root).length,100);
});

for(const initiallyExists of [false,true])test('directory sync failure preserves visible publication identity and stops later writes '+initiallyExists,t=>{
 const p=setup(t),originalSync=fs.fsyncSync,file=path.join(p.root,'600000.json');
 if(initiallyExists)cache.store(p.root,{...p.entries[0],origin:'imported'});
 const before=initiallyExists?fs.readFileSync(file):null;
 p.entries[0].cachedAt+=1;p.entries[0].snapshot.receivedAt+=1;p.entries[0].snapshot.name='new permitted bytes';
 p.codes.push('600001');p.entries.push({...p.entries[0],code:'600001'});
 fs.fsyncSync=fd=>{if(fs.fstatSync(fd).isDirectory())throw Object.assign(Error('synthetic directory failure'),{code:'EIO'});return originalSync(fd);};
 let out,retry;
 try{
  const run=require('../src/server/research-disk-operations').runDiskOperation;
  out=run(p,{beforeCommit:()=>true});
  retry=run(p,{beforeCommit:()=>true});
 }
 finally{fs.fsyncSync=originalSync;}
 assert.equal(out.ok,false);assert.equal(out.httpStatus,503);assert.equal(out.code,'CACHE_PUBLICATION_UNCONFIRMED');
 assert.equal(out.saved.length,0);assert.equal(out.published.length,1);assert.equal(out.published[0].durability,'unconfirmed');
 assert.equal(out.skipped[0].outcome,'publication-unconfirmed');assert.equal(out.skipped[1].outcome,'not-attempted');
 assert.equal(retry.ok,false);assert.equal(retry.code,'CACHE_PUBLICATION_UNCONFIRMED');assert.equal(retry.saved.length,0);
 assert.equal(retry.published[0].hash,out.published[0].hash);
 const raw=fs.readFileSync(file),packet=JSON.parse(raw);
 assert.equal(packet.payload.name,'new permitted bytes');assert.equal(packet.hash,out.published[0].hash);
 if(before)assert.notDeepEqual(raw,before);
 assert.equal(fs.existsSync(path.join(p.root,'600001.json')),false);
 assert.equal(fs.readdirSync(p.root).some(name=>name.endsWith('.tmp')),false);
 assert.doesNotMatch(JSON.stringify(out),/原缓存保留/);
 const inode=fs.statSync(file).ino,visible=fs.readFileSync(file);
 const recovered=require('../src/server/research-disk-operations').runDiskOperation(p,{beforeCommit:()=>true});
 assert.equal(recovered.ok,true);assert.equal(recovered.saved.length,2);
 assert.equal(fs.statSync(file).ino,inode);assert.deepEqual(fs.readFileSync(file),visible);
});

test('disk save validates every requested identity before committing even the first cache entry',t=>{
 const p=setup(t),second={...p.entries[0],code:'600001'};
 const {runDiskOperation}=require('../src/server/research-disk-operations');
 let writes=0;
 for(const entries of [[second],[],[p.entries[0],second],[p.entries[0],p.entries[0]]]){
  assert.throws(()=>runDiskOperation({...p,entries},{beforeCommit:()=>true,storage:{store(){writes++;}}}),/磁盘研究参数/);
 }
 assert.equal(writes,0);
});

test('explicit common session research trims leading rows only and refuses gaps or different closing dates',()=>{
 const run=require('../src/server/research-disk-operations').runDiskOperation;
 const dates=require('../src/core/research-calendar-source').readResearchCalendar({symbol:'000586',asOf:Date.parse('2026-12-17T16:00:00+08:00')}).tradeDates.filter(d=>d<='2026-12-17').slice(-45);
 const input={operation:'ledger',codes:['000586','002045'],commonWindow:true};
 const series=dates.map(date=>({date,open:10,close:10,high:11,low:9,volume:1000}));
 const execute=short=>run(input,{now:Date.parse('2026-12-17T16:00:00+08:00'),beforeCommit:()=>true,storage:{read:(_,symbol)=>({stock:{symbol,bars:symbol==='000586'?series:short}})}});
 const ok=execute(series.slice(5));
 assert.equal(ok.window.sessions,40);assert.equal(ok.window.from,dates[5]);
 assert.equal(execute(series.slice(5,-1)).ok,false);
 assert.equal(execute(series.slice(5).filter((b,i)=>i!==8)).ok,false);
});
test('after publication, a mismatched final file stops the batch without rewriting it',t=>{
 const p=setup(t),file=path.join(p.root,'600000.json');
 p.codes.push('600001');
 p.entries.push({...p.entries[0],code:'600001'});
 const original=fs.unlinkSync;
 let changed=false;
 fs.unlinkSync=(target,...args)=>{
  const result=original(target,...args);
  if(!changed&&target.endsWith('.tmp')&&fs.existsSync(file)){
   changed=true;
   fs.writeFileSync(file,'{}');
  }
  return result;
 };
 let result;
 try{result=require('../src/server/research-disk-operations').runDiskOperation(p,{beforeCommit:()=>true});}
 finally{fs.unlinkSync=original;}
 assert.ok(changed);
 assert.equal(result.code,'CACHE_PUBLICATION_UNCONFIRMED');
 assert.deepEqual(result.saved,[]);
 assert.deepEqual(result.skipped.map(x=>x.outcome),['publication-unconfirmed','not-attempted']);
 assert.equal(fs.readFileSync(file,'utf8'),'{}');
 assert.equal(fs.existsSync(path.join(p.root,'600001.json')),false);
});

test('C31 amount receipts retain CNY and distinguish a source report from a close estimate across disk',t=>{
 const p=setup(t),code=p.codes[0],input=p.entries[0],cachedAt=input.cachedAt;
 const {adaptMemoryResearch}=require('../src/strategy/cached-kline-adapter');
 const {cacheInputs}=require('../src/server/research-disk-operations');
 const k={...input.snapshot,src:'tx',volumeUnit:'lots',sharesPerLot:100,amountUnit:'CNY',
  amountMethod:'close-times-volume-estimate'};
 for(const r of k.rows)r.amount=1100000;
 const project=s=>cacheInputs([adaptMemoryResearch(code,s,{cachedAt}).stock])[0].lastAmount;
 const entry=snapshotInputs([code],new Map([[code,k]]),new Map([[code,cachedAt]]))[0];
 assert.deepEqual(project(k),{status:'estimate',method:k.amountMethod,yuan:null});
 const store=cache.createPersistentResearchCache(adaptMemoryResearch);
 store.store(p.root,{code,cachedAt,snapshot:entry.snapshot,origin:'imported'});
 const saved=JSON.parse(fs.readFileSync(path.join(p.root,code+'.json'))).payload;
 assert.equal(saved.amountUnit,'CNY');
 assert.deepEqual(project(saved),project(k));
 saved.rows.at(-1).amount++;
 assert.equal(project(saved).status,'conflict');
 assert.equal(project(saved).yuan,null);
 saved.src='em';saved.amountMethod='reported';
 assert.equal(project(saved).yuan,1100001);
 delete saved.amountUnit;
 assert.equal(project(saved).status,'unknown-unit');
 assert.equal(project(saved).yuan,null);
});

test('C31 older receipts accept recovered amount metadata without replacing any original row',t=>{
 const p=setup(t),entry=p.entries[0],code=entry.code;
 const store=cache.createPersistentResearchCache(require('../src/strategy/cached-kline-adapter').adaptMemoryResearch);
 const k=entry.snapshot;
 Object.assign(k,{src:'tx',volumeUnit:'lots',sharesPerLot:100});
 for(const r of k.rows)Object.assign(r,{amountMethod:'close-times-volume-estimate',amount:1100000});
 const write=()=>store.store(p.root,{...entry,origin:'imported'});
 const first=write();
 Object.assign(k,{amountUnit:'CNY',amountMethod:'reported'});
 assert.throws(write,/冲突/);
 k.amountMethod='close-times-volume-estimate';
 k.rows[0].amount++;
 assert.throws(write,/冲突/);
 k.rows[0].amount--;
 const upgraded=write();
 assert.notEqual(first.hash,upgraded.hash);
 assert.equal(write().hash,upgraded.hash);
 k.amountMethod='reported';
 assert.throws(write,/冲突/);
 assert.equal(store.read(p.root,code).stock.dataAudit.lastAmountStatus,'estimate');
});
