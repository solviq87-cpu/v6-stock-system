'use strict';
// Original B13/B31 acceptance probe, invoked explicitly. It starts only private
// isolated copies and synthetic jobs; no production setting or timer changes.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),os=require('node:os');
const {performance}=require('node:perf_hooks'),{spawnSync}=require('node:child_process');
const {createFixtureService,factorPayload}=require('../tests/helpers/worker-admission-fixture');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
const ms=value=>Number(value.toFixed(3));
async function sample(adaptive,{jobs,repetitions,coreReads,advancedReads}){
 const service=await createFixtureService({adaptive,singleCpu:true}),payload=factorPayload();
 try{
  const token=await service.login();
  const core=async()=>{
   const start=performance.now(),response=await service.request('/api/stock-news-risk?code=600001',{token});
   const elapsed=performance.now()-start;
   assert.equal(response.status,200);assert.equal(response.value.status,'unknown');assert.equal(response.value.canRecommend,false);
   assert.equal(response.headers['cache-control'],'no-store');return elapsed;
  };
  await core();
  const baseline=await service.command('stats');assert.equal(baseline.logicalCpus,1);
  const start=performance.now();await service.command('work-start',{payload,jobs,repetitions});
  const coreMs=[],advancedMs=[];
  for(let i=0;i<coreReads;i++){
   coreMs.push(await core());
   if(i<advancedReads){
    const started=performance.now(),response=await service.request('/api/research/risk-center?advanced=1',{token});
    advancedMs.push(performance.now()-started);
    assert.equal(response.status,200);assert.equal(response.value.ok,true);
    const value=response.value.result.advancedAccounts;assert.equal(value.canTrade,false);assert.equal(value.writesAccount,false);
    assert.notEqual(value.status,'busy');assert.notEqual(value.status,'invalid-context');
   }
  }
  const work=await service.command('work-wait');
  assert.equal(work.complete,true);assert.deepEqual(work.errors,[]);assert.equal(work.results.length,jobs);
  assert.ok(work.results.every(row=>row.available===repetitions));
  const after=await service.command('stats'),wallMs=performance.now()-start;
  assert.equal(after.budget.background.active,0);assert.equal(after.budget.risk.active,0);
  const riskCount=after.budget.jobs.find(row=>row.type==='advanced-account-risk').admitted-
   baseline.budget.jobs.find(row=>row.type==='advanced-account-risk').admitted;
  assert.equal(riskCount,advancedReads,'every original risk HTTP request actually acquired its reserved worker');
  const coreStats={samples:coreMs.length,p50Ms:ms(percentile(coreMs,.5)),p95Ms:ms(percentile(coreMs,.95)),maxMs:ms(Math.max(...coreMs))};
  const riskStats={samples:advancedMs.length,p50Ms:ms(percentile(advancedMs,.5)),p95Ms:ms(percentile(advancedMs,.95)),maxMs:ms(Math.max(...advancedMs))};
  const results=work.results.sort((a,b)=>a.id-b.id);
  return {mode:adaptive?'original-adaptive-one-slot':'original-fixed-two-slots',sourceHashes:work.sourceHashes,
   inputSha256:hash({payload,jobs,repetitions,coreReads,advancedReads}),outputSha256:hash(results.map(({id,digest,available})=>({id,digest,available}))),
   workload:{stocks:payload.stocks.length,sessions:payload.tradingDates.length,jobs,repetitions,coreReads,advancedReads},
   logicalCpus:after.logicalCpus,adaptiveObservation:after.budget.adaptiveAdmission,
   completedJobs:results.length,maxBackgroundWorkers:work.maxBackground,riskWorkersAdmitted:riskCount,
   elapsedMs:ms(wallMs),processCpuMs:{user:ms((after.cpu.user-baseline.cpu.user)/1000),system:ms((after.cpu.system-baseline.cpu.system)/1000)},
   mainThreadCpuTicks:{user:after.threadCpuTicks.user-baseline.threadCpuTicks.user,system:after.threadCpuTicks.system-baseline.threadCpuTicks.system},
   backgroundComputationCpuTicks:{user:results.reduce((sum,row)=>sum+row.userCpuTicks,0),system:results.reduce((sum,row)=>sum+row.systemCpuTicks,0)},
   rss:{beforeBytes:baseline.rss,afterBytes:after.rss,maximumSampledBytes:Math.max(work.maxRss,baseline.rss,after.rss),
    processLifetimeHighWaterKiB:after.usage.maxRSS},
   coreRead:coreStats,advancedRiskRead:riskStats,requestFailures:0,unknownRiskPreserved:true,
   backgroundCpuIncludesWorkerStartup:false,processCpuIncludesAllThreads:true};
 }finally{await service.close();}
}
async function benchmark({rounds=2,jobs=4,repetitions=16,coreReads=24,advancedReads=4}={}){
 if(process.platform!=='linux')throw Error('Linux affinity and kernel egress isolation are required');
 const tick=spawnSync('/usr/bin/getconf',['CLK_TCK'],{encoding:'utf8'}),clockTicksPerSecond=Number(tick.stdout.trim());
 assert.equal(tick.status,0);assert.ok(Number.isSafeInteger(clockTicksPerSecond)&&clockTicksPerSecond>0);
 const samples=[];
 for(let round=1;round<=rounds;round++){
  // Alternate order to retain ordinary warm-host/order noise rather than
  // choosing whichever run makes a preferred policy look faster.
  for(const adaptive of round%2?[false,true]:[true,false])samples.push({round,...await sample(adaptive,{jobs,repetitions,coreReads,advancedReads})});
 }
 for(const value of samples){
  assert.equal(value.inputSha256,samples[0].inputSha256);assert.equal(value.outputSha256,samples[0].outputSha256);
  assert.deepEqual(value.sourceHashes,samples[0].sourceHashes,'same-load runs must execute the same original source bytes');
  assert.equal(value.maxBackgroundWorkers,value.mode==='original-adaptive-one-slot'?1:2);
 }
 return {schemaVersion:1,scope:'original-B13-B31-isolated-same-workload',node:process.version,platform:process.platform,
  architecture:process.arch,osRelease:os.release(),clockTicksPerSecond,samples,
  limitations:['Synthetic original factor inputs and empty private account evidence; no vendor, trading or production certification.',
   'Both policies run with the same real single-CPU affinity; original resource probes are unmodified.',
   'Process CPU includes server, IPC and workers; per-worker /proc ticks cover the measured factor computation only.',
   'RSS is process-wide sampled usage and process-lifetime high water, not a per-worker heap or a sustained production baseline.',
   'Finite local HTTP latency observations are not an operating-system reservation or a production SLA.'],
  productionCertified:false,productionSettingsChanged:false,newResidentTasks:0,newExternalFeesCny:0};
}
if(require.main===module)benchmark().then(value=>process.stdout.write(JSON.stringify(value,null,2)+'\n')).catch(error=>{console.error(error);process.exitCode=1;});
module.exports={benchmark};
