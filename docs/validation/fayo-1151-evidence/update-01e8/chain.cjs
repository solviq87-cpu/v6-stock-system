'use strict';
// Exact program bytes and original loopback server. Synthetic installation only.
// Discovery and preparation are offline test doubles. Runs no GitHub job.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process');
const [,,controller,packageDir,repo]=process.argv;
const requireHost=name=>require(path.resolve(controller,'V6_BO/deploy/windows-host/',name));
const host=requireHost('host-runtime'),updates=requireHost('safe-updater'),watcher=requireHost('watch-updates');
const json=name=>JSON.parse(fs.readFileSync(name,'utf8'));
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const root=path.join(process.env.HOME,'.tian-shu-local'),endpoint='http://127.0.0.1:8787';
const read=name=>fs.readFileSync(path.join(root,name));
const record=(event,fields={})=>console.log(JSON.stringify({event,...fields}));
const ids=["1ca78963efe390c02172ecdcc1ddbb24dc1d75ba", "2b9e069e71df9ab99d6e3fa38ac9049999db8186", "01e80dbc4c996d6e77f99a85ec82638882604dc8"];
const bundles=['1ca7','2b9e','01e8'].map((label,i)=>{
 const bundle=path.resolve(packageDir,label,'tian-shu-windows-host'),info=json(path.join(bundle,'source.json'));
 assert.equal(info.sourceSha,ids[i]);assert.equal(info.controlsSourceSha,ids[i]);
 cp.execFileSync('sha256sum',['-c','SHA256SUMS.txt','--quiet'],{cwd:bundle});
 const checked=host.verifyBundle(bundle);
 assert.equal(checked.manifest.sourceSha,ids[i]);
 const packageHash=digest(fs.readFileSync(path.join(bundle,'SHA256SUMS.txt')));
 record('verified-local-bundle',{sha:ids[i],label,files:checked.manifest.files.length,packageHash});
 return {bundle,manifest:checked.manifest,packageHash};
});
const req=async(api,body,token)=>{
 const r=await fetch(endpoint+api,{method:body?'POST':'GET',headers:{Origin:endpoint,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(5000)});
 return {http:r.status,data:await r.json()};
};
const cli=(action,...args)=>{
 const exe=path.resolve(controller,'V6_BO/deploy/windows-host/',action+'.sh');
 const run=cp.spawnSync('sh',[exe,...args],{encoding:'utf8',timeout:30000});
 assert.equal(run.status,0,run.stdout||run.stderr);
 return JSON.parse(run.stdout);
};
const identity=()=>digest(Buffer.concat(['app/access.json','app/config.json','app/paper.json','app/upgrade-probe-history.ndjson'].map(read)));
const ws=(ms)=>new Promise(r=>setTimeout(r,ms));
const verify=async(index,oldHash)=>{
 const now=await host.checkHost({root});
 assert.equal(now.code,'running');assert.equal(now.health,true);assert.equal(now.sourceSha,ids[index]);assert.equal(now.mode,'normal');
 const lock=await req('/api/lock/status');
 assert.equal(lock.http,200);assert.equal(lock.data.hasPassword,true);
 assert.equal(read('source-sha').toString().trim(),ids[index]);
 assert.equal(json(path.join(root,'source-manifest.json')).sourceSha,ids[index]);
 assert.equal(identity(),oldHash);
 const names=['/','/m'];
 for(const name of names){
  const r=await fetch(endpoint+name,{redirect:'error'});
  assert.equal(r.status,200);assert.equal(digest(Buffer.from(await r.arrayBuffer())),digest(read('app/public/nova/tianshu.html')));
 }
 record('healthy-after',{sha:now.sourceSha,mode:now.mode,health:now.health,ownerRetained:true,homeRoutes:names,privateDigest:identity(),syntheticHistory:read('app/upgrade-probe-history.ndjson').toString().trim().split('\n').length});
};
async function run(){
 process.umask(0o077);
 assert(!fs.existsSync(root));assert(!cp.execFileSync('ip',['route','show','default']).length);
 record('scope',{offline:true,mocked:['GitHub discovery','candidate preparation'],real:['exact packages','temporary local owner','Linux processes','normal start','smoke start','loopback','cold backup','restore rehearsal','switch','rollback'],windowsVerified:false,productionDeployed:false});
 const setup=cli('init','--bundle',bundles[0].bundle);
 assert.equal(setup.code,'initialized');
 const start=cli('start');assert.equal(start.mode,'normal');assert.equal(start.health,true);
 const password=crypto.randomBytes(26).toString('hex'),fp='offline-only-owner';
 const owner=await req('/api/lock/setup',{setupToken:read('run/owner-setup-token').toString().trim(),password,fp,role:'edit'});
 assert.equal(owner.http,200);assert.equal(owner.data.ok,true);assert.equal(owner.data.role,'edit');
 const append=id=>fs.appendFileSync(path.join(root,'app/upgrade-probe-history.ndjson'),JSON.stringify({fixture:true,id})+'\n',{mode:0o600});
 append('historical');
 const first=identity();
 const before=json(path.join(root,'run/process.json'));
 assert.equal(host.ownedProcess(root,before),true);process.kill(before.pid,'SIGKILL');
 let stopped;
 for(let i=0;i<100;i++){
  try{stopped=await host.checkHost({root});if(stopped.code==='stopped')break;}catch(e){if(!['process-inspection-failed','server-exited'].includes(e.code))throw e;}
  await ws(40);
 }
 assert.equal(stopped.code,'stopped');
 const restart=cli('start');assert.equal(restart.code,'started');
 const after=json(path.join(root,'run/process.json'));
 assert.notEqual(after.pid,before.pid);
 assert(fs.readdirSync(path.join(root,'run')).some(f=>f.startsWith('process.stopped.')));
 record('normal-process-crash',{previousPid:before.pid,afterPid:after.pid,observed:stopped.code,recovery:'explicit start.sh',oldRecordArchived:true});
 await verify(0,first);
 assert.equal(cli('update','pause').code,'updates-paused');
 const reports=[];
 await watcher.watch({root,action:'check'},{report:r=>reports.push(r),afterCheck:stop=>stop()});
 assert.equal(reports[1].code,'updates-paused');
 assert.equal(reports[0].mode,'dry-run');assert.equal(reports[0].intervalSeconds,900);
 assert.equal(cli('update','resume').code,'updates-resumed');
 record('paused-cycle',{reports});
 const transition=async(index,reject)=>{
  const target=ids[index],origin=ids[index-1],bundle=bundles[index];
  const files=cp.execFileSync('git',['-C',repo,'diff','--name-only',origin,target],{encoding:'utf8'}).trim().split('\n');
  const candidate={sha:target,changed:true,files,ciUrls:['offline:fixture-source','offline:fixture-checksum']};
  const sentinel=identity();let discovery=0,build=0;
  const deps={
   discover:async installed=>{assert.equal(installed,origin);discovery++;return candidate;},
   prepare:async c=>{
    assert.equal(c.sha,target);build++;
    const verified=host.verifyBundle(bundle.bundle);
    assert.equal(verified.manifest.sourceSha,target);
    cp.execFileSync('sha256sum',['-c','SHA256SUMS.txt','--quiet'],{cwd:bundle.bundle});
    return {...bundle,tests:2,skipped:0};
   },
   step:async stage=>{
    record('step',{target,stage});
    if(stage==='new-version-verified'&&reject)throw Object.assign(Error('probe-reject-after-health'),{code:'probe-reject-after-health'});
   }
  };
  const check=await updates.update({root,action:'check'},deps);
  assert.equal(check.code,'update-available');assert.equal(check.dryRun,true);assert.equal(build,0);
  const result=await updates.update({root,action:'apply',approveSensitive:target},deps);
  const tx=json(path.join(root+'.updater','transaction.json'));
  record('result',{origin,target,injectFailure:reject,discovery,build,phase:tx.phase,result});
  assert.equal(discovery,3);assert.equal(build,1);
  if(reject){assert.equal(result.rollback,'restored-previous-executable');assert.equal(tx.phase,'rolled-back');}
  else{assert.equal(result.code,'local-update-installed');assert.equal(result.backupVerified,true);assert.equal(result.restoreRehearsed,true);assert.equal(tx.phase,'completed');}
  await verify(index-(reject?1:0),sentinel);
 };
 await transition(1,false);append('after-upgrade');
 await transition(2,true);await transition(2,false);
 const missing=await req('/api/lock/unlock',{password,fp,role:'edit'});
 assert.equal(missing.data.ok,false);
 record('no-device-denied',{http:missing.http,ok:missing.data.ok});
 const unlock=await req('/api/lock/unlock',{password,fp,role:'edit'},owner.data.deviceToken);
 assert.equal(unlock.data.ok,true);
 record('end',{ownerUnlock:unlock.http,originalPassword:true,externalSend:false,realAccounts:false,windowsVerified:false});
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
 if(fs.existsSync(path.join(root,'installation.json'))){
  const journal=path.join(root+'.updater','transaction.json');
  const stop=await host.stop({root},{updateToken:fs.existsSync(journal)?json(journal).token:undefined});
  record('final-stop',{code:stop.code});
 }
});
