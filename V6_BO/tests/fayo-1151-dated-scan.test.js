'use strict';
// #168 C03 SYS06 STR08. Reuse the actual disk/memory scanner harness. A
// rejected series cannot clear the prior board or be counted as a real zero.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const file=require.resolve('./scanner-pool-receipts.test.js'),src=fs.readFileSync(file,'utf8');
const end=src.indexOf("\ntest('");assert.ok(end>0);
const {fixture,snapshot,body}=Function('require',src.slice(0,end)+'\nreturn {fixture,snapshot,body}')(require('node:module').createRequire(file));
const {reviewRecommendationEvidence}=require('../src/core/recommendation-evidence-review');
const layers=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality'];
const at=Date.parse('2026-03-11T17:35:00+08:00'),receivedAt=at-500,code=snapshot.code;
function stock(){return {...structuredClone(snapshot),receivedAt,src:'tx'};}
function set(row,path,patch){
 const obj=path?path.split('.').reduce((v,k)=>v[k]??={},row):row;
 Object.assign(obj,patch);
}
function sample(){
 const f=fixture(),s=stock();let clock=at;
 f.ctx.Date=class Clock extends Date{static now(){return clock;}};
 f.ctx.S.klines.set(code,s);f.ctx.S.stocks=[{code,price:10}];
 return {...f,s,setNow:t=>{clock=t;}};
}
test('the K receipt and every bar must already be available at the original publication',t=>{
 const failures=[];let probes=0;
 const h=sample();h.setNow(at+86400000);const read=h.ctx.scanDayReader();
 assert.equal(read(snapshot,code),'2026-03-11');
 assert.equal(read({...stock(),observedAt:receivedAt-200},code),'2026-03-11');
 assert.equal(read({...stock(),observedAt:receivedAt+200},code),null);
 for(const label of ['series','tail','interior'])for(const path of layers){
  const origin=s=>label==='series'?s:label==='tail'?s.rows.at(-1):s.rows[12];
  const good=stock();set(origin(good),path,{firstKnownAt:receivedAt,publishedAt:receivedAt});
  assert.equal(read(good,code),'2026-03-11',label+' '+path);
  for(const [key,value] of Object.entries({firstKnownAt:receivedAt+1,publishedAt:receivedAt+1,
    quoteAvailableAt:receivedAt+1,revoked:true,conflict:true,evidenceStatus:'invalidated',symbol:'600001'})){
   const row=stock();set(origin(row),path,{[key]:value});
   ++probes;if(read(row,code)!==null)failures.push([label,path,key]);
  }
 }
 t.diagnostic(JSON.stringify({probes,leaked:failures.length}));assert.deepEqual(failures,[]);
});
test('in-place withdrawal, replacement and elapsed supplier windows invalidate the actual readiness check',()=>{
 for(const change of ['withdrawn','interior','replaced','expires','market','invalid-clock']){
  const {s,ctx,setNow}=sample(),read=ctx.scanDayReader();
  set(s,'feed.quality',{validUntil:at+3,firstKnownAt:null});
  assert.equal(read(s,code),'2026-03-11');assert.equal(read.current(),true);
  if(change==='withdrawn')s.withdrawn=true;
  if(change==='interior')set(s.rows[12],'sourceReceipt.quality',{revoked:true});
  if(change==='expires')setNow(at+3);
  if(change==='invalid-clock')s.feed.quality.firstKnownAt=NaN;
  if(change==='market')ctx.S.stocks[0].halt=true;
  if(change==='replaced')ctx.S.klines.set(code,stock());
  assert.equal(read.current(),false,change);
 }
});
test('all three original day scanners retain the last card when the input was revoked',async()=>{
 for(const [name,slot] of [['scanZtPre','ztPre'],['scanTrendUniverse','trendScan'],['scanSteadyUp','steadyUp']]){
  const {ctx,s,published}=sample(),old=ctx.S[slot]=[{code:'600001'}];
  const scan=vm.runInContext('(async '+body(name)+')',ctx);
  set(s.rows[5],'sourceReceipt.quality',{revoked:true});
  assert.equal((await scan()).ok,false,name);assert.equal(ctx.S[slot],old);assert.deepEqual(published,[]);
  s.rows[5].sourceReceipt.quality.revoked=false;
  assert.equal((await scan()).ok,true);assert.equal(ctx.S[slot].length,0);assert.deepEqual(published,[slot]);
 }
});
test('dated projections carry the original symbol, expiry and veto without instant authority',()=>{
 const {ctx}=sample();vm.runInContext(body('researchSnapshotFields')+'\n'+body('researchQuoteFields'),ctx);
 const observe=(projection,now=at)=>reviewRecommendationEvidence({...projection,code,price:10},{purpose:'dated-observation',now});
 for(const type of ['quote','series','bar'])for(const path of layers){
  const series=stock(),bar=series.rows.at(-1),quote={code,quoteAt:receivedAt-500,quoteSource:'tencent',receivedAt,canNotify:false,canTrade:false};
  const source=type==='series'?series:type==='bar'?bar:quote;
  const view=()=>type==='quote'?ctx.researchQuoteFields(quote):ctx.researchSnapshotFields(series,bar);
  set(source,path,{validUntil:at+1,firstKnownAt:receivedAt});
  const good=view();assert.equal(observe(good).canObserve,true);assert.equal(observe(good).canRecommend,false);
  assert.equal(observe(good,at+2).canObserve,false);
  set(source,path,{withdrawn:true});const veto=view();set(source,path,{withdrawn:false});
  assert.equal(observe(veto).canObserve,false);assert.equal(observe(good).canObserve,true);
 }
});
