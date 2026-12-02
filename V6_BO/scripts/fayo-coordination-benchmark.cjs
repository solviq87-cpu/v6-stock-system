'use strict';
// Reproducible synthetic workload, NOT real provider, deployed latency or RSS.
// Read only the committed client module. The direct control is deliberately
// uncoalesced, not a claim that a historical deployed version behaved so.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks'),{execFileSync}=require('node:child_process'),{createHash}=require('node:crypto');
const ROOT=path.resolve(__dirname,'../..'),CLIENT='V6_BO/public/nova/client.js';
const git=args=>execFileSync('git',['-C',ROOT,...args],{maxBuffer:8*1024*1024,timeout:15000});
const sha=b=>createHash('sha256').update(b).digest('hex');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const fixture=Object.freeze({waves:12,callers:20,delayMs:8,payloadRows:256,events:20});
const percentile=(values,p)=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
async function loadExactClient(){
 const sourceSha=git(['rev-parse','--verify','HEAD']).toString().trim();
 if(!/^[a-f0-9]{40}$/.test(sourceSha))throw Error('source-sha-unavailable');
 const bytes=git(['show',sourceSha+':'+CLIENT]);
 if(!bytes.equals(fs.readFileSync(path.join(ROOT,CLIENT))))throw Error('client-source-mismatch');
 const client=await import('data:text/javascript;base64,'+bytes.toString('base64'));
 return{client,sourceSha,clientSha256:sha(bytes)};
}
async function configCase(client,mode){
 const payload=JSON.stringify({ok:true,revision:7,items:Array.from({length:fixture.payloadRows},(_,i)=>({id:i,enabled:false}))});
 let requests=0,parses=0,active=0,peak=0;
 const read=async signal=>{
  requests++;peak=Math.max(peak,++active);
  try{await wait(fixture.delayMs);if(signal?.aborted)throw new DOMException('aborted','AbortError');parses++;return JSON.parse(payload);}
  finally{active--;}
 };
 const session=new AbortController();
 const joined=client.createSessionRead({read,signal:session.signal});
 const run=mode==='joined'?()=>joined.request():()=>read();
 try{
  // Same input and overlap in both cases; exclude warmup.
  await Promise.all(Array.from({length:fixture.callers},run));requests=parses=peak=0;
  const cpu=process.cpuUsage(),start=performance.now(),latencies=[];
  for(let i=0;i<fixture.waves;i++){
   const at=performance.now(),all=await Promise.all(Array.from({length:fixture.callers},run));
   latencies.push(performance.now()-at);
   assert.equal(all.length,fixture.callers);
   assert.ok(all.every(value=>JSON.stringify(value)===payload),'results must remain identical');
  }
  const used=process.cpuUsage(cpu),elapsedMs=performance.now()-start;
  assert.equal(active,0);assert.equal(requests,mode==='joined'?fixture.waves:fixture.waves*fixture.callers);
  assert.equal(parses,requests);
  return {mode,requests,parses,peakConcurrentReads:peak,syntheticPayloadBytesPerRead:Buffer.byteLength(payload),
   syntheticPayloadBytesRead:requests*Buffer.byteLength(payload),inputSha256:sha(payload),elapsedMs,
   p50WaveMs:percentile(latencies,.5),p95WaveMs:percentile(latencies,.95),cpuUserMs:used.user/1000,cpuSystemMs:used.system/1000,
   resultsIdentical:true,realNetworkRequests:0};
 }finally{session.abort();}
}
async function refreshBurst(client){
 const session=new AbortController(),first=deferred(),second=deferred();
 let clock=0,revision=1,reads=0,active=0,peak=0,last=null,scheduled=null;
 const q=client.createStateRefreshQueue({signal:session.signal,now:()=>clock,interval:1000,
  schedule:fn=>{scheduled=fn;return 1;},cancel:()=>{scheduled=null;},read:async()=>{
   const n=++reads,observed=revision;peak=Math.max(peak,++active);
   try{await(n===1?first.promise:second.promise);last=observed;return true;}finally{active--;}
  }});
 try{
  const initial=q.request();assert.equal(reads,1);
  for(let i=0;i<fixture.events;i++){revision++;void q.request({invalidate:true});}
  assert.equal(q.pending,true);first.resolve();await initial;
  assert.equal(last,1);assert.equal(reads,1);assert.equal(typeof scheduled,'function');
  const resume=scheduled;scheduled=null;clock=1000;resume();
  assert.equal(reads,2);second.resolve();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(last,revision);assert.equal(peak,1);assert.equal(q.pending,false);assert.equal(active,0);
  return {initialRead:1,invalidations:fixture.events,followupReads:reads-1,peakConcurrentReads:peak,
   firstRevision:1,latestRevision:revision,finalObservedRevision:last,latestRevisionPreserved:true,
   syntheticThrottleMs:1000,realNetworkRequests:0};
 }finally{session.abort();}
}
async function run(){
 const {client,sourceSha,clientSha256}=await loadExactClient();
 const direct=await configCase(client,'direct-control'),joined=await configCase(client,'joined');
 const refresh=await refreshBurst(client);
 return {schemaVersion:1,scope:'offline-client-coordination-synthetic',sourceSha,clientSha256,
  environment:{node:process.version,platform:process.platform,arch:process.arch},fixture,
  cases:[direct,joined],refresh,
  requestReduction:{before:direct.requests,after:joined.requests,saved:direct.requests-joined.requests,
   fraction:(direct.requests-joined.requests)/direct.requests},
  historicalBaselineCertified:false,productionPerformanceCertified:false,deliveryCertified:false,
  limitations:['control is explicitly uncoalesced, not a historical version','JSON and timer transport are synthetic','timings and CPU describe this run only','no market, account, provider, device or production requests']};
}
if(require.main===module)run().then(r=>console.log(JSON.stringify(r,null,2))).catch(()=>{console.error('coordination benchmark failed');process.exitCode=1;});
module.exports={run,configCase,refreshBurst};
