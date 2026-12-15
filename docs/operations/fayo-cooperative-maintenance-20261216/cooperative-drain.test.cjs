'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {fork}=require('node:child_process');const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),net=require('node:net');
const fixture=path.join(__dirname,'drain-fixture.cjs');
function delay(ms){return new Promise(r=>setTimeout(r,ms));}
async function start(t,scenario='normal'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-cooperative-'));
 const child=fork(fixture,[dir,scenario],{stdio:['ignore','ignore','pipe','ipc']});let errors='';child.stderr.on('data',b=>errors+=b);
 t.after(()=>{if(child.exitCode===null)child.kill('SIGTERM');fs.rmSync(dir,{recursive:true,force:true});});
 const ready=await new Promise((resolve,reject)=>{child.on('message',m=>{if(m.ready||m.installationError)resolve(m);});child.once('exit',code=>reject(Error(`early exit ${code} ${errors}`)));});
 const send=(args,extra={})=>new Promise((resolve,reject)=>{
  const socket=net.connect(path.join(dir,'control.sock'));let data='';socket.on('error',reject);
  socket.on('connect',()=>socket.write(JSON.stringify({args,...extra})+'\n'));
  socket.on('data',chunk=>data+=chunk);socket.on('end',()=>{try{resolve(JSON.parse(data));}catch(e){reject(e);}});
 });
 return {child,dir,ready,send,async settled(){let x;for(let i=0;i<50;i++){x=await send({action:'status'});if(x.ready)return x;await delay(20);}throw Error('not drained '+JSON.stringify(x));}};
}
function get(port,p='/') {return new Promise((resolve,reject)=>{http.get({host:'127.0.0.1',port,path:p,agent:false},res=>{let b='';res.on('data',c=>b+=c);res.on('end',()=>resolve({status:res.statusCode,body:b}));}).on('error',reject);});}
test('rejects invalid audit before installing any maintenance hook',async t=>{
 const f=await start(t,'bad-audit');assert.equal(f.ready.installationError,'AUDIT_CHAIN_INVALID');
});
test('requires authentication, exact process identity, confirmation and owned freeze',async t=>{
 const f=await start(t);assert.equal((await f.send({action:'drain',confirm:true},{token:'wrong'})).code,'AUTH_REQUIRED');
 assert.equal((await f.send({action:'drain',confirm:true,expectedPid:1})).code,'PROCESS_IDENTITY_CHANGED');
 assert.equal((await f.send({action:'drain'})).code,'CONFIRM_REQUIRED');
 await f.send(null,{kind:'freeze-off'});assert.equal((await f.send({action:'drain',confirm:true})).code,'ACTIVE_OWNED_FREEZE_REQUIRED');
 assert.equal((await get(f.ready.port)).status,200);
});
test('fences new requests and periodic work and resumes the same instance without signals',async t=>{
 const f=await start(t);await delay(40);assert.equal((await f.send({action:'drain',confirm:true})).mode,'draining');
 const before=fs.readFileSync(path.join(f.dir,'ticks'),'utf8');await delay(80);
 assert.equal(fs.readFileSync(path.join(f.dir,'ticks'),'utf8'),before);
 assert.equal((await get(f.ready.port)).status,503);
 const result=await f.send({action:'resume',confirm:true});assert.equal(result.mode,'running');assert.equal(result.signalsSent,0);
 assert.equal((await get(f.ready.port)).status,200);await delay(40);assert.ok(fs.readFileSync(path.join(f.dir,'ticks'),'utf8').length>before.length);
});
test('an existing unresolved promise blocks stop; its later write survives drain',async t=>{
 const f=await start(t,'promise');await f.send({action:'drain',confirm:true});
 const state=await f.send({action:'status'});assert.ok(state.pendingTypes.PROMISE>0);assert.equal(state.ready,false);
 assert.equal((await f.send({action:'stop',confirm:true})).code,'DRAIN_NOT_VERIFIED');assert.equal(f.child.exitCode,null);
 await f.send(null,{kind:'finish'});await f.settled();assert.equal(fs.readFileSync(path.join(f.dir,'promise-finished'),'utf8'),'preserved');
});
test('a callback write scheduled before admission closes completes before readiness',async t=>{
 const f=await start(t,'callback');await f.send({action:'drain',confirm:true});const s=await f.send({action:'status'});assert.equal(s.ready,false);
 await f.settled();assert.equal(fs.readFileSync(path.join(f.dir,'late-write'),'utf8'),'preserved');
});
test('an unregistered raw listener blocks exit instead of being silently excluded',async t=>{
 const f=await start(t,'unknown');await f.send({action:'drain',confirm:true});await delay(50);
 const s=await f.send({action:'status'});assert.equal(s.ready,false);assert.ok(s.pendingTypes.TCPSERVERWRAP>0);
 assert.equal((await f.send({action:'stop',confirm:true})).code,'DRAIN_NOT_VERIFIED');
 await f.send(null,{kind:'close-unknown'});await f.settled();
});
test('an in-flight HTTP response finishes while new ingress is refused',async t=>{
 const f=await start(t);const pending=get(f.ready.port,'/held');await delay(40);await f.send({action:'drain',confirm:true});
 assert.equal((await f.send({action:'status'})).ready,false);assert.equal((await get(f.ready.port)).status,503);
 assert.deepEqual(await pending,{status:200,body:'finished'});await f.settled();
});
test('an existing SSE stream closes gracefully and does not remain a hidden writer',async t=>{
 const f=await start(t);let req;
 const finished=new Promise((resolve,reject)=>{req=http.get({host:'127.0.0.1',port:f.ready.port,path:'/sse',agent:false},res=>{res.once('data',async()=>{await f.send({action:'drain',confirm:true});});res.on('data',()=>{});res.on('end',resolve);});req.on('error',reject);});
 await finished;await f.settled();assert.equal(f.child.exitCode,null);
});
test('deadline restores admission on the same PID and never converts an incomplete drain into success',async t=>{
 const f=await start(t,'deadline');await f.send({action:'drain',confirm:true});await delay(220);
 const s=await f.send({action:'status'});assert.equal(s.mode,'running');assert.equal(s.ready,false);assert.equal(s.signalsSent,0);assert.equal((await get(f.ready.port)).status,200);
});
test('freeze ownership loss blocks stop even after resources have settled',async t=>{
 const f=await start(t);await f.send({action:'drain',confirm:true});await f.settled();await f.send(null,{kind:'freeze-off'});
 assert.equal((await f.send({action:'stop',confirm:true})).code,'DRAIN_NOT_VERIFIED');assert.equal(f.child.exitCode,null);
});
test('cooperative exit is observed as code zero only after drain; audit records the zero pending state',async t=>{
 const f=await start(t);await f.send({action:'drain',confirm:true});await f.settled();
 const exited=new Promise(r=>f.child.once('exit',(code,signal)=>r({code,signal})));
 const answer=await f.send({action:'stop',confirm:true});assert.equal(answer.stopAccepted,true);assert.equal(answer.exitConfirmed,false);
 assert.deepEqual(await exited,{code:0,signal:null});
 const records=fs.readFileSync(path.join(f.dir,'audit.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
 assert.equal(records.at(-1).action,'maintenance.stopped-after-drain');assert.equal(records.at(-1).detail.pendingResources,0);assert.equal(records.at(-1).detail.signalsSent,0);
});

test('SSE cleanup triggered by a control command remains business work until its delayed write finishes',async t=>{
 const f=await start(t,'sse-cleanup');
 await new Promise((resolve,reject)=>{http.get({host:'127.0.0.1',port:f.ready.port,path:'/sse',agent:false},res=>{
  res.once('data',async()=>{await f.send({action:'drain',confirm:true});});res.on('data',()=>{});res.on('end',resolve);
 }).on('error',reject);});
 const before=await f.send({action:'status'});assert.equal(before.ready,false);assert.ok(before.pendingResources>0);
 await f.settled();assert.equal(fs.readFileSync(path.join(f.dir,'cleanup-finished'),'utf8'),'preserved');
});

test('deactivation restores the same process and existing periodic callbacks for rollback',async t=>{
 const f=await start(t);await delay(40);await f.send({action:'drain',confirm:true});
 const s=await f.send({action:'deactivate',confirm:true});assert.equal(s.controllerActive,false);assert.equal(s.ready,false);
 const before=fs.readFileSync(path.join(f.dir,'ticks'),'utf8').length;await delay(60);
 assert.ok(fs.readFileSync(path.join(f.dir,'ticks'),'utf8').length>before);assert.equal((await get(f.ready.port)).status,200);assert.equal(f.child.exitCode,null);
});
