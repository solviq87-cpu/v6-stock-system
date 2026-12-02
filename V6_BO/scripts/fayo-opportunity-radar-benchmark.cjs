'use strict';
const {performance}=require('node:perf_hooks'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {createOpportunityEvaluator}=require('../src/strategy/opportunity-observations');
const {createOpportunityRadar}=require('../src/core/opportunity-radar');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'radar-bench-'));fs.chmodSync(root,0o700);
try{
 const now=Date.parse('2026-12-02T10:30:00+08:00');
 const quotes=Array.from({length:200},(_,i)=>({code:String(600000+i),name:'合成输入'+i,price:10,pct:3,speed:1,amount:3e8,turnover:4,floatCap:1e10,quoteAt:now-100,receivedAt:now-10,quoteSource:'eastmoney',quoteMode:'live',canNotify:true,canTrade:true}));
 function run(name,bypass){
  const radar=createOpportunityRadar({file:path.join(root,name+'.json'),clock:()=>now,session:()=>({trading:true})});
  const original=createOpportunityEvaluator({quotes,now}),evaluate=q=>original(q);let context=0;
  // Controlled counterfactual: identical pure rule/data, explicitly invalidate
  // its reuse key. This is not a benchmark of an old production system.
  evaluate.contextFor=q=>[original.contextFor(q),bypass?context:0];
  const first=performance.now();radar.observe({quotes,evaluate,now});const firstMs=performance.now()-first,revision=radar.view().revision;
  const cpu=process.cpuUsage(),memory=process.memoryUsage(),times=[];
  for(let i=0;i<100;i++){context++;const start=performance.now();radar.observe({quotes,evaluate,now});times.push(performance.now()-start);}
  times.sort((a,b)=>a-b);const {stats,...view}=radar.view();
  return {view,result:{firstMs,repeatP50Ms:times[50],repeatP95Ms:times[95],reused:stats.reused,evaluated:stats.evaluated,revisionStable:revision===view.revision,cpuMicros:process.cpuUsage(cpu),heapDelta:process.memoryUsage().heapUsed-memory.heapUsed}};
 }
 const recompute=run('controlled-recompute',true),reuse=run('reuse',false);assert.deepEqual(reuse.view,recompute.view);
 console.log(JSON.stringify({scope:'isolated projection; controlled cache-bypass comparison, not an old-production performance result; synthetic 200 quotes; no archive callback, provider, UI or delivery',quoteBatches:101,quotesPerBatch:200,controlledRecompute:recompute.result,reuse:reuse.result,equivalentAuthoritativeResult:true,measurementLimitations:'single process, sequential runs, heap delta includes GC effects; timings do not certify server throughput or end-to-end latency',externalRequests:0,newAiCalls:0,newFeedLoops:0,productionImprovementCertified:false},null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}
