'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {makeOperations,createResearchOpsServer}=require('../src/core/continuous-research-ops');
const {parse}=require('../scripts/continuous-research');
const days=Array.from({length:41},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const history={source:'fixture',asOf:days.at(-1),splitDay:34,stocks:[{code:'000001',bars:days.map((date,i)=>({date,open:10+i*.1,high:11+i*.1,low:9+i*.1,close:10+i*.1,volume:10000}))}]};
function setup(t){const folder=fs.mkdtempSync(path.join(os.tmpdir(),'v6-ops-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));const historyPath=path.join(folder,'history.json');fs.writeFileSync(historyPath,JSON.stringify(history));return {folder,historyPath,outputRoot:path.join(folder,'runs')};}
function request(port,pathname,token){return new Promise((resolve,reject)=>{const req=http.get({host:'127.0.0.1',port,path:pathname,headers:token?{Authorization:'Bearer '+token}:{}},r=>{let body='';r.on('data',b=>body+=b);r.on('end',()=>resolve({status:r.statusCode,body,headers:r.headers}));});req.on('error',reject);});}
test('持续研究单次运行生成完整可重放档案，重复数据不覆盖',t=>{
 const f=setup(t),ops=makeOperations(f);const first=ops.runOnce();
 assert.equal(first.updated,true);assert.equal(first.summary.replayed,true);assert.equal(first.summary.gate.eligible,false);
 assert.equal(ops.runOnce().reason,'unchanged');assert.equal(ops.status().successfulRuns,1);
 assert.ok(fs.existsSync(path.join(f.outputRoot,first.summary.runId,'report.json')));
 const status=JSON.parse(fs.readFileSync(path.join(f.outputRoot,'operations-status.json')));
 assert.equal(status.canTrade,false);assert.equal(status.lastSummary.runId,first.summary.runId);
 for(const [system,stats]of Object.entries(first.summary.strategyDiagnostics))if(stats.evaluated===0){
  const projection=first.summary.independentPortfolios[system];
  assert.equal(projection.performanceStatus,'not-evaluated');
  assert.equal(projection.returnPct,null);assert.equal(projection.maxDrawdownPct,null);
  const original=JSON.parse(fs.readFileSync(path.join(f.outputRoot,first.summary.runId,'report.json')));
  assert.equal(original.independentPortfolios.systems[system].metrics.returnPct,0);
 }
});
test('进程重启使用已归档且可复放的旧运行，不覆盖旧结果',t=>{
 const f=setup(t),first=makeOperations(f).runOnce();const ops=makeOperations(f);
 assert.equal(ops.status().lastSummary.runId,first.summary.runId);
 const run=ops.runOnce();assert.equal(run.reused,true);assert.equal(run.updated,false);
});
test('输入错误时拒绝生成新档案，保留最后一次成功报告',t=>{
 const f=setup(t),ops=makeOperations(f),first=ops.runOnce();
 fs.writeFileSync(f.historyPath,'{');const fail=ops.runOnce();
 assert.ok(fail.error);assert.equal(ops.status().lastSummary.runId,first.summary.runId);
 assert.equal(fs.readdirSync(f.outputRoot).filter(x=>/^[0-9a-f]{24}$/.test(x)).length,1);
});
test('篡改状态文件不能伪造四策略绩效，恢复必须重验运行档案',t=>{
 const f=setup(t),ops=makeOperations(f),first=ops.runOnce();const statusFile=path.join(f.outputRoot,'operations-status.json');
 const json=JSON.parse(fs.readFileSync(statusFile));json.lastSummary.independentPortfolios.fourteen.returnPct=999999;
 fs.writeFileSync(statusFile,JSON.stringify(json));const restarted=makeOperations(f);
 assert.notEqual(restarted.status().lastSummary.independentPortfolios.fourteen.returnPct,999999);
 assert.equal(restarted.status().lastSummary.runId,first.summary.runId);
});
test('输入软链接和非法轮询间隔在运行前被拒绝',t=>{
 const f=setup(t),link=path.join(f.folder,'link.json');let fileLinkCreated=true;
 try{fs.symlinkSync(f.historyPath,link,'file');}catch(e){
  if(process.platform==='win32'&&['EPERM','EACCES'].includes(e.code)){fileLinkCreated=false;t.diagnostic('Windows文件符号链接权限不可用；原初始化链接拒绝子断言保留给适用环境，轮询间隔反例仍执行');}
  else throw e;
 }
 if(fileLinkCreated)assert.throws(()=>makeOperations({...f,historyPath:link}),/符号链接/);
 assert.throws(()=>makeOperations({...f,pollMs:10}),/间隔/);
});
test('本地双端研究界面只读、鉴权、禁缓存，报告与健康接口一致',async t=>{
 const f=setup(t),ops=makeOperations(f),token='x'.repeat(40);
 const srv=createResearchOpsServer({operations:ops,token});const addr=await srv.listen();
 t.after(async()=>{await srv.close();});
 const home=await request(addr.port,'/');assert.equal(home.status,200);assert.match(home.body,/viewport/);
 const blocked=await request(addr.port,'/api/ops/latest');assert.equal(blocked.status,401);
 const okay=await request(addr.port,'/api/ops/latest',token);assert.equal(okay.status,200);
 const latest=JSON.parse(okay.body);assert.equal(latest.data.replayed,true);assert.equal(latest.data.gate.eligible,false);
 const health=await request(addr.port,'/api/ops/health',token);assert.equal(JSON.parse(health.body).canTrade,false);
 assert.equal((await request(addr.port,'/api/ops/latest',token)).headers['cache-control'],'no-store');
});
test('命令行参数拒绝无效选项和 Python 证据混用',()=>{
 assert.equal(parse(['/tmp/h','/tmp/out','--once']).once,true);
 assert.throws(()=>parse(['/tmp/h','/tmp/out','--random','z']),/未知/);
 assert.throws(()=>parse(['/tmp/h','/tmp/out','--evidence','/tmp/e','--python-script','/tmp/p']),/混用/);
});
test('更新同一份历史时启动新的不可变运行归档，并保留旧运行可重放',t=>{
 const f=setup(t),ops=makeOperations(f),a=ops.runOnce();
 const next=JSON.parse(fs.readFileSync(f.historyPath));next.stocks[0].bars[40].open+=.01;
 next.stocks[0].bars[40].high+=.01;next.stocks[0].bars[40].low+=.01;next.stocks[0].bars[40].close+=.01;
 fs.writeFileSync(f.historyPath,JSON.stringify(next));const b=ops.runOnce();
 assert.equal(b.updated,true);assert.notEqual(a.summary.runId,b.summary.runId);
 const {verifyBundle}=require('../src/core/integrated-run-bundle');
 assert.equal(verifyBundle(path.join(f.outputRoot,a.summary.runId),{replay:true}).replayed,true);
 assert.equal(verifyBundle(path.join(f.outputRoot,b.summary.runId),{replay:true}).replayed,true);
});

test('缺少历史或可选证据时保持待补数据，后续导入后自动回放',t=>{
 const f=setup(t),evidencePath=path.join(f.folder,'future-evidence.json');
 fs.unlinkSync(f.historyPath);
 const ops=makeOperations({...f,evidencePath});
 assert.deepEqual(ops.runOnce().waitingForInputs,['historyPath','evidencePath']);
 assert.equal(ops.status().state,'waiting-for-data');
 assert.equal(ops.status().lastSuccess,null);assert.equal(ops.status().successfulRuns,0);
 assert.equal(fs.readdirSync(f.outputRoot).filter(x=>/^[0-9a-f]{24}$/.test(x)).length,0);
 fs.writeFileSync(f.historyPath,JSON.stringify(history));
 assert.deepEqual(ops.runOnce().waitingForInputs,['evidencePath']);
 fs.writeFileSync(evidencePath,'{}');
 assert.equal(ops.runOnce().updated,true);
 assert.equal(ops.status().state,'ready');assert.equal(ops.status().successfulRuns,1);
});

test('待补路径被符号链接替换时拒绝读取，不把错误输入当缺数',t=>{
 const f=setup(t),missing=path.join(f.folder,'later.json'),ops=makeOperations({...f,historyPath:missing});
 assert.equal(ops.runOnce().reason,'waiting-for-data');
 let fileLinkCreated=true;
 try{fs.symlinkSync(f.historyPath,missing,'file');}catch(e){
  if(process.platform==='win32'&&['EPERM','EACCES'].includes(e.code)){
   fileLinkCreated=false;fs.mkdirSync(missing);
   t.diagnostic('Windows文件符号链接权限不可用；链接子断言保留给适用环境，本机继续验证目录替换不得当成待补输入');
  }else throw e;
 }
 assert.match(ops.runOnce().error,fileLinkCreated?/符号链接/:/普通文件/);assert.equal(ops.status().state,'failed');
 assert.equal(ops.status().lastSuccess,null);
});

test('经过原档案重放的重启无需再次makeBundle，状态篡改不能绕过输入身份',t=>{
 const f=setup(t),bundle=require('../src/core/integrated-run-bundle'),original=bundle.makeBundle;
 const modulePath=require.resolve('../src/core/continuous-research-ops');let calls=0;
 bundle.makeBundle=(...args)=>{calls++;return original(...args);};delete require.cache[modulePath];
 try{
  const fresh=require(modulePath).makeOperations;
  const first=fresh(f).runOnce();assert.equal(calls,1);
  const next=fresh(f),reuse=next.runOnce();assert.equal(reuse.reason,'unchanged');assert.equal(calls,1);
  assert.equal(reuse.summary.runId,first.summary.runId);
  const statusFile=path.join(f.outputRoot,'operations-status.json'),status=JSON.parse(fs.readFileSync(statusFile));
  status.inputFingerprint='0'.repeat(64);fs.writeFileSync(statusFile,JSON.stringify(status));
  const checked=fresh(f).runOnce();assert.equal(checked.reused,true);assert.equal(calls,1,'status hash is ignored; original bundle inputs were bound');
 }finally{bundle.makeBundle=original;delete require.cache[modulePath];}
});

test('监控启动后程序文件变化要求重启，不能继续沿旧模块缓存回放',t=>{
 const f=setup(t),ops=makeOperations(f),original=fs.readSync,open=fs.openSync,close=fs.closeSync;let changed=0,targetFd;
 const target=path.resolve(__dirname,'../analysis.js');
 // Track the actual bounded source-reader descriptor instead of requiring Linux /proc.
 fs.openSync=function(p,...args){const fd=open.call(fs,p,...args);if(typeof p==='string'&&path.resolve(p)===target)targetFd=fd;return fd;};
 fs.closeSync=function(fd){if(fd===targetFd)targetFd=undefined;return close.call(fs,fd);};
 fs.readSync=function(...args){const n=original.apply(this,args);if(n>0&&args[0]===targetFd){args[1][args[2]||0]^=1;changed++;}return n;};
 try{assert.match(ops.runOnce().error,/程序文件已变化.*重启/);}
 finally{fs.readSync=original;fs.openSync=open;fs.closeSync=close;}
 assert.ok(changed>0);assert.equal(ops.status().successfulRuns,0);assert.equal(ops.status().lastSummary,null);
});


test('伪造状态hash不能让旧报告冒充新输入，必须比较原bundle各实际输入',t=>{
 const f=setup(t),first=makeOperations(f).runOnce(),statusFile=path.join(f.outputRoot,'operations-status.json');
 const original=JSON.parse(fs.readFileSync(statusFile)),changed=structuredClone(history);
 changed.stocks[0].bars.at(-1).close+=.01;fs.writeFileSync(f.historyPath,JSON.stringify(changed));
 const crypto=require('node:crypto'),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
 original.inputFingerprint=sha('implementation:'+original.implementationFingerprint+'|historyPath:'+sha(fs.readFileSync(f.historyPath)));
 fs.writeFileSync(statusFile,JSON.stringify(original));
 const resumed=makeOperations(f).runOnce();assert.equal(resumed.updated,true);
 assert.notEqual(resumed.summary.runId,first.summary.runId);
});
