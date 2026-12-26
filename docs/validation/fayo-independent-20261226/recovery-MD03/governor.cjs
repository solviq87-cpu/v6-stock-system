'use strict'
// Two real processes use one disposable state file. All tasks are local; no supplier connection.
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process')
const rel='src/core/market-request-governor.js',api=require(path.resolve(rel))
const em='https://push2.eastmoney.com/',tx='https://qt.gtimg.cn/'
const create=stateFile=>api.createMarketRequestGovernor({stateFile,sharedStarts:true})
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const stamp=()=>new Date().toISOString()
const outcome=async f=>{try{return {ok:true,value:await f()}}catch(e){return {ok:false,code:e.code,status:e.status,resumeAt:e.resumeAt,blocked:e.stateUnavailable===true}}}
if(process.argv[2]==='writer'){
 const writer=create(process.argv[3])
 process.on('message',async m=>{
  if(m!=='start') return
  const start=Date.now(),hit=await outcome(()=>writer.checkResponse(em,429,{}))
  process.send({start,end:Date.now(),hit},()=>process.exit(0))
 })
 process.send({ready:true});return
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'local-market-lock-'))
const out={utc:stamp(),sha:cp.execFileSync('git',['rev-parse','HEAD']).toString().trim(),source:rel,hash:sha(fs.readFileSync(rel)),runtime:process.version,networkRequests:0,scope:'Actual fs operations + two child processes. Only a local checkResponse(429) and no-network tasks. No live upstream requests, no timer overrides, no state deletion until disposable processes end.',attempts:[]}
function runTask(g,key){return outcome(()=>g.run(key,()=>true))}
async function attempt(id,crash=false){
 const p=path.join(dir,'case'+id);fs.mkdirSync(p,{mode:0o700})
 const f=p+'/cooldown.json',lock=f+'.lock',r=create(f),start=r.state(tx)
 const worker=cp.fork(__filename,['writer',f],{stdio:['ignore','ignore','inherit','ipc']})
 const data={id,crash,initial:start};out.attempts.push(data)
 const done=new Promise((resolve,reject)=>{
  worker.on('error',reject)
  worker.on('exit',(code,signal)=>{data.exit={code,signal};resolve()})
  worker.on('message',m=>{
   if(!m.ready){data.writer=m;return}
   worker.send('start')
   const t=performance.now()
   do {
    if(fs.existsSync(lock)){
     data.detectAt=Date.now()
     if(crash)worker.kill('SIGKILL')
     data.during=r.state(tx)
     data.lockVisibleAfterState=fs.existsSync(lock);break
    }
   }while(performance.now()-t<85)
  })
 })
 await done
 data.end=stamp();data.residual=fs.existsSync(lock);data.stored=fs.existsSync(f)?sha(fs.readFileSync(f)):null
 data.afterTx=r.state(tx);data.afterEm=r.state(em)
 const b=create(f)
 data.newObserverTx=b.state(tx);data.newObserverEm=b.state(em)
 data.probes={oldTx:await runTask(r,tx),newTx:await runTask(b,tx),newEm:await runTask(b,em)}
 if(crash&&data.residual)assert(!data.probes.newTx.ok&&!data.probes.newEm.ok)
 if(!crash){
  assert.equal(data.writer.hit.status,429);assert(!data.residual&&data.stored);assert.equal(data.newObserverEm.restrictionStatus,429)
  assert(!data.probes.newEm.ok&&data.probes.newTx.ok)
 }
 return {data,r,f,b}
}
async function main(){
 let live,aborted
 for(let i=1;i<=8;i++){const sample=await attempt(i);if(sample.data.during?.stateUnavailable&&sample.data.lockVisibleAfterState){live=sample;break}}
 for(let i=11;i<=16;i++){const sample=await attempt(i,true);if(sample.data.residual){aborted=sample;break}}
 if(!live)throw Error('No observed overlap; retain inconclusive record')
 out.liveNumber=live.data.id;out.abnormalNumber=aborted?.data.id
 const badFile=path.join(dir,'bad.json');fs.writeFileSync(badFile,'{"schemaVersion":',{mode:0o600})
 const corrupt=create(badFile);out.corrupt={error:await runTask(corrupt,tx),state:corrupt.state(em)}
 assert(!out.corrupt.error.ok)
 const writerStop=live.data.writer.hit.resumeAt
 const gov=api.createMarketRequestGovernor({minIntervalMs:1000,maxQueue:1,maxActive:1})
 let release,ran=false
 const gate=new Promise(res=>release=res),active=gov.run(tx,()=>gate)
 const ctrl=new AbortController()
 const waiting=outcome(()=>gov.run(tx,()=>{ran=true},{signal:ctrl.signal}))
 const full=await runTask(gov,tx),start=performance.now()
 ctrl.abort()
 const cancelled=await waiting,elapsed=performance.now()-start
 const separate=await runTask(gov,em)
 release('done');await active
 out.queue={full,cancelled,ran,elapsed,separate,after:gov.state(tx)}
 assert(!ran&&!full.ok&&!cancelled.ok&&separate.ok)
 console.error('OBSERVED',out.liveNumber,out.abnormalNumber,live.data.afterTx.stateUnavailable,live.data.newObserverTx.stateUnavailable,out.queue.cancelled.code,'real expiry',new Date(writerStop).toISOString())
 await new Promise(res=>setTimeout(res,Math.max(0,writerStop-Date.now()+400)))
 const restarted=create(live.f)
 out.afterCooldown={when:Date.now(),resumeAt:writerStop,oldTx:await runTask(live.r,tx),oldEm:await runTask(live.r,em),noCollisionEm:await runTask(live.b,em),freshTx:await runTask(restarted,tx),state:live.r.state(tx),fileUnchanged:sha(fs.readFileSync(live.f))===live.data.stored}
 if(aborted)out.orphanPreserved=fs.existsSync(aborted.f+'.lock')
 console.error('FINAL',out.afterCooldown)
}
main().catch(e=>{out.error=String(e);console.error(e);process.exitCode=1}).finally(()=>{out.end=stamp();console.log(JSON.stringify(out,null,1));fs.rmSync(dir,{recursive:true,force:true})})
