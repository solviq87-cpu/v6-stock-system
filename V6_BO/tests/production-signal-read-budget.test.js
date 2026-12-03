'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const Journal=require('../src/core/production-signal-journal'),Evidence=require('../src/core/signal-evidence-chain');
const at=Date.parse('2026-11-12T10:00:00+08:00'),date='2026-11-12',code='000001';
function root(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'signal-read-budget-'));fs.chmodSync(dir,0o700);t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('nonregular retained signal entries cannot block the original synchronous HTTP reader',{skip:process.platform==='win32'},t=>{
 const dir=root(t),folder=path.join(dir,date,code);fs.mkdirSync(folder,{recursive:true,mode:0o700});const name=path.join(folder,'a'.repeat(64)+'.json');
 assert.equal(spawnSync('mkfifo',['-m','600',name]).status,0);
 const modulePath=require.resolve('../src/core/production-signal-journal');
 const child=spawnSync(process.execPath,['-e',`try{require(process.argv[1]).readEvidence(process.argv[2],{date:process.argv[3],code:process.argv[4],limit:1});process.exitCode=2;}catch(e){if(!/文件类型/.test(e.message))throw e;}`,modulePath,dir,date,code],{encoding:'utf8',timeout:5000,killSignal:'SIGKILL'});
 assert.equal(child.status,0,child.error?.code||child.stderr||'reader did not reject the nonregular file');
 assert.equal(fs.lstatSync(name).isFIFO(),true,'the original entry remains for repair');
});
test('an externally restored valid per-file archive cannot bypass the original 16 MiB aggregate read budget',t=>{
 const dir=root(t),folder=path.join(dir,date,code);fs.mkdirSync(folder,{recursive:true,mode:0o700});
 for(let i=0;i<35;i++){
  const evidence=Evidence.createProductionSignalEvidence({code,type:'bounded-read-fixture',triggerAt:at+i,strategyVersion:'fixture-v1',recordKind:'observation'});
  assert.equal(Evidence.validateProductionSignalEvidence(evidence).ok,true);
  const payload={schemaVersion:1,recordedAt:at+100,evidence,padding:'x'.repeat(500000)};
  const archiveHash=crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  fs.writeFileSync(path.join(folder,evidence.signalId+'.json'),JSON.stringify({...payload,archiveHash}),{mode:0o600});
 }
 assert.equal(fs.readdirSync(folder).length,35);
 assert.throws(()=>Journal.readEvidence(dir,{date,code,limit:1}),/读取.*容量|容量.*读取/);
 assert.equal(fs.readdirSync(folder).length,35,'read failure never rewrites or removes archived evidence');
});
test('a retained file that grows after the inspected stat is rejected without an unbounded read or rewrite',t=>{
 const dir=root(t),evidence=Evidence.createProductionSignalEvidence({code,type:'bounded-read-fixture',triggerAt:at,strategyVersion:'fixture-v1',recordKind:'observation'});
 Journal.appendEvidence(dir,evidence,{clock:()=>at+1});
 const file=path.join(dir,date,code,evidence.signalId+'.json'),before=fs.readFileSync(file),ino=fs.statSync(file).ino,fstat=fs.fstatSync;let injected=false;
 t.mock.method(fs,'fstatSync',(fd,...args)=>{const st=fstat(fd,...args);if(!injected&&st.ino===ino){injected=true;fs.appendFileSync(file,' ');}return st;});
 assert.throws(()=>Journal.readEvidence(dir,{date,code,id:evidence.signalId}),/读取期间变化/);assert.equal(injected,true);
 t.mock.restoreAll();assert.equal(fs.readFileSync(file).length,before.length+1,'the read preserves the changed original entry for investigation');
});
test('the original private HTTP reader rejects an abnormal entry while the full backend keeps responding',{skip:process.platform==='win32',timeout:20000},async()=>{
 const {createFixture}=require('./helpers/v6-studio-fixture');const f=await createFixture({count:0});
 try{
  const folder=path.join(f.tmp,'data/signal-evidence',date,code);fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const privateRoot=path.join(f.tmp,'data/signal-evidence');fs.chmodSync(privateRoot,0o700);
  const file=path.join(folder,'a'.repeat(64)+'.json');assert.equal(spawnSync('mkfifo',['-m','600',file]).status,0);
  const url='/api/signals/evidence?date='+date+'&code='+code+'&limit=1';
  const denied=await f.request(url,'GET',null,'');assert.notEqual(denied.body?.ok,true);assert.equal(denied.raw.includes(privateRoot),false);
  const rejected=await f.request(url);assert.equal(rejected.status,422);assert.equal(rejected.body.ok,false);assert.equal(rejected.raw.includes(privateRoot),false);assert.equal(rejected.headers['cache-control'],'no-store');
  const alive=await f.request('/api/research/workspace');assert.equal(alive.status,200,alive.raw);assert.equal(alive.body.ok,true,alive.raw);
  assert.equal(fs.lstatSync(file).isFIFO(),true);
 }finally{await f.close();}
});
