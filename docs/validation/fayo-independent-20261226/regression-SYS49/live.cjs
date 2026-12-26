'use strict';
// Isolated child from createFixture only. Observe direct, unmodified Node HTTP calls.
// No outside network, real secrets, credentials, user storage, scheduler or delivery.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),dc=require('node:diagnostics_channel'),assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
const home=process.env.HOME;
assert.ok(process.env.TMPDIR.startsWith(home+'/'));
const here=p=>path.resolve('tests/helpers/'+p+'.js');
const {createFixture}=require(here('v6-studio-fixture'));
const {financialFixtureRoots,archiveFinancialRevision}=require(here('financial-linkage-fixture'));
const report={utc:new Date().toISOString(),sha:process.env.AUDIT_SHA,fixtureSha256:crypto.createHash('sha256').update(fs.readFileSync(here('v6-studio-fixture'))).digest('hex'),node:process.version,scope:'synthetic L17 original test builder, direct loopback, controlled pause on own isolated fixture child only',series:[]};
let capture=null;
const observer=({request:req})=>{
 if(!capture||req.path!=='/api/research/evolution?symbol=600000')return;
 const target=capture;
 target.reused=req.reusedSocket;
 target.socketTimeout=req.socket?.timeout??null;
 req.once('timeout',()=>{target.trigger=req.socket?.timeout??null;});
 req.once('finish',()=>{target.atFinish=req.socket?.timeout??null;});
};
dc.subscribe('http.client.request.start',observer);
const children=[];
dc.subscribe('child_process',({process:child})=>children.push(child));
function ownFixture(app){
 assert(app.tmp.startsWith(process.env.TMPDIR+'/v6-studio-'));
 const candidates=children.filter(c=>c.pid>1&&c.exitCode===null&&c.signalCode===null&&
  c.spawnargs?.at(-1)==='server.js'&&fs.readlinkSync('/proc/'+c.pid+'/cwd')===app.tmp);
 assert.equal(candidates.length,1);return candidates[0];
}
async function run(){
 const app=await createFixture({count:1});
 try {
  const pid=ownFixture(app);
  archiveFinancialRevision(financialFixtureRoots(app.tmp));
  for(const delay of [0,0,4100,0,4100,0]){
   const prime=await app.request('/api/lock/status');assert.equal(prime.status,200);await wait(10);
   const item=capture={pauseMs:delay,priorKeepAlive:prime.headers['keep-alive']||null};
   let resume=null;if(delay){
    assert.equal(pid,ownFixture(app));
    assert(pid.kill('SIGSTOP'));
    resume=wait(delay).then(()=>{assert.equal(pid,ownFixture(app));assert(pid.kill('SIGCONT'));item.resumedAtMs=Math.round(performance.now()-t0);});
   }
   const t0=performance.now();
   try{
    const r=await app.request('/api/research/evolution?symbol=600000');
    item.response=r.status;item.roe=r.body?.result?.market?.financialHealth?.metrics?.find(x=>x.id==='roePct')?.value??null;
    item.keepAlive=r.headers['keep-alive']||null;
   }catch(e){
    if(!e.message.startsWith('studio fixture timeout '))throw e;
    item.timeout=JSON.parse(e.message.slice('studio fixture timeout '.length));
   }finally{
    item.ms=+(performance.now()-t0).toFixed(2);capture=null;
    if(resume)await resume;
   }
   if(!delay){assert.equal(item.response,200);assert.equal(item.roe,12);}
   report.series.push(item);
   if(item.timeout)await wait(1200);
  }
 }finally{
  await app.close();dc.unsubscribe('http.client.request.start',observer);
 }
 report.end=new Date().toISOString();console.log(JSON.stringify(report,null,1));
}
run().catch(e=>{console.error(e.name,e.code||'',e.stack.split('\n').filter(x=>x.includes('live.cjs')).slice(0,2));process.exitCode=1;});
