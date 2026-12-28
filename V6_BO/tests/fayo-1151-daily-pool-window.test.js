'use strict';
// #168 C03. Original scan producers, their private GET handlers, the
// current catalogue, both board readers and the status counters.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),{createRequire}=require('node:module');
const server=require.resolve('../server.js'),src=fs.readFileSync(server,'utf8');
const scanFile=require.resolve('./scanner-pool-receipts.test.js'),scanSrc=fs.readFileSync(scanFile,'utf8');
const {fixture,snapshot,body}=Function('require',scanSrc.slice(0,scanSrc.indexOf("\ntest('"))+
 '\nreturn {fixture,snapshot,body}')(createRequire(scanFile));
const day='2026-03-11',time=Date.parse(day+'T17:35:00+08:00'),expiry=time+50;
const pools=[
 ['trendScan','scan','trend-scan','scanTrendUniverse'],
 ['steadyUp','steady','steady-up','scanSteadyUp'],
 ['ztPre','ztpre','ztpre','scanZtPre']
];
function state(key,empty=false){
 const n=empty?0:1,task=key==='ztPre'?'ztpre':key;
 const items=empty?[]:[{code:'600001',name:'合格样本',price:10,pct:0,canTrade:false,canNotify:false,trendScannedAt:time,
  researchEvidence:{tradeDate:day,source:'tx',receivedAt:time-10,code:'600001'}}];
 const publication={scannedAt:time,codes:items.map(r=>r.code),screened:n,scanned:n+2,excluded:2,unjudged:0,
   n:100,ver:2,model:'a'.repeat(64),skipped:{trJunk:2},reasons:[{key:'trJunk',count:2,label:'已剔除'}]};
 return {marketClock:{day},dailyPoolRuns:{[key]:empty?'empty':'unconfirmed'},[key]:items,
   [key+'Basis']:{day,expect:day,stale:false,totalN:n+2,freshN:n+2,publication},
   [key+'Prog']:{ok:true,total:n,scanned:n+2,t:time+1},
   taskState:{[task]:{ok:true,n,t:time+1,done:empty?'empty':'yield'}},outN:{[task]:{n,shown:n}}};
}
function route(S,slug,at,allowed=true){
 const p='/api/'+slug,a=src.indexOf("  if (p === '"+p+"' && req.method === 'GET') {"),b=src.indexOf('\n  }',a);
 assert.ok(a>0&&b>a);
 let result=null;
 const env=vm.createContext({S,p,req:{method:'GET'},res:{setHeader(){}},u:{searchParams:new URLSearchParams()},
  Date:class extends Date{static now(){return at;}},require:createRequire(server),
  json:(_,r)=>{result=r;},requireEditor:()=>allowed,zpDb:()=>({n:100,baseZt:.02,rules:[]}),
  _tsProg:S.trendScanProg,_zpProg:S.ztPreProg});
 vm.runInContext('(function(){'+src.slice(a,b+4)+'})()',env);
 return result;
}
for(const [index,[key,id,slug,scanName]] of pools.entries()){
 test(key+' keeps the shortest input window even on a valid zero',async()=>{
  const {ctx}=fixture(),s={...structuredClone(snapshot),receivedAt:time-10,src:'tx'};
  s.rows[5].feed={quality:{expiresAt:expiry}};s.validUntil=expiry+5;
  ctx.Date=class extends Date{static now(){return time;}};ctx.S.klines.set(s.code,s);
  const scan=vm.runInContext('(async '+body(scanName)+')',ctx);
  assert.equal((await scan()).ok,true);assert.equal(ctx.S[key].length,0);
  assert.equal(ctx.S[key+'Basis'].publication.validUntil,expiry);
 });
 test(key+' cannot become a current hit or a zero after expiry',async t=>{
  const {POOLS,poolStateResult,poolExpiry}=await import('../public/nova/market.js');
  const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
  const {scanStatusRows}=await import('../public/nova/phoenix-card-readouts.mjs');
  const {dailyEmptyReceipt}=await import('../public/nova/pool-receipt.mjs');
  const pool=POOLS.find(p=>p[0]===id);
  const clock=t.mock.method(Date,'now',()=>expiry-1);
  const listing=S=>poolBoard({'/api/state':S},'edit').find(p=>p.id===id);
  const status=S=>scanStatusRows(S)[index][1];
  const leaks=[];
  for(const empty of [false,true]){
   for(const type of empty?['publication','basis']:['publication','basis','row','evidence','nested']){
    const s=state(key,empty),row=s[key][0],basis=s[key+'Basis'];
    const source=type==='publication'?basis.publication:type==='basis'?basis:type==='row'?row:
      type==='evidence'?row.researchEvidence:(row.researchEvidence.sourceReceipt={quality:{}}).quality;
    source.validUntil=expiry;const bytes=JSON.stringify(s);
    clock.mock.mockImplementation(()=>expiry-1);
    assert.equal(route(s,slug,expiry-1,false),null);
    const good=route(s,slug,expiry-1);
    assert.equal(good.ok,true);assert.equal(good.items.length,empty?0:1);
    const active=poolStateResult(pool,s,expiry-1);
    assert.equal(active.items.length,empty?0:1);
    assert.equal(listing(s).state,empty?'empty':'ready');assert.match(status(s),/结果 [01] 只/);
    if(poolExpiry(id,active,expiry-1)?.deadline!==expiry)leaks.push(type+':timer');
    clock.mock.mockImplementation(()=>expiry);
    const current=route(s,slug,expiry),card=poolStateResult(pool,s,expiry),catalogue=listing(s);
    if(current.ok!==false||current.items.length||current.count!=null)leaks.push(type+':get');
    if(card.status!=='unavailable'||card.items.length||card.count!=null)leaks.push(type+':card');
    if(catalogue.count!=null||catalogue.rows?.length)leaks.push(type+':catalogue');
    if(/结果 [01] 只/.test(status(s)))leaks.push(type+':status');
    if(empty&&dailyEmptyReceipt(s,key,expiry)?.count===0)leaks.push(type+':zero');
    assert.equal(JSON.stringify(s),bytes);
    const history={...s,isSnapshot:true,marketFrozen:true};
    assert.equal(poolStateResult(pool,history,expiry).items.length,empty?0:1);
   }
  }
  t.diagnostic(JSON.stringify({key,leaked:leaks.length}));assert.deepEqual(leaks,[]);
 });
}
test('a withdrawn publication has no current count and keeps its prior task ledger',()=>{
 const {readDailyPublication}=require('../src/core/recommendation-evidence-review');
 for(const [key] of pools)for(const empty of [false,true]){
  const s=state(key,empty),k=key==='ztPre'?'ztpre':key,n=empty?0:1;
  const ctx=vm.createContext({OUT_N:{[k]:{label:k}},outN:()=>n,outNShown:()=>n,
   TASK_RULE:{[k]:k},_taskState:s.taskState,doneOf:()=>''});
  vm.runInContext(body('outNState')+'\n'+body('taskState'),ctx);
  const read=()=>({[key]:readDailyPublication(s,key,time+10)});
  assert.equal(ctx.taskState(read())[k].n,n);assert.equal(ctx.outNState(null,read())[k].shown,n);
  s[key+'Basis'].publication.sourceReceipt={quality:{withdrawn:true}};
  const bytes=JSON.stringify(s),daily=read();
  assert.equal(daily[key].ok,false);
  const count=ctx.outNState(null,daily)[k],task=ctx.taskState(daily)[k];
  for(const r of [count,task]){
   assert.equal(r.lastScanN,n);assert.equal(r.n,null);assert.equal(r.freshness,'held');
  }
  assert.equal(count.shown,0);assert.equal(task.done,'');assert.equal(JSON.stringify(s),bytes);
 }
});
test('the catalogue names the daily source date and excludes a prior session from the current count',async()=>{
 const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
 for(const [key,id] of pools){
  const s=state(key),view=()=>poolBoard({'/api/state':s},'edit').find(row=>row.id===id);
  assert.equal(view().count,1);
  s.marketClock.day='2026-03-12';
  const history=view();assert.equal(history.tradeDate,day);assert.equal(history.state,'stale');
  assert.equal(history.rows.length,1);assert.equal(history.count,null);
  s[key]=[];assert.equal(view().count,null);
  const zero=state(key,true);
  Object.assign(s,zero);assert.equal(view().count,0);
  s[key+'Basis'].publication.feed={quality:{revoked:true}};
  assert.equal(view().count,null);
 }
});
