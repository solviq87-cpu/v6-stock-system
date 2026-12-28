'use strict';
// Actual Node TLS and curl subprocess transfers, routed exclusively to one
// temporary loopback HTTPS server. Provider URLs retain their original governor
// identity; the test routing adapter cannot connect to any external host.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const https=require('node:https'),http=require('node:http'),child=require('node:child_process'),{createRequire}=require('node:module');
const {performance}=require('node:perf_hooks');
const {createMarketRequestGovernor,isMarketRestrictionError}=require('../src/core/market-request-governor');
const source=fs.readFileSync(require.resolve('../em'),'utf8'),originalRequire=createRequire(require.resolve('../em'));
let certificates;
test.before(()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'b34-tls-')),key=path.join(dir,'key.pem'),cert=path.join(dir,'cert.pem');
 const r=child.spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1'],{encoding:'utf8',timeout:15000});
 assert.equal(r.status,0,'existing openssl must create the private loopback certificate');
 certificates={dir,key:fs.readFileSync(key),cert:fs.readFileSync(cert),certFile:cert};
});
test.after(()=>{if(certificates)fs.rmSync(certificates.dir,{recursive:true,force:true});});
async function fixture(t,{clock=Date,proxy=false,respond,minIntervalMs=30,persistent=false,failedConnect=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'b34-state-'));fs.chmodSync(dir,0o700);
 const stateFile=persistent?path.join(dir,'cooldown.json'):null,wire=[],processes=[],native=[],g=createMarketRequestGovernor({minIntervalMs,stateFile});
 const server=https.createServer({key:certificates.key,cert:certificates.cert},(req,res)=>{
  wire.push({url:req.url,at:performance.now()});
  if(respond)respond(req,res,wire.length,{stateFile});else{res.setHeader('Content-Type','application/json');res.end('{"data":"loopback-only"}');}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const route=target=>{const u=new URL(target);assert.equal(u.protocol,'https:');assert.ok(['push2.eastmoney.com','push2his.eastmoney.com','push2.eastmoney.com.','qt.gtimg.cn'].includes(u.hostname),'no external URL may leave this fixture');return 'https://localhost:'+server.address().port+u.pathname+u.search;};
 const realAgent=new https.Agent({keepAlive:false,maxSockets:1,family:4,ca:certificates.cert});
 t.after(async()=>{realAgent.destroy();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true});});
 const env={...process.env};for(const k of ['http_proxy','HTTP_PROXY','https_proxy','HTTPS_PROXY','all_proxy','ALL_PROXY'])delete env[k];
 env.NO_PROXY='*';env.no_proxy='*';env.CURL_CA_BUNDLE=certificates.certFile;
 const connects=[];
 if(failedConnect){
  const sockets=new Set(),forward=http.createServer();forward.on('connect',(req,socket)=>{
   connects.push(req.url);sockets.add(socket);socket.on('error',()=>{});socket.once('close',()=>sockets.delete(socket));
   socket.end('HTTP/1.1 200 Connection established\r\n\r\n',()=>socket.destroy());
  });
  await new Promise(resolve=>forward.listen(0,'127.0.0.1',resolve));
  env.HTTPS_PROXY='http://127.0.0.1:'+forward.address().port;env.NO_PROXY='';env.no_proxy='';
  t.after(()=>new Promise(resolve=>{for(const socket of sockets)socket.destroy();forward.close(resolve);}));
 }
 const context=vm.createContext({module:{exports:{}},Buffer,TextDecoder,URL,Date:clock,Math,console,setTimeout,clearTimeout,__dirname:path.resolve(__dirname,'..'),
  process:{env:proxy?{HTTPS_PROXY:'http://loopback-routing.invalid',NO_PROXY:'*'}:{}},
  require(name){
   if(name==='https')return {Agent:function(){return realAgent;},get(url,options,callback){native.push(performance.now());return https.get(route(url),{...options,agent:realAgent},callback);}};
   if(name==='child_process')return {execFile(program,args,options,callback){assert.equal(program,'curl');assert.ok(!args.includes('--location')&&!args.includes('--insecure'));
    const routed=[...args];routed[routed.length-1]=route(args.at(-1));processes.push(performance.now());return child.execFile(program,routed,{...options,env},callback);}};
   if(name==='./src/core/market-request-governor')return {marketRequests:g,isMarketRestrictionError};
   return originalRequire(name);
  }});
 vm.runInContext(source+'\nmodule.exports.transportFixture={curlGet,nodeGetBytes};',context);
 return {api:context.module.exports,g,wire,processes,native,stateFile,connects};
}
const em='https://push2.eastmoney.com/test',tx='https://qt.gtimg.cn/q=sh600000,sz000001,bj430047';
function receipt(t,f,target,extra={}){t.diagnostic(JSON.stringify({task:'B34',scope:'actual-loopback-transports-only',httpRequestsReceived:f.wire.length,
 nodeInvocations:f.native.length,curlInvocations:f.processes.length,proxyConnects:f.connects.length,
 nodeStartGapsMs:f.native.slice(1).map((at,i)=>+(at-f.native[i]).toFixed(3)),measurement:f.g.measure(target),...extra}));}
test('B34 actual batched quote consumer merges twelve callers into one TLS request while keeping logical reuse separate',async t=>{
 const f=await fixture(t);const packets=await Promise.all(Array.from({length:12},()=>f.api.requestQuoteBytes(tx,{withReceipt:true})));
 assert.equal(f.wire.length,1);assert.equal(f.native.length,1);assert.equal(f.processes.length,0);
 assert.equal(f.wire[0].url,'/q=sh600000,sz000001,bj430047');
 const state=f.g.measure(tx);assert.deepEqual(state.transports['node-https'],{attempts:1,responses:1,completedTasks:1,rejectedTasks:0});
 const logical=f.api.backoffStats().logicalInflight;assert.equal(logical.calls,12);assert.equal(logical.reused,11);assert.equal(logical.producers,1);assert.equal(logical.physicalRequestCount,false);
 packets[0].bytes.fill(0);assert.notDeepEqual(packets[0].bytes,packets[1].bytes);assert.equal(f.g.measure(tx).crossProcessStartBudget,false);
 receipt(t,f,tx,{logicalInflight:logical});
});
test('B09 equivalent Tencent member sets reuse one physical request while full and summary contracts stay separate',async t=>{
 const f=await fixture(t);
 const inputs=[tx,'https://qt.gtimg.cn/q=bj430047,sz000001,sh600000','https://qt.gtimg.cn/q=sz000001,sh600000,bj430047,sz000001'];
 const packets=await Promise.all(inputs.map(url=>f.api.requestQuoteBytes(url,{withReceipt:true})));
 assert.equal(f.wire.length,1,'member order and repetitions do not change the quote contract');
 assert.equal(new Set(packets.map(p=>p.receivedAt)).size,1);
 packets[0].bytes.fill(0);assert.notDeepEqual(packets[0].bytes,packets[1].bytes);
 await f.api.requestQuoteBytes('https://qt.gtimg.cn/q=s_sh600000,s_sz000001,s_bj430047');
 assert.equal(f.wire.length,2,'summary and full quote records are distinct contracts');
 assert.equal(f.g.measure(tx).transports['node-https'].attempts,2);
 t.diagnostic(JSON.stringify({task:'B09',scope:'original-process-loopback-only',logicalCalls:4,physicalRequests:2,crossProcessReuse:false}));
});
test('B09 original price and funds consumers share equivalent member sets with actual TLS counts and detached rows',async t=>{
 const f=await fixture(t,{respond(req,res){
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({data:{diff:['000001','600000'].map((code,i)=>({f12:code,f2:10+i,f124:Math.floor(Date.now()/1000),f62:i}))}}));
 }});
 const inputs=[['000001','600000'],['600000','000001'],['600000','000001','600000']];
 const quotes=await Promise.all(inputs.map(codes=>f.api.fetchBatchSnapshot(codes)));
 assert.equal(f.wire.length,1);
 for(let i=0;i<quotes.length;i++)assert.deepEqual(Array.from(quotes[i],r=>r.code),[...new Set(inputs[i])]);
 assert.equal(quotes[0][0].receivedAt,quotes[1][1].receivedAt);
 quotes[0][0].price=900;assert.equal(quotes[1][1].price,10);
 const funds=await Promise.all(inputs.map(codes=>f.api.fetchBatchFlowEM(codes)));
 assert.equal(f.wire.length,2,'price and funds field sets remain separate requests');
 for(let i=0;i<funds.length;i++)assert.deepEqual(Array.from(funds[i],r=>r.code),[...new Set(inputs[i])]);
 assert.equal(funds[0][0].today,0);funds[0][0].today=999;assert.equal(funds[1][1].today,0);
 assert.equal(f.g.measure(em).transports['node-https'].attempts,2);
 t.diagnostic(JSON.stringify({task:'B09',scope:'original-process-loopback-only',logicalCalls:6,physicalRequests:2,crossProcessReuse:false}));
});
test('B09 equivalent funds scopes keep canonical chunk boundaries and each caller original order',async t=>{
 const f=await fixture(t,{respond(req,res){
  const codes=new URL(req.url,'https://localhost').searchParams.get('secids').split(',').map(v=>v.slice(2));
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:{diff:codes.map(code=>({f12:code,f62:0}))}}));
 }});
 const codes=Array.from({length:105},(_,i)=>String(600000+i));
 const [a,b]=await Promise.all([f.api.fetchBatchFlowEM(codes),f.api.fetchBatchFlowEM([...codes].reverse())]);
 assert.equal(f.wire.length,2,'two original 100-member chunks, independent of consumer ordering');
 assert.deepEqual(Array.from(a,r=>r.code),codes);assert.deepEqual(Array.from(b,r=>r.code),[...codes].reverse());
 assert.ok([...a,...b].every(r=>r.today===0));assert.equal(f.g.measure(em).transports['node-https'].attempts,2);
});
test('B34 real native requests obey the original 1000ms supplier start interval across concurrent aliases',async t=>{
 const f=await fixture(t,{minIntervalMs:1000});
 await Promise.all([f.api.get(em+'/1'),f.api.get('https://push2his.eastmoney.com/test/2'),f.api.get(em+'/3')]);
 assert.equal(f.wire.length,3);assert.equal(f.native.length,3);for(let i=1;i<f.native.length;i++)assert.ok(f.native[i]-f.native[i-1]>=990);
 const m=f.g.measure(em);assert.equal(m.submitted,3);assert.equal(m.dispatched,3);assert.equal(m.queued,2);
 assert.deepEqual(m.transports['node-https'],{attempts:3,responses:3,completedTasks:3,rejectedTasks:0});assert.equal(m.transports.curl.attempts,0);
 receipt(t,f,em);
});
test('B34 retry wire counts include two real disconnected requests and distinguish the single observed HTTP response',async t=>{
 const f=await fixture(t,{respond(req,res,n){if(n<3)req.socket.destroy();else res.end('{"ok":true}');}});
 assert.equal((await f.api.get(em)).ok,true);assert.equal(f.wire.length,3);assert.equal(f.native.length,3);
 assert.deepEqual(f.g.measure(em).transports['node-https'],{attempts:3,responses:1,completedTasks:1,rejectedTasks:2});
 receipt(t,f,em);
});
test('B34 actual curl 429 Retry-After persists and blocks native curl and absolute-name aliases without another wire request',async t=>{
 const f=await fixture(t,{proxy:true,persistent:true,respond(req,res){res.writeHead(429,{'Retry-After':'120'});res.end('{"restricted":true}');}}),before=Date.now();
 await assert.rejects(f.api.get(em),e=>e.code==='MARKET_RESTRICTED'&&e.status===429&&e.resumeAt>=before+120000);
 const bytes=fs.readFileSync(f.stateFile),old={...f.g.state(em),measurement:f.g.measure(em)};assert.equal(f.wire.length,1);assert.equal(f.processes.length,1);assert.equal(f.native.length,0);
 assert.deepEqual(old.measurement.transports.curl,{attempts:1,responses:1,completedTasks:0,rejectedTasks:1});
 await assert.rejects(f.api.transportFixture.curlGet('https://push2.eastmoney.com./test'),e=>e.code==='MARKET_RESTRICTED');
 const restarted=createMarketRequestGovernor({stateFile:f.stateFile,minIntervalMs:0});
 await assert.rejects(restarted.run(em,()=>assert.fail('restart may not send')),e=>e.code==='MARKET_RESTRICTED'&&e.resumeAt===old.cooldownUntil);
 const fresh={...restarted.state(em),measurement:restarted.measure(em)};assert.equal(fresh.responses429,0);assert.equal(fresh.measurement.transports.curl.attempts,0);
 assert.notEqual(fresh.measurement.observationId,old.measurement.observationId);assert.equal(f.wire.length,1);assert.deepEqual(fs.readFileSync(f.stateFile),bytes);
 receipt(t,f,em,{restrictionStatus:old.restrictionStatus,retryAfterMsAtLeast:120000,restartedAttempts:0});
});
test('B34 real native 403 cannot activate the curl fallback and rejected logical work never increments physical attempts',async t=>{
 const f=await fixture(t,{respond(req,res){res.writeHead(403);res.end('{}');}});
 await assert.rejects(f.api.get(em),e=>e.code==='MARKET_RESTRICTED'&&e.status===403);
 await assert.rejects(f.api.transportFixture.curlGet(em),e=>e.code==='MARKET_RESTRICTED');
 assert.equal(f.wire.length,1);assert.equal(f.processes.length,0);const m=f.g.measure(em);
 assert.equal(m.submitted,2);assert.equal(m.rejectedBeforeStart,1);assert.equal(m.transports['node-https'].attempts,1);assert.equal(m.transports.curl.attempts,0);
 receipt(t,f,em);
});
test('B34 a real 200 response followed by corrupt persisted state is observed but never reported as publishable success',async t=>{
 const f=await fixture(t,{persistent:true,respond(req,res,n,{stateFile}){fs.writeFileSync(stateFile,'original-corrupt-state',{mode:0o600});res.end('{"ok":true}');}});
 await assert.rejects(f.api.get(em),e=>e.code==='MARKET_RESTRICTED'&&e.stateUnavailable===true);
 assert.equal(f.wire.length,1);const state={...f.g.state(em),measurement:f.g.measure(em)};assert.equal(state.stateUnavailable,true);
 assert.deepEqual(state.measurement.transports['node-https'],{attempts:1,responses:1,completedTasks:0,rejectedTasks:1});assert.equal(state.measurement.stateRejected,1);
 assert.equal(fs.readFileSync(f.stateFile,'utf8'),'original-corrupt-state');
 receipt(t,f,em,{stateUnavailable:state.stateUnavailable});
});
test('B34 a real curl proxy CONNECT without an origin HTTP response never inflates the provider response count',{timeout:15000},async t=>{
 const f=await fixture(t,{proxy:true,failedConnect:true});await assert.rejects(f.api.get(em),/market curl transport failed/);
 assert.equal(f.connects.length,1);assert.equal(f.wire.length,0);assert.equal(f.processes.length,1);
 assert.deepEqual(f.g.measure(em).transports.curl,{attempts:1,responses:0,completedTasks:0,rejectedTasks:1});
 receipt(t,f,em);
});

test('opening field keeps original EM and Tencent bytes without a second request or publication of raw records',async t=>{
 const {route,receipt}=require('../scripts/capture-opening-1228.cjs');
 const received=Date.parse('2026-12-28T09:25:03+08:00');
 const tx=Array(50).fill('0');
 Object.assign(tx,{1:'Example',2:'000001',3:'10',4:'9.9',5:'10',6:'100',30:'20261228092501',32:'1.01',37:'10'});
 const bytes={eastmoney:Buffer.from(JSON.stringify({rc:0,data:{diff:[
  {f12:'600000',f13:1,f14:'Example',f2:10,f3:1.01,f17:10,f18:9.9,f5:100,f6:100000,f124:received/1000-1}
 ]}})),tencent:Buffer.from('v_sz000001="'+tx.join('~')+'";\n')};
 for (const proxy of [false,true]){
  const f=await fixture(t,{proxy,clock:class extends Date{static now(){return received;}},respond(req,res){
    res.end(bytes[req.url.startsWith('/q=')?'tencent':'eastmoney']);
  }});
  for (const allowed of [['eastmoney','tencent'],['tencent']]){
   const event={stage:'opening-field',raw:[]},before=f.wire.length;
   const result=await route(event,(...args)=>event.raw.push(receipt(...args)),allowed,{adapter:f.api,clock:()=>received});
   assert.equal(f.wire.length-before,allowed.length);
   assert.equal(f.wire.at(-1).url,allowed.length===2?'/q=sz000001':'/q=sz000001,sh600000');
   assert.equal(result.length,allowed.length);
   assert.deepEqual(event.raw,allowed.map(id=>receipt(id,bytes[id],received)));
   assert.ok(!JSON.stringify(result).includes('body'));
   assert.ok(result.every(row=>!row.canTrade&&!row.canNotify));
  }
 }
});

test('conflicting EM envelope falls back for the batch, row conflict only for the affected stock',async t=>{
 const {route,receipt}=require('../scripts/capture-opening-1228.cjs');
 const at=Date.parse('2026-12-28T09:25:03+08:00');
 const tx=stock=>{
  const row=Array(50).fill('0');
  Object.assign(row,{1:'Example',2:stock.slice(2),3:'10.1',4:'9.9',5:'10.1',6:'100',30:'20261228092501',32:'2.02',37:'10.1'});
  return 'v_'+stock+'="'+row.join('~')+'";';
 };
 let body;
 const f=await fixture(t,{clock:class extends Date{static now(){return at;}},respond(req,res){
   res.end(req.url.startsWith('/q=')?req.url.slice(3).split(',').map(tx).join('\n'):body);
 }});
 const observed=[];
 for(const target of ['packet','data','item','native']){
  const item={f12:'600000',f13:1,f14:'Example',f2:10,f3:1.01,f17:10,f18:9.9,f5:100,f6:100000,f124:at/1000-1};
  const data={diff:[item,{...item,f12:'000001',f13:0}]},packet={rc:0,data};
  if(target!=='native')({packet,data,item})[target].quoteSource='tencent';
  body=Buffer.from(JSON.stringify(packet));
  const before=f.wire.length,records=[];
  const result=await route({stage:'opening-field'},(...a)=>records.push(receipt(...a)),['eastmoney','tencent'],
    {adapter:f.api,clock:()=>at});
  assert.deepEqual(records[0],receipt('eastmoney',body,at));
  observed.push([target,f.wire.slice(before+1).map(r=>r.url),result.map(r=>[r.code,r.quoteSource,r.price])]);
 }
 const txBoth=[['600000','tencent',10.1],['000001','tencent',10.1]],emSecond=['000001','eastmoney',10];
 assert.deepEqual(observed,[
  ['packet',['/q=sz000001,sh600000'],txBoth],
  ['data',['/q=sz000001,sh600000'],txBoth],
  ['item',['/q=sh600000'],[txBoth[0],emSecond]],
  ['native',[],[['600000','eastmoney',10],emSecond]]
 ]);
});
