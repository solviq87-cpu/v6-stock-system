'use strict';
// Existing native fixture, disposable accounts and denied external networking.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks'),{createHash}=require('node:crypto');
const root=path.resolve(process.argv[2]);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const percentile=(values,p)=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
async function run(){
 const {createFixture}=require(path.join(root,'V6_BO/tests/helpers/v6-studio-fixture'));
 const start=performance.now(),server=await createFixture({count:0});
 const startupMs=performance.now()-start;
 try{
  const times=[],status=(await server.request('/api/lock/status')).body;
  assert.equal(status.role,'edit');
  for(let i=0;i<30;i++){
   const at=performance.now(),r=await server.request('/api/settings/feishu');
   assert.equal(r.status,200);assert.equal(r.body.ok,true);times.push(performance.now()-at);
  }
  const settings=(await server.request('/api/settings/feishu')).body;
  const expected={publicConfigured:settings.public.configured,privateConfigured:settings.private.configured,revision:settings.revision};
  assert.equal(expected.publicConfigured,false);assert.equal(expected.privateConfigured,false);
  const version=status.appVer;
  return {scope:'isolated-native-http-service-fixture; startup includes fixture copy and login',startupMs,
   originalConfig:expected,configDigest:hash(expected),version,requests:32,failures:0,timeouts:0,
   latencyMs:{mean:times.reduce((a,b)=>a+b,0)/times.length,p50:percentile(times,.5),p95:percentile(times,.95),p99:percentile(times,.99)},
   sourceRoot:root,node:process.version,externalRequestsAllowed:false,productionCertified:false};
 }finally{await server.close();}
}
run().then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.name,error.message);process.exitCode=1;});
