// A real-clock monitor/backoff/restart exercise. Only the ephemeral loopback
// endpoint is contacted. Run with Node 24 on Linux; allow about four minutes.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {setTimeout:delay} = require('node:timers/promises');
const q = require('../../V6_BO/src/core/stock-observation-queue');
const {createStockObservationMonitor} = require('../../V6_BO/src/core/stock-observation-monitor');

async function worker(archive,port) {
  const capture=()=>new Promise((resolve,reject)=>{
    const request=http.get({hostname:'127.0.0.1',port,path:'/fixture',agent:false},response=>{
      let body=''; response.setEncoding('utf8'); response.on('error',reject);
      response.on('data',chunk=>{body+=chunk;});
      response.on('end',()=>resolve(response.statusCode===503?{status:'unavailable'}:JSON.parse(body)));
    });
    request.on('error',reject);
  });
  const monitor=createStockObservationMonitor({queueRoot:archive,intervalMs:60000,keepAlive:true},{capture});
  monitor.start();
}
async function measure() {
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-queue-restart-'));
  const archive=path.join(temp,'queue');
  const startedAt=Date.now(),events=[],samples=[],requestTimes=[],backoffs=[];
  const body=JSON.stringify({status:'captured',observation:{revision:1,observationHash:'a'.repeat(64)},
    history:{provider:'offline-fixture',rawHash:'b'.repeat(64),observedAt:startedAt}});
  let requests=0,rxBytes=0,txBytes=0;
  const server=http.createServer((req,res)=>{
    assert.equal(req.url,'/fixture'); requests++; requestTimes.push(Date.now());
    const socket=req.socket;socket.once('close',()=>{rxBytes+=socket.bytesRead;txBytes+=socket.bytesWritten;});
    if(requests===2){socket.destroy();return;}
    res.writeHead(requests===1?503:200,{'Content-Type':'application/json','Connection':'close'});
    res.end(requests===1?'{}':body);
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  let child;
  function launch(){
    child=spawn(process.execPath,[__filename,'worker',archive,String(server.address().port)],{stdio:['ignore','ignore','inherit']});
    events.push({at:Date.now(),action:'worker-start',pid:child.pid});
  }
  async function stop(signal) {
    if(!child||child.exitCode!==null||child.signalCode!==null)return;
    const closed=once(child,'exit');child.kill(signal);await closed;
    events.push({at:Date.now(),action:'worker-stop',pid:child.pid,signal});
  }
  try{
    q.enqueueStockObservation(archive,{symbol:'600519',decisionAt:startedAt,trigger:'push-attempt'});
    launch();
    let previousAttempts=0,successAt=null;
    while(Date.now()-startedAt<310000) {
      await delay(2000);
      assert.equal(child.exitCode,null); assert.equal(child.signalCode,null);
      const state=q.readStockObservationQueue(archive);
      const proc=fs.readFileSync('/proc/'+child.pid+'/status','utf8');
      const rssKiB=Number(/^VmRSS:\s+(\d+)/m.exec(proc)[1]);
      const cpuLine=fs.readFileSync('/proc/'+child.pid+'/stat','utf8').split(') ')[1].split(' ');
      samples.push({elapsedMs:Date.now()-startedAt,pid:child.pid,rssKiB,
        cpuTicks:Number(cpuLine[11])+Number(cpuLine[12]),pending:state.counts.pending,
        attempts:state.counts.attempts,bytes:state.bytes,requests});
      if(state.counts.attempts>previousAttempts){
        events.push({at:Date.now(),action:'attempt-persisted',count:state.counts.attempts,result:state.counts.completed?'captured':'unavailable'});
        const retry=state.pending[0]?.nextAttemptAt;
        if(retry) backoffs.push(retry);
        if(state.counts.attempts===1){
          await stop('SIGKILL');
          assert.equal(q.readStockObservationQueue(archive).counts.pending,1);
          launch();
        }
        if(state.counts.completed)successAt=Date.now();
        previousAttempts=state.counts.attempts;
      }
      if(successAt&&Date.now()-successAt>=61000)break;
    }
    assert.ok(successAt,'capture never recovered');
    assert.ok(Date.now()-successAt>=60000,'one quiet post-recovery tick is required');
    assert.equal(requests,3);assert.equal(backoffs.length,2);
    for(let i=0;i<backoffs.length;i++)assert.ok(requestTimes[i+1]>=backoffs[i]);
    const state=q.readStockObservationQueue(archive);
    assert.equal(state.counts.completed,1);assert.equal(state.counts.failed,0);assert.equal(state.counts.attempts,3);
    assert.equal(state.canTrade,false);assert.equal(state.canNotify,false);
    await stop('SIGTERM');
    return {startedAt:new Date(startedAt).toISOString(),durationMs:Date.now()-startedAt,node:process.version,
      intervalMs:60000,endpoint:'loopback-only',sequence:['HTTP 503','socket reset','HTTP 200'],
      externalRequests:0,requests,rxBytes,txBytes,requestTimes,backoffs,events,samples,
      evidenceAgeAtRecoveryMs:requestTimes[2]-startedAt,snapshotCanTrade:state.canTrade,finalCounts:state.counts};
  }finally{await stop('SIGKILL');server.close();await once(server,'close');fs.rmSync(temp,{recursive:true,force:true});}
}
if(process.argv[2]==='worker')worker(process.argv[3],Number(process.argv[4])).catch(e=>{console.error(e);process.exitCode=1;});
else measure().then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
