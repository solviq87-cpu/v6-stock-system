'use strict';
// Exact-version client replay on a synthetic same-account config transport.
// It measures the existing application read paths, not provider or user latency.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {performance}=require('node:perf_hooks');
const {createHash}=require('node:crypto');
const root=path.resolve(process.argv[2]),mode=process.argv[3];
assert.ok(['original','shared'].includes(mode));
const hash=value=>createHash('sha256').update(value).digest('hex');
const percentile=(values,p)=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
async function run(){
 const file=path.join(root,'V6_BO/public/nova/client.js');
 const client=await import(pathToFileURL(file));
 const payload=JSON.stringify({ok:true,revision:7,items:Array.from({length:256},(_,id)=>({id,enabled:false}))});
 let requests=0,active=0,peak=0,bytes=0;
 globalThis.location={origin:'https://isolated-fixture.invalid'};
 globalThis.fetch=async()=>{
  requests++;peak=Math.max(peak,++active);
  try{await new Promise(resolve=>setTimeout(resolve,8));bytes+=Buffer.byteLength(payload);return new Response(payload,{headers:{'content-type':'application/json'}});}
  finally{active--;}
 };
 const session=new AbortController(),transport=client.createClient({getToken:()=>''});
 const reads=mode==='shared'?client.createSessionRead({signal:session.signal,read:signal=>transport.api('/api/config',{signal})}):null;
 const read=()=>reads?reads.request():transport.api('/api/config',{signal:session.signal});
 const times=[],outputs=[],cpu=process.cpuUsage(),start=performance.now();
 for(let wave=0;wave<12;wave++){
  const began=performance.now();
  const values=await Promise.all(Array.from({length:20},read));
  times.push(performance.now()-began);
  outputs.push(...values.map(value=>hash(JSON.stringify(value))));
 }
 assert.equal(new Set(outputs).size,1);
 const usage=process.cpuUsage(cpu),resource=process.resourceUsage();
 session.abort();transport.invalidate();
 return {scope:'same-machine-synthetic-configuration-overlap',mode,clientSha256:hash(fs.readFileSync(file)),
  inputSha256:hash(payload),outputSha256:outputs[0],calls:240,requests,responseBytes:bytes,peakConcurrentRequests:peak,
  wallMs:performance.now()-start,cpuMs:(usage.user+usage.system)/1000,
  latencyMs:{mean:times.reduce((a,b)=>a+b,0)/times.length,p50:percentile(times,.5),p95:percentile(times,.95),p99:percentile(times,.99)},
  peakRssKiB:resource.maxRSS,fileSystemReads:resource.fsRead,fileSystemWrites:resource.fsWrite,
  failures:0,timeouts:0,node:process.version,productionCertified:false};
}
run().then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.name,error.message);process.exitCode=1;});
