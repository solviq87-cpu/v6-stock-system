#!/usr/bin/env node
'use strict';
// #168 SYS43. Run only in a disposable loopback-only Linux namespace, Node 22.
// Arguments are two original, verified Git host ZIPs from different revisions.
// No network discovery, remote CI, Windows UI, WSL, account import or release.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {createHash,randomBytes}=require('node:crypto'),{execFileSync}=require('node:child_process');
const hash=b=>createHash('sha256').update(b).digest('hex'),read=f=>fs.readFileSync(f),json=f=>JSON.parse(read(f));
assert.deepEqual(read('/proc/self/net/dev').toString().trim().split('\n').slice(2).map(row=>row.trim().split(':')[0]),['lo'],'requires isolated loopback only');
assert.deepEqual(Object.keys(os.networkInterfaces()),['lo']);
process.umask(0o077);
const out=fs.mkdtempSync(path.join(os.tmpdir(),'host-upgrade-'));
const home=path.join(out,'本地 测试'),root=path.join(home,'.tian-shu-local');
fs.mkdirSync(home);process.env.HOME=home;
const installed=p=>path.join(root,p);
const exists=p=>fs.existsSync(installed(p));
const control=(folder,script,...args)=>JSON.parse(execFileSync('sh',[script+'.sh',...args],{cwd:folder,timeout:60000}));
function unpack(i){
 const dir=path.join(out,'host '+i),zip=path.resolve(process.argv[i]),b=path.join(dir,'tian-shu-windows-host');
 const source=JSON.parse(execFileSync('unzip',['-p',zip,'tian-shu-windows-host/source.json'],{encoding:'utf8',maxBuffer:1024*1024}));
 assert.match(source.sourceSha,/^[a-f0-9]{40}$/);
 const exact=path.join(out,'rebuilt-'+i+'.zip');
 execFileSync('python3',['-B','V6_BO/scripts/build-windows-host-bundle.py','--repo',process.cwd(),'--sha',source.sourceSha,'--output',exact]);
 assert.equal(hash(read(zip)),hash(read(exact)),'requires local deterministic build of exact Git revision');
 const names=execFileSync('unzip',['-Z1',zip],{encoding:'utf8'}).trim().split(/\r?\n/);
 assert.equal(new Set(names).size,names.length);
 assert.ok(names.every(n=>n.startsWith('tian-shu-windows-host/')&&!n.includes('\\')&&!n.split('/').includes('..')));
 execFileSync('unzip',['-q',exact,'-d',dir]);
 execFileSync('sha256sum',['--quiet','-c','SHA256SUMS.txt'],{cwd:b});
 const host=require(path.join(b,'host-runtime.js'));
 const {manifest}=host.verifyBundle(b),sha=manifest.sourceSha;
 assert.equal(sha,json(path.join(b,'source.json')).sourceSha);
 return {b,sha,host,manifest,digest:hash(read(zip))};
}
const BASE='http://127.0.0.1:8787';
async function http(page,{method='GET',token,data,expect=200}={}){
 const r=await fetch(BASE+page,{method,headers:{origin:BASE,connection:'close',...(data?{'Content-Type':'application/json'}:{}),
  ...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(12000),redirect:'error'});
 assert.equal(r.status,expect,page+' '+r.status);
 return page.startsWith('/api/')?r.json():hash(Buffer.from(await r.arrayBuffer()));
}
async function entry(host,controlHost){
 const a=control(controlHost.b,'check','--entry');
 assert.ok(a.health);assert.equal(a.sourceSha,host.sha);
 for(const [p,expected] of [['/',a.entry.home],['/m',a.entry.home],['/nova/index.html?fayoReturn=tianshu',a.entry.login]])assert.equal(await http(p),expected,p);
 assert.deepEqual(control(controlHost.b,'check','--entry').entry,a.entry);
 return a.entry.instance;
}
async function run(){
 let before,after;
 try{
  before=unpack(2);after=unpack(3);assert.notEqual(before.sha,after.sha);
  console.log(JSON.stringify({outbound:false,loopback:true,os:process.platform,node:process.versions.node,
    before:before.sha,after:after.sha,oldZip:before.digest,newZip:after.digest,files:[before.manifest.files.length,after.manifest.files.length]}));
  assert.equal(control(before.b,'check').code,'not-initialized');assert.equal(exists(''),false);
  const absent=path.join(home,'interrupted'),journal=absent+'.updater/transaction.json';
  fs.mkdirSync(absent+'.updater');fs.writeFileSync(journal,'pending');
  for(const argv of [['check'],['init','--bundle',after.b]]){
   const r=await after.host.main([...argv,'--home',absent]);
   assert.equal(r.code,'update-recovery-required');assert.equal(fs.existsSync(absent),false);
   assert.equal(read(journal).toString(),'pending');
  }
  assert.equal(control(before.b,'init','--bundle',before.b).sourceSha,before.sha);
  assert.equal(control(before.b,'start','--smoke').health,true);
  assert.equal(control(before.b,'stop').code,'stopped');
  assert.equal(control(before.b,'start').health,true);
  const original=await entry(before,after);
  const setup=read(installed('run/owner-setup-token')).toString().trim(),body={role:'edit',password:randomBytes(22).toString('hex'),fp:randomBytes(18).toString('hex'),name:'隔离验收'};
  assert.equal((await http('/api/lock/setup',{method:'POST',data:body,expect:403})).ok,false);
  const first=await http('/api/lock/setup',{method:'POST',data:{...body,setupToken:setup}});
  assert.ok(first.ok&&first.deviceToken);
  const token=first.deviceToken;
  const pathState='/api/state';
  const owner=async()=>{
   const state=await http(pathState,{token});
   assert.equal(state.authenticated,true);assert.equal(state.sessionRole,'edit');
   const blocked=await http(pathState);
   assert.ok(!blocked.authenticated&&!blocked.stocks?.length);
   const duplicate=await http('/api/lock/setup',{method:'POST',data:{...body,setupToken:setup}});
   assert.equal(duplicate.ok,false);
   const pathWorkspace='/api/research/workspace';
   const prior=await http(pathWorkspace+'?limit=6',{token});
   assert.ok(prior.ok);assert.equal(prior.result.presets.length,0);
   const denied=await http(pathWorkspace,{method:'POST',token,expect:409,data:{action:'preset',
     value:{name:'upgrade-only',minScore:10},requestId:'isolated-check-0001',expectedRevision:0}});
   assert.equal(denied.ok,false);
  };
  const identity=()=>{
   const row=json(installed('app/access.json'));
   const devices=Object.values(row.devices);assert.equal(devices.length,1);
   for(const device of devices){assert.ok(Number.isSafeInteger(device.ts));delete device.ts;delete device.at;}
   return hash(JSON.stringify(row));
  };
  const originalIdentity=identity();
  await owner();
  assert.equal(identity(),originalIdentity);
  const access=hash(read(installed('app/access.json')));
  assert.equal((await after.host.main(['init','--home',root,'--bundle',after.b])).code,'installation-already-exists');
  assert.equal(await entry(before,after),original);
  assert.equal(access,hash(read(installed('app/access.json'))));
  console.log(JSON.stringify({started:true,legacySetupRefused:true,lostTokenRefused:true,existingHostUnchanged:true}));
  const updater=require(path.join(after.b,'safe-updater.js'));
  const paths=execFileSync('git',['diff','--name-only',before.sha,after.sha,'--','V6_BO'],{encoding:'utf8'}).trim().split('\n');
  // Local-only admission seam in temporary updater state. No remote checks
  // or release is asserted. Both preparatory checks run against this archive.
  const localMarks=['manifest.json','SHA256SUMS.txt'].map(x=>require('node:url').pathToFileURL(path.join(after.b,x)).href);
  const candidate={sha:after.sha,files:paths,changed:true,ciUrls:localMarks};
  const deps={discover:async()=>candidate,prepare:async()=>{
    const {manifest}=after.host.verifyBundle(after.b);
    execFileSync('sha256sum',['--quiet','-c','SHA256SUMS.txt'],{cwd:after.b});
    return {bundle:after.b,packageHash:hash(read(path.join(after.b,'SHA256SUMS.txt'))),manifest,tests:2};
  }};
  const sensitive=updater.sensitiveChange(paths);
  if(sensitive){
   for(const other of [undefined,before.sha]){
    const refused=await updater.update({action:'apply',root,approveSensitive:other},deps);
    assert.equal(refused.code,'sensitive-update-approval-required');
   }
   assert.equal(await entry(before,after),original);
  }
  const invoke=(extra={})=>updater.update({action:'apply',root,approveSensitive:after.sha},{...deps,...extra});
  let reached=false;
  const failed=await invoke({step(label){
    if(label==='new-version-verified'){
     reached=true;throw Object.assign(Error('injected local rollback probe'),{code:'local-rollback-probe'});
    }
  }});
  console.log(JSON.stringify({sensitive,forcedRejectionReached:reached,code:failed.code,failure:failed.failure,rollback:failed.rollback}));
  assert.ok(reached);assert.equal(failed.code,'local-rollback-probe');assert.equal(failed.rollback,'restored-previous-executable');
  assert.equal(failed.installedSha,before.sha);
  const restored=await entry(before,after);assert.notEqual(restored,original);
  assert.equal(access,hash(read(installed('app/access.json'))));await owner();
  assert.equal(identity(),originalIdentity);
  const afterRestoredUse=hash(read(installed('app/access.json')));
  assert.notEqual(afterRestoredUse,access,'restored owner request must touch its timestamp');
  const applied=await invoke();
  console.log(JSON.stringify({applied:applied.code,assets:applied.verifiedAssets,rollback:applied.rollback}));
  assert.equal(applied.code,'local-update-installed');
  assert.equal(applied.installedSha,after.sha);assert.ok(applied.verifiedAssets>2);
  assert.equal(applied.windowsVerified,false);assert.equal(applied.productionDeployed,false);
  const updated=await entry(after,after);assert.notEqual(updated,restored);
  assert.equal(afterRestoredUse,hash(read(installed('app/access.json'))));await owner();
  assert.equal(identity(),originalIdentity);
  const afterCurrentUse=hash(read(installed('app/access.json')));
  assert.equal(control(after.b,'stop').code,'stopped');
  assert.equal(control(after.b,'start').health,true);
  assert.notEqual(await entry(after,after),updated);
  assert.equal(afterCurrentUse,hash(read(installed('app/access.json'))));await owner();
  assert.equal(identity(),originalIdentity);
  console.log(JSON.stringify({accountAndDeviceKept:true,replicaWriteDenied:true,recoveryKept:true,rollbackVerified:true,restartVerified:true,windows:false,remoteCI:false}));
 }finally{
  if(after&&exists('run/process.json')){
   const txfile=root+'.updater/transaction.json';
   const updateToken=fs.existsSync(txfile)?json(txfile).token:undefined;
   await after.host.stop({root},{updateToken});
  }
  fs.rmSync(out,{force:true,recursive:true});
 }
}
run().catch(e=>{console.error(e.code||e.name,e.cause?.code,e.stack?.split('\n').filter(s=>s.includes(__filename)));process.exitCode=1;});
