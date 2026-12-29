'use strict';
// Usage: node tests/personal-install.cjs /unpacked/tian-shu-windows-host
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
let home=path.join(root,'first'),port,origin,dt,token;
async function boot(){
 const result=await host.start({root:home},{port});
 assert.equal(result.code,'started');
 assert.equal(result.sourceSha,report.source);
 assert.equal((await host.checkHost({root:home,entry:true},{port})).health,true);
 report.checks.push('start-and-check');
}
async function stop(){
 assert.equal((await host.stop({root:home})).code,'stopped');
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
async function run(){
 const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 port=server.address().port;origin='http://127.0.0.1:'+port;
 await new Promise(r=>server.close(r));
 await host.initialize({root:home,bundle});
 const app=path.join(home,'app'),provenance=require(path.join(app,'src/core/release-provenance'));
 const running=provenance.captureRunningRelease({appRoot:app,appVersion:'20261229-personal.2'});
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
 const daily='/api/selection/daily',watch='/api/fast-stock-moves/watch';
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
 await boot();await login();
 await checkpointReady();
 async function checkpointReady(){
  for(let i=0;i<100;i++){
   const state=(await api('/api/state')).dailyScan;
   if(state.status==='complete'){
    assert.equal(state.restored,true);assert.equal(state.completedAt,b.completedAt);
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
 await stop();home=path.join(root,'restored');fs.cpSync(backup,home,{recursive:true});
 assert.equal(hash(file('personal-daily.json')),original);
 await boot();await login();await checkpointReady();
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
 try{await host.stop({root:home});}catch{}
 if(!process.exitCode)fs.rmSync(root,{recursive:true,force:true});
});
