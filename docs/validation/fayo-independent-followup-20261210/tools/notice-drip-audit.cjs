'use strict';
// A module inventory must never run an offline experiment.
if(require.main===module){
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{createRequire}=require('node:module'),{EventEmitter}=require('node:events');
const repo=path.resolve(process.argv[2]||path.join(__dirname,'../../../..'));
const root=path.join(repo,'V6_BO'),file=path.join(root,'tests/feishu-server-transport.test.js');
const source=fs.readFileSync(file,'utf8');const box={require:createRequire(file),module:{exports:{}},__dirname:path.dirname(file),Buffer,setImmediate,setTimeout,clearTimeout};
const boundary=source.indexOf('\nasync function persistedFixture');
if(boundary<0)throw Error('Original fixture boundary unavailable; no test module executed');
vm.runInNewContext(source.slice(0,boundary)+'\nmodule.exports=fixture;',box,{filename:file});
async function check(kind){
 const f=box.module.exports(),calls=[];let receipts=0;
 f.https.request=(options,respond)=>{
  const req=new EventEmitter(),res=new EventEmitter();res.statusCode=200;
  const call={bytes:0,destroyed:0,timeout:options.timeout||0,timer:null};calls.push(call);
  const arm=()=>{if(call.timer!==null)f.timers.delete(call.timer);if(call.timeout)call.timer=f.later(()=>req.emit('timeout'),call.timeout);};
  req.setTimeout=(ms,handler)=>{call.timeout=ms;if(handler)req.on('timeout',handler);arm();return req;};
  req.destroy=()=>{call.destroyed++;if(call.timer!==null)f.timers.delete(call.timer);return req;};
  req.end=()=>{respond(res);arm();};
  call.feed=()=>{if(call.destroyed)return;arm();const bytes=Buffer.alloc(65536,120);call.bytes+=bytes.length;res.emit('data',bytes);};
  return req;
 };
 const send=()=>kind==='public'?f.c.feishuSend('synthetic audit payload',()=>receipts++):f.private('synthetic audit payload').then(()=>receipts++);
 send();send();await f.advance(0);
 for(let at=1000;at<=30000;at+=1000){for(const c of calls)c.feed();await f.advance(at);}
 return {kind,simulatedElapsedMs:30000,requests:calls.length,receipts,oldRequestBytes:calls[0].bytes,oldRequestDestroyed:calls[0].destroyed,liveRequests:calls.filter(c=>!c.destroyed).length,realNetworkCalls:0};
}
(async()=>{const results=[];for(const kind of ['public','private'])results.push(await check(kind));console.log(JSON.stringify({sourceHead:require('node:child_process').execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),results},null,2));})();
}
