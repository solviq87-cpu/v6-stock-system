'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const cp=require('node:child_process'),crypto=require('node:crypto'),wait=ms=>new Promise(r=>setTimeout(r,ms));
const port=18786,host='http://127.0.0.1:'+port,root=path.resolve('runtime');
assert.deepEqual(Object.keys(os.networkInterfaces()),['lo']);assert.equal(process.env.HOME,process.cwd());
process.umask(0o077);
const {childEnvironment}=require(process.argv[2]+'/deploy/windows-host/host-runtime');
const bytes=()=>crypto.randomBytes(32).toString('hex'),setupToken=bytes(),password=bytes(),edit=bytes(),view=bytes(),fp='qa-desktop-owner';
const to=(f,data)=>fs.writeFileSync(path.join(root,f),JSON.stringify(data),{mode:0o600,flag:'wx'});
to('config.json',{pushRole:'replica',qqMail:{user:'',authCode:'',to:''},syncUpstream:{enabled:false}});
const baseline=fs.readdirSync(root,{recursive:true});
const out={normalLocalHost:true,origin:host,network:'loopback only',live:false,receipts:[]};
const guard=path.resolve('guard.cjs');
fs.writeFileSync(guard,`const fs=require('fs'),net=require('net'),http=require('http'),tls=require('tls');const t0=Date.now();
const record=s=>fs.appendFileSync(process.env.HOME+'/runtime-events.log',s+'\\n');
for(const [obj,k] of [[net.Socket.prototype,'connect'],[tls,'connect'],[http,'get'],[http,'request'],[global,'fetch']]){
 obj[k]=function(){record('OUTBOUND attempt '+k);throw Error('no outbound')};
}
const old=global.setInterval;
global.setInterval=function(f,ms,...args){record('interval '+ms+' '+new Error().stack.split('\\n')[2].trim());return old(f,ms,...args)};
process.on('uncaughtExceptionMonitor',e=>record(e.stack));`);
let child,ended;
async function launch(extra={}){
 child=cp.spawn(process.execPath,['--require',guard,'server.js'],{cwd:root,env:{...childEnvironment({PATH:process.env.PATH},port,false),QD_SETUP_TOKEN:setupToken,V6_LOCAL_READONLY_MARKET:'1',...extra},stdio:['ignore','pipe','pipe']});
 ended=new Promise(r=>child.once('exit',r));
 for(const pipe of [child.stdout,child.stderr])pipe.on('data',b=>fs.appendFileSync('server.log',b));
 let ready=false;
 const started=performance.now();
 for(let i=0;i<125;i++){try{const r=await fetch(host+'/api/lock/status');if(r.ok){ready=true;break}}catch{}if(child.exitCode!==null)break;await wait(50)}
 out.bootMs=+(performance.now()-started).toFixed(1);assert.ok(ready,'boot');
}
async function stop(){if(child.exitCode===null){child.kill('SIGTERM');await ended;}}
let token;
async function query(route,{data,headers={},key=token,http,method}={}){
 const start=performance.now(),res=await fetch(host+route,{method:method||(data?'POST':'GET'),headers:{origin:host,...(key?{authorization:'Bearer '+key}:{}),...(data?{'content-type':'application/json'}:{}),...headers},body:data&&JSON.stringify(data)});
 const j=await res.json();
 out.receipts.push({route,http:res.status,ok:j.ok,status:j.status,scope:j.scope,day:j.day,count:j.count,assessed:j.assessed,ms:+(performance.now()-start).toFixed(2)});
 if(http!=null&&http!==res.status)console.error({route,http:res.status,required:http,error:j.error});
 if(http!=null)assert.equal(res.status,http,route);
 return j;
}
const owner={password,fp,name:'日线验证'};
async function main(){
 await launch();
 const daily='/api/selection/daily',watch='/api/fast-stock-moves/watch';
 assert.equal((await query('/api/lock/setup',{data:owner,http:403})).ok,false);
 const chosen=await query('/api/lock/setup',{data:{...owner,setupToken},http:200});
 assert.equal(chosen.ok,true);let dt=chosen.deviceToken;
 const login=async()=>{const t=await query('/api/lock/unlock',{data:{...owner,role:'edit'},key:dt});assert.ok(t.ok&&t.token,t.error);token=t.token;dt=t.deviceToken;};
 await login();
 assert.equal((await query(daily,{key:null})).ok,false);
 assert.equal((await query(daily,{key:view,http:403})).ok,false);
 for(const p of ['state','mobile-digest']){const v=await query('/api/'+p);assert.ok(v.authenticated&&v.sessionRole==='edit'&&v.canImport&&v.canEditWatch);}
 for(const p of ['learn-status','nextplan','holdings?view=declared','push-log','stock-news-risk?code=600007']){const v=await query('/api/'+p);assert.equal(v.ok,true,p+' '+v.error)}
 const s=await query(daily+'?day=2026-12-24');assert.equal(s.assessed,24);assert.equal(s.count,8);
 const r=s.market.find(x=>x.code==='600007');assert.equal(r.price,21);assert.equal(r.signal.stage,'observe');assert.equal(r.signal.reasons[0].label,'缩量支撑企稳候选');
 const identity='kind=archive&day='+s.day+'&version='+s.version;
 const chart=await query('/api/kline?period=day&code=600007&scope=daily&'+identity);assert.equal(chart.rows.at(-1).close,r.price);
 const rev=await query(daily+'?view=review&'+identity);out.observation=rev.selected.comparisons.find(x=>x.code==='600007');assert.equal(out.observation.changePct,1.1429);
 const add={code:'600007',enabled:true};
 for(const headers of [{origin:'https://example.com'},{'x-forwarded-for':'127.0.0.1'},{'x-real-ip':'127.0.0.1'}]){const no=await query(watch,{data:add,headers,http:403});assert.equal(no.ok,false)}
 assert.ok((await query(watch,{data:add})).ok);
 assert.equal((await query(watch)).items[0].name,'中国国贸');
 const b=await query('/api/holdings?view=declared'),a=await query('/api/holdings',{data:{action:'add',item:{code:'600007',name:'中国国贸',cost:21,shares:100},expectedDeclaration:b.declarationRevision}});assert.ok(a.ok,a.error);
 for(const p of ['paper','release/requests','source','scan-now','research/workspace','admin/industry-file','fayo/phoenix-contract'])assert.equal((await query('/api/'+p,{http:404})).ok,false);
 const file={name:'archive.csv',data:Buffer.from('code,date,open,high,low,close,volumeShares\n'+chart.rows.map(b=>['600007',b.date,b.open,b.high,b.low,b.close,b.volume].join(',')).join('\n')).toString('base64')};
 const upload={confirmed:true,version:'empty',files:[file]};
 await query(daily,{data:upload,headers:{'x-forwarded-for':'127.0.0.1'},http:403});
 const imported=await query(daily,{data:upload,http:200});assert.equal(imported.added,237);
 const local=await query(daily);assert.equal(local.kind,'local');assert.equal(local.assessed,1);assert.ok(local.signalCodes.includes('600007'));
 await stop();await launch();await login();
 assert.equal((await query(watch)).items[0].code,'600007');assert.equal((await query('/api/holdings?view=declared')).items[0].code,'600007');
 assert.equal((await query(daily)).version,imported.version);assert.ok((await query(watch,{data:{code:'600007',enabled:false}})).ok);
}
(async()=>{try{await main();out.passed=true}finally{
 await stop();const old=new Set(baseline);
 out.added=fs.readdirSync(root,{recursive:true}).filter(f=>!old.has(f));
 out.runtimeEvents=fs.existsSync('runtime-events.log')?fs.readFileSync('runtime-events.log','utf8').replaceAll(root,'<APP>').trim().split('\n'):[];
 fs.writeFileSync('observed.json',JSON.stringify(out,null,2));console.log({passed:out.passed,receipts:out.receipts.length,added:out.added,runtimeEvents:out.runtimeEvents.slice(0,5)});
 assert.ok(!out.runtimeEvents.some(t=>/OUTBOUND/.test(t)));assert.ok(!out.added.some(t=>/order-account|paper|external_data|learn_history/.test(t)));
}})().catch(e=>{console.error(e);process.exitCode=1});
