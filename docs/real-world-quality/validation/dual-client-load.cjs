'use strict';

// Two HTTP peers use the current Nova entrypoints and the same temporary account.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const root=path.resolve(process.argv[2]);
const {createFixture}=require(path.join(root,'V6_BO/tests/helpers/v6-studio-fixture.js'));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function serverResources(pid) {
  const fields=fs.readFileSync('/proc/'+pid+'/stat','utf8').split(') ')[1].split(' ');
  const status=fs.readFileSync('/proc/'+pid+'/status','utf8');
  const io=fs.readFileSync('/proc/'+pid+'/io','utf8');
  const take=(s,key)=>Number(s.match(new RegExp('^'+key+':\\s+(\\d+)','m'))[1]);
  return {ticks:Number(fields[11])+Number(fields[12]),rssKiB:take(status,'VmRSS'),peakRssKiB:take(status,'VmHWM'),
    physicalReadBytes:take(io,'read_bytes'),physicalWriteBytes:take(io,'write_bytes')};
}
async function run(){
  const fixture=await createFixture({count:2});
  try {
    const pids=execFileSync('ps',['-o','pid=','--ppid',String(process.pid)],{encoding:'utf8'}).trim().split(/\s+/);
    const pid=pids.find(id=>{try{return fs.realpathSync('/proc/'+id+'/cwd')===fs.realpathSync(fixture.tmp);}catch{return false;}});
    assert.ok(pid,'server process with temporary working directory required');
    const paths=['/api/lock/status','/api/risk-workbench?account=pool'];
    const tickHz=Number(execFileSync('getconf',['CLK_TCK'],{encoding:'utf8'}).trim());
    const each=async(entry)=>{
      let receivedBytes=0;
      const shell=await fixture.request(entry);
      assert.equal(shell.status,200);assert.match(shell.raw,/绯曜 FAYO/);receivedBytes+=Buffer.byteLength(shell.raw);
      const auth=await fixture.request(paths[0]);assert.equal(auth.status,200);assert.equal(auth.body.role,'edit');
      receivedBytes+=Buffer.byteLength(auth.raw);
      const risk=await fixture.request(paths[1]);assert.equal(risk.status,200);assert.equal(risk.body.ok,true);
      const record=risk.body.result;assert.equal(record.protocol,'fayo-risk-workbench-v1');
      assert.equal(record.account.id,'pool');receivedBytes+=Buffer.byteLength(risk.raw);
      return {receivedBytes,scope:hash([auth.body.role,record.protocol,record.account.id,record.summary])};
    };
    const batch=()=>Promise.all([each('/'),each('/m')]);
    await batch();
    const start=serverResources(pid),waves=[];
    for(let i=0;i<8;i++){
      const cpu=serverResources(pid),at=performance.now(),result=await batch(),durationMs=performance.now()-at;
      const finish=serverResources(pid);assert.equal(result[0].scope,result[1].scope);
      waves.push({durationMs,commonScopeHash:result[0].scope,serverCpuMs:(finish.ticks-cpu.ticks)*1000/tickHz,
        receivedHttpBodyBytes:result.reduce((n,x)=>n+x.receivedBytes,0)});
    }
    const end=serverResources(pid);
    const rev=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
    const config={entries:['/','/m'],paths,waves:8,requestsPerWave:6,role:'edit',account:'pool',stocks:2};
    return {commit:rev,node:process.version,endedAt:new Date().toISOString(),configHash:hash(config),config,
      warmupWaves:1,requests:48,expectedHttp200:48,observedHttp200:48,externalRequests:0,physicalDevices:0,tickHz,
      scope:'local backend HTTP only; excludes device rendering and provider traffic',start,end,waves};
  } finally {await fixture.close();}
}
run().then(row=>console.log(JSON.stringify(row))).catch(e=>{console.error(e);process.exitCode=1;});
