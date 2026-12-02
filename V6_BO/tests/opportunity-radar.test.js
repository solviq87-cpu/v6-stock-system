'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const {watchConditionAlert}=require('../src/core/watch-condition-alert');
const {createFastStockWatch}=require('../src/core/fast-stock-watch');
const base=Date.parse('2026-12-02T10:30:00+08:00'),day='2026-12-02';
const quote=now=>({code:'600001',name:'测试股',price:10,quoteAt:now-500,receivedAt:now,quoteSource:'tencent',quoteMode:'public-live-unverified',pct:0,canNotify:true,canTrade:true,volume:100});
const signal=now=>({...quote(now),ts:now,type:'趋势票',publicMarketDiscovery:true,signalId:'a'.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原策略条件',invalidWhen:'原条件不成立'});
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'radar-journal-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));let now=base;return {root,clock:()=>now,advance:n=>now+=n};}
test('original trigger identity and price survive restart, fresh quotes cannot revive withdrawn evidence',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});r.observe({signals:[signal(base)],quotes:[quote(base)]});
 let row=r.view({day,quotes:[quote(base)]}).items[0];assert.equal(row.rootSignalId,'a'.repeat(64));assert.equal(row.firstPrice,10);assert.equal(row.currentValid,true);assert.equal(row.currentDayChangePct,0);assert.equal(row.currentQuoteSource,'tencent');
 f.advance(1000);r.observe({signals:[signal(base)],quotes:[{...quote(f.clock()),price:11}],newsReview:()=>({status:'blocked'})});
 row=r.view({day,quotes:[quote(f.clock())]}).items[0];assert.equal(row.kind,'invalid');assert.equal(row.firstPrice,10);
 const again=createOpportunityRadar({...f,canWrite:()=>true});again.observe({signals:[signal(base)],quotes:[quote(f.clock())]});
 row=again.view({day,quotes:[quote(f.clock())]}).items[0];assert.equal(row.kind,'invalid');assert.equal(row.history.length,2);
 f.advance(16000);row=again.view({day,quotes:[quote(base)]}).items[0];assert.equal(row.currentPrice,null);assert.equal(row.currentValid,false);
});
test('watch prices and conditions stay private in the original journal, and equal state does not append',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true}),q=quote(base);
 const c={direction:'above',price:10.1,approachDistance:.2,expiresAt:base+60000};
 const event=watchConditionAlert({code:q.code,condition:c},q,{now:base});assert.equal(event.watchCondition.state,'near');
 const s={...signal(base),...event,signalId:'b'.repeat(64)};r.observe({signals:[s],quotes:[q]});
 assert.equal(r.view({day,quotes:[q]}).items.length,0);assert.equal(r.view({day,publicOnly:false,quotes:[q]}).items.length,1);
 assert.equal(watchConditionAlert({code:q.code,condition:c},q,{now:base,previous:r.watchState(q.code)}),null);
 r.observe({signals:[s],quotes:[q]});assert.equal(r.view({day,publicOnly:false,quotes:[q]}).items[0].history.length,1);
 const restarted=createOpportunityRadar({...f,canWrite:()=>true});assert.equal(restarted.watchState(q.code).state,'near');
 f.advance(2000);assert.equal(watchConditionAlert({code:q.code,condition:c},{...quote(f.clock()),price:10.2},{now:f.clock(),previous:restarted.watchState(q.code)}).watchCondition.state,'confirmed');
});
test('legacy watch rows survive editing and invalid user thresholds are rejected',t=>{
 const f=fixture(t),store=createFastStockWatch(path.join(f.root,'watch.json'));store.set('600001',true,'测试');assert.deepEqual(store.read(),[{code:'600001',name:'测试'}]);
 const c={direction:'below',price:10,approachDistance:0,expiresAt:base+60000};store.set('600001',true,'测试',c);assert.deepEqual(store.read()[0].condition,c);
 assert.throws(()=>store.set('600001',true,'测试',{...c,price:NaN}));assert.throws(()=>store.set('600001',true,'测试',{...c,expiresAt:8640000000000001}));store.set('600001',true,'测试');assert.deepEqual(store.read()[0].condition,c);
 store.set('600001',true,'测试',null);assert.equal(store.read()[0].condition,undefined);
});
test('the journal records score changes only across confirmed, comparable signals and archives the news veto',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 function observe(id,score,version,news='available'){
  f.advance(1000);
  const now=f.clock();
  r.observe({signals:[{...signal(now),signalId:id.repeat(64),strategyVersion:version,probKind:'score',prob:score}],
   quotes:[quote(now)],newsReview:()=>({status:news})});
  return r.view({day,quotes:[quote(now)]}).items[0].history.at(-1).eventTypes;
 }
 assert.deepEqual(observe('a',27,'v1'),['confirmed']);
 assert.deepEqual(observe('b',30,'v1'),['strengthened']);
 assert.deepEqual(observe('c',28,'v1'),['weakened']);
 assert.deepEqual(observe('d',20,'v2'),[]);
 assert.deepEqual(observe('e',10,'v2','blocked'),['risk','invalidated']);
 const reopened=createOpportunityRadar({...f,canWrite:()=>true});
 assert.deepEqual(reopened.view({day,quotes:[quote(f.clock())]}).items[0].history.at(-1).eventTypes,['risk','invalidated']);
});

test('same-state quotes update the displayed condition gap without rewriting the frozen event, and expiry invalidates a fresh quote',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true}),q=quote(base),c={direction:'above',price:10.1,approachDistance:.2,expiresAt:base+1000};
 const event=watchConditionAlert({code:q.code,condition:c},q,{now:base});r.observe({signals:[{...signal(base),...event}],quotes:[q]});
 f.advance(500);let row=r.view({day,publicOnly:false,quotes:[{...quote(f.clock()),price:10.05}]}).items[0];
 assert.equal(row.conditions[0].value,10.05);assert.equal(row.conditions[0].gap,-.05);assert.equal(row.history.length,1);assert.equal(row.firstPrice,10);
 f.advance(501);row=r.view({day,publicOnly:false,quotes:[{...quote(f.clock()),price:10.2}]}).items[0];
 assert.equal(row.kind,'invalid');assert.equal(row.stage,'失效');assert.equal(row.currentValid,false);
});

test('future signals and replayed identities cannot reconfirm a withdrawn opportunity after restart',t=>{
 const f=fixture(t),opts={...f,canWrite:()=>true},radar=createOpportunityRadar(opts);
 radar.observe({signals:[signal(base)],quotes:[quote(base)]});
 f.advance(1000);
 radar.observe({signals:[signal(base)],quotes:[quote(f.clock())],newsReview:()=>({status:'blocked'})});
 const restored=createOpportunityRadar(opts);
 f.advance(1000);
 for(const ts of [base,base+3000,Number.MAX_SAFE_INTEGER]){
  restored.observe({signals:[{...signal(ts),signalId:'b'.repeat(64)}],quotes:[quote(f.clock())]});
  assert.equal(restored.view({day}).items[0].kind,'invalid');
 }
 restored.observe({signals:[{...signal(f.clock()),signalId:'c'.repeat(64)}],quotes:[quote(f.clock())]});
 assert.equal(restored.view({day}).items[0].currentValid,true);
});

test('a delayed batch keeps the newer price and a read-only instance reports no committed event',t=>{
 const f=fixture(t),r=createOpportunityRadar({...f,canWrite:()=>true});
 r.observe({signals:[signal(base)],quotes:[quote(base)]});
 f.advance(2000);
 r.observe({signals:[signal(f.clock())],quotes:[{...quote(f.clock()),price:11}]});
 r.observe({signals:[signal(base)],quotes:[quote(base)]});
 const row=r.view({day}).items[0];
 assert.equal(row.currentPrice,11);
 assert.equal(row.currentValid,true);
 const replica=createOpportunityRadar(f);
 assert.equal(replica.observe({signals:[{...signal(f.clock()),retracted:true}],quotes:[quote(f.clock())]}),false);
});

test('unknown operator names stay unknown',()=>{
 const {conditionView}=require('../src/server/opportunity-radar');
 for(const operator of ['constructor','toString','hasOwnProperty','?']){
  assert.equal(conditionView({value:1,threshold:1,source:'test',updatedAt:base,operator},base).satisfied,null);
 }
});
