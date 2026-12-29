'use strict';
// Usage: node tests/personal-install.cjs /current/tian-shu-windows-host [/previous/tian-shu-windows-host]
// Ephemeral accounts, random loopback port. Proof of progress is a private
// checkpoint on disk BEFORE querying the dashboard, not the response to GET.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net');
const {randomBytes,createHash}=require('node:crypto');
const assert=require('node:assert/strict'),sleep=require('node:timers/promises').setTimeout;
process.umask(0o077);
const bundle=path.resolve(process.argv[2]),host=require(path.join(bundle,'host-runtime.js'));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'personal-install-'));
const file=(...parts)=>path.join(home,'app','data',...parts);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const hash=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const report={source:read(path.join(bundle,'manifest.json')).sourceSha,node:process.version,checks:[]};
const owner={password:randomBytes(32).toString('hex'),fp:'daily-workstation-test',name:'隔离验证'};
let home=path.join(root,'first'),port,origin,dt,token,runtime=host;
async function boot(expected=report.source){
 const result=await runtime.start({root:home},{port});
 assert.equal(result.code,'started');
 assert.equal(result.sourceSha,expected);
 assert.equal((await runtime.checkHost({root:home,entry:true},{port})).health,true);
 report.checks.push('start-and-check');
}
async function stop(){
 assert.equal((await runtime.stop({root:home})).code,'stopped');
 token=null;
}
async function api(url,data,auth=token,status=200){
 const r=await fetch(origin+url,{method:data?'POST':'GET',headers:{origin,
  ...(auth?{authorization:'Bearer '+auth}:{}),...(data?{'content-type':'application/json'}:{})},
  body:data?JSON.stringify(data):undefined});
 assert.equal(r.status,status,url);
 if(status===200)return r.json();
}
async function login(){
 const reply=await api('/api/lock/unlock',{...owner,role:'edit'},dt);
 assert.ok(reply.ok&&reply.token,reply.error);dt=reply.deviceToken||dt;token=reply.token;
}
async function checkpoint(kind,day){
 const f=file('personal-observations',kind+'-'+day+'.json');
 for(let n=0;n<240;n++){
  if(fs.existsSync(f)){
   const {body}=read(f);
   assert.equal(body.scan.day,day);assert.equal(body.scan.canNotify,false);
   assert.equal(body.scan.learningEligible,false);
   return body;
  }
  await sleep(100);
 }
 throw Error('no autonomous checkpoint for '+day);
}
// Isolated compatibility check, never an in-place update or release approval.
// Only move this test's known owner records between independently initialized
// homes. No program, guard, PID, setup credential or manifest is transferred.
function copyTestRecords(from,to,receipts){
 const paths=['access.json','data/fast-stock-watch.json','data/personal-daily.json',
  'data/personal-push-preferences.json','data/personal-inbox.json','data/personal-inbox/a.csv','data/personal-inbox/b.csv',
  ...receipts.map(r=>'data/personal-originals/'+r.sha256),
  ...['archive-2026-12-25','local-2026-12-24','local-2026-12-25'].map(k=>'data/personal-observations/'+k+'.json')];
 for(const name of paths){
  const input=path.join(from,'app',name),output=path.join(to,'app',name);
  assert.ok(fs.lstatSync(input).isFile()&&fs.realpathSync(input)===input);
  fs.mkdirSync(path.dirname(output),{recursive:true,mode:0o700});
  fs.copyFileSync(input,output,fs.constants.COPYFILE_EXCL);
  assert.equal(hash(output),hash(input));
 }
 for(const name of ['config.json','paper.json'])
  assert.equal(hash(path.join(to,'app',name)),hash(path.join(from,'app',name)));
}
async function run(){
 const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 port=server.address().port;origin='http://127.0.0.1:'+port;
 await new Promise(r=>server.close(r));
 await host.initialize({root:home,bundle});
 const app=path.join(home,'app'),provenance=require(path.join(app,'src/core/release-provenance'));
 report.appVersion=provenance.sourceVersions(app).appVersion;
 const running=provenance.captureRunningRelease({appRoot:app,appVersion:report.appVersion});
 const verified=provenance.inspectReleaseProvenance({appRoot:app,running});
 assert.equal(verified.verifiedInstalled,true,verified.reason||verified.status);
 assert.equal(verified.sourceSha,report.source);report.checkedFiles=verified.checkedFiles;
 await boot();
 const first=await checkpoint('archive','2026-12-25');
 assert.equal(first.scan.count,12);assert.equal(first.scan.scope,24);
 report.checks.push('archive-before-login');
 const setupToken=fs.readFileSync(path.join(home,'run/owner-setup-token'),'utf8').trim();
 assert.equal((await api('/api/lock/status')).hasPassword,false);
 await api('/api/lock/setup',owner,null,403);
 dt=(await api('/api/lock/setup',{...owner,setupToken})).deviceToken;
 assert.ok(dt);await login();
 const pools='/api/selection/pools';
 await api(pools,null,'wrong',403);
 await api(pools,null,null,403);
 await api(pools,null,randomBytes(32).toString('hex'),403);
 await api(pools,{},token,405);
 await api(pools+'?version=forged',null,token,422);
 let latest=await api(pools);
 for(let i=0;i<80&&['running','idle'].includes(latest.status);i++){await sleep(50);latest=await api(pools);}
 assert.equal(latest.status,'unavailable');
 assert.equal(latest.pools.length,22);
 assert.ok(latest.version&&latest.pools.every(p=>p.count===null&&!p.items.length&&p.missing.length));
 report.checks.push('private-22-pools-no-false-zero');
 // Offline regression input for this disposable install only. Observe
 // the on-disk checkpoint before sending any request to the new route.
 const fixture=require('./fixtures/personal-relay.cjs');
 const legacy=require(path.join(app,'src/selection/relay')).evaluateRelay(fixture.fixture(),fixture.now);
 const record={at:fixture.now,yierAsOf:fixture.compact,lianbanAsOf:fixture.compact,
  yierList:legacy['relay-first'].items,lianbanList:legacy['relay-next'].items};
 const archive=path.join(app,'strategy_cards.json');
 const viewFile=file('personal-observations','pools-'+latest.day+'.json');
 const pool=(v,id)=>v.pools.find(p=>p.id===id);
 async function waitForSnapshot(last){
  for(let i=0;i<200;i++){
   const v=read(viewFile).view;
   if(v.version!==last)return v;
   await sleep(100);
  }
  throw Error('no background pool update');
 }
 fs.writeFileSync(archive,JSON.stringify(record),{flag:'wx',mode:0o600});
 const replay=await waitForSnapshot(latest.version);
 const subset=pool(replay,'relay-second'),all=pool(replay,'relay-next');
 assert.equal(subset.status,'retained');assert.equal(subset.day,fixture.day);
 assert.equal(subset.count,null);assert.equal(subset.items.length,3);
 assert.ok(subset.items.every(s=>!s.canNotify&&!s.canRecommend&&all.items.some(r=>r.signalId===s.signalId)));
 assert.deepEqual(pool(await api(pools),'relay-second'),subset);
 fs.writeFileSync(archive,JSON.stringify({...record,withdrawn:true}));
 const removed=await waitForSnapshot(replay.version);
 assert.equal(pool(removed,'relay-next').items.length,0);
 assert.equal(pool(removed,'relay-next').count,null);
 report.checks.push('isolated-retained-relay-before-get','shared-relay-identity','archive-withdrawal');

 const daily='/api/selection/daily',watch='/api/fast-stock-moves/watch';
 await api(daily+'?view=preferences',null,'wrong',403);
 await api(daily+'?view=preferences',null,null,403);
 await api(daily+'?view=rules',null,randomBytes(32).toString('hex'),403);
 assert.equal((await api(daily+'?view=rules')).rules.length,36);
 const prefs={action:'preferences',preferences:{paused:true,pausedPools:['auction','plan'],revision:0}};
 await api(daily,prefs,'wrong',403);
 assert.equal((await api(daily,prefs)).preferences.revision,1);
 await api(daily,prefs,token,409);
 assert.equal((await api(daily+'?view=preferences')).preferences.paused,true);
 report.checks.push('private-pause-revision-conflict','36-original-research-rules');
 await api(daily,{action:'inbox',enabled:true,confirmed:true},'wrong',403);
 await api(daily,{action:'inbox',enabled:true,confirmed:true},randomBytes(32).toString('hex'),403);
 await api(daily,{action:'inbox',enabled:true},token,422);
 for(const p of ['/api/kline','/api/holdings','/api/nextplan','/nova/stock-chart-periods.mjs','/research.html','/nova/muse-candidate.html'])
  await api(p,null,token,404);
 assert.ok((await api(watch,{code:'600007',enabled:true})).ok);
 assert.ok((await api(daily,{action:'inbox',enabled:true,confirmed:true})).enabled);
 assert.equal((await api('/api/state')).dailyScan.inbox.enabled,true);
 report.checks.push('owner-login','access-rejection','retired-paths-404','watch','grant');
 const {archiveBook,CSV}=require(path.join(app,'src/server/personal-daily-store'));
 const rows=archiveBook(Date.now()).stocks.get('600007');
 const put=(name,list)=>{
  const bytes=CSV+'\n'+list.map(r=>['600007',r.date,r.open,r.high,r.low,r.close,r.volume].join(',')).join('\n');
  const tmp=file('personal-inbox','batch.part');
  fs.writeFileSync(tmp,bytes,{mode:0o600});fs.renameSync(tmp,file('personal-inbox',name));
 };
 // No HTTP calls while two separate input batches arrive.
 const t=Date.now();put('a.csv',rows.slice(0,-1));
 const a=await checkpoint('local','2026-12-24');
 put('b.csv',rows.slice(-1));
 const b=await checkpoint('local','2026-12-25');
 const outcome=b.review.previous.comparisons.find(r=>r.code==='600007');
 assert.equal(outcome.signalId,a.scan.market[0].signal.signalId);
 assert.equal(outcome.changePct,1.1429);
 report.observation={code:outcome.code,day:a.scan.day,next:outcome.next,changePct:outcome.changePct,signalId:outcome.signalId,
  firstCheckpointMs:a.completedAt-t,calculationMs:[a.completedAt-a.startedAt,b.completedAt-b.startedAt]};
 const local=read(file('personal-daily.json'));
 assert.equal(local.receipts.length,2);
 for(const r of local.receipts)assert.equal(hash(file('personal-originals',r.sha256)),r.sha256);
 assert.equal((await api(daily)).version,b.version);
 report.checks.push('background-2-batches','original-file-sha256','same-signal-next-session');
 await stop();
 const backup=path.join(root,'backup');
 fs.cpSync(home,backup,{recursive:true});
 const original=hash(file('personal-daily.json'));
 await boot();token=dt;
 await checkpointReady();
 async function checkpointReady(sameEngine=true){
  for(let i=0;i<100;i++){
   const state=(await api('/api/state')).dailyScan;
   if(state.status==='complete'){
    if(sameEngine){assert.equal(state.restored,true);assert.equal(state.completedAt,b.completedAt);}
    assert.equal(state.delivery.status,'blocked');assert.equal(state.inbox.enabled,true);
    return;
   }
   await sleep(100);
  }
  throw Error('restart did not restore');
 }
 assert.equal(hash(file('personal-daily.json')),original);
 assert.equal(fs.existsSync(file('personal-delivery.json')),false);
 assert.equal((await api(watch)).items[0].code,'600007');
 report.checks.push('restart-no-replay');
 await stop();
 if(process.argv[3]){
  const prior=path.resolve(process.argv[3]);
  report.previous=read(path.join(prior,'manifest.json')).sourceSha;
  assert.notEqual(report.previous,report.source);
  let from=backup;
  const expected=['600007'];
  for(const [stage,source] of [['previous',prior],['upgrade',bundle],['rollback',prior],['recovery',bundle]]){
   home=path.join(root,stage);
   runtime=require(path.join(source,'host-runtime.js'));
   const release=source===prior?report.previous:report.source;
   const init=await runtime.initialize({root:home,bundle:source});
   assert.equal(init.sourceSha,release);
   const versions=provenance.sourceVersions(path.join(home,'app'));
   assert.ok(versions.compatible);
   if(stage==='previous')report.previousVersion=versions.appVersion;
   assert.equal(versions.appVersion,source===prior?report.previousVersion:report.appVersion);
   copyTestRecords(from,home,local.receipts);
   await boot(release);token=dt;
   await checkpointReady(false);
   assert.equal((await api(daily)).version,b.version);
   assert.equal(hash(file('personal-daily.json')),original);
   for(const r of local.receipts)assert.equal(hash(file('personal-originals',r.sha256)),r.sha256);
   const migrated=await checkpoint('local',b.scan.day);
   assert.equal(migrated.engine,versions.appVersion);
   assert.equal(migrated.review.previous.comparisons[0].signalId,outcome.signalId);
   assert.deepEqual((await api(watch)).items.map(i=>i.code).sort(),expected);
   if(source===bundle){
    const saved=await api(daily+'?view=preferences');
    assert.equal(saved.preferences.paused,true);
    assert.deepEqual(saved.preferences.pausedPools,['auction','plan']);
   }
   if(stage==='upgrade'){
    assert.ok((await api(watch,{code:'688981',enabled:true})).ok);
    expected.push('688981');
   }
   await stop();
   assert.equal(fs.existsSync(file('personal-delivery.json')),false);
   from=home;report.checks.push('isolated-state-'+stage);
  }
 }
 home=path.join(root,'restored');fs.cpSync(backup,home,{recursive:true});
 assert.equal(hash(file('personal-daily.json')),original);
 await boot();token=dt;await checkpointReady();
 // Password unlock replaces the old device. Do not let the new credential
 // acquire a background grant merely because its client reuses the same fp.
 await login();
 const revoked=(await api('/api/state')).dailyScan.inbox;
 assert.equal(revoked.enabled,false);
 assert.equal(revoked.needsRenewal,true);
 assert.ok((await api(daily,{action:'inbox',enabled:true,confirmed:true})).enabled);
 report.checks.push('reissued-device-requires-new-grant');
 assert.equal((await api(watch)).items[0].name,'中国国贸');
 const disabled=await api(daily,{action:'inbox',enabled:false});assert.equal(disabled.enabled,false);
 report.checks.push('stopped-backup','separate-restore-login','disable-intake');
 await stop();
 const sw=path.join(home,'app/public/sw.js');
 fs.appendFileSync(sw,'\n');
 await assert.rejects(()=>boot(),{code:'installed-code-changed'});
 report.checks.push('modified-code-denied');
 console.log(JSON.stringify(report,null,2));
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
 try{await runtime.stop({root:home});}catch{}
 if(!process.exitCode)fs.rmSync(root,{recursive:true,force:true});
});
