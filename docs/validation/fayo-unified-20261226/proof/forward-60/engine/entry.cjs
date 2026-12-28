'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process');
const {makeScenario,steps,fingerprintDir}=require(path.resolve('tests/helpers/fayo-forward-fixture.cjs'));
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture.js'));
const {createHash}=require('node:crypto');
async function test(){
 const s=makeScenario(),start=new Date(),series=[];
 let f,now;
 try{
  for(const k of steps){
   ({now}=s.prepare(k));
   const run=await s.apply(now);
   assert.equal(run.forward60?.status,'recorded');
   series.push({k,at:now,status:run.status,shadow:run.shadowStatus,forward60:run.forward60});
  }
  const clockFile=path.join(__dirname,'clock-'+process.pid);
  try{
   fs.writeFileSync(clockFile,String(now+3000));
   const real=Date.now;
   try{
    Date.now=()=>now+3000;
    process.env.V6_FACTOR_AGENT_CONFIG_FILE=s.file;process.env.V6_FACTOR_AGENT_DIR=s.config.outputDir;
    f=await createFixture({count:1,clockFile});
   }finally{Date.now=real;delete process.env.V6_FACTOR_AGENT_CONFIG_FILE;delete process.env.V6_FACTOR_AGENT_DIR}
   fs.copyFileSync('config/research-calendar-2027.json',path.join(f.tmp,'config/research-calendar-2027.json'));
   const before=fingerprintDir(s.dir),read=()=>f.request('/api/research/learning-runtime');
   const ok=await read(),denied=await f.request('/api/research/learning-runtime','GET',null,f.viewerToken);
   const body=ok.body.result??{};
   console.log(ok.status,body.overall,body.current?.status,body.forward60?.status,denied.status);
   assert.equal(body.forward60?.recorded,4);assert.equal(body.forward60?.missing,56);
   assert.equal(denied.status,403);assert.ok(!denied.body.result);
   const ctx={edit:f.token,base:'http://127.0.0.1:'+f.port,now:now+3000};
   const py=cp.spawnSync('python3',[path.join(__dirname,'cards.py')],{input:JSON.stringify(ctx),encoding:'utf8',timeout:145000,maxBuffer:1000000});
   if(py.status!==0)throw Error(py.stderr.slice(-1400));
   const cards=JSON.parse(py.stdout);
   assert.deepEqual(fingerprintDir(s.dir),before);
   const sha256=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
   const evidence={start,end:new Date(),revision:cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
    files:Object.fromEntries(['src/core/factor-forward-progress.js','src/core/learning-runtime-preflight.js','scripts/factor-research-agent.js','public/nova/learning-readout.mjs','public/nova/tianshu.html'].map(x=>[x,sha256(x)])),
    synthetic:true,liveForwardDaysAdded:0,series,reader:{editor:ok.status,viewer:denied.status,viewerData:false,readOnly:true,forward60:body.forward60},cards};
   fs.writeFileSync(path.join(__dirname,process.argv[2]+'.json'),JSON.stringify(evidence,null,2)+'\n');
  }finally{await f?.close();fs.rmSync(clockFile,{force:true});}
 }finally{s.cleanup();}
}
test().catch(e=>{console.error(e.stack?.split('\n').slice(0,8).join('\n'));process.exitCode=1;});
