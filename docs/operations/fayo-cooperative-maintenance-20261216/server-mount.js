'use strict';
// Temporary, startup-only cooperative maintenance. No inspector, code evaluation,
// process signals or public listener. Never injects into an already running process.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ah=require('node:async_hooks'),http=require('node:http'),https=require('node:https'),net=require('node:net');
const timers=require('node:timers');
const native={setInterval:timers.setInterval,setTimeout:timers.setTimeout,setImmediate:timers.setImmediate};
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const loadedSha256=hash(fs.readFileSync(__filename));
const nowMs=()=>Number(process.hrtime.bigint()/1000000n);
const equal=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&crypto.timingSafeEqual(x,y);};
const ticks=()=>fs.readFileSync('/proc/self/stat','utf8').split(/\) /).pop().split(/\s+/)[19];
function install({audit,freezeStatus,token,root,ports=[3000],deadlineMs=120000,quietMs=250,exit=code=>process.exit(code),onDeactivate=()=>{}}){
 if(!token||typeof audit?.append!=='function'||typeof audit?.verifyChain!=='function'||typeof freezeStatus!=='function')throw Error('MAINTENANCE_PREREQUISITES_REQUIRED');
 if(!audit.verifyChain().ok)throw Error('AUDIT_CHAIN_INVALID');
 // Initialize standard streams before accounting, never exempt future child pipes.
 void process.stdin;void process.stdout;void process.stderr;
 const als=new ah.AsyncLocalStorage(),CONTROL={},BUSINESS={},active=new Map(),ids=new WeakMap(),controlIds=new Set(),intervals=new Set(),managed=new Map(),servers=new Set(),responses=new Set(),agents=new Set();
 const inControl=fn=>als.run(CONTROL,fn);
 let enabled=true,mode='running',owner=null,lastChange=nowMs(),sequence=0,overflow=false,blocked=0,deadline=null,stopPending=false;
 const identity={pid:process.pid,startTicks:ticks()};
 const changed=()=>{lastChange=nowMs();sequence++;};
 const remove=id=>{if(active.delete(id))changed();};
 const hook=ah.createHook({
  init(id,type,trigger,resource){
   if(als.getStore()!==BUSINESS&&(als.getStore()===CONTROL||controlIds.has(trigger))){controlIds.add(id);return;}
   ids.set(resource,id);
   // The Node22 c-ares channel is a resolver container, not an active query.
   // All GETADDRINFO/QUERY/GETNAMEINFO request resources remain counted.
   if(type==='DNSCHANNEL')return;
   if(active.size>=100000){overflow=true;changed();return;}
   active.set(id,{type});changed();
  },
  destroy(id){controlIds.delete(id);remove(id);if(managed.has(id)){intervals.delete(managed.get(id));managed.delete(id);}},promiseResolve:remove,
 });
 function record(action,detail){const r=audit.append({actor:'workbuddy-maintenance',action,ok:true,detail});if(!r?.hash||!audit.verifyChain().ok)throw Error('AUDIT_WRITE_UNVERIFIED');return r.hash;}
 function state(){
  const types={};for(const {type} of active.values())types[type]=(types[type]||0)+1;
  return {ok:true,controllerActive:enabled,controllerVersion:'fayo-maintenance-1',startupOnly:true,loadedPreloadSha256:loadedSha256,mode,...identity,owner,pendingResources:active.size,pendingTypes:types,untrackedResources:overflow,
   quietForMs:nowMs()-lastChange,blockedProducerCalls:blocked,ready:enabled&&mode==='draining'&&!overflow&&active.size===0&&nowMs()-lastChange>=quietMs,
   signalsSent:0,publicControlPortsOpened:0};
 }
 function sameFreeze(){const f=freezeStatus();return f?.valid===true&&f.active===true&&f.owner===owner;}
 function resume(reason){
  if(stopPending)throw Error('STOP_ALREADY_COMMITTING');
  if(mode==='running')return state();
  record('maintenance.resume',{reason,pid:identity.pid});mode='running';owner=null;
  if(deadline){timers.clearTimeout(deadline);deadline=null;}return state();
 }
 function fenceInterval(fn,ms,...args){
  if(typeof fn!=='function')return native.setInterval(fn,ms,...args);
  const handle=native.setInterval(function(...a){if(enabled&&mode!=='running'){blocked++;return;}return Reflect.apply(fn,this,a);},ms,...args);
  intervals.add(handle);const id=ids.get(handle);if(id!==undefined){managed.set(id,handle);remove(id);}return handle;
 }
 const emitters=[];
 for(const proto of [http.Server.prototype,https.Server.prototype]){
  const own=Object.prototype.hasOwnProperty.call(proto,'emit'),original=proto.emit;
  proto.emit=function(event,...args){
   if(event==='listening'){
    const address=this.address();
    if(address&&typeof address==='object'&&(!ports||ports.includes(address.port))){
     servers.add(this);const id=ids.get(this._handle);if(id!==undefined)remove(id);
    }
   }
   if(event==='request'){
    const [req,res]=args;
    if(mode!=='running'){
     res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Connection':'close','Retry-After':'30'});
     res.end('{"ok":false,"code":"MAINTENANCE_DRAINING"}');return true;
    }
    responses.add(res);res.once('close',()=>responses.delete(res));
   }
   if(mode!=='running'&&['upgrade','connect','checkContinue','checkExpectation'].includes(event)){
    const socket=args[1];if(socket?.end)socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return true;
   }
   const result=Reflect.apply(original,this,[event,...args]);
   if(event==='listening'&&servers.has(this)){
    // Node creates this housekeeping timer in its listening event listener.
    // The exact property/callback pair is verified against Node22.13.1.
    const key=Object.getOwnPropertySymbols(this).find(s=>s.description==='http.server.connectionsCheckingInterval');
    const timer=key&&this[key];
    if(timer&&timer._onTimeout?.name==='bound checkConnections'){
     const timerId=ids.get(timer);if(timerId!==undefined)remove(timerId);
    }
   }
   return result;
  };
  emitters.push({proto,own,original});
 }
 const originalAddRequest=http.Agent.prototype.addRequest;
 http.Agent.prototype.addRequest=function(...args){agents.add(this);return Reflect.apply(originalAddRequest,this,args);};
 function settleIdle(){return als.run(BUSINESS,()=>{
  for(const res of responses){
   // writeHead(headers) can send headers without populating getHeader().
   const contentType=res.getHeader('content-type')||String(res._header||'').match(/(?:^|\r\n)content-type:\s*([^\r\n]+)/i)?.[1]||'';
   if(!res.writableEnded&&String(contentType).toLowerCase().startsWith('text/event-stream'))res.end();
  }
  for(const server of servers)server.closeIdleConnections?.();
  for(const agent of agents)for(const list of Object.values(agent.freeSockets||{}))for(const socket of list)socket.end();
 });}
 function command(args,presented){return inControl(()=>{
  if(!equal(presented,token))throw Error('AUTH_REQUIRED');
  if(args.expectedPid!==identity.pid||args.expectedStartTicks!==identity.startTicks)throw Error('PROCESS_IDENTITY_CHANGED');
  if(args.action==='status'){if(mode==='draining')settleIdle();return state();}
  if(!enabled)throw Error('CONTROLLER_INACTIVE');
  if(args.confirm!==true)throw Error('CONFIRM_REQUIRED');
  if(args.action==='deactivate'){
   if(stopPending)throw Error('STOP_ALREADY_COMMITTING');
   if(mode!=='running')resume('rollback');
   record('maintenance.deactivate',{pid:identity.pid});dispose();onDeactivate();return {...state(),ready:false};
  }
  if(args.action==='resume')return resume('operator');
  if(args.action==='drain'){
   if(mode==='draining'){if(args.owner!==owner)throw Error('FREEZE_OWNER_CHANGED');return state();}
   if(mode!=='running'||typeof args.owner!=='string'||!/^[-A-Za-z0-9_:]{1,80}$/.test(args.owner))throw Error('DRAIN_STATE_INVALID');
   owner=args.owner;if(!sameFreeze()){owner=null;throw Error('ACTIVE_OWNED_FREEZE_REQUIRED');}
   record('maintenance.drain',{pid:identity.pid,owner});mode='draining';changed();settleIdle();
   deadline=native.setTimeout(()=>{try{resume('drain-deadline');}catch{mode='blocked';}},deadlineMs);deadline.unref();return state();
  }
  if(args.action==='stop'){
   if(stopPending)throw Error('STOP_ALREADY_COMMITTING');
   if(!sameFreeze()||!state().ready)throw Error('DRAIN_NOT_VERIFIED');
   const generation=sequence;stopPending=true;
   native.setImmediate(()=>native.setImmediate(()=>{
    if(sequence!==generation||!sameFreeze()||!state().ready){stopPending=false;return;}
    try{
     record('maintenance.stopped-after-drain',{pid:identity.pid,owner,pendingResources:0,signalsSent:0});
     // Listeners are idle and ingress is fenced. Do not invoke new application
     // close callbacks after the final proof. The process closes its handles.
     mode='stopping';
     if(deadline)timers.clearTimeout(deadline);
     exit(0);
    }catch{stopPending=false;mode='blocked';}
   }));
   return {...state(),stopAccepted:true,exitConfirmed:false};
  }
  throw Error('ACTION_NOT_ALLOWED');
 });}
 // Only hook resources created after startup installation; this is why live loading
 // is explicitly forbidden by the production bootstrap below.
 timers.setInterval=fenceInterval;global.setInterval=fenceInterval;hook.enable();
 function dispose(){enabled=false;mode='running';hook.disable();active.clear();controlIds.clear();managed.clear();intervals.clear();responses.clear();servers.clear();agents.clear();timers.setInterval=native.setInterval;global.setInterval=native.setInterval;http.Agent.prototype.addRequest=originalAddRequest;for(const e of emitters)if(e.own)e.proto.emit=e.original;else delete e.proto.emit;if(deadline)timers.clearTimeout(deadline);}
 return {command,inControl,state,dispose};
}
function bootstrap(){
 const root='/workspace/v6-fayo',gw=path.join(root,'deploy-gateway');
 if(process.version!=='v22.13.1'||process.cwd()!==root||process.argv[1]!==path.join(root,'server.js')&&process.argv[1]!=='server.js'||require.main)throw Error('STARTUP_PRELOAD_ONLY');
 const guardian=fs.readFileSync(path.join(gw,'guardian.js'),'utf8'),match=guardian.match(/const A = '([^'\n]+)';/);
 if(!match||!path.isAbsolute(match[1]))throw Error('ORIGINAL_PRIVATE_LOCATION_REQUIRED');
 const priv=path.join(match[1],'deploy-gateway-poc','private');
 let token;try{token=fs.readFileSync(path.join(priv,'guardian_token.txt'),'utf8').trim();}
 catch{const base=fs.readFileSync(path.join(priv,'prod_token.txt'),'utf8').trim();if(!base)throw Error('ORIGINAL_AUTH_REQUIRED');token=hash('guardian|'+base).slice(0,32);}
 const {createAudit}=require(path.join(gw,'audit'));
 const audit=createAudit({logFile:path.join(gw,'logs','audit.jsonl'),keyHex:fs.readFileSync(path.join(priv,'prod_audit.key'),'utf8').trim()});
 const tx=require(path.join(gw,'release-tx')).create(root,path.dirname(root),{audit});
 const out='/workspace/fayo-maintenance-control';fs.mkdirSync(out,{recursive:true,mode:0o700});
 const dir=fs.lstatSync(out);if(!dir.isDirectory()||dir.isSymbolicLink()||(dir.mode&0o077)!==0||dir.uid!==process.getuid())throw Error('PRIVATE_CONTROL_DIRECTORY_REQUIRED');
 let controlServer;
 const ctl=install({audit,freezeStatus:()=>tx.freezeStatus(),token,root,onDeactivate:()=>controlServer?.close()});
 const socketPath=path.join(out,process.pid+'-'+ticks()+'.sock');
 ctl.inControl(()=>{
  const server=controlServer=net.createServer(socket=>{
   let data='',done=false;socket.setTimeout(5000,()=>socket.end());socket.on('error',()=>{});
   socket.on('data',chunk=>{
    if(done)return;data+=chunk.toString('utf8');if(Buffer.byteLength(data)>4096){done=true;socket.end('{"ok":false,"code":"MESSAGE_LIMIT"}\n');return;}
    if(!data.endsWith('\n'))return;
    done=true;
    try{const x=JSON.parse(data);socket.end(JSON.stringify(ctl.command(x.args,x.token))+'\n');}
    catch(e){socket.end(JSON.stringify({ok:false,code:/^[A-Z_]+$/.test(e.message)?e.message:'MAINTENANCE_FAILED'})+'\n');}
   });
  });
  server.listen(socketPath,()=>fs.chmodSync(socketPath,0o600));
  server.on('error',()=>{ctl.dispose();});
 });
}
function callControl(identity,args,token){
 const dir='/workspace/fayo-maintenance-control',st=fs.lstatSync(dir);
 if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077)!==0||st.uid!==process.getuid())throw Error('PRIVATE_CONTROL_DIRECTORY_REQUIRED');
 if(!Number.isSafeInteger(identity.pid)||identity.pid<=1||!/^\d+$/.test(identity.startTicks))throw Error('PROCESS_IDENTITY_REQUIRED');
 const socketPath=path.join(dir,identity.pid+'-'+identity.startTicks+'.sock'),sock=fs.lstatSync(socketPath);
 if(!sock.isSocket()||sock.isSymbolicLink()||(sock.mode&0o077)!==0||sock.uid!==process.getuid())throw Error('PRIVATE_CONTROL_SOCKET_REQUIRED');
 return new Promise((resolve,reject)=>{
  const socket=net.connect(socketPath);let data='',complete=false;
  const fail=()=>{if(!complete){complete=true;socket.destroy();reject(Error('CONTROL_UNAVAILABLE'));}};
  socket.setTimeout(5000,fail);socket.on('error',fail);
  socket.on('connect',()=>socket.write(JSON.stringify({args:{...args,expectedPid:identity.pid,expectedStartTicks:identity.startTicks},token})+'\n'));
  socket.on('data',chunk=>{data+=chunk;if(Buffer.byteLength(data)>32768)fail();});
  socket.on('end',()=>{if(complete)return;complete=true;try{resolve(JSON.parse(data));}catch{reject(Error('CONTROL_RESPONSE_INVALID'));}});
 });
}
module.exports={install,callControl};
if(path.basename(__filename)==='server-mount.js'&&process.argv.includes('--fayo-maintenance-test')===false&&process.argv[1]&&path.basename(process.argv[1])==='server.js'){
 try{bootstrap();}catch{console.error('[maintenance] startup control unavailable; no drain certified');}
}
