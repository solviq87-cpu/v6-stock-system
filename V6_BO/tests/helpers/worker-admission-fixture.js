'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const vm=require('node:vm'),http=require('node:http'),net=require('node:net'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const source=path.resolve(__dirname,'../..');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function isolation(){
 const script=fs.readFileSync(path.join(__dirname,'../full-server-isolated-smoke.js'),'utf8');
 const start=script.indexOf('function sourceDataInventory(){'),end=script.indexOf('async function stop(child){',start);
 assert.ok(start>=0&&end>start);const context={fs,os,path,crypto,source,offlineBoot:true};
 vm.createContext(context);vm.runInContext(script.slice(start,end),context);
 return {create:context.isolatedFixture,inventory:context.sourceDataInventory};
}
const freePort=()=>new Promise((resolve,reject)=>{
 const server=net.createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{
  const port=server.address().port;server.close(()=>resolve(port));});
});
async function createFixtureService({adaptive=false,singleCpu=false,startupPause=''}={}){
 const boundary=isolation(),before=boundary.inventory(),fixture=boundary.create();
 const preload=path.join(fixture.root,'worker-admission-fixture.cjs');
 fs.copyFileSync(path.join(__dirname,'worker-admission-fixture-preload.cjs'),preload);
 fs.copyFileSync(path.join(source,'config/research-calendar-2026.json'),path.join(fixture.root,'config/research-calendar-2026.json'));
 let child,logs='',sequence=0,port;const pending=new Map();
 function request(url,{method='GET',body,token,origin}={}){
  return new Promise((resolve,reject)=>{
   const text=body===undefined?'':JSON.stringify(body);
   const req=http.request({hostname:'127.0.0.1',port,path:url,method,agent:false,timeout:5000,
    headers:{Connection:'close',Origin:origin||'http://127.0.0.1:'+port,
     ...(text?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(text)}:{}),
     ...(token?{Authorization:'Bearer '+token}:{})}},res=>{
      let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>{
       let value;try{value=JSON.parse(body);}catch{value=null;}resolve({status:res.statusCode,headers:res.headers,text:body,value});});
   });req.once('error',reject);req.once('timeout',()=>req.destroy(Error('fixture HTTP timeout')));req.end(text);
  });
 }
 async function stop(){
  if(!child?.pid)return;
  const exited=child.exitCode===null&&child.signalCode===null?new Promise(resolve=>child.once('exit',resolve)):Promise.resolve();
  try{process.kill(-child.pid,'SIGKILL');}catch(error){if(error.code!=='ESRCH')throw error;}
  await exited;
  for(const value of pending.values()){clearTimeout(value.timer);value.reject(Error('fixture stopped'));}pending.clear();
 }
 async function start(){
  port=await freePort();
  const env={PATH:'/usr/bin:/bin',HOME:fixture.root,TZ:'UTC',LANG:'C.UTF-8',TMPDIR:path.join(fixture.root,'tmp'),
   PORT:String(port),HOST:'127.0.0.1',QD_CLOUD:'1',V6_ISOLATED_BOOT_SMOKE:'1',
   V6_ORDER_ACCOUNTS_DIR:path.join(fixture.root,'data','order-accounts'),
   V6_ADAPTIVE_WORKER_BUDGET:adaptive?'1':'0',V6_PAUSED_OPTIONAL_RESEARCH_WORKERS:startupPause};
  const args=[path.join(__dirname,'deny-network-connect.py')];
  if(singleCpu){
   const affinity=/^Cpus_allowed_list:\s*(\d+)/m.exec(fs.readFileSync('/proc/self/status','utf8'));
   assert.ok(affinity,'Linux native affinity must be observable');args.push('/usr/bin/taskset','-c',affinity[1]);
  }
  args.push(process.execPath,'--require',fixture.guard,'--require',preload,'server.js');
  child=spawn('/usr/bin/python3',args,{cwd:fixture.root,env,detached:true,stdio:['ignore','pipe','pipe','ipc']});
  child.on('message',message=>{const value=pending.get(message.id);if(!value)return;
   pending.delete(message.id);clearTimeout(value.timer);message.error?value.reject(Error(message.error)):value.resolve(message.result);});
  child.stdout.on('data',chunk=>{logs=(logs+chunk).slice(-16000);});child.stderr.on('data',chunk=>{logs=(logs+chunk).slice(-16000);});
  let ready=false;
  for(let i=0;i<60;i++){
   assert.equal(child.exitCode,null,'original service exited: '+logs.slice(-1000));
   try{if((await request('/api/lock/status')).status===200){ready=true;break;}}catch{}
   await delay(100);
  }
  assert.ok(ready,'original service availability: '+logs.slice(-1000));
 }
 const command=(op,input={})=>new Promise((resolve,reject)=>{
  const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('fixture command timeout: '+op));},30000);
  pending.set(id,{resolve,reject,timer});child.send({id,op,input});
 });
 async function login(role='edit',editor){
  const result=await request('/api/lock/unlock',{method:'POST',body:{
   password:role==='edit'?'V6-FIXTURE-EDIT-ONLY-20261114':'V6-FIXTURE-VIEW-ONLY-20261114',role:'auto',fp:'B13-B15-fixture-'+role}});
  assert.equal(result.value.ok,true);assert.equal(result.value.role,role);
  let session=result.value;
  if(role==='view'&&session.pending){
   assert.ok(editor&&session.req);
   const req=session.req;
   const approval=await request('/api/lock/pending-approve',{method:'POST',token:editor,body:{req,allow:true}});
   assert.equal(approval.value.ok,true);
   session=(await request('/api/lock/pending-status?req='+encodeURIComponent(req))).value;
   assert.equal(session.state,'allowed');assert.equal(session.role,role);
  }
  assert.ok(session.token);return session.token;
 }
 async function close(){
  await stop();const violations=fs.existsSync(fixture.violations)?fs.readFileSync(fixture.violations,'utf8'):'';
  fs.rmSync(fixture.root,{recursive:true,force:true});assert.equal(violations,'','private-copy boundary');
  assert.deepEqual(boundary.inventory(),before,'source private state changed');
 }
 try{await start();return {root:fixture.root,get base(){return 'http://127.0.0.1:'+port;},request,command,login,close,async restart(){await stop();await start();}};}
 catch(error){await close();throw error;}
}
function factorPayload(stocks=100){
 const tradingDates=[];
 for(let n=0;tradingDates.length<26;n++){
  const date=new Date(Date.UTC(2026,5,1+n));if(date.getUTCDay()!==0&&date.getUTCDay()!==6)tradingDates.push(date.toISOString().slice(0,10));
 }
 const bars=tradingDates.map((date,index)=>{const close=100+index+(index%3)*2;return {date,open:close-1,high:close+2,low:close-2,close,
  volume:1000+30*index+(index%4)*100,amount:120000+index*500,complete:true,availableAt:date+'T15:05:00+08:00'};});
 return {schemaVersion:1,asOf:tradingDates[20],observedAt:tradingDates[20]+'T15:10:00+08:00',tradingDates,
  stocks:Array.from({length:stocks},(_,index)=>({symbol:String(600001+index),bars,
   factorMetadata:{source:'explicit-test-fixture',datasetVersion:'same-workload-v1',priceAdjustment:'split-dividend-adjusted',
    volumeAdjustment:'split-adjusted',adjustmentAsOf:tradingDates[20]+'T15:06:00+08:00',volumeUnit:'shares',amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover'}}))};
}
module.exports={createFixtureService,factorPayload,delay};
