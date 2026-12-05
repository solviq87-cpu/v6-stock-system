'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {evaluateMultiStrategy}=require('../src/core/multi-strategy-engine');
const code='600000',now=Date.parse('2026-11-25T15:15:00+08:00');
test('automatic research requires explicit authorization before worker admission',async()=>{
 const source=fs.readFileSync(require.resolve('../src/server/stock-observation-job'),'utf8');let calls=0;
 const ctx={module:{exports:{}},require:id=>id==='node:worker_threads'?{isMainThread:true}:id==='./worker-admission-budget'?{tryAcquire(){calls++;return null}}:id.endsWith('shortline-notice-scheduler')?{noticeAuthorityVersion:()=>0}:{}};
 vm.runInNewContext(source,ctx);const api=ctx.module.exports;
 assert.equal((await api.runStockObservationJob({symbol:code},{jobGroup:'automatic'})).code,'WORKSPACE_AUTH_REVOKED');assert.equal(calls,0);
 assert.equal((await api.runStockObservationJob({symbol:code},{jobGroup:'automatic'},{authorize:()=>true})).code,'WORKSPACE_BUSY');assert.equal(calls,1);
 assert.equal((await api.runStockObservationJob({symbol:code},{jobGroup:'automatic'},{authorize:()=>false})).code,'WORKSPACE_AUTH_REVOKED');assert.equal(calls,1);
});
test('default monitor accepts only matching original captured and archived worker receipt',async()=>{
 const source=fs.readFileSync(require.resolve('../src/core/stock-observation-monitor'),'utf8');
 const good={status:'captured',stock:{symbol:code,provider:'eastmoney',source:'eastmoney',priceBasis:'unadjusted'},history:{provider:'eastmoney'},workspace:{status:'saved'}};
 for(const response of [good,{...good,stock:{...good.stock,symbol:'000001'}},{...good,history:{provider:'tencent'}},{...good,workspace:{status:'failed'}}]){
  let got=false;
  const ctx={module:{exports:{}},require:id=>id==='./stock-observation-queue'?{processStockObservationQueue:async(_root,o)=>{try{await o.capture({symbol:code,provider:'eastmoney'});got=true}catch{}return {processed:1,results:[]}}}:id==='../server/stock-observation-job'?{runStockObservationJob:async()=>({ok:true,result:response})}:id==='./stock-observation-research'?{researchPaths:()=>({})}:id==='./price-event-research-agent'?{readPriceEventResearch:()=>({pendingTargets:[]})}:id==='./stock-research-followups'?{processStockResearchFollowups:async()=>({processed:0})}:id==='./stock-research-watchlist'?{processResearchWatchlist:async()=>({processed:0})}:id.endsWith('shortline-notice-scheduler')?{noticeAuthorityVersion:()=>0}:{},setTimeout,clearTimeout,Date};
  vm.runInNewContext(source,ctx);
  await ctx.module.exports.createStockObservationMonitor({queueRoot:'/fixture',jobOptions:{workspaceRoot:'/fixture'}},{now:()=>now,isPrimary:()=>true}).runOnce();
  assert.equal(got,response===good);
 }
});
const strategy={id:'trend-v1',name:'trend',family:'trend',minScore:100,rules:[{field:'trendScore',op:'>=',value:60,weight:100}]};
const run=strategies=>evaluateMultiStrategy({snapshot:{trendScore:90,riskScore:0},strategies});
test('duplicate strategy identities retain diagnostics without repeated support',()=>{
 const r=run([strategy,{...strategy,name:'copy'}]);
 assert.equal(r.pass,false);assert.equal(r.topDrivers.length,0);assert.equal(r.strategies.length,2);
 assert.ok(r.strategies.every(x=>x.duplicateIdentity));
 assert.equal(run([strategy]).finalScore,100);
});
test('nonfinite aggregated weights cannot produce a passing score',()=>{
 const r=run([{...strategy,strategyWeight:1e308}]);assert.equal(r.pass,false);assert.equal(r.finalScore,0);
 assert.equal(r.aggregationStatus,'invalid-aggregate');
});
