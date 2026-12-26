// Only private state directories; no source I/O and no server hooks.
'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict')
const digest=x=>crypto.createHash('sha256').update(x).digest('hex')
function check(){return require(path.resolve('em.js')).backoffStats().marketRequests.map(r=>({provider:r.provider,held:r.stateUnavailable,status:r.restrictionStatus,until:r.cooldownUntil}))}
const run=process.argv[2]
if(run==='after') {console.log(JSON.stringify(check()));process.exit()}
if(run==='trial'){
 const dir=process.env.V6_MARKET_REQUEST_STATE_DIR,file=dir+'/cooldown.json',lock=file+'.lock'
 const output={before:check()}
 const w=cp.fork(__dirname+'/governor.cjs',['writer',file],{stdio:['ignore','ignore','inherit','ipc']})
 w.on('message',m=>{
  if(!m.ready){output.writer=m;return}
  w.send('start')
  const t=performance.now()
  do{
   if(fs.existsSync(lock)){
    output.readAt=Date.now();output.collision=check();output.stillLocked=fs.existsSync(lock)
    return
   }
  }while(performance.now()-t<55)
 })
 w.on('exit',(code,signal)=>{
  output.exit={code,signal};assert.equal(code,0);output.leftover=fs.existsSync(lock)
  output.post=check();output.fresh=JSON.parse(cp.execFileSync(process.execPath,[__filename,'after']))
  output.sha256=digest(fs.readFileSync(file));console.log(JSON.stringify(output));process.exit()
 })
 return
}
const report={utc:new Date().toISOString(),sha:cp.execFileSync('git',['rev-parse','HEAD']).toString().trim(),emSha256:digest(fs.readFileSync('em.js')),scenarios:[],calls:0,scope:'Original em.backoffStats inside observer process. Only synthetic 429 in concurrent writer. No requests, no deleted existing locks.'}
for(let n=0;n<6;n++){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'isolated-orig-em-'))
 try{
  const z=JSON.parse(cp.execFileSync(process.execPath,[__filename,'trial'],{env:{...process.env,V6_MARKET_REQUEST_STATE_DIR:dir}}));report.scenarios.push(z)
  assert(!z.leftover&&z.fresh.every(a=>!a.held))
  if(z.post.every(a=>a.held)){report.affected=z.post.map(v=>v.provider);break}
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
console.log(JSON.stringify(report,null,1))
