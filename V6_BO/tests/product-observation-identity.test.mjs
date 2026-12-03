import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {observationWindows} from '../public/nova/opportunity-observation-window.mjs';
const require=createRequire(import.meta.url);
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {createOpportunityStudy}=require('../src/server/opportunity-study');
const journal=require('../src/core/production-signal-journal');
const at=Date.parse('2026-12-02T10:00:00+08:00'),day='2026-12-02';
test('original research consumer separates same-stock public and private candidate origins and exposes actual known time',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'product-origin-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let now=at;const opts={root:path.join(dir,'journal'),file:path.join(dir,'index.json'),clock:()=>now,canWrite:()=>true};
 const radar=createOpportunityRadar(opts),study=createOpportunityStudy(opts);
 function observe(price,id,privateWatch=false){
  const q={code:'600001',name:'合成身份验证',price,pct:2,quoteSource:'tencent',quoteMode:'public-live-unverified',quoteAt:now-100,receivedAt:now-50,canNotify:true,canTrade:true};
  radar.observe({signals:[{...q,ts:now,type:'趋势票',publicMarketDiscovery:!privateWatch,signalId:id.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原条件',invalidWhen:'撤回即失效',
   ...(privateWatch?{watchCondition:{price:10,direction:'above',expiresAt:at+60000,key:'private',state:'confirmed'}}:{})}],quotes:[q]});
 }
 observe(10,'a');const early=study.research({day,until:at,publicOnly:false});
 now+=2000;observe(20,'b',true);
 const all=study.research({day,until:now,publicOnly:false});assert.equal(all.rows.length,1);
 const origins=new Map(all.rows[0].events.map(e=>[e.rootSignalId,e.firstDiscovery?.price]));
 assert.deepEqual([...origins].sort(),[['a'.repeat(64),10],['b'.repeat(64),20]],'do not stitch an independent 20-yuan watch onto the original 10-yuan signal');
 for(const event of all.rows[0].events){
  assert.ok(Number.isSafeInteger(event.knownAt)&&event.knownAt>=event.at&&event.knownAt>=event.observedAt);
  assert.equal(event.firstDiscovery.code,'600001');assert.equal(event.firstDiscovery.day,day);
  assert.equal(event.firstDiscovery.rootSignalId,event.rootSignalId);
 }
 assert.deepEqual(study.research({day,until:at,publicOnly:false}),early,'append cannot alter a known historical prefix');
 assert.equal(study.research({day,until:at,publicOnly:false}).rows[0].events.some(e=>e.rootSignalId==='b'.repeat(64)),false);
 assert.equal(study.research({day,until:now,publicOnly:true}).rows[0].events.every(e=>e.rootSignalId==='a'.repeat(64)),true);
 const windows=observationWindows(all.rows,{code:'600001',until:now});
 assert.equal(windows.windows.length,2);
 assert.equal(windows.windows.find(w=>w.rootSignalId==='b'.repeat(64)).maxObservedPct,0,'new private candidate has its own 20-yuan baseline');
 assert.equal(windows.windows.every(w=>w.continuous===false),true);
});
function entry({id='a',price=10,quoteAt=at,knownAt=at+100,status='observing',origin={}}={}){
 return {at:knownAt,observedAt:knownAt,knownAt,rootSignalId:id.repeat(64),status,kind:status==='invalidated'?'invalidated':'observed',quoteAt,price,
  firstDiscovery:{rootSignalId:id.repeat(64),code:'600001',day,at,quoteAt:at,price:10,source:'tencent',...origin}};
}
const row=events=>[{code:'600001',day,events}];
test('sparse windows keep actual known time, do not backfill, and refuse legacy or cross-stock/date identity',()=>{
 const early=entry(),late=entry({price:11,quoteAt:at+1000,knownAt:at+2000});
 assert.equal(observationWindows(row([early,late]),{code:'600001',until:at+1000}).windows[0].samples,1);
 assert.equal(observationWindows(row([early,late]),{code:'600001',until:at+2000}).windows[0].samples,2);
 assert.deepEqual(observationWindows(row([early]),{code:'600001',until:at+1000}),observationWindows(row([early,late]),{code:'600001',until:at+1000}));
 const {firstDiscovery,...legacy}=early;
 for(const bad of [legacy,{...early,knownAt:null},{...early,observedAt:null},{...early,at:null},
  entry({origin:{code:'000001'}}),entry({origin:{day:'2026-12-01'}}),entry({origin:{quoteAt:at+1}})]){
  assert.deepEqual(observationWindows(row([bad]),{code:'600001',until:at+3000}).windows,[]);
 }
 assert.deepEqual(observationWindows([{...row([])[0],code:'000001',events:[early]}],{code:'600001',until:at+3000}).windows,[]);
 assert.equal(observationWindows(row([early]),{code:'600001',until:at-1}).windows.length,0);
 const independent=observationWindows(row([early,entry({id:'b',price:20,knownAt:at+2000,origin:{price:20}})]),{code:'600001',until:at+3000});
 assert.deepEqual(independent.windows.map(w=>w.maxObservedPct),[0,0],'a different candidate point cannot extend the first path');
 for(const date of ['2026-13-01','2026-02-30'])assert.deepEqual(observationWindows([{code:'600001',day:date,events:[early]}],{code:'600001',until:at+3000}).windows,[]);
});
test('conflicts disable extrema, stale quotes do not fill gaps and withdrawal stops the candidate path',()=>{
 const early=entry(),other=entry({price:20,quoteAt:at+1000,knownAt:at+2000,origin:{price:20}});
 assert.equal(observationWindows(row([early,other]),{code:'600001',until:at+3000}).windows[0].maxObservedPct,null);
 const conflict=observationWindows(row([early,entry({price:11})]),{code:'600001',until:at+3000}).windows[0];
 assert.equal(conflict.status,'conflict');assert.equal(conflict.minObservedPct,null);
 const stale=observationWindows(row([early,entry({price:20,quoteAt:at+1000,knownAt:at+17000})]),{code:'600001',until:at+18000}).windows[0];
 assert.equal(stale.samples,1);assert.equal(stale.continuous,false);
 const stopped=observationWindows(row([early,entry({price:9,quoteAt:at+1000,knownAt:at+2000,status:'invalidated'}),entry({price:30,quoteAt:at+2000,knownAt:at+3000})]),{code:'600001',until:at+4000}).windows[0];
 assert.equal(stopped.status,'withdrawn');assert.equal(stopped.samples,1);assert.equal(stopped.until,at);assert.equal(stopped.withdrawalAt,at+2000);
 const extreme=entry({price:Number.MAX_VALUE,quoteAt:at+1000,knownAt:at+2000,origin:{price:Number.MIN_VALUE}});
 assert.equal(observationWindows(row([extreme]),{code:'600001',until:at+3000}).windows[0].maxObservedPct,null,'overflow cannot become an extreme return');
});
test('the original archive reader refuses missing required clocks and keeps late or legacy origin evidence unknown',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'product-origin-clocks-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const seedRoot=path.join(dir,'seed'),q={code:'600001',name:'合成时钟验证',price:10,pct:2,quoteSource:'tencent',quoteMode:'public-live-unverified',quoteAt:at-100,receivedAt:at-50,canNotify:true,canTrade:true};
 createOpportunityRadar({root:seedRoot,clock:()=>at,canWrite:()=>true}).observe({signals:[{...q,ts:at,type:'趋势票',publicMarketDiscovery:true,
  signalId:'a'.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true}}],quotes:[q]});
 const seed=journal.readEvidence(seedRoot,{date:day,code:'600001'}).records[0].evidence;
 const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
 function fixture(name,change){
  const {signalId,evidenceFingerprint,...payload}=structuredClone(seed);change(payload);
  const id=digest(payload),root=path.join(dir,name);
  journal.appendEvidence(root,{...payload,signalId:id,evidenceFingerprint:id},{clock:()=>at+3000});
  return createOpportunityStudy({root,file:path.join(dir,name+'.json'),clock:()=>at+4000,canWrite:()=>false});
 }
 for(const [name,change] of [['missing-capture',p=>{delete p.capturedAt;}],['null-capture',p=>{p.capturedAt=null;}],
  ['missing-observed',p=>{delete p.inputs.metrics.opportunityRadar.observedAt;}],['null-observed',p=>{p.inputs.metrics.opportunityRadar.observedAt=null;}]]){
  assert.deepEqual(fixture(name,change).research({day,until:at+4000,publicOnly:false}).rows,[],name);
 }
 const late=fixture('late-capture',p=>{p.capturedAt=at+2000;});
 assert.deepEqual(late.research({day,until:at+1000,publicOnly:false}).rows,[]);
 assert.equal(late.research({day,until:at+3000,publicOnly:false}).rows[0].events[0].knownAt,at+3000);
 const legacy=fixture('legacy-origin',p=>{delete p.inputs.metrics.opportunityRadar.rootSignalId;});
 const rows=legacy.research({day,until:at+4000,publicOnly:false}).rows;
 assert.equal(rows[0].events[0].rootSignalId,null);assert.equal(rows[0].events[0].firstDiscovery,null);
 assert.deepEqual(observationWindows(rows,{code:'600001',until:at+4000}).windows,[],'do not derive a missing identity from another same-stock event');
});
