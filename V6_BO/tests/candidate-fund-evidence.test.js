'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createCandidateFundReview}=require('../src/core/candidate-fund-evidence');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const block=source.slice(source.indexOf('  const fund3dOf = c => {'),source.indexOf('  // ── 八字选股'));
const day='2026-12-11',asOf=Date.parse(day+'T16:00:00+08:00'),code='600000';
const row=(d,main=100)=>({date:'2026-12-'+d,code,source:'eastmoney',fundsMethod:'vendor-order-size-estimate',
 fundsUnit:'CNY',retrievedAt:asOf,main});
const daily=[row('09'),row('10'),row('11')];
const stock={code,paths:['筹码峰<11%'],score:80,mainInflow:0};
function batch(patch={}){
 const rows=[{code,today:0,pct:0,d5:99,source:'eastmoney',upstream:'eastmoney',unit:'CNY',fundsUnit:'CNY',
  fundsMethod:'vendor-order-size-estimate',sourceTimestamp:asOf-1000,retrievedAt:asOf,...patch}];
 rows.fundsCoverage={schemaVersion:1,provider:'eastmoney',startedAt:asOf-1000,finishedAt:asOf,requested:1,returned:1,
  batches:[{index:0,attempts:1,codes:[code],returned:1,missingCodes:[]}]};
 return rows;
}
function select({rows,flow,feed,quote=stock}={}){
 const review=createCandidateFundReview({day,asOf,batch:feed,eligible:[code]});
 const {window,evidence}=review.review(quote,rows,flow);
 const scored=[{...quote,poolFunds:evidence}],S={fundDays:new Map([[code,rows]]),flow5d:new Map([[code,flow]])};
 const c=vm.createContext({scored,S,annotateSignalConditions(){},fundsNumber:n=>Number.isFinite(n)?n:null});
 vm.runInContext(block+'\nglobalThis.result=picked;',c);
 return {picked:c.result,evidence,window,summary:review.summary()};
}
test('original selection and its high-score fallback both reject stale, incomplete, duplicate and unsettled inflow',()=>{
 for(const rows of [[row('08'),row('09'),row('10')],[row('08'),row('10'),row('11')],[row('10'),row('10'),row('11')],
  [...daily.slice(0,2),{...row('11'),retrievedAt:asOf-3600000}],
  [...daily.slice(0,2),{...row('11'),code:'600001'}],[...daily.slice(0,2),{...row('11'),main:null}]]){
  const r=select({rows});
  assert.equal(r.evidence.blocked,true);assert.equal(r.picked.length,0);assert.equal(r.window.length,0);
 }
 assert.equal(select().picked.length,1,'genuine missing input keeps the original volume-price path');
});
test('three-session evidence binds the same ordered rows for all consumers, including true zero',()=>{
 const r=select({rows:[row('11',30000),row('09',10000),row('10',20000)]});
 assert.deepEqual(r.window.map(x=>x.main),[10000,20000,30000]);
 assert.equal(r.evidence.total,60000);assert.equal(r.picked[0].fund3dSum,6);
 assert.equal(r.summary.statusCounts['historical-estimate'],1);
 const zero=select({rows:[row('09',-1),row('10',1),row('11',0)],quote:{...stock,score:58}});
 assert.equal(zero.evidence.total,0);assert.equal(zero.picked.length,0);
});
test('d5 must belong to the timely original batch and can never populate the three-session field',()=>{
 const feed=batch();
 const r=select({feed,flow:feed[0]});
 assert.equal(r.picked.length,1);assert.equal(r.evidence.days,5);assert.equal(r.evidence.total,99);
 assert.equal(r.picked[0].fund3dSum,undefined);
 assert.equal(select({feed,flow:{...feed[0]}}).picked.length,0);
 for(const patch of [{sourceTimestamp:null},{sourceTimestamp:asOf-15001},{unit:'lots'},{d5:null},{conflict:true}]){
  const bad=batch(patch);assert.equal(select({feed:bad,flow:bad[0]}).picked.length,0);
 }
 assert.equal(select({flow:{d5:99,retrievedAt:asOf-86400000}}).picked.length,0);
 assert.equal(select({rows:[row('10')],feed,flow:feed[0]}).picked.length,0);
});
test('only independently timed daily evidence can support the existing daily branch after a rejection',()=>{
 const quote={...stock,mainInflow:100,fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',
  fundsUnit:'CNY',fundsSourceTimestamp:asOf-1000,fundsRetrievedAt:asOf};
 const r=select({quote,rows:[row('10')]});
 assert.equal(r.evidence.independentToday,true);assert.equal(r.picked.length,1);
 assert.equal(r.picked[0].fund3dSum,undefined);
 assert.equal(select({quote:{...quote,fundsSourceTimestamp:null},rows:[row('10')]}).picked.length,0);
 const feed=batch({today:100,unit:'lots'});
 assert.equal(select({quote,feed,flow:feed[0]}).picked.length,0);
});
test('the editor scan result distinguishes original three-day, five-day, missing, rejected and contradictory amounts',async()=>{
 const {poolFundsReadout:display}=await import('../public/nova/market.js');
 const receipt=(poolFunds,stage='scored')=>({stage,day,finishedAt:asOf,poolFunds});
 const zero=select({rows:[row('09',-1),row('10',1),row('11',0)]}).evidence;
 assert.match(display(receipt(zero)),/3日.* 0\.00 元/);
 const feed=batch(),five=select({feed,flow:feed[0]}).evidence;
 assert.match(display(receipt(five)),/5日.*99/);
 assert.match(display(receipt({...five,sourceTimestamp:asOf-86400000})),/待核/);
 assert.match(display(receipt(select().evidence)),/未取得/);
 const rejected=select({rows:[row('09')]}).evidence;
 assert.match(display(receipt(rejected)),/未通过资金门槛/);
 assert.match(display(receipt(rejected,'published')),/待核/);
 assert.equal(display(receipt(zero,'not-scored')),null);
 assert.equal(display(receipt(null)),null);
});
test('last resort rejects invalid funds and both bazi vetoes before ranking without shortening scan coverage',()=>{
 const start=source.indexOf('  const baziBlocked = c =>');
 const end=source.indexOf('  const baziKicked =',start);
 assert.ok(start>0&&end>start);
 const eligible=Array.from({length:21},(_,score)=>({score,bazi:{stage:'启动位'},poolFunds:{blocked:false}}));
 const excluded=[{score:30,poolFunds:{blocked:true},bazi:{stage:'启动位'}},
  {score:31,poolFunds:{blocked:false},bazi:{stage:'高位加速'}},
  {score:32,poolFunds:{blocked:false}},{score:33,bazi:{stage:'启动位'},selectionEvidenceStatus:'incomplete',poolFunds:{blocked:false}}];
 for(const scored of [[...eligible,...excluded],excluded]){
  const original=scored.slice();
  const c=vm.createContext({scored,picked:[],fund3dOf:r=>r.poolFunds,byFinal:(a,b)=>b.score-a.score,console:{log(){}}});
  vm.runInContext(source.slice(start,end),c);
  assert.deepEqual(Array.from(c.picked),scored===excluded?[]:eligible.slice(1).reverse());
  assert.deepEqual(scored,original);
 }
});

test('candidate score, trend and inflow use one audited amount, never active-side or unclocked funds',()=>{
 const tick=Date.parse(day+'T10:10:00+08:00');
 const q={code,price:10,quoteAt:tick,receivedAt:tick+1000,quoteSource:'tencent',priceBasis:'unadjusted',
  canTrade:true,mainInflow:100,mainPct:9,fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',
  fundsUnit:'CNY',fundsSourceTimestamp:tick,fundsRetrievedAt:tick+1000};
 const inspect=(patch={},age=16000,base=true)=>createCandidateFundReview({day,asOf:tick+age}).scoringRow({...q,...patch},base);
 const {fundsObservationView}=require('../src/core/quote-observation-view');
 assert.equal(fundsObservationView(q,tick+16000).analysisEligible,false);
 assert.equal(inspect({},16000,false).mainInflow,null);
 assert.equal(inspect({},15000,false).mainPct,9);
 assert.equal(inspect({},600000).mainInflow,100);
 assert.equal(inspect({},600001).mainPct,null);
 assert.equal(inspect({mainPct:0,mainInflow:0}).mainPct,0);
 assert.equal(inspect({mainPct:null}).candidateFlow.status,'amount-only');
 for(const patch of [{fundsSourceTimestamp:null},{fundsMethod:'vendor-active-order-estimate'},
  {fundsUnit:'lots'},{fundsSourceTimestamp:tick-1},{fundsSource:'ths'},{symbol:'600001'},
  {mainPct:'8'},{mainPct:101},{mainPct:-1},{mainInflow:0},{superNet:40,bigNet:4},
  {fundsFreshness:'stale'},{fundsConflict:true},{fundsInvalidated:true},{quoteSourceConflict:true}]){
   const out=inspect(patch);
   assert.equal(out.mainPct,null,JSON.stringify(patch));assert.equal(out.mainInflow,null);
   assert.equal(out.candidateFlow.status,'unverified');
 }
 assert.equal(q.mainPct,9);
});

test('only the audited batch can supply an absent candidate pair and a disagreement cannot be averaged',()=>{
 const start=source.indexOf('function applyObservedFunds(');
 const apply=vm.runInNewContext('('+source.slice(start,source.indexOf('\n}',start)+2)+')',{fundsNumber:x=>Number.isFinite(x)?x:null});
 const base={code,price:10,quoteSource:'tencent',priceBasis:'unadjusted',quoteAt:asOf-1000,receivedAt:asOf,canTrade:true};
 const review=(patch={},q=base)=>createCandidateFundReview({day,asOf,eligible:[code],batch:batch(patch)}).scoringRow(q,false,apply);
 assert.equal(review().mainPct,0);assert.equal(review().mainInflow,0);
 assert.equal(review({sourceTimestamp:null}).mainPct,null);
 assert.equal(review({sourceTimestamp:asOf-999}).mainPct,null);
 const observed={...base};apply(observed,batch({today:10,pct:1})[0]);
 const conflict=review({},observed);
 assert.equal(conflict.mainInflow,null);assert.equal(conflict.candidateFlow.status,'conflict');
 assert.equal(review({sourceTimestamp:null},observed).mainPct,1);
 assert.equal(observed.mainInflow,10);assert.equal(base.mainInflow,undefined);
 // A separately witnessed f184 is also evidence of disagreement, even
 // when f62 was missing. An unclocked percentage cannot veto a valid pair.
 const partial={...observed,mainInflow:null,mainPct:0};
 assert.equal(review({today:10,pct:1},partial).candidateFlow.status,'conflict');
 assert.equal(review({today:10,pct:1},partial).mainInflow,null);
 assert.equal(review({},partial).mainPct,0);
 assert.equal(review({today:10,pct:1},{...partial,fundsSourceTimestamp:null}).mainPct,1);
 assert.equal(partial.mainPct,0);assert.equal(partial.mainInflow,null);
 const time=Date.parse(day+'T10:15:00+08:00');
 const qualified=patch=>{
  const feed=batch({sourceTimestamp:time,retrievedAt:time+100,...patch});
  Object.assign(feed.fundsCoverage,{startedAt:time,finishedAt:time+100});
  const r=createCandidateFundReview({day,asOf:time+60000,eligible:[code],batch:feed});
  const quote={...base,quoteAt:time,receivedAt:time+100};
  assert.equal(r.scoringRow(quote,false,apply).mainPct,null);
  assert.equal(r.review(quote,null,feed[0]).evidence.days,null);
  return r.scoringRow(quote,true,apply);
 };
 assert.equal(qualified({}).mainInflow,0);
 assert.equal(qualified({stale:true}).mainInflow,null);
 assert.equal(qualified({sourceTimestamp:time-1}).mainInflow,null);
});

test('ranking restores the next original code on a conflicting top-200 supplement, without losing the turnover path',()=>{
 const {prescreenCandidates}=require('../src/core/candidate-scan-coverage');
 const start=source.indexOf('function applyObservedFunds(');
 const apply=vm.runInNewContext('('+source.slice(start,source.indexOf('\n}',start)+2)+')',{fundsNumber:x=>Number.isFinite(x)?x:null});
 const tick=Date.parse(day+'T10:23:00+08:00'),baseAt=tick+2000;
 const rows=Array.from({length:201},(_,i)=>({code:String(600000+i),name:'证券',price:10,
  quoteAt:tick,receivedAt:tick+1000,quoteSource:'tencent',priceBasis:'unadjusted',
  mainInflow:201-i,mainPct:1,fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',
  fundsUnit:'CNY',fundsSourceTimestamp:tick,fundsRetrievedAt:tick+1000}));
 const feed=batch({today:400,pct:2,sourceTimestamp:tick,retrievedAt:tick+500});
 Object.assign(feed.fundsCoverage,{startedAt:tick,finishedAt:tick+500});
 for(const keep of [false,true]){
  if(keep)rows[0].turnover=1;
  const scan=prescreenCandidates(rows,{baseAt,tradeDay:day,isJunkName:()=>false,listedDaysAgo:()=>100,capTooSmall:()=>false});
  assert.equal(scan.set.has('600200'),false);
  const review=createCandidateFundReview({day,asOf:baseAt,eligible:[code],batch:feed});
  assert.deepEqual(scan.reconcileFunds(review,apply),{conflicts:1,added:1,removed:keep?0:1});
  assert.equal(scan.set.has(code),keep);
  assert.equal(scan.set.get('600200').mainInflow,1);
  assert.equal(scan.exclusions.prescreened,keep?201:200);
  assert.equal(rows[0].mainInflow,201);
  if(keep)assert.equal(scan.set.get(code).mainInflow,null);
 }
});

test('small-yang handler requires editor and filters the original quote and funding observation before trend scoring',()=>{
 const i=source.indexOf("  if (p === '/api/smallyang'"),j=source.indexOf("  if (p === '/api/learnall-status'",i);
 assert.ok(i>0&&j>i);
 const tick=Date.parse(day+'T10:23:00+08:00');
 const s={code,name:'证券',price:10,pct:1,quoteAt:tick,receivedAt:tick+1000,quoteSource:'tencent',priceBasis:'unadjusted',
  mainInflow:100,mainPct:1,fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',
  fundsUnit:'CNY',fundsSourceTimestamp:tick,fundsRetrievedAt:tick+1000};
 const seen=[];
 function read(patch,editor=true,age=60000){
  const ctx={p:'/api/smallyang',u:new URL('http://localhost/'),requireEditor:()=>editor,res:{},req:{method:'GET'},
   json:(_,data)=>data,require:require('node:module').createRequire(require.resolve('../server.js')),
   Date:class extends Date{static now(){return tick+age;}},
   S:{fundDays:new Map(),klines:new Map([[code,{rows:Array.from({length:25},()=>({}))}]]),stocks:[{...s,...patch}]},
   A:{isJunkName:()=>false,trendPoolCheck:row=>{seen.push(row.mainInflow);return null;}}};
  return vm.runInNewContext('(()=>{'+source.slice(i,j)+'})()',ctx);
 }
 assert.equal(read({},false),undefined);assert.equal(seen.length,0);
 for(const patch of [{},{fundsMethod:'vendor-active-order-estimate'},{fundsSourceTimestamp:null},
  {fundsRetrievedAt:null,retrievedAt:tick+1000},{fundsUnit:null,unit:'CNY'},{fundsSourceTimestamp:tick-1}])read(patch);
 read({},true,600001);
 assert.deepEqual(seen,[100,null,null,null,null,null,null]);
});
test('the batch cannot lose an explicit provider veto while copying amounts or approving a five-session fallback',()=>{
 const start=source.indexOf('function applyObservedFunds(');
 const apply=vm.runInNewContext('('+source.slice(start,source.indexOf('\n}',start)+2)+')',{fundsNumber:x=>Number.isFinite(x)?x:null});
 const q={code,price:10,quoteSource:'tencent',priceBasis:'unadjusted',quoteAt:asOf-1000,receivedAt:asOf,canTrade:true};
 for(const patch of [{fundsWithdrawn:true},{fundsStatus:'invalidated'},{fundsMode:'delayed'},{fundsFreshness:'stale'},
  {fundsSourceTimestamp:null},{fundsSynthetic:true},{fundsSourceConflict:null},{fundsRevokedAt:asOf}]){
  const feed=batch(patch);
  const review=createCandidateFundReview({day,asOf,eligible:[code],batch:feed});
  assert.equal(review.scoringRow(q,false,apply).mainInflow,null,JSON.stringify(patch));
  assert.equal(review.review(q,null,feed[0]).evidence.blocked,true,JSON.stringify(patch));
 }
});
