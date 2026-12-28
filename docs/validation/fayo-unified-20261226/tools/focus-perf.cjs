'use strict';
const req=require('module').createRequire(process.cwd()+'/server.js');
const fs=require('fs'),assert=require('node:assert/strict');
const modulePath='./src/core/monitor-capacity.js',original=baseline();
function baseline(){
 const path=require('node:path'),Module=require('node:module'),file=req.resolve(modulePath);
 const before=require('node:child_process').execFileSync('git',
   ['show','b2219bca5a07d98a9e28623dcec1fb3e77f90c12:V6_BO/src/core/monitor-capacity.js'],{encoding:'utf8'});
 const instance=new Module(file,module);
 instance.filename=file;instance.paths=Module._nodeModulePaths(path.dirname(file));
 instance._compile(before,file);return instance.exports;
}
const g=req('./src/core/wb129-realtime-gates.cjs'),a=g.loadArchives('..'),r=g.collectRounds(a),w=g.focusWindows(a);
const n=r[0].expected,receivedAt=r[0].stockSnapshotAt||a.intraday108.observations[0].stockSnapshotAt;
const quote=(i=0,max=3)=>({code:String(600000+i),priceBasis:'unadjusted',quoteSource:'tencent',
 name:'测试样本',price:10,pct:i<max?3:1,turnover:4,amount:3e8,floatCap:6e9,
 quoteAt:receivedAt-2000,receivedAt:receivedAt-1000,canTrade:true,speed:null});
const makeData=(max,size=n)=>{
 const rows=Array.from({length:size},(_,i)=>quote(i,max));
 return {rows,receivedAt,now:receivedAt,enableSpeedObservation:true,rosterCodes:new Set(rows.map(q=>q.code)),reserveFocus:()=>0,
 publicationStartedAt:receivedAt-3000,publicationVersion:'a'.repeat(64),isSpeedPublicationCurrent:()=>true};
};
const plan=(impl,b,held={})=>impl.monitorPlan(held,[],[],0,[],b);
const stale=w.filter(v=>!v.within15s);
const describe=(impl,held={})=>{
 const book=makeData(3,3),rec=impl.createSpeedObservationContinuation();book.speedContinuation=rec;
 const timeline=[];
 for(let ms=0;ms<600000;ms+=5000){
  const now=receivedAt+ms;
  const p=plan(impl,{...book,now},held),received=p.codes.map(code=>({...book.rows[0],code,quoteAt:now-1000,receivedAt:now}));
  const observed=rec.observe(p,received,now);
  if(ms===0||p.codes.length!==timeline.at(-1).codes||p.speedContinuationCodes.length!==timeline.at(-1).continued||observed.endpoints.size)timeline.push({
    ms,codes:p.codes.length,continued:p.speedContinuationCodes.length,exact5m:observed.endpoints.size,strategies:p.strategyCodes.length});
 }
 return timeline;
};
const historical={date:a.intraday108.session,source:'docs/validation/fayo-1149-intraday-108.json',quoteLevelCoverage:null,
 note:'Publication read age only. Neither the provider failure cause nor security-level freshness can be derived from the compact rolling windows.',
 windows:w.length,publicationWithin15s:w.length-stale.length,publicationStale:stale.length,distinctStalePublications:[...new Set(stale.map(v=>v.asOf))],
 staleBatches:[...new Set(stale.map(v=>v.batches))],staleRequests:[...new Set(stale.map(v=>v.requested))],
 stalled:w.slice(2,17),baseReceipt:receivedAt,stalePublicationAfterBaseMs:stale[0].asOf-receivedAt,
 nextBaseReceipt:a.intraday108.observations[1].stockSnapshotAt,
 finalTiming:a.intraday108.lastFocusSample.providers.tencent.timing};
const originalNoHold=describe(original);

const candidate=req(modulePath);
assert.notEqual(candidate,original);
const candidateNoHold=describe(candidate);
assert.deepEqual(candidateNoHold,originalNoHold);
const held={pool:{positions:{'600000':{shares:100}}}};
assert.deepEqual(describe(candidate,held),describe(original,held));
const result={at:new Date(),sha:require('child_process').execSync('git rev-parse HEAD').toString().trim(),node:process.version,historical,
 controlled:{note:'Synthetic 5s receipts on three prospective probes, not historical market data.',unheld:originalNoHold,held:describe(original,held)},benchmarks:[]};
for(const max of [3,220]){
 const b=makeData(max);
 const ms={original:[],candidate:[]};
 for(let i=0;i<32;i++){
  const ordered=i%2?[['original',original],['candidate',candidate]]:[['candidate',candidate],['original',original]];
  const values=[];
  for(const [key,impl] of ordered){
   const t=performance.now(),actual=plan(impl,b);const time=performance.now()-t;
   if(i>3)ms[key].push(time);values.push(actual);
  }
  assert.deepEqual(values[0],values[1]);
  assert.equal(values[0].codes.length,max);
 }
 const summarize=arr=>{const v=arr.slice().sort((a,b)=>a-b);return{p50:v[13],p95:v[26],runs:arr.length}};
 result.benchmarks.push({syntheticRows:n,eligible:max,unit:'ms',kind:'monitorPlan, CPU-only, mutable rows; alternating order',
  original:summarize(ms.original),candidate:summarize(ms.candidate),raw:ms});
}
for(const max of [0,1,3,220,230]){
 const b=makeData(max,350);
 for(const ms of [0,90000,90001,600001]){
  b.now=b.receivedAt+ms;
  for(const edit of [{},{canNotify:false},{sourceConflict:true},{quoteAt:b.now+1},{code:'600001'}]){
   b.rows[0]={...quote(0,max),...edit};assert.deepEqual(plan(original,b,held),plan(candidate,b,held));
  }
 }
}
console.log(JSON.stringify(result,null,1));
