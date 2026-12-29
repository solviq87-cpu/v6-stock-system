'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),net=require('node:net');
const {spawn,execFile,spawnSync}=require('node:child_process');
const {promisify}=require('node:util');
const {performance}=require('node:perf_hooks');
const host=require('../deploy/windows-host/host-runtime');
const SHA='8b3664686676faf6f52b2888e39e3bf7b51dab36';
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const fakeServer=`'use strict';const fs=require('node:fs');console.log('HOST_STDOUT_READY');console.error('HOST_STDERR_READY');fs.writeFileSync('safe-child-check.json',JSON.stringify({secretInherited:!!(process.env.GITHUB_TOKEN||process.env.V6_FEISHU_PRIVATE_WEBHOOK||process.env.NODE_OPTIONS?.includes('--throw-deprecation')||process.env.V6_SMS_TOKEN),smoke:process.env.V6_ISOLATED_BOOT_SMOKE||null,cloud:process.env.QD_CLOUD,tz:process.env.TZ,host:process.env.HOST}));require('node:http').createServer((q,r)=>{r.setHeader('Content-Type','application/json');r.end(JSON.stringify({hasPassword:false}));}).listen(+process.env.PORT,process.env.HOST);`;
function writeManifest(bundle,files){const manifest={schemaVersion:1,sourceSha:SHA,files:files.map(p=>({path:p,sha256:hash(fs.readFileSync(path.join(bundle,'payload',p)))}))};fs.writeFileSync(path.join(bundle,'manifest.json'),JSON.stringify(manifest));return manifest;}
function setup(t,server=fakeServer){const base=fs.mkdtempSync(path.join(os.tmpdir(),'v6-local-host-')),bundle=path.join(base,'bundle'),root=path.join(base,'private-app');fs.mkdirSync(path.join(bundle,'payload'),{recursive:true});fs.writeFileSync(path.join(bundle,'payload/server.js'),server);writeManifest(bundle,['server.js']);t.after(async()=>{await host.main(['stop','--home',root]);fs.rmSync(base,{recursive:true,force:true});});return {base,bundle,root,run:(action,extra=[],deps={})=>host.main([action,'--home',root,...extra],deps)};}
const freePort=()=>new Promise(resolve=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
test('SYS22 holdings recovery and notice files remain local even when listed in a source bundle',async t=>{
 for(const name of ['holdings.json.pending','holdings.json.guard','.holdings_ops.json','.holdings_push.json',
   'config/.holdings_bak/holdings_sample.json','..holdings_ops.json.transaction.bak',
   'public/.holdings.json.pending.stage.tmp','src/HOLDINGS.JSON','scripts/.holdings.json.copy.bak']){
  const f=setup(t),target=path.join(f.bundle,'payload',name);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,'{}');
  writeManifest(f.bundle,['server.js',name]);
  assert.equal((await f.run('init',['--bundle',f.bundle])).code,'invalid-manifest',name);
  assert.equal(fs.existsSync(f.root),false,name);
 }
});
// SIGTERM tears /proc down in stages. Unknown identity is not proof of exit;
// this fixture must observe a confirmed null before exercising restart.
async function waitForConfirmedExit(pid,{inspect=host.processIdentity,timeoutMs=2000,monotonicNow=()=>performance.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const deadline=monotonicNow()+timeoutMs;
 for(;;){
  try{if(inspect(pid)===null)return;}
  catch(error){if(error.code!=='process-inspection-failed')throw error;}
  const remaining=deadline-monotonicNow();assert.ok(remaining>0,'fixture did not confirm daemon exit before restart deadline');
  await pause(Math.min(20,remaining));
 }
}
test('restart fixture retries unknown inspection and live identity until exit is confirmed',async()=>{
 let now=0,calls=0;await waitForConfirmedExit(2,{inspect:()=>{calls++;if(calls===1)throw Object.assign(Error('synthetic unknown'),{code:'process-inspection-failed'});return calls===2?{pid:2}:null;},monotonicNow:()=>now,pause:async ms=>{now+=ms;}});
 assert.equal(calls,3);assert.equal(now,40);
});
test('restart fixture never treats persistent unknown or live identity as stopped',async()=>{
 for(const state of ['unknown','live']){let now=0,calls=0;await assert.rejects(()=>waitForConfirmedExit(2,{timeoutMs:45,inspect:()=>{calls++;if(state==='unknown')throw Object.assign(Error('synthetic unknown'),{code:'process-inspection-failed'});return {pid:2};},monotonicNow:()=>now,pause:async ms=>{now+=ms;}}),/did not confirm daemon exit/);assert.equal(now,45);assert.equal(calls,4);}
});
test('restart fixture propagates other inspection errors without retrying or confirming exit',async()=>{
 const error=Object.assign(Error('synthetic unrelated failure'),{code:'EIO'});let pauses=0;await assert.rejects(()=>waitForConfirmedExit(2,{inspect:()=>{throw error;},pause:async()=>{pauses++;}}),caught=>caught===error);assert.equal(pauses,0);
});
// Exercise the real controller in a separate process so an unbounded probe cannot hang the test runner.
const faultServer=fakeServer.replace("r.setHeader('Content-Type','application/json');", `
 r.setHeader('Content-Type','application/json');
 if(fs.existsSync('health-fault')){
   const mode=fs.readFileSync('health-fault','utf8');
   r.writeHead(200);r.write('{"hasPassword":');
   if(mode==='abort'){setTimeout(()=>r.destroy(),20);return;}
   const timer=setInterval(()=>r.write(' '),25);r.on('close',()=>clearInterval(timer));return;
 }
`);
async function controller(f,action,deps={}){
 const runtime=require.resolve('../deploy/windows-host/host-runtime');
 const args=[action,'--home',f.root,...(action==='start'?['--smoke']:[])];
 const script=`require(${JSON.stringify(runtime)}).main(${JSON.stringify(args)},${JSON.stringify(deps)}).then(r=>process.stdout.write(JSON.stringify(r)))`;
 const result=await promisify(execFile)(process.execPath,['-e',script],{
   env:{PATH:process.env.PATH,LANG:'C.UTF-8'},timeout:2200,maxBuffer:65536});
 return JSON.parse(result.stdout);
}
for(const mode of ['slow','abort'])test(`health ${mode} response is bounded and leaves the owned service controllable`,{timeout:10000},async t=>{
 const f=setup(t,faultServer);await f.run('init',['--bundle',f.bundle]);
 const port=await freePort();assert.equal((await f.run('start',['--smoke'],{port})).code,'started');
 const flag=path.join(f.root,'app/health-fault');fs.writeFileSync(flag,mode);
 const result=await controller(f,'check');
 assert.equal(result.code,'running');assert.equal(result.health,false);
 fs.unlinkSync(flag);assert.equal((await f.run('check')).health,true);
 assert.equal((await f.run('stop')).code,'stopped');
});
test('startup deadline bounds a trickling probe and keeps a recoverable owned PID record',{timeout:10000},async t=>{
 // A spawn record is deliberately written before listen(). Under load the
 // original startup deadline may elapse during boot, before any probe can
 // reach the fault. Observe the fixture's actual listening PID, never retry
 // a failed healthy check or prolong the controller's startup deadline.
 const listener=faultServer.replace('process.env.HOST);',
   "process.env.HOST,()=>fs.writeFileSync('fixture-listening-'+process.pid,''));");
 const f=setup(t,listener);await f.run('init',['--bundle',f.bundle]);
 const flag=path.join(f.root,'app/health-fault');fs.writeFileSync(flag,'slow');
 const started=performance.now();
 const result=await controller(f,'start',{port:await freePort(),startupTimeoutMs:250});
 assert.equal(result.code,'health-not-ready');assert.ok(performance.now()-started<1800);
 assert.equal(fs.existsSync(path.join(f.root,'run/process.json')),true);
 const stateFile=path.join(f.root,'run/process.json'),record=fs.readFileSync(stateFile,'utf8');
 const {pid}=JSON.parse(record);assert.ok(Number.isSafeInteger(pid)&&pid>1);
 while(!fs.existsSync(path.join(f.root,'app','fixture-listening-'+pid))){
  assert.ok(performance.now()-started<1800,'owned fixture did not listen before recovery deadline');
  await new Promise(resolve=>setTimeout(resolve,10));
 }
 const fault=await controller(f,'check');
 assert.equal(fault.code,'running');assert.equal(fault.health,false);
 fs.unlinkSync(flag);assert.equal((await f.run('check')).health,true);
 assert.equal(fs.readFileSync(stateFile,'utf8'),record,'recovery must use the same process');
 assert.equal((await f.run('stop')).code,'stopped');
});
function requestJSON(port,url,token,body){
 const http=require('node:http'),payload=body===undefined?null:JSON.stringify(body);
 return new Promise((resolve,reject)=>{
   const headers={...(token?{Authorization:'Bearer '+token}:{}),...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})};
   const req=http.request({host:'127.0.0.1',port,path:url,agent:false,method:payload?'POST':'GET',headers,timeout:2500},res=>{
     const chunks=[];res.on('data',b=>chunks.push(b));res.on('error',reject);
     res.on('end',()=>{try{resolve({status:res.statusCode,value:JSON.parse(Buffer.concat(chunks))});}catch(e){reject(e);}});
   });req.on('error',reject);req.on('timeout',()=>req.destroy(Error('fixture HTTP timeout')));req.end(payload);
 });
}
test('FIFO installation metadata is rejected promptly without blocking the controller',async t=>{
 const f=setup(t);await f.run('init',['--bundle',f.bundle]);const file=path.join(f.root,'installation.json');fs.unlinkSync(file);
 assert.equal(spawnSync('mkfifo',[file]).status,0);
 const result=spawnSync(process.execPath,[path.resolve(__dirname,'../deploy/windows-host/host-runtime.js'),'check','--home',f.root],{encoding:'utf8',timeout:3000});
 fs.unlinkSync(file);assert.equal(result.error,undefined);assert.equal(JSON.parse(result.stdout).code,'unsafe-file');
});
test('preexisting shared or nonprivate logs cannot receive daemon output',async t=>{
 for(const kind of ['hardlink','public-mode']){const f=setup(t);await f.run('init',['--bundle',f.bundle]);const file=path.join(f.root,'run/server.log'),other=path.join(f.base,'existing.log');
 fs.writeFileSync(other,'preserve-original-log',{mode:0o600});if(kind==='hardlink')fs.linkSync(other,file);else{fs.writeFileSync(file,'existing',{mode:0o644});fs.chmodSync(file,0o644);}
 const result=await f.run('start',['--smoke'],{port:await freePort()});assert.equal(result.code,'unsafe-log');assert.equal(fs.existsSync(path.join(f.root,'run/process.json')),false);assert.equal(fs.readFileSync(other,'utf8'),'preserve-original-log');
 }
});
test('initialization verifies source then creates private replica configuration and disabled empty papers',async t=>{const f=setup(t);const r=await f.run('init',['--bundle',f.bundle]);assert.equal(r.code,'initialized');assert.equal(r.sourceSha,SHA);assert.equal(r.phoneConnected,false);assert.equal(fs.statSync(f.root).mode&0o777,0o700);assert.equal(fs.statSync(path.join(f.root,'app/config.json')).mode&0o777,0o600);assert.equal(fs.readFileSync(path.join(f.root,'app/server.js'),'utf8'),fakeServer);const config=JSON.parse(fs.readFileSync(path.join(f.root,'app/config.json'))),paper=JSON.parse(fs.readFileSync(path.join(f.root,'app/paper.json')));assert.equal(config.pushRole,'replica');assert.equal(Object.hasOwn(config,'feishuWebhook'),false);assert.equal(Object.hasOwn(config,'feishuSecret'),false);assert.deepEqual(config.qqMail,{user:'',authCode:'',to:''});assert.equal(config.syncUpstream.enabled,false);assert.equal(paper.pool.enabled,false);assert.equal(paper.pre.enabled,false);});
test('existing installation is never overwritten or adopted',async t=>{const f=setup(t);fs.mkdirSync(f.root,{mode:0o700});fs.writeFileSync(path.join(f.root,'existing-account.json'),'private sentinel');assert.equal((await f.run('init',['--bundle',f.bundle])).code,'installation-already-exists');assert.equal(fs.readFileSync(path.join(f.root,'existing-account.json'),'utf8'),'private sentinel');assert.equal(fs.existsSync(path.join(f.root,'app')),false);});
test('tampered payload, extra files, symlinks and private data are rejected before any destination exists',async t=>{for(const kind of ['changed','extra','symlink','private']){const f=setup(t),payload=path.join(f.bundle,'payload');if(kind==='changed')fs.appendFileSync(path.join(payload,'server.js'),'// changed');if(kind==='extra')fs.writeFileSync(path.join(payload,'unknown.js'),'unlisted');if(kind==='symlink')fs.symlinkSync(path.join(payload,'server.js'),path.join(payload,'link.js'));if(kind==='private'){fs.writeFileSync(path.join(payload,'holdings.json'),'{}');writeManifest(f.bundle,['server.js','holdings.json']);}assert.notEqual((await f.run('init',['--bundle',f.bundle])).code,'initialized');assert.equal(fs.existsSync(f.root),false);}});
test('path traversal, duplicate manifest entries and invalid source SHA never reach copying',async t=>{for(const mutate of [m=>{m.files[0].path='../server.js';},m=>{m.files.push(m.files[0]);},m=>{m.sourceSha='dev';}]){const f=setup(t),file=path.join(f.bundle,'manifest.json'),m=JSON.parse(fs.readFileSync(file));mutate(m);fs.writeFileSync(file,JSON.stringify(m));assert.equal((await f.run('init',['--bundle',f.bundle])).code,'invalid-manifest');assert.equal(fs.existsSync(f.root),false);}});
test('check has no initialization side effect and missing dependencies do not install anything',async t=>{const f=setup(t);assert.equal((await f.run('check')).code,'not-initialized');assert.equal(fs.existsSync(f.root),false);assert.equal((await f.run('init',['--bundle',f.bundle],{env:{PATH:'/no-executables'}})).code,'dependencies-not-ready');assert.equal(fs.existsSync(f.root),false);});
test('unsafe private root and ancestor links fail closed',async t=>{const f=setup(t),link=path.join(f.base,'alias');fs.symlinkSync(f.base,link);assert.equal((await host.main(['init','--home',path.join(link,'new'),'--bundle',f.bundle])).code,'unsafe-private-path');assert.equal((await host.main(['init','--home','/mnt/c/local-state','--bundle',f.bundle])).code,'unsafe-private-path');});
test('smoke start uses exact loopback health and a credential-free child environment, then safely stops',async t=>{const f=setup(t);await f.run('init',['--bundle',f.bundle]);const port=await freePort(),env={PATH:process.env.PATH,GITHUB_TOKEN:'fixture-token',V6_FEISHU_PRIVATE_WEBHOOK:'fixture-hook',NODE_OPTIONS:'--throw-deprecation',V6_SMS_TOKEN:'fixture-sms'};const r=await f.run('start',['--smoke'],{port,env});assert.equal(r.code,'started');assert.equal(r.mode,'smoke');assert.equal(r.health,true);assert.equal(r.phoneConnected,false);const observed=JSON.parse(fs.readFileSync(path.join(f.root,'app/safe-child-check.json')));assert.deepEqual(observed,{secretInherited:false,smoke:'1',cloud:'1',tz:'Asia/Shanghai',host:'127.0.0.1'});assert.equal((await f.run('check')).code,'running');assert.equal((await f.run('start',['--smoke'],{port})).code,'already-running');assert.equal((await f.run('stop')).code,'stopped');assert.equal((await f.run('check')).code,'stopped');});
test('normal mode does not retain the isolated smoke flag but still passes replica/paper safety checks',()=>{const env=host.childEnvironment({PATH:process.env.PATH,V6_ISOLATED_BOOT_SMOKE:'1',TOKEN:'secret'},8787,false);assert.equal(env.V6_ISOLATED_BOOT_SMOKE,undefined);assert.equal(env.TOKEN,undefined);assert.equal(env.V6_ENABLE_OFFLINE_ORDER_API,'0');assert.equal(env.QD_PUSH_FORCE,'0');});
test('daemon console stdout and stderr really reach the private writable log',async t=>{const f=setup(t);await f.run('init',['--bundle',f.bundle]);assert.equal((await f.run('start',['--smoke'],{port:await freePort()})).code,'started');const file=path.join(f.root,'run/server.log'),log=fs.readFileSync(file,'utf8');assert.match(log,/HOST_STDOUT_READY/);assert.match(log,/HOST_STDERR_READY/);assert.equal(fs.statSync(file).mode&0o777,0o600);assert.equal((await f.run('stop')).code,'stopped');});
test('changed external delivery, paper enabled or executable bytes refuse startup',async t=>{for(const kind of ['primary','webhook','private','paper','code']){const f=setup(t);await f.run('init',['--bundle',f.bundle]);if(kind==='code')fs.appendFileSync(path.join(f.root,'app/server.js'),'// change');else if(kind==='paper'){const file=path.join(f.root,'app/paper.json'),v=JSON.parse(fs.readFileSync(file));v.pool.enabled=true;fs.writeFileSync(file,JSON.stringify(v));}else{const file=path.join(f.root,'app/config.json'),v=JSON.parse(fs.readFileSync(file));if(kind==='primary')v.pushRole='primary';else if(kind==='private')v.feishuSecWebhook='invalid-local-value';else v.feishuWebhook='https://example.invalid';fs.writeFileSync(file,JSON.stringify(v));}const r=await f.run('start',['--smoke'],{port:await freePort()});assert.equal(r.code,kind==='code'?'installed-code-changed':kind==='paper'?'paper-not-disabled':'external-delivery-not-disabled');assert.equal(fs.existsSync(path.join(f.root,'run/process.json')),false);}});
test('forged PID record cannot stop an unrelated process with the same account UID',async t=>{const f=setup(t);await f.run('init',['--bundle',f.bundle]);const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});t.after(()=>child.kill('SIGKILL'));let identity;for(let i=0;i<40&&!identity;i++){identity=host.processIdentity(child.pid);if(!identity)await new Promise(r=>setTimeout(r,10));}assert.ok(identity);fs.writeFileSync(path.join(f.root,'run/process.json'),JSON.stringify({...identity,port:8787,mode:'smoke'}),{mode:0o600});assert.equal((await f.run('stop')).code,'stale-process-record');assert.equal(child.kill(0),true);});
test('a previously exited owned daemon can restart without deleting any account or killing another PID',async t=>{const f=setup(t);await f.run('init',['--bundle',f.bundle]);const port=await freePort();assert.equal((await f.run('start',['--smoke'],{port})).code,'started');const file=path.join(f.root,'run/process.json'),state=JSON.parse(fs.readFileSync(file));process.kill(state.pid,'SIGTERM');await waitForConfirmedExit(state.pid);const paper=fs.readFileSync(path.join(f.root,'app/paper.json'));assert.equal((await f.run('start',['--smoke'],{port})).code,'started');assert.ok(fs.readdirSync(path.join(f.root,'run')).some(n=>n.startsWith('process.stopped.')));assert.deepEqual(fs.readFileSync(path.join(f.root,'app/paper.json')),paper);assert.equal((await f.run('stop')).code,'stopped');});
test('a record from an earlier boot is archived without signaling the unrelated live reused PID',async t=>{const f=setup(t);await f.run('init',['--bundle',f.bundle]);const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});t.after(()=>child.kill('SIGKILL'));let identity;for(let i=0;i<40&&!identity;i++){identity=host.processIdentity(child.pid);if(!identity)await new Promise(r=>setTimeout(r,10));}assert.ok(identity);const old={...identity,bootId:'00000000-0000-0000-0000-000000000000',port:8787,mode:'smoke'};fs.writeFileSync(path.join(f.root,'run/process.json'),JSON.stringify(old),{mode:0o600});assert.equal((await f.run('stop')).code,'already-stopped');assert.equal(child.kill(0),true);assert.equal(fs.existsSync(path.join(f.root,'run/process.json')),false);assert.ok(fs.readdirSync(path.join(f.root,'run')).some(n=>n.startsWith('process.stopped.')));});
test('explicit smoke guard blocks outbound transports and subprocesses while allowing the exact kernel flock helper',async t=>{const attempt=`'use strict';const fs=require('node:fs'),codes=[];for(const run of [()=>require('node:http').get('http://must-never-resolve.invalid'),()=>require('node:https').get('https://must-never-resolve.invalid'),()=>fetch('https://must-never-resolve.invalid'),()=>require('node:net').connect(443,'must-never-resolve.invalid'),()=>require('node:dns').lookup('must-never-resolve.invalid',()=>{}),()=>require('node:child_process').spawn('sh',['-c','exit 0']),()=>require('node:child_process').execSync('echo forbidden'),()=>new(require('node:worker_threads').Worker)('setInterval(()=>{},1000)',{eval:true})]){try{run();codes.push('UNEXPECTED_ALLOWED');}catch(e){codes.push(e.code);}}const fd=fs.openSync('allowed.guard','w',0o600);const lock=require('node:child_process').spawnSync('flock',['-n','3'],{stdio:['ignore','pipe','pipe',fd]});fs.closeSync(fd);fs.writeFileSync('smoke-attempts.json',JSON.stringify({codes,flockStatus:lock.status}));`;
const f=setup(t,attempt+fakeServer.replace("const fs=require('node:fs');",''));await f.run('init',['--bundle',f.bundle]);assert.equal((await f.run('start',['--smoke'],{port:await freePort()})).code,'started');const observed=JSON.parse(fs.readFileSync(path.join(f.root,'app/smoke-attempts.json')));assert.deepEqual(observed.codes,Array(5).fill('SMOKE_NETWORK_BLOCKED').concat(Array(3).fill('SMOKE_CHILD_BLOCKED')));assert.equal(observed.flockStatus,0);const log=fs.readFileSync(path.join(f.root,'run/smoke-violations.log'),'utf8');assert.equal(log.trim().split('\n').length,8);assert.doesNotMatch(log,/must-never|https|token|secret/);assert.equal((await f.run('stop')).code,'stopped');});
test('modified smoke preload is never executed',async t=>{const f=setup(t);await f.run('init',['--bundle',f.bundle]);fs.appendFileSync(path.join(f.root,'run/smoke-guard.cjs'),'// changed');assert.equal((await f.run('start',['--smoke'],{port:await freePort()})).code,'smoke-guard-changed');assert.equal(fs.existsSync(path.join(f.root,'run/process.json')),false);});
test('actual shell entrypoints init/start/check/stop preserve an explicit Node PATH and perform the complete smoke lifecycle',{timeout:15000},async t=>{const probe=net.createServer();const available=await new Promise(resolve=>{probe.once('error',()=>resolve(false));probe.listen(8787,'127.0.0.1',()=>probe.close(()=>resolve(true)));});if(!available){t.skip('fixed launcher loopback port is already occupied');return;}const f=setup(t),execute=promisify(execFile),directory=path.resolve(__dirname,'../deploy/windows-host');
const marker=path.join(f.base,'untrusted-preload-executed'),preload=path.join(f.base,'untrusted-preload.cjs'),shellMarker=path.join(f.base,'controller-env-not-cleared'),shimHome=path.join(f.base,'shim-home');
fs.writeFileSync(preload,`require('node:fs').writeFileSync(${JSON.stringify(marker)},'unexpected execution');`);fs.mkdirSync(path.join(shimHome,'.local/bin'),{recursive:true});
// Instrument the real controller's environment immediately before entering Node.
const quote=value=>"'"+value.replace(/'/g,"'\\''")+"'";
fs.writeFileSync(path.join(shimHome,'.local/bin/node'),`#!/bin/sh\nif [ "\${NODE_OPTIONS+x}" = x ] || [ "\${NODE_PATH+x}" = x ]; then printf unsafe > ${quote(shellMarker)}; fi\nexec ${quote(process.execPath)} "$@"\n`,{mode:0o700});
const run=async(action,args=[])=>{const r=await execute('sh',[path.join(directory,action+'.sh'),'--home',f.root,...args],{env:{PATH:process.env.PATH,HOME:shimHome,LANG:'C.UTF-8',GITHUB_TOKEN:'fixture-token',NODE_OPTIONS:'--require '+preload,NODE_PATH:f.base},timeout:12000,maxBuffer:65536});return JSON.parse(r.stdout);};
assert.equal((await run('init',['--bundle',f.bundle])).code,'initialized');assert.equal((await run('start',['--smoke'])).code,'started');assert.equal((await run('check')).code,'running');assert.equal((await run('stop')).code,'stopped');assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'app/safe-child-check.json'))).secretInherited,false);assert.equal(fs.existsSync(marker),false);assert.equal(fs.existsSync(shellMarker),false);});
test('approved server really boots in isolated mode without any production state or network access', {timeout:20000},async t=>{const f=setup(t),bo=path.resolve(__dirname,'..'),payload=path.join(f.bundle,'payload');fs.rmSync(path.join(payload,'server.js'));
 for(const entry of fs.readdirSync(bo,{withFileTypes:true})){if(entry.isFile()&&entry.name.endsWith('.js'))fs.copyFileSync(path.join(bo,entry.name),path.join(payload,entry.name));}
 for(const name of ['src','public','config','tools','strategies','third_party'])if(fs.existsSync(path.join(bo,name)))fs.cpSync(path.join(bo,name),path.join(payload,name),{recursive:true,filter:p=>!p.includes('node_modules')&&!p.includes('__pycache__')});
 if(fs.existsSync(path.join(bo,'themeMap.json')))fs.copyFileSync(path.join(bo,'themeMap.json'),path.join(payload,'themeMap.json'));
 const files=[];function walk(dir,prefix=''){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const p=prefix?prefix+'/'+entry.name:entry.name;if(entry.isDirectory())walk(path.join(dir,entry.name),p);else files.push(p);}}walk(payload);writeManifest(f.bundle,files);
 assert.equal((await f.run('init',['--bundle',f.bundle])).code,'initialized');
 const savedAt=Date.parse('2026-11-13T02:00:00Z');
 const savedStocks={at:savedAt,rows:Array.from({length:100},(_,i)=>({code:String(600000+i),name:'合成股'+i,price:10,pct:1,quoteAt:savedAt-1000,receivedAt:savedAt,quoteSource:'fixture',canTrade:false}))};
 const savedPool={day:'20261113',pool:[{code:'600000',name:'合成正常股',pct:10},{code:'002731',name:'合成退',pct:10}]};
 const savedSectors={at:savedAt,day:'20261113',rows:[{name:'合成板块',pct:1,mainInflow:null}],ind:[{name:'合成行业',pct:1,mainInflow:null}]};
 for(const [name,data]of Object.entries({'stocks_snapshot.json':savedStocks,'ztPool_snapshot.json':savedPool,'sectors.json':savedSectors}))fs.writeFileSync(path.join(f.root,'app',name),JSON.stringify(data),{mode:0o600});
 const snapshots=()=>['stocks_snapshot.json','ztPool_snapshot.json','sectors.json'].map(name=>fs.readFileSync(path.join(f.root,'app',name),'utf8'));
 const originalSnapshots=snapshots();
 const verifyClients=async token=>{
   const clients=await Promise.all([requestJSON(port,'/api/state',token),requestJSON(port,'/api/state',token)]);
   for(const r of clients){assert.equal(r.status,200);assert.equal(r.value.stocksAt,savedAt);assert.ok(r.value.stocksAgeSec>15);assert.deepEqual(r.value.ztPool.map(x=>x.code),['600000']);assert.equal(r.value.ztExcluded.count,1);assert.equal(r.value.sectorsAt,savedAt);assert.equal(r.value.sectorsDay,'20261113');}
   assert.deepEqual(snapshots(),originalSnapshots,'read-only boot and HTTP clients cannot rewrite original evidence');
 };
 const port=await freePort(),r=await f.run('start',['--smoke'],{port,startupTimeoutMs:10000});assert.equal(r.code,'started');assert.equal(r.health,true);assert.equal(r.mode,'smoke');assert.equal(fs.existsSync(path.join(f.root,'app/data/order-accounts')),false);
 const setupFile=path.join(f.root,'run/owner-setup-token'),setupToken=fs.readFileSync(setupFile,'utf8');
 assert.equal(fs.statSync(setupFile).mode&0o777,0o600);assert.match(setupToken,/^[A-Za-z0-9_-]{43}$/);
 const password='fixture-'+crypto.randomBytes(16).toString('hex'),fp='owner-desktop';
 assert.equal((await requestJSON(port,'/api/lock/setup',null,{password,fp})).status,403);
 assert.equal((await requestJSON(port,'/api/lock/setup',null,{password,fp,setupToken:'incorrect'})).status,403);
 const http=require('node:http'),body=JSON.stringify({password,fp,setupToken,role:'edit'}),startedAt=Date.now();
 const initialized=await new Promise((resolve,reject)=>{const request=http.request({host:'127.0.0.1',port,path:'/api/lock/setup',method:'POST',timeout:3000,headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},response=>{const chunks=[];response.on('data',b=>chunks.push(b));response.on('end',()=>{try{resolve({status:response.statusCode,value:JSON.parse(Buffer.concat(chunks))});}catch(e){reject(e);}});});request.on('error',reject);request.on('timeout',()=>request.destroy(Error('isolated-password-setup-timeout')));request.end(body);});
 assert.equal(initialized.status,200);assert.equal(initialized.value.ok,true);assert.equal(initialized.value.role,'edit');await verifyClients(initialized.value.token);assert.ok(Date.now()-startedAt<3000);assert.equal(fs.existsSync(path.join(f.root,'app/access.json')),true);assert.ok(fs.statSync(path.join(f.root,'run/server.log')).size>0);assert.equal(fs.readFileSync(path.join(f.root,'run/smoke-violations.log'),'utf8'),'');assert.equal((await f.run('stop')).code,'stopped');
 const access=fs.readFileSync(path.join(f.root,'app/access.json')),paper=fs.readFileSync(path.join(f.root,'app/paper.json'));
 assert.equal((await f.run('start',['--smoke'],{port,startupTimeoutMs:10000})).code,'started');
 const status=await new Promise((resolve,reject)=>{http.get({host:'127.0.0.1',port,path:'/api/lock/status'},response=>{const chunks=[];response.on('data',b=>chunks.push(b));response.on('end',()=>resolve(JSON.parse(Buffer.concat(chunks))));}).on('error',reject);});
 assert.equal(status.hasPassword,true);
 // Check exact boot persistence before an intentional login adds a device record.
 assert.deepEqual(fs.readFileSync(path.join(f.root,'app/access.json')),access);
 assert.equal((await requestJSON(port,'/api/lock/setup',null,{password,fp,setupToken})).value.ok,false);
 assert.equal(fs.readFileSync(path.join(f.root,'run/server.log'),'utf8').includes(setupToken),false);
 const unlocked=await requestJSON(port,'/api/lock/unlock',initialized.value.deviceToken,{password,fp,role:'edit'});
 assert.equal(unlocked.value.ok,true);await verifyClients(unlocked.value.token);
 assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'app/access.json'))).hash,JSON.parse(access).hash);
 assert.deepEqual(fs.readFileSync(path.join(f.root,'app/paper.json')),paper);
 assert.equal(fs.readFileSync(path.join(f.root,'run/smoke-violations.log'),'utf8'),'');assert.equal((await f.run('stop')).code,'stopped');});

test('local first setup refuses public, linked and malformed bootstrap files before starting a process',async t=>{
 const f=setup(t);
 assert.equal((await f.run('init',['--bundle',f.bundle])).code,'initialized');
 const file=path.join(f.root,'run/owner-setup-token');
 fs.writeFileSync(file,'invalid',{mode:0o600});
 for(const kind of ['malformed','public','symlink']){
  if(kind==='public')fs.chmodSync(file,0o644);
  if(kind==='symlink'){fs.unlinkSync(file);fs.symlinkSync(path.join(f.root,'app/config.json'),file);}
  const reply=await f.run('start',['--smoke'],{port:await freePort()});
  assert.notEqual(reply.code,'started');
  assert.equal(fs.existsSync(path.join(f.root,'run/process.json')),false);
 }
});

test('WSL status reaches first-run consent without writing, recovery journal blocks status and init',t=>{
 const {root,bundle}=setup(t);
 const invoke=(action,...args)=>{
  const result=spawnSync('bash',[path.resolve(__dirname,'../deploy/windows-host',action+'.sh'),'--home',root,...args],{encoding:'utf8'});
  return [result.status,JSON.parse(result.stdout).code];
 };
 assert.deepEqual(invoke('check'),[0,'not-initialized']);
 assert.equal(fs.existsSync(root),false);
 const recovery=root+'.updater';
 fs.mkdirSync(recovery,{mode:0o700});
 const sentinel=path.join(recovery,'transaction.json');
 fs.writeFileSync(sentinel,'pending');
 assert.deepEqual(invoke('check'),[2,'update-recovery-required']);
 assert.deepEqual(invoke('init','--bundle',bundle),[2,'update-recovery-required']);
 assert.equal(fs.readFileSync(sentinel,'utf8'),'pending');
 assert.equal(fs.existsSync(root),false);
});

test('a disabled upstream with a residual URL or token cannot start the standalone desktop',async t=>{
 const f=setup(t);
 await f.run('init',['--bundle',f.bundle]);
 const file=path.join(f.root,'app/config.json'),config=JSON.parse(fs.readFileSync(file));
 const url='https://example.invalid',token='isolated-test-only';
 for(const residual of [{url},{token},{url,token}]){
  const raw=JSON.stringify({...config,syncUpstream:{enabled:false,...residual}});
  fs.writeFileSync(file,raw);
  for(const flags of [[],['--smoke']]){
   const result=await f.run('start',flags,{port:await freePort()});
   assert.equal(result.code,'external-delivery-not-disabled');
   assert.equal(JSON.stringify(result).includes(token),false);
   assert.equal(fs.existsSync(path.join(f.root,'run/process.json')),false);
   assert.equal(fs.readFileSync(file,'utf8'),raw);
  }
 }
});

test('browser entry follows the current healthy process and both manifest-bound pages only',async t=>{
 const f=setup(t),port=await freePort(),options={port};
 const pages={'public/nova/tianshu.html':'home','public/nova/index.html':'login'};
 fs.mkdirSync(path.join(f.bundle,'payload/public/nova'),{recursive:true});
 for(const [name,bytes] of Object.entries(pages))fs.writeFileSync(path.join(f.bundle,'payload',name),bytes);
 writeManifest(f.bundle,['server.js',...Object.keys(pages)]);
 const entry=()=>f.run('check',['--entry'],options);
 assert.equal((await f.run('init',['--bundle',f.bundle])).code,'initialized');
 assert.equal((await entry()).entry,undefined);
 assert.equal((await f.run('start',['--smoke'],options)).code,'started');
 assert.equal((await entry()).code,'health-not-ready');
 assert.equal((await f.run('stop')).code,'stopped');
 assert.equal((await f.run('start',[],options)).code,'started');
 const current=await entry();
 assert.equal(current.mode,'normal');assert.equal(current.health,true);
 assert.deepEqual(current.entry,{home:hash('home'),login:hash('login'),instance:current.entry.instance});
 assert.match(current.entry.instance,/^[a-f0-9]{64}$/);
 assert.deepEqual((await entry()).entry,current.entry);
 assert.equal((await f.run('check')).entry,undefined);
 assert.equal((await f.run('check',['--entry'],{port:port===8787?8788:8787})).code,'health-not-ready');
 assert.equal((await f.run('stop')).code,'stopped');
 assert.equal((await f.run('start',[],options)).code,'started');
 assert.notEqual((await entry()).entry.instance,current.entry.instance);
 for(const [name,bytes] of Object.entries(pages)){
  const file=path.join(f.root,'app',name);
  fs.writeFileSync(file,bytes+'changed');
  assert.equal((await entry()).code,'installed-code-changed');
  assert.equal((await f.run('check')).code,'running');
  fs.writeFileSync(file,bytes);
 }
 fs.appendFileSync(path.join(f.root,'source-manifest.json'),' ');
 assert.equal((await entry()).code,'installed-manifest-changed');
 assert.equal((await f.run('stop')).code,'stopped');
 assert.equal((await f.run('start',['--entry'])).code,'usage');
});

test('desktop and first run check the same running instance across both loopback pages',()=>{
 const script=name=>fs.readFileSync(path.join(__dirname,'../deploy/windows-host',name),'utf8');
 const hostScript=script('windows-host.ps1'),wizard=script('TianShu-FirstRun.ps1'),installer=script('TianShu-Install.ps1');
 const windowsRequests=hostScript.split('\n').filter(line=>line.includes('Invoke-WebRequest'));
 assert.equal(windowsRequests.length,2);
 for(const request of windowsRequests)assert.match(request,/127\.0\.0\.1:8787.*-MaximumRedirection 0/);
 assert.match(hostScript,/\$before = Get-RunningEntry[\s\S]+RawContentStream[\s\S]+\$after = Get-RunningEntry[\s\S]+\$after\.entry\.instance -cne \$before\.entry\.instance/);
 assert.match(hostScript,/\$Action -eq 'Open'\) \{\s+\$null = Test-RunningEntry\s+Start-Process 'http:\/\/127\.0\.0\.1:8787\/'/);
 assert.match(wizard,/\$ready=Run-Control 'Entry'[\s\S]+Check-Entry 'http[\s\S]+\$confirmed=Run-Control 'Entry'[\s\S]+\$confirmed\.entry\.instance -cne \$ready\.entry\.instance[\s\S]+Start-Process 'http/);
 assert.match(installer,/\$identity\.sourceSha -cne \$manifest\.sourceSha/);
 assert.match(installer,/\$found\[\$key\] -cne \$file\.sha256/);
});
