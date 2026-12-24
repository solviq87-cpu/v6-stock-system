'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {createMarketRequestGovernor}=require('../src/core/market-request-governor');
const modulePath=require.resolve('../src/core/market-request-governor');
const tick=Date.parse('2026-11-26T16:00:00+08:00');
const EM='https://push2.eastmoney.com/api/qt/stock/get';
const TX='https://qt.gtimg.cn/q=sh600000';
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-d25-process-'));
 fs.chmodSync(dir,0o700);t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'cooldown.json');
 function child(action,at=tick,status=429,target=EM){
  const script=`
const fs=require('node:fs');
const [modulePath,file,action,at,status,target]=process.argv.slice(1);
const {createMarketRequestGovernor}=require(modulePath);
(async()=>{
 if(action==='crash-lock'){const fd=fs.openSync(file+'.lock','wx',0o600);fs.closeSync(fd);process.exit(19);}
 if(action==='corrupt'){fs.writeFileSync(file,'corrupt-from-child',{mode:0o600});return;}
 const g=createMarketRequestGovernor({stateFile:file,now:()=>Number(at),minIntervalMs:0});
 let calls=0,receipt;
 try{
  if(action==='restrict')g.checkResponse(target,Number(status),{});
  else receipt=await g.run(target,()=>{calls++;return 'fixture-only';});
 }catch(e){receipt={code:e.code,status:e.status,resumeAt:e.resumeAt,stateUnavailable:e.stateUnavailable===true};}
 console.log(JSON.stringify({receipt,calls,state:g.state(target)}));
})().catch(e=>{console.error(e);process.exitCode=1;});`;
  const r=spawnSync(process.execPath,['-e',script,modulePath,file,action,String(at),String(status),target],{
   encoding:'utf8',timeout:10000,maxBuffer:65536,
   env:{...process.env,V6_MARKET_REQUEST_STATE_DIR:path.join(dir,'unused-singleton')}
  });
  if(r.error)throw r.error;
  if(action==='crash-lock'){assert.equal(r.status,19,r.stderr);return;}
  assert.equal(r.status,0,r.stderr);
  return action==='corrupt'?null:JSON.parse(r.stdout);
 }
 return {file,child};
}
for(const status of [429,403])test('persisted HTTP '+status+' blocks a separate process until its original expiry',t=>{
 const h=fixture(t),initial=h.child('restrict',tick,status),until=tick+(status===429?60000:900000);
 assert.equal(initial.receipt.resumeAt,until);assert.equal(initial.calls,0);
 const before=fs.readFileSync(h.file,'utf8');
 const blocked=h.child('request',until-1,status);
 assert.equal(blocked.receipt.code,'MARKET_RESTRICTED');assert.equal(blocked.receipt.resumeAt,until);assert.equal(blocked.calls,0);
 const ready=h.child('request',until,status);
 assert.equal(ready.receipt,'fixture-only');assert.equal(ready.calls,1);
 assert.equal(fs.readFileSync(h.file,'utf8'),before);
});
test('a process that exits leaving the exclusive lock does not reopen the source after restart',t=>{
 const h=fixture(t);h.child('crash-lock');
 const r=h.child('request');assert.equal(r.receipt.code,'MARKET_RESTRICTED');assert.equal(r.receipt.stateUnavailable,true);
 assert.equal(r.calls,0);assert.equal(fs.existsSync(h.file+'.lock'),true);assert.equal(fs.existsSync(h.file),false);
});
test('another process can publish cooldown evidence visible to an already running governor',t=>{
 const h=fixture(t),g=createMarketRequestGovernor({stateFile:h.file,now:()=>tick,minIntervalMs:0});
 assert.equal(g.state(TX).cooldownUntil,0);
 h.child('restrict',tick,429,TX);
 assert.equal(g.state(TX).cooldownUntil,tick+60000);
 assert.equal(g.state(EM).cooldownUntil,0);
});
test('a state file corrupted by another process fences the active result and subsequent requests',async t=>{
 const h=fixture(t),g=createMarketRequestGovernor({stateFile:h.file,now:()=>tick,minIntervalMs:0});
 let finish,calls=0;
 const p=g.run(EM,()=>{calls++;return new Promise(resolve=>{finish=resolve;});});
 const result=p.then(value=>({value}),error=>({error}));
 h.child('corrupt');finish('physical task completed');
 const settled=await result;assert.equal(settled.value,undefined);assert.equal(settled.error?.stateUnavailable,true);
 assert.equal(g.state(EM).active,0);assert.equal(g.state(EM).stateUnavailable,true);
 await assert.rejects(g.run(TX,()=>{calls++;}),e=>e.code==='MARKET_RESTRICTED'&&e.stateUnavailable===true);
 assert.equal(calls,1);
});

test('MD10 production singleton spaces independent processes sharing a private directory',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-start-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const child=require('node:util').promisify(require('node:child_process').execFile);
 const script=`const {marketRequests:g}=require(process.argv[1]);
 g.run(process.argv[2],()=>console.log(Date.now(),g.measure(process.argv[2]).crossProcessStartBudget));`;
 const marks=await Promise.all([TX,'https://stock.qq.com/',TX].map(async target=>{
  const {stdout}=await child(process.execPath,['-e',script,modulePath,target],{
   timeout:12000,env:{...process.env,V6_MARKET_REQUEST_STATE_DIR:dir}});
  assert.match(stdout,/^\d+ true\n$/);
  return Number(stdout.split(' ')[0]);
 }));
 marks.sort((a,b)=>a-b);
 assert.ok(marks[1]-marks[0]>=1000&&marks[2]-marks[1]>=1000,marks.join(','));
 assert.deepEqual(fs.readdirSync(dir),['cooldown.json.tencent.start']);
});
test('MD10 shared start contention preserves abort and deadline, broken journal isolates one family',async t=>{
 const {file}=fixture(t);
 const g=createMarketRequestGovernor({stateFile:file,sharedStarts:true,maxWaitMs:80});
 const stamp=file+'.tencent.start',lock=stamp+'.lock';
 fs.writeFileSync(lock,'',{mode:0o600});
 const c=new AbortController();
 let starts=0;
 const pending=g.run(TX,()=>++starts,{signal:c.signal});
 c.abort();
 await assert.rejects(pending,{code:'MARKET_QUEUE_ABORTED'});
 await assert.rejects(g.run(TX,()=>++starts),{code:'MARKET_QUEUE_TIMEOUT'});
 assert.equal(g.measure(TX).ownerTimeouts,1);
 fs.unlinkSync(lock);
 fs.writeFileSync(stamp,'bad',{mode:0o600});
 await assert.rejects(g.run(TX,()=>++starts),{stateUnavailable:true});
 assert.equal(starts,0);
 assert.equal(g.state(TX).stateUnavailable,true);
 assert.equal(await g.run(EM,()=>++starts),1);
});

test('MD10 SYS10 interrupted dispatch re-arms one shared interval before either competing process may start',
 {skip:process.platform!=='linux',timeout:12000},async t=>{
 const {file}=fixture(t),lock=file+'.tencent.start.lock';
 const cmd=`const {createMarketRequestGovernor}=require(process.argv[1]);
 const g=createMarketRequestGovernor({stateFile:process.argv[2],sharedStarts:true,minIntervalMs:250,maxWaitMs:5000});
 const url=process.argv[3];
 g.run(url,()=>{
   if(process.argv[4]==='exit')process.exit(19);
   console.log(JSON.stringify({at:Date.now(),rearmed:g.measure(url).rearmedStarts}));
 });`;
 const args=['-e',cmd,modulePath,file,TX];
 const stopped=spawnSync(process.execPath,[...args,'exit'],{timeout:3000});
 assert.equal(stopped.status,19);
 const marker=fs.readFileSync(lock,'utf8');
 assert.match(marker,/^start-v1:/);
 const child=require('node:util').promisify(require('node:child_process').execFile);
 const end=Date.now();
 const rows=await Promise.all([1,2].map(async()=>JSON.parse((await child(process.execPath,args,{timeout:8000})).stdout)));
 rows.sort((a,b)=>a.at-b.at);
 assert.equal(rows[0].rearmed+rows[1].rearmed,1);
 assert.ok(rows[0].at>=end+250);
 assert.ok(rows[1].at>=rows[0].at+250);
 assert.equal(fs.existsSync(lock),false);
 assert.ok(Number(fs.readFileSync(file+'.tencent.start','utf8'))>=rows[1].at);
});

test('MD10 live owners and unrelated PID namespaces never authorize stale-marker recovery',
 {skip:process.platform!=='linux'},async t=>{
 const {file}=fixture(t),lock=file+'.tencent.start.lock';
 const scope=fs.readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim()+':'+fs.readlinkSync('/proc/self/ns/pid');
 const g=createMarketRequestGovernor({stateFile:file,sharedStarts:true,maxWaitMs:750});
 for(const marker of ['start-v1:'+process.pid+':'+scope,'start-v1:99999999:'+scope+'1']){
  fs.writeFileSync(lock,marker,{mode:0o600});
  await assert.rejects(g.run(TX,()=>assert.fail('unexpected start')),{code:'MARKET_QUEUE_TIMEOUT'});
  assert.equal(fs.readFileSync(lock,'utf8'),marker);
  assert.equal(g.measure(TX).rearmedStarts,0);
 }
});

test('MD10 recovery preserves future start budgets, saved restrictions and malformed journals',
 {skip:process.platform!=='linux',timeout:6000},async t=>{
 const {file}=fixture(t),stamp=file+'.tencent.start';
 const stopped=spawnSync(process.execPath,['-e',`
   const g=require(process.argv[1]).createMarketRequestGovernor({stateFile:process.argv[2],sharedStarts:true});
   g.run(process.argv[3],()=>process.exit(19));`,modulePath,file,TX],{timeout:2000});
 assert.equal(stopped.status,19);
 const g=createMarketRequestGovernor({stateFile:file,sharedStarts:true,maxWaitMs:800,minIntervalMs:100});
 assert.throws(()=>g.checkResponse(EM,429,{}),{status:429});
 const saved=fs.readFileSync(file);
 const never=()=>assert.fail('early start');
 fs.writeFileSync(stamp,'bad',{mode:0o600});
 await assert.rejects(g.run(TX,never),{code:'MARKET_QUEUE_TIMEOUT'});
 assert.equal(fs.readFileSync(stamp,'utf8'),'bad');
 const future=String(Date.now()+60000);
 fs.writeFileSync(stamp,future);
 await assert.rejects(g.run(TX,never),{code:'MARKET_QUEUE_TIMEOUT'});
 assert.equal(g.measure(TX).rearmedStarts,1);
 assert.equal(fs.readFileSync(stamp,'utf8'),future);
 await assert.rejects(g.run(EM,never),{status:429});
 assert.deepEqual(saved,fs.readFileSync(file));
});

test('MD09 a dead half-open owner can be replaced and a broken journal isolates one family',async t=>{
 const {file}=fixture(t);
 const run=spawnSync(process.execPath,['-e',`
  let at=Number(process.argv[3]);
  const g=require(process.argv[1]).createMarketRequestGovernor({
    stateFile:process.argv[2],sharedStarts:true,minIntervalMs:1,now:()=>at
  });
  (async()=>{
    for(let i=0;i<3;i++){
      await g.run(process.argv[4],r=>{r.fetchStart();r.fetchStatus(503);throw Error('offline');}).catch(()=>{});
      at++;
    }
    at+=30000;
    g.run(process.argv[4],r=>{r.fetchStart();setImmediate(()=>process.exit(17));return new Promise(()=>{});});
  })();
 `,modulePath,file,String(tick),TX],{timeout:3000});
 assert.equal(run.status,17);
 const journal=file+'.tencent.circuit';
 assert.equal(JSON.parse(fs.readFileSync(journal)).circuit.probing,true);
 let now=tick+32000;
 const g=createMarketRequestGovernor({stateFile:file,sharedStarts:true,minIntervalMs:1,now:()=>now});
 await g.run(TX,r=>{r.fetchStart();r.fetchStatus(200);});
 assert.equal(g.measure(TX).circuit.recoveries,1);
 now++;
 fs.writeFileSync(journal,'{}');
 await assert.rejects(g.run(TX,()=>assert.fail('corrupt state')),e=>e.stateUnavailable);
 assert.ok(!fs.existsSync(file+'.tencent.start.lock'));
 assert.equal(await g.run(EM,()=>42),42);
});
