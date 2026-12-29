#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),http=require('node:http'),net=require('node:net');
const {spawn,spawnSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const HASH=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/;
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const safeConfig={pushRole:'replica',qqMail:{user:'',authCode:'',to:''},syncUpstream:{enabled:false}};
function fail(code){const e=new Error(code);e.code=code;throw e;}
function requireThat(ok,code){if(!ok)fail(code);}
// The updater journal lives outside the directory that is atomically replaced.
// An interrupted transaction blocks ordinary starts, including after a reboot.
function updateGuard(root,deps={}){
 const state=root+'.updater',file=path.join(state,'transaction.json');
 try{
  privateDir(state);const tx=json(file,2*1024*1024,true);
  requireThat(tx&&tx.schemaVersion===1&&typeof tx.phase==='string'&&typeof tx.token==='string','update-recovery-required');
  if(!['completed','rolled-back','aborted'].includes(tx.phase))requireThat(typeof deps.updateToken==='string'&&deps.updateToken===tx.token,'update-in-progress');
  return !['completed','rolled-back','aborted'].includes(tx.phase)&&deps.updateToken===tx.token;
 }catch(e){if(e.code==='ENOENT'&&!fs.existsSync(state))return;if(e.code==='invalid-state'&&!fs.existsSync(file))return;throw e;}
}
function rootPath(value,{allowMounted=false}={}){requireThat(typeof value==='string'&&path.isAbsolute(value)&&value===path.resolve(value)&&value!==path.parse(value).root&&(allowMounted||!value.startsWith('/mnt/')),'unsafe-private-path');
 let current=path.parse(value).root;for(const part of value.split('/').filter(Boolean)){requireThat(!['public','www','htdocs'].includes(part.toLowerCase()),'unsafe-private-path');current=path.join(current,part);try{requireThat(!fs.lstatSync(current).isSymbolicLink(),'unsafe-private-path');}catch(e){if(e.code!=='ENOENT')throw e;}}return value;}
function privateDir(dir){rootPath(dir);const st=fs.lstatSync(dir);requireThat(st.isDirectory()&&st.uid===process.getuid()&&!(st.mode&0o077),'unsafe-private-permissions');}
function read(file,limit=8*1024*1024,privateFile=false){
 let fd;
 try{
  // O_NONBLOCK lets fstat reject a FIFO before waiting for another process.
  fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  const st=fs.fstatSync(fd);
  requireThat(st.isFile()&&st.nlink===1&&st.size<=limit,'unsafe-file');
  if(privateFile)requireThat(st.uid===process.getuid()&&!(st.mode&0o077),'unsafe-private-permissions');
  const chunks=[];let total=0;
  // Bound the actual read too: a file can grow after the initial stat.
  while(total<=limit){const buffer=Buffer.alloc(Math.min(65536,limit+1-total)),n=fs.readSync(fd,buffer,0,buffer.length,null);if(!n)break;total+=n;requireThat(total<=limit,'unsafe-file');chunks.push(buffer.subarray(0,n));}
  const after=fs.fstatSync(fd);
  requireThat(['dev','ino','nlink','mode','uid','size','mtimeMs','ctimeMs'].every(k=>after[k]===st[k]),'unsafe-file');
  return Buffer.concat(chunks,total);
 }finally{if(fd!==undefined)fs.closeSync(fd);}
}
function json(file,limit,secret){try{return JSON.parse(read(file,limit,secret));}catch(e){if(e.code&&e.code!=='ENOENT')throw e;fail('invalid-state');}}
function writeNew(file,value,{removePartial=false}={}){
 const fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
 try{
  fs.writeFileSync(fd,typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value)+'\n');
  fs.fsyncSync(fd);
 }catch(error){
  if(removePartial){
   // Never remove a different controller's record after a write failure.
   const held=fs.fstatSync(fd),current=fs.lstatSync(file);
   if(held.dev===current.dev&&held.ino===current.ino)fs.unlinkSync(file);
  }
  throw error;
 }finally{fs.closeSync(fd);}
}
function replace(file,value){const temporary=file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';writeNew(temporary,value);fs.renameSync(temporary,file);}
function dependencies(env=process.env){const major=+process.versions.node.split('.')[0],minor=+process.versions.node.split('.')[1];const result={node:{ok:major>22||major===22&&minor>=6,version:process.versions.node}};
 for(const [name,args]of [['python3',['--version']],['curl',['--version']],['flock',['--version']]]){const r=spawnSync(name,args,{encoding:'utf8',timeout:2500,maxBuffer:4096,env:{PATH:env.PATH||'/usr/bin:/bin',LANG:'C.UTF-8'}});const match=(r.stdout||r.stderr||'').match(/\d+\.\d+(?:\.\d+)?/);result[name]={ok:!r.error&&r.status===0,version:match?match[0]:null};}return result;}
function dependencyGate(env){const report=dependencies(env);requireThat(Object.values(report).every(item=>item.ok),'dependencies-not-ready');return report;}
function walk(dir,prefix=''){const result=[];for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const name=prefix?prefix+'/'+entry.name:entry.name,full=path.join(dir,entry.name);requireThat(!entry.isSymbolicLink(),'bundle-symlink');if(entry.isDirectory())result.push(...walk(full,name));else{requireThat(entry.isFile(),'bundle-special-file');result.push(name);}}return result.sort();}
// Private book files are runtime data, including recovery stages left by an
// interrupted writer. The source manifest never grants permission to ship them.
const privateBook=p=>/(?:^|\/)\.holdings_bak(?:\/|$)/i.test(p)||
 /(?:^|\/)\.?(?:holdings|\.holdings_(?:ops|push|pull_history))\.json(?:[.-][^/]*)?$/i.test(p);
const privatePayload=p=>privateBook(p)||/^(?:data|durable|node_modules|\.git|\.kline_cache|\.workbuddy)(?:\/|$)/.test(p)||/^(?:config|access|holdings|paper|pushlog|news|stats|learnall|ztpre)\.json$/.test(p)||/\.env(?:\.|$)|\.(?:pem|key|p12|pfx)$/i.test(p);
function verifyBundle(bundle){rootPath(bundle,{allowMounted:true});const manifest=json(path.join(bundle,'manifest.json'),8*1024*1024),payload=path.join(bundle,'payload');
 requireThat(manifest&&manifest.schemaVersion===1&&SHA.test(manifest.sourceSha)&&Array.isArray(manifest.files)&&manifest.files.length>0&&manifest.files.length<=20000,'invalid-manifest');
 requireThat(fs.lstatSync(payload).isDirectory()&&!fs.lstatSync(payload).isSymbolicLink(),'invalid-payload');const names=new Set();
 for(const f of manifest.files){requireThat(f&&typeof f.path==='string'&&f.path.length<=500&&!f.path.includes('\\')&&!f.path.startsWith('/')&&f.path.split('/').every(p=>p&&p!=='.'&&p!=='..')&&HASH.test(f.sha256)&&!names.has(f.path)&&!privatePayload(f.path),'invalid-manifest');names.add(f.path);}
 requireThat(names.has('server.js'),'server-missing');requireThat(JSON.stringify([...names].sort())===JSON.stringify(walk(payload)),'manifest-file-set-mismatch');
 for(const f of manifest.files)requireThat(digest(read(path.join(payload,f.path),64*1024*1024))===f.sha256,'manifest-hash-mismatch');return {manifest,payload};}
function childEnvironment(env,port,smoke){return {PATH:env.PATH||'/usr/bin:/bin',HOME:os.homedir(),LANG:'C.UTF-8',NODE_ENV:'production',TZ:'Asia/Shanghai',
 HOST:'127.0.0.1',PORT:String(port),QD_CLOUD:'1',QD_PUBLIC_URL:'http://127.0.0.1:'+port,QD_PUSH_FORCE:'0',V6_ENABLE_OFFLINE_ORDER_API:'0',V6_AUTO_STOCK_OBSERVATIONS:'0',
 ...(smoke?{V6_ISOLATED_BOOT_SMOKE:'1'}:{V6_WINDOWS_OWNER_RECOVERY:'1'})};}
// Never inherit a shell token. A new installation has one local, private
// bootstrap capability outside both the app payload and its public directory.
// Once the original account exists, startup never reads or forwards that file.
function localSetupToken(root){
 const run=path.join(root,'run');privateDir(run);
 try{fs.lstatSync(path.join(root,'app/access.json'));return null;}
 catch(error){if(error.code!=='ENOENT')throw error;}
 const file=path.join(run,'owner-setup-token');
 try{fs.lstatSync(file);}
 catch(error){
  if(error.code!=='ENOENT')throw error;
  writeNew(file,crypto.randomBytes(32).toString('base64url'));
 }
 const token=read(file,128,true).toString('utf8');
 requireThat(/^[A-Za-z0-9_-]{43}$/.test(token),'invalid-setup-token');
 return token;
}
function smokeGuard(root){return `'use strict';
const fs=require('node:fs');const log=${JSON.stringify(path.join(root,'run/smoke-violations.log'))};
function blocked(code){try{fs.appendFileSync(log,code+'\\n',{mode:0o600});}catch{}const e=new Error(code);e.code=code;throw e;}
function network(){return blocked('SMOKE_NETWORK_BLOCKED');}function child(){return blocked('SMOKE_CHILD_BLOCKED');}
const net=require('node:net');net.connect=network;net.createConnection=network;net.Socket.prototype.connect=network;
for(const name of ['node:http','node:https']){const api=require(name);api.request=network;api.get=network;}
require('node:tls').connect=network;require('node:http2').connect=network;
const dns=require('node:dns'),lookup=dns.lookup;dns.lookup=function(name,...args){if(name==='127.0.0.1'||name==='::1')return lookup.call(this,name,...args);return network();};
for(const name of ['lookupService','resolve','resolve4','resolve6','resolveAny','resolveCaa','resolveCname','resolveMx','resolveNaptr','resolveNs','resolvePtr','resolveSoa','resolveSrv','resolveTxt','reverse'])if(typeof dns[name]==='function')dns[name]=network;
for(const api of [dns.Resolver?.prototype,dns.promises.Resolver?.prototype])if(api)for(const name of Object.getOwnPropertyNames(api))if(/^resolve|^reverse$/.test(name))api[name]=network;
for(const name of Object.keys(dns.promises))if(typeof dns.promises[name]==='function')dns.promises[name]=network;
const dgram=require('node:dgram');dgram.createSocket=network;dgram.Socket.prototype.send=network;dgram.Socket.prototype.connect=network;
globalThis.fetch=network;if(typeof globalThis.WebSocket==='function')globalThis.WebSocket=network;
const cp=require('node:child_process');for(const name of ['spawn','spawnSync','execFile','execFileSync']){const original=cp[name];cp[name]=function(command,args,...rest){
const option=rest[0],fd=option?.stdio?.[3];if((command==='flock'||command==='/usr/bin/flock')&&Array.isArray(args)&&args.length===2&&args[0]==='-n'&&args[1]==='3'&&Number.isInteger(fd)){
 try{if(fs.fstatSync(fd).isFile())return original.call(this,'/usr/bin/flock',args,...rest);}catch{}}
return child();};}cp.exec=child;cp.execSync=child;cp.fork=child;require('node:worker_threads').Worker=child;
`;}
function metadata(root,deps={}){privateDir(root);const meta=json(path.join(root,'installation.json'),16384,true);requireThat(meta&&meta.schemaVersion===1&&(meta.ready===true||meta.ready===false&&updateGuard(root,deps)===true)&&SHA.test(meta.sourceSha)&&HASH.test(meta.manifestHash),'invalid-installation');privateDir(path.join(root,'app'));privateDir(path.join(root,'run'));return meta;}
function safeStartup(root,deps={}){const config=json(path.join(root,'app/config.json'),16384,true),paper=json(path.join(root,'app/paper.json'),4*1024*1024,true);
 // A disabled legacy sync URL/token can still be consumed by replica polling
 // and prevents local owner recovery. Do not edit or migrate private settings.
 const upstream=config.syncUpstream;
 requireThat(config.pushRole==='replica'&&upstream?.enabled===false&&!upstream.url&&!upstream.token&&['feishuWebhook','feishuSecret','feishuSecWebhook','feishuSecSecret'].every(k=>!Object.hasOwn(config,k)||config[k]==='')&&config.qqMail&&['user','authCode','to'].every(k=>config.qqMail[k]===''),'external-delivery-not-disabled');
 requireThat(paper.pool?.enabled===false&&paper.pre?.enabled===false,'paper-not-disabled');
 const manifestBytes=read(path.join(root,'source-manifest.json'),8*1024*1024,true),meta=metadata(root,deps);requireThat(digest(manifestBytes)===meta.manifestHash,'installed-manifest-changed');const manifest=JSON.parse(manifestBytes);
 // Top-level JSON seeds may be maintained by the server; executable source remains fixed.
 const mutableSeeds=new Set(['themeMap.json','external_data.json','pushgov.json','changes_state.json']);
 for(const f of manifest.files)if(!mutableSeeds.has(f.path))requireThat(digest(read(path.join(root,'app',f.path),64*1024*1024))===f.sha256,'installed-code-changed');return meta;}
function lock(root){privateDir(root);const file=path.join(root,'run/control.lock');let fd=fs.openSync(file,fs.constants.O_CREAT|fs.constants.O_RDWR|fs.constants.O_NOFOLLOW,0o600);const st=fs.fstatSync(fd);if(!st.isFile()||st.uid!==process.getuid()||st.mode&0o077){fs.closeSync(fd);fail('unsafe-lock');}
 const r=spawnSync('flock',['-n','3'],{stdio:['ignore','ignore','ignore',fd],timeout:2000});if(r.error||r.status!==0){fs.closeSync(fd);fail('host-busy');}return ()=>fs.closeSync(fd);}
function processStat(pid){
 const stat=read('/proc/'+pid+'/stat',8192).toString(),tail=stat.slice(stat.lastIndexOf(')')+2).trim().split(/\s+/);
 requireThat(stat.startsWith(pid+' (')&&tail.length>=20&&/^[A-Za-z]$/.test(tail[0])&&/^\d+$/.test(tail[19]),'process-inspection-failed');
 return {state:tail[0],startTime:tail[19]};
}
function processIdentity(pid){
 if(!Number.isSafeInteger(pid)||pid<=1)return null;
 try{
  const dir='/proc/'+pid,stat=processStat(pid);
  if(['Z','X'].includes(stat.state))return null;
  const cmd=read(dir+'/cmdline',16384).toString().split('\0').filter(Boolean);
  requireThat(cmd.length>0,'process-inspection-failed');
  return {pid,startTime:stat.startTime,bootId:fs.readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim(),uid:fs.statSync(dir).uid,exe:fs.realpathSync(dir+'/exe'),cwd:fs.realpathSync(dir+'/cwd'),cmd};
 }catch{
  // Missing exe/cwd or unreadable metadata does not prove that the PID exited.
  // Recheck stat so an exit during inspection remains recoverable without
  // treating permissions, I/O errors or an incomplete read as a stopped daemon.
  try{if(['Z','X'].includes(processStat(pid).state))return null;}
  catch(error){if(['ENOENT','ESRCH'].includes(error.code))return null;}
  fail('process-inspection-failed');
 }
}
function ownedProcess(root,state){const actual=processIdentity(state.pid);return !!actual&&actual.startTime===state.startTime&&actual.bootId===state.bootId&&actual.uid===process.getuid()&&actual.exe===state.exe&&actual.cwd===path.join(root,'app')&&actual.cmd.length===2&&actual.cmd[0]===state.exe&&actual.cmd[1]===path.join(root,'app/server.js');}
function processState(root){try{const value=json(path.join(root,'run/process.json'),16384,true);requireThat(value&&Number.isSafeInteger(value.pid)&&/^\d+$/.test(value.startTime)&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.bootId)&&typeof value.exe==='string'&&path.isAbsolute(value.exe)&&Number.isInteger(value.port)&&value.port>0&&value.port<65536,'invalid-process-record');return value;}catch(e){if(!fs.existsSync(path.join(root,'run/process.json')))return null;throw e;}}
function archiveStoppedRecord(root,state){const actual=processIdentity(state.pid),boot=fs.readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim();if(actual&&state.bootId===boot)return false;
 fs.renameSync(path.join(root,'run/process.json'),path.join(root,'run','process.stopped.'+crypto.randomBytes(8).toString('hex')+'.json'));return true;}
function health(port,timeoutMs=1000){
 return new Promise(resolve=>{
  let settled=false,req;
  const done=ok=>{if(settled)return;settled=true;clearTimeout(timer);req?.destroy();resolve(ok);};
  // Socket inactivity alone is not a deadline: a broken endpoint can trickle forever.
  const limit=Math.max(1,Math.min(1000,timeoutMs)),timer=setTimeout(()=>done(false),limit);
  try{
   req=http.get({host:'127.0.0.1',port,path:'/api/lock/status',timeout:limit},res=>{
    let size=0;const chunks=[];
    res.on('data',b=>{size+=b.length;if(size>65536)done(false);else chunks.push(b);});
    res.on('aborted',()=>done(false));res.on('error',()=>done(false));
    res.on('end',()=>{try{const value=JSON.parse(Buffer.concat(chunks));done(res.statusCode===200&&typeof value?.hasPassword==='boolean');}catch{done(false);}});
    res.on('close',()=>done(false));
   });
   req.on('error',()=>done(false));req.on('timeout',()=>done(false));
  }catch{done(false);}
 });
}
function portFree(port){return new Promise(resolve=>{const server=net.createServer();server.on('error',()=>resolve(false));server.listen(port,'127.0.0.1',()=>server.close(()=>resolve(true)));});}
function requireFreshRoot(root){
 rootPath(root);requireThat(fs.lstatSync(path.dirname(root)).isDirectory(),'unsafe-private-path');
 try{fs.lstatSync(root);fail('installation-already-exists');}catch(e){if(e.code!=='ENOENT')throw e;}
 // A root may be temporarily absent during update or recovery. Never offer
 // a second account while an updater/recovery directory exists.
 try{fs.lstatSync(root+'.updater');fail('update-recovery-required');}catch(e){if(e.code!=='ENOENT')throw e;}
}
// Keep every fsync, but let the kernel coalesce concurrent requests on WSL.
// No account or ready marker can be published before the final batch drains.
async function installPayload(root,payload,files){
 const batchSize=8;
 async function copyOne(f){
  const bytes=read(path.join(payload,f.path),64*1024*1024);
  requireThat(digest(bytes)===f.sha256,'manifest-hash-mismatch');
  const destination=path.join(root,'app',f.path);
  fs.mkdirSync(path.dirname(destination),{recursive:true,mode:0o700});
  const fd=fs.openSync(destination,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
  try{
   fs.writeFileSync(fd,bytes);
   await new Promise((resolve,reject)=>fs.fsync(fd,error=>error?reject(error):resolve()));
  }finally{fs.closeSync(fd);}
 }
 for(let i=0;i<files.length;i+=batchSize){
  const settled=await Promise.allSettled(files.slice(i,i+batchSize).map(copyOne));
  const failure=settled.find(result=>result.status==='rejected');
  if(failure)throw failure.reason;
 }
}
// An optional private review is pinned by the verified source tree. Never
// infer a current trading session or write these files into live quote caches.
function reviewFiles(bundle,payload){
 const base=path.join(bundle,'review');
 try{requireThat(fs.lstatSync(base).isDirectory(),'invalid-payload');}
 catch(e){if(e.code==='ENOENT')return [];throw e;}
 const records=json(path.join(payload,'config/close-membership-receipts.json'),1024*1024);
 const files=new Map();
 for(const [day,record] of Object.entries(records)){
  requireThat(/^\d{4}-\d{2}-\d{2}$/.test(day),'invalid-manifest');
  files.set('close/'+day+'.json',record.archiveSha256);
  for(const [symbol,hash] of Object.entries(record.history)){
   requireThat(/^\d{6}$/.test(symbol)&&!files.has('kline/'+symbol+'.json'),'invalid-manifest');
   files.set('kline/'+symbol+'.json',hash);
  }
 }
 requireThat(JSON.stringify(walk(base))===JSON.stringify([...files.keys()].sort()),'manifest-file-set-mismatch');
 let size=0;
 return [...files].map(([name,hash])=>{
  const bytes=read(path.join(base,name),name.startsWith('close/')?12*1024*1024:2*1024*1024);
  size+=bytes.length;
  requireThat(size<=64*1024*1024&&digest(bytes)===hash,'manifest-hash-mismatch');
  return {name,bytes};
 });
}
async function initialize({root,bundle},deps={}){rootPath(root);const report=dependencyGate(deps.env||process.env);const {manifest,payload}=verifyBundle(bundle);
 requireFreshRoot(root);
 const review=reviewFiles(bundle,payload);
 fs.mkdirSync(root,{mode:0o700});fs.mkdirSync(path.join(root,'app'),{mode:0o700});fs.mkdirSync(path.join(root,'run'),{mode:0o700});
 await installPayload(root,payload,manifest.files);
 if(review.length){
  for(const name of ['review','review/close','review/kline'])fs.mkdirSync(path.join(root,name),{mode:0o700});
  for(const {name,bytes} of review)writeNew(path.join(root,'review',name),bytes);
 }
 writeNew(path.join(root,'app/config.json'),safeConfig);writeNew(path.join(root,'app/paper.json'),{pool:{enabled:false},pre:{enabled:false}});
 writeNew(path.join(root,'run/smoke-guard.cjs'),smokeGuard(root));writeNew(path.join(root,'run/smoke-violations.log'),'');
 const serialized=JSON.stringify(manifest)+'\n';writeNew(path.join(root,'source-manifest.json'),serialized);writeNew(path.join(root,'source-sha'),manifest.sourceSha+'\n');
 writeNew(path.join(root,'installation.json'),{schemaVersion:1,ready:true,sourceSha:manifest.sourceSha,manifestHash:digest(serialized)});
 return {code:'initialized',sourceSha:manifest.sourceSha,dependencies:report,phoneConnected:false};}
async function start({root,smoke=false},deps={}){const env=deps.env||process.env;dependencyGate(env);metadata(root,deps);const release=lock(root);try{updateGuard(root,deps);const meta=safeStartup(root,deps),old=processState(root);
 if(old){if(ownedProcess(root,old)){
  requireThat(old.sourceSha===meta.sourceSha,'running-source-mismatch');
  const healthy=await health(old.port);
  requireThat(ownedProcess(root,old),'server-exited');
  return {code:'already-running',sourceSha:meta.sourceSha,mode:old.mode,health:healthy,phoneConnected:false};
 }requireThat(archiveStoppedRecord(root,old),'stale-process-record');}
 const port=deps.port||8787;requireThat(await portFree(port),'port-in-use');let child;
 const childEnv=childEnvironment(env,port,smoke),setupToken=localSetupToken(root);
 if(setupToken)childEnv.QD_SETUP_TOKEN=setupToken;
 if(!smoke){
  childEnv.V6_LOCAL_READONLY_MARKET='1';
  const archive=path.join(root,'review');
  if(fs.existsSync(archive)){
   for(const folder of [archive,path.join(archive,'close'),path.join(archive,'kline')])privateDir(folder);
   childEnv.V6_LOCAL_BREADTH_DIR=path.join(archive,'close');
   childEnv.V6_CLOSE_HISTORY_DIR=path.join(archive,'kline');
  }
 }
 if(smoke){const guard=path.join(root,'run/smoke-guard.cjs');requireThat(read(guard,65536,true).toString()===smokeGuard(root),'smoke-guard-changed');childEnv.NODE_OPTIONS='--require '+JSON.stringify(guard);}
 const out=fs.openSync(path.join(root,'run/server.log'),fs.constants.O_CREAT|fs.constants.O_WRONLY|fs.constants.O_APPEND|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK,0o600);
 let state;
 try{
  try{const stat=fs.fstatSync(out);requireThat(stat.isFile()&&stat.nlink===1&&stat.uid===process.getuid()&&!(stat.mode&0o077),'unsafe-log');
  child=spawn(fs.realpathSync(process.execPath),[path.join(root,'app/server.js')],{cwd:path.join(root,'app'),env:childEnv,detached:true,stdio:['ignore',out,out]});}finally{fs.closeSync(out);}
  let spawnError=false;child.on('error',()=>{spawnError=true;});let identity,inspectionError;
  for(let i=0;i<40&&!spawnError;i++){
   try{identity=processIdentity(child.pid);inspectionError=undefined;}
   catch(error){if(error.code!=='process-inspection-failed')throw error;inspectionError=error;}
   if(identity)break;await sleep(25);
  }
  if(!identity&&inspectionError)throw inspectionError;
  requireThat(identity&&!spawnError,'server-start-failed');
  state={...identity,port,mode:smoke?'smoke':'normal',sourceSha:meta.sourceSha};delete state.cmd;delete state.cwd;delete state.uid;writeNew(path.join(root,'run/process.json'),state,{removePartial:true});
 }catch(error){
  // Until the record is durable only this launcher can stop its own child.
  // Never act on a PID taken from disk or on a previously running instance.
  if(child?.pid&&child.exitCode===null&&child.signalCode===null){
   child.kill('SIGTERM');
   await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Object.assign(Error('stop-timeout'),{code:'stop-timeout'})),5000);
    child.once('exit',()=>{clearTimeout(timer);resolve();});
   });
  }
  throw error;
 }finally{child?.unref();}
 const until=performance.now()+(deps.startupTimeoutMs||10000);while(performance.now()<until){if(!ownedProcess(root,state))fail('server-exited');if(await health(port,until-performance.now())){requireThat(ownedProcess(root,state),'server-exited');return {code:'started',sourceSha:meta.sourceSha,mode:state.mode,health:true,url:'http://127.0.0.1:'+port,phoneConnected:false};}await sleep(Math.max(0,Math.min(100,until-performance.now())));}
 fail('health-not-ready');}finally{release();}}
// The desktop can outlive an update. Bind browser entry to the currently
// installed app, never to the possibly older copy in the Windows launcher.
// Keep this separate from ordinary status so unhealthy processes can be stopped.
function browserEntry(root,state,meta,deps){
 updateGuard(root,deps);
 requireThat(state.mode==='normal'&&state.port===(deps.port||8787),'health-not-ready');
 const bytes=read(path.join(root,'source-manifest.json'),8*1024*1024,true);
 requireThat(digest(bytes)===meta.manifestHash,'installed-manifest-changed');
 const manifest=JSON.parse(bytes);
 requireThat(manifest?.schemaVersion===1&&manifest.sourceSha===meta.sourceSha&&Array.isArray(manifest.files),'invalid-manifest');
 function asset(name){
  const found=manifest.files.filter(f=>f?.path===name);
  requireThat(found.length===1&&HASH.test(found[0].sha256),'invalid-manifest');
  const actual=digest(read(path.join(root,'app',name),8*1024*1024));
  requireThat(actual===found[0].sha256,'installed-code-changed');
  return actual;
 }
 return {home:asset('public/nova/tianshu.html'),login:asset('public/nova/index.html'),
  instance:digest(JSON.stringify([state.bootId,state.pid,state.startTime,state.port,meta.manifestHash]))};
}
async function checkHost({root,entry=false},deps={}){
 const report=dependencies(deps.env||process.env);
 try{
  const meta=metadata(root,deps),state=processState(root);
  const stopped=()=>({code:'stopped',sourceSha:meta.sourceSha,dependencies:report,mode:state?.mode||null,health:false,phoneConnected:false});
  if(!state)return stopped();
  if(!ownedProcess(root,state)){
   const actual=processIdentity(state.pid);
   // An unrelated live PID in the same boot is unresolved, not a safe stop.
   requireThat(!actual||actual.bootId!==state.bootId,'stale-process-record');
   return stopped();
  }
  requireThat(state.sourceSha===meta.sourceSha,'running-source-mismatch');
  const proof=entry?browserEntry(root,state,meta,deps):null;
  const healthy=await health(state.port);
  // The health response belongs to an interval, not to the instant it is returned.
  // Re-read both version and process record; concurrent updates cannot certify a stale instance.
  const latest=metadata(root,deps),after=processState(root);
  requireThat(latest.sourceSha===meta.sourceSha&&latest.manifestHash===meta.manifestHash,'running-source-mismatch');
  requireThat(after&&['pid','startTime','bootId','exe','port','sourceSha','mode'].every(key=>after[key]===state[key]),'process-record-changed');
  requireThat(ownedProcess(root,state),'server-exited');
  if(entry){
   requireThat(healthy,'health-not-ready');
   updateGuard(root,deps);
  }
  return {code:'running',sourceSha:meta.sourceSha,dependencies:report,mode:state.mode||null,health:healthy,
    ...(entry?{entry:proof}:{}),phoneConnected:false};
 }catch(e){
   if(e.code!=='ENOENT')throw e;
   // Missing an installation file is not the same as an absent root.
   try{fs.lstatSync(root);}catch(probe){
    if(probe.code!=='ENOENT')throw probe;
    requireFreshRoot(root);
    return {code:'not-initialized',dependencies:report,health:false,phoneConnected:false};
   }
   throw e;
  }
}
async function stop({root},deps={}){
 const meta=metadata(root,deps),release=lock(root);
 try{
  const state=processState(root);if(!state)return {code:'already-stopped',sourceSha:meta.sourceSha};
  if(!ownedProcess(root,state)){requireThat(archiveStoppedRecord(root,state),'stale-process-record');return {code:'already-stopped',sourceSha:meta.sourceSha};}
  // A process can exit after the ownership check. ESRCH confirms it is gone;
  // permission and other signal errors must preserve the recovery record.
  try{process.kill(state.pid,'SIGTERM');}catch(error){if(error.code!=='ESRCH')throw error;}
  const until=performance.now()+5000;
  for(;;){
   let inspectionError;
   // Exit tears down /proc entries in stages. Retry an unknown observation
   // within the original deadline, but never treat it as proof of exit.
   try{if(!ownedProcess(root,state))break;}
   catch(error){if(error.code!=='process-inspection-failed')throw error;inspectionError=error;}
   const remaining=until-performance.now();
   if(remaining<=0){if(inspectionError)throw inspectionError;fail('stop-timeout');}
   await sleep(Math.min(50,remaining));
  }
  fs.unlinkSync(path.join(root,'run/process.json'));
  return {code:'stopped',sourceSha:meta.sourceSha};
 }finally{release();}
}
function parseArgs(args){
 const [action,...rest]=args;requireThat(['init','start','check','stop'].includes(action),'usage');
 let root=path.join(os.homedir(),'.tian-shu-local'),bundle,smoke=false,entry=false;
 const seen=new Set();
 for(let i=0;i<rest.length;i++){
  const flag=rest[i];requireThat(!seen.has(flag),'usage');seen.add(flag);
  if(flag==='--home')root=rest[++i];
  else if(flag==='--bundle'&&action==='init')bundle=rest[++i];
  else if(flag==='--smoke'&&action==='start')smoke=true;
  else if(flag==='--entry'&&action==='check')entry=true;
  else fail('usage');
 }
 rootPath(root);requireThat(action!=='init'||typeof bundle==='string','usage');
 return {action,root,bundle,smoke,...(entry?{entry}:{})};
}
const CODES=new Set(['usage','unsafe-private-path','unsafe-private-permissions','unsafe-file','unsafe-lock','unsafe-log','invalid-state','invalid-installation','invalid-process-record','process-inspection-failed','dependencies-not-ready','invalid-manifest','invalid-payload','bundle-symlink','bundle-special-file','server-missing','manifest-file-set-mismatch','manifest-hash-mismatch','installation-already-exists','installed-manifest-changed','installed-code-changed','smoke-guard-changed','external-delivery-not-disabled','paper-not-disabled','host-busy','stale-process-record','port-in-use','server-start-failed','server-exited','running-source-mismatch','process-record-changed','health-not-ready','stop-timeout','update-in-progress','update-recovery-required']);
async function main(args,deps={}){try{process.umask(0o077);const options=parseArgs(args);return await ({init:initialize,start,check:checkHost,stop}[options.action])(options,deps);}catch(e){return {code:CODES.has(e?.code)?e.code:'host-operation-failed',phoneConnected:false};}}
if(require.main===module)main(process.argv.slice(2)).then(result=>{process.stdout.write(JSON.stringify(result)+'\n');if(!['initialized','started','already-running','running','stopped','already-stopped'].includes(result.code)&&!(process.argv[2]==='check'&&result.code==='not-initialized'))process.exitCode=2;});
module.exports={main,parseArgs,verifyBundle,dependencies,childEnvironment,initialize,start,checkHost,stop,processIdentity,ownedProcess,safeStartup};
