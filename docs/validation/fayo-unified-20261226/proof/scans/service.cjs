'use strict'
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict')
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'))
const day='2026-11-16',now=Date.parse(day+'T10:30:00+08:00')
const sha=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
;(async()=>{
 const clock=path.join(__dirname,'fixture.clock')
 fs.writeFileSync(clock,''+now)
 let f
 try{
  const actual=Date.now
  try{Date.now=()=>now;f=await createFixture({clockFile:clock,count:3})}finally{Date.now=actual}
  const hashes=Object.fromEntries(['tianshu.html','phoenix-card-readouts.mjs'].map(n=>[n,crypto.createHash('sha256').update(fs.readFileSync(path.join(f.tmp,'public/nova/',n))).digest('hex')]))
  const ret=cp.spawnSync('python3',[path.join(__dirname,'scan.py'),process.argv[2]],{input:JSON.stringify({sha,hashes,day,now,base:'http://127.0.0.1:'+f.port,edit:f.token,view:f.viewerToken}),stdio:['pipe','inherit','inherit'],timeout:150000})
  assert.equal(ret.status,0,ret.error?.message)
 }finally{await f?.close();fs.rmSync(clock,{force:true})}
})().catch(e=>{console.error(e.message);process.exitCode=1})
