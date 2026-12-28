'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const updater=require('../deploy/windows-host/safe-updater');
const host=require('../deploy/windows-host/host-runtime');
function temporary(t){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-updater-resource-'));
 t.after(()=>fs.rmSync(base,{force:true,recursive:true}));
 return path.join(base,'installation');
}
test('preinstall update commands cannot create a false recovery marker',async t=>{
 for(const action of ['status','check','pause','resume','apply']){
  const root=temporary(t);
  const result=await updater.main([action,'--home',root]);
  assert.equal(fs.existsSync(root+'.updater'),false,action);
  assert.equal(result.code,'not-initialized');
  assert.equal((await host.checkHost({root})).code,'not-initialized');
 }
});
test('watcher CLI before initialization leaves the first launch available',t=>{
 const root=temporary(t);
 const run=spawnSync(process.execPath,[require.resolve('../deploy/windows-host/watch-updates'),'--home',root],{timeout:2000,encoding:'utf8'});
 assert.equal(fs.existsSync(root+'.updater'),false);
 assert.equal(run.status,2);
 assert.equal(JSON.parse(run.stdout).code,'not-initialized');
});
test('unreadable update journal releases the lock and preserves recovery evidence',async t=>{
 const root=temporary(t),state=root+'.updater';
 fs.mkdirSync(state,{mode:0o700});
 const file=path.join(state,'transaction.json');
 fs.writeFileSync(file,'{',{mode:0o600});
 await assert.rejects(updater.update({root,action:'status'}),SyntaxError);
 assert.equal(fs.readFileSync(file,'utf8'),'{');
 const release=updater.acquireLock(state);
 release();
 fs.writeFileSync(file,JSON.stringify({phase:'switching'}));
 assert.equal((await updater.update({root,action:'status'})).code,'interrupted-update-needs-recovery');
});
test('candidate rehearsal stops its owned process even if the second startup fails health',async t=>{
 const sha='a'.repeat(40),root=temporary(t),staging=path.join(root,'synthetic-installation');
 fs.mkdirSync(root,{mode:0o700});
 const events=[];
 // Run the candidate orchestration itself. No Git, package manager, network
 // or installation data are accessed by this failure-injection fixture.
 const runtime={
  initialize:async()=>{},
  start:async({root,smoke})=>{
   assert.equal(root,staging);assert.equal(smoke,true);events.push('start');
   if(events.length===3)throw Error('health-not-ready');
   return {health:true};
  },
  stop:async({root})=>{assert.equal(root,staging);events.push('stop');}
 };
 const prepare=require('node:vm').runInNewContext('('+updater.prepareCandidate.toString()+')',{
  fs,path,runtime,process:{env:{},execPath:process.execPath},REMOTE:'offline',
  run:(command,args)=>args.includes('rev-parse')?sha:command==='npm'?'# tests 1\n# fail 0\n':'',
  requireThat:(ok,code)=>{if(!ok)throw Error(code);},
  unpackZip:()=>{},verifyPackage:()=>({}),fetch:async()=>({ok:true,json:async()=>({hasPassword:false})})
 });
 await assert.rejects(prepare({sha},root),/health-not-ready/);
 assert.deepEqual(events,['start','stop','start','stop']);
});

test('a clean candidate must install locked test dependencies in its synthetic home before checks',async t=>{
 const sha='a'.repeat(40),root=temporary(t),calls=[];
 fs.mkdirSync(root,{mode:0o700});
 const prepare=require('node:vm').runInNewContext('('+updater.prepareCandidate.toString()+')',{
  fs,path,process:{env:{},execPath:process.execPath},REMOTE:'offline',
  requireThat:(ok,code)=>{if(!ok)throw Error(code);},
  run:(command,args,options)=>{
   if(command==='git')return args.includes('rev-parse')?sha:'';
   assert.equal(command,'npm');
   calls.push([...args]);
   assert.equal(options.cwd,path.join(root,'source','V6_BO'));
   assert.equal(options.env.HOME,path.join(root,'synthetic-home'));
   throw Error(options.errorCode);
  }
 });
 await assert.rejects(prepare({sha},root),/candidate-dependencies-failed/);
 assert.deepEqual(calls,[['ci','--omit=optional','--ignore-scripts','--no-audit','--no-fund']]);
});
