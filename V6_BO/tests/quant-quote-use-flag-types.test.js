'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {quoteUseEligibility:use,quoteObservationView:view,quoteSnapshotFields:snapshot}=require('../src/core/quote-observation-view');
const {watchConditionAlert}=require('../src/core/watch-condition-alert');
const {applyWatch}=require('../src/core/opportunity-watch');
const fs=require('node:fs'),path=require('node:path');
const {buildAccountEquityEvidence}=require('../src/core/account-equity-evidence');
const {fixture}=require('./helpers/account-equity-fixture');
const now=Date.parse('2026-12-03T10:00:00+08:00');
const quote=()=>({code:'600000',name:'隔离用途合同夹具',price:11,quoteAt:now-1000,receivedAt:now,quoteSource:'tencent',quoteMode:'public-live-unverified',canTrade:true,canNotify:true});
const item={code:'600000',condition:{direction:'above',price:10,approachDistance:1,expiresAt:now+60000}};
for(const [field,value]of [['suspended','true'],['suspended',1],['suspended',null],['tradable','false'],['tradable',0],['tradable',null],['simulated','false'],['readOnlyBackup',0],['imported','true'],['fixture',null],['mock',1],['synthetic','false'],['canTrade','false'],['canTrade',1],['canTrade',null]])test('nonboolean '+field+'='+JSON.stringify(value)+' cannot grant quote use or original watch alert',()=>{
 const q={...quote(),[field]:value};
 for(const input of [q,{...quote(),...snapshot(q)}]){
  assert.equal(use(input,now).canTrade,false);assert.equal(use(input,now).canNotify,false);assert.equal(watchConditionAlert(item,input,{now}),null);
  assert.equal(view(input,now).quoteAt,q.quoteAt);assert.equal(view(input,now).quoteSource,q.quoteSource);assert.equal(input.price,q.price);
 }
});
for(const value of ['false',0,null])test('malformed notification permission '+JSON.stringify(value)+' blocks only its use',()=>{
 const q={...quote(),canNotify:value};
 for(const input of [q,{...quote(),...snapshot(q)}]){assert.equal(use(input,now).canNotify,false);assert.equal(use(input,now).canTrade,true);assert.equal(watchConditionAlert(item,input,{now}),null);}
});
for(const flag of ['sourceConflict','quoteSourceConflict','conflict'])for(const value of ['true','false',1,0,null])
test('malformed original conflict '+flag+'='+JSON.stringify(value)+' survives snapshot and blocks actual watch',()=>{
 const row={...quote(),[flag]:value};
 for(const q of [row,{...quote(),...snapshot(row)}]){
  assert.equal(use(q,now).canTrade,false);assert.equal(use(q,now).canNotify,false);
  assert.equal(watchConditionAlert(item,q,{now}),null);assert.equal(q.price,11);
  assert.equal(view(q,now).quoteAt,now-1000);assert.equal(view(q,now).quoteSource,'tencent');
 }
});
test('typed positive and negative declarations, omitted legacy flags and all existing lawful source labels remain compatible',()=>{
 for(const quoteSource of ['tencent','eastmoney','sina','ths']){
  const q={...quote(),quoteSource,simulated:false,readOnlyBackup:false,imported:false,fixture:false,mock:false,synthetic:false,suspended:false,tradable:true,sourceConflict:false,quoteSourceConflict:false,conflict:false};
  assert.equal(use(q,now).canTrade,true);assert.equal(use(q,now).canNotify,true);assert.ok(watchConditionAlert(item,q,{now}));
 }
 const q=quote();delete q.canNotify;assert.equal(use(q,now).canNotify,true);
 assert.equal(use({...q,canNotify:false},now).canTrade,true);assert.equal(use({...q,canNotify:false},now).canNotify,false);
 assert.equal(use({...q,canTrade:undefined},now).canTrade,false,'no positive trade permission is invented');
 for(const patch of [{suspended:true},{tradable:false},{imported:true},{canTrade:false}])assert.equal(use({...quote(),...patch},now).canNotify,false);
});
test('the original watch state ends immediately on malformed status without losing the read-only source quote',()=>{
 const w={scope:'stock',target:'600000',metric:'price',op:'>=',value:10,band:0,seconds:0,end:now+60000,rearm:true,states:{},sequence:0,log:[]};
 const context={now,focus:new Set(),candidates:new Set(),duplicates:new Set(),full:true};
 applyWatch(w,[quote()],context);assert.equal(w.states['600000'].phase,'active');assert.equal(w.log.at(-1).kind,'entered');
 const q={...quote(),quoteAt:now,receivedAt:now,suspended:'true'};applyWatch(w,[q],context);
 assert.equal(Object.hasOwn(w.states,'600000'),false);assert.equal(w.log.at(-1).kind,'blocked');assert.equal(q.price,11);assert.equal(q.quoteAt,now);
});
test('original 15-second equality and next-millisecond rejection remain exact',()=>{
 assert.equal(use({...quote(),quoteAt:now-15000},now).canNotify,true);
 assert.equal(use({...quote(),quoteAt:now-15001},now).canNotify,false);
 assert.equal(use({...quote(),quoteAt:now+1},now).canNotify,false);
});
test('original private account consumer marks malformed status unknown while preserving the observed price and authority',t=>{
 const f=fixture(t);f.buy();const authority=path.join(f.root,'authority.json'),before=fs.readFileSync(authority,'utf8');
 const observe=extra=>buildAccountEquityEvidence({book:f.service.read(),accountId:'pool',quotes:{600000:f.quote('600000',11,extra)},now:f.now});
 assert.equal(observe({}).equity,100095);
 for(const extra of [{suspended:'true'},{tradable:'false'},{imported:'true'},{canTrade:null}]){
  const result=observe(extra);assert.equal(result.equity,null,JSON.stringify(extra));
  assert.equal(result.positions[0].quote.observedPrice,11);
  assert.equal(result.positions[0].quote.quoteAt,f.now);
 }
 assert.equal(observe({canNotify:'false'}).equity,100095,'invalid notification permission cannot erase a separately usable valuation');
 assert.equal(fs.readFileSync(authority,'utf8'),before);
});
test('a delayed provider alias or malformed delay flag vetoes publication, snapshots and watch alerts',()=>{
 const {baseQuoteEligibility}=require('../src/core/quote-observation-view');
 for(const patch of [{source:'tencent-delayed'}, {source:'Tencent:delay'}, {source:'tencent/delayed'},{source:' tencent-delayed '},
  {source:'tencent.delay'},{source:'tencent delayed'},{delayed:'true'}, {isDelayed:1}, {delayed:null}]){
  const q={...quote(),...patch};
  for(const input of [q,{...quote(),...snapshot(q)}]){
   assert.equal(watchConditionAlert(item,input,{now}),null,JSON.stringify(patch));
   assert.equal(use(input,now).canTrade,false);
   assert.equal(use(input,now).canNotify,false);
   assert.equal(baseQuoteEligibility(input,now).screeningEligible,false);
   assert.equal(view(input,now).quoteAt,q.quoteAt);
  }
 }
 for(const patch of [{delayed:false,isDelayed:false},{source:'eastmoney-delayed',fundsSource:'eastmoney-delayed'}]){
  const q={...quote(),...patch};
  assert.ok(watchConditionAlert(item,q,{now}));
  assert.equal(baseQuoteEligibility(q,now).screeningEligible,true);
 }
});
