'use strict';
const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
test('no old viewer-idle setting, timer or token refresh path remains',()=>{
  assert.doesNotMatch(src,/viewIdleHours|expireIdleViewDevices|viewIdleKeys|_viewSessionDevices/);
});

test('account recovery readout rejects unknown or contradictory bindings without exposing a full phone',()=>{
 const ui=fs.readFileSync(path.join(__dirname,'../public/nova/operations.js'),'utf8');
 const begin=ui.indexOf('function recoveryReadout(');
 assert.ok(begin>=0);
 const read=vm.runInNewContext(ui.slice(begin,ui.indexOf('\n}',begin)+2)+';recoveryReadout');
 const masked='155******03',phone={ok:true,bound:true,masked,ownershipVerified:false},identity={hasBoundPhone:true,boundPhone:masked};
 assert.equal(read(phone,identity),masked);
 for(const ownershipVerified of [true,null,'false',0,undefined]){
   assert.equal(read({...phone,ownershipVerified},identity),null);
   assert.equal(read({...phone,bound:false,masked:null,ownershipVerified},{hasBoundPhone:false,boundPhone:null}),null);
 }
 assert.equal(read({...phone,bound:false,masked:null},{hasBoundPhone:false,boundPhone:null}),'未绑定');
 for(const raw of [null,undefined,'15500000003','155*03','155******03 extra','',42]){
   assert.equal(read({...phone,masked:raw},{...identity,boundPhone:raw}),null);
 }
 assert.equal(read({...phone,bound:undefined},identity),null);
 assert.equal(read(phone,{...identity,hasBoundPhone:false}),null);
 assert.equal(read(phone,{...identity,boundPhone:'155******04'}),null);
});

test('C15 reports the owner device timestamp without inferring stale viewer deadlines',async()=>{
 const {deviceTiming}=await import('../public/nova/device-timing.mjs');
 const now=Date.now(),edit={role:'edit',ts:now,id:'aceab123'};
 const check=(row,idleAsOf=now)=>deviceTiming(row,{idleAsOf},now).valid;
 assert.equal(check(edit),true);
 for(const hours of [23.99,24,24.1,72])assert.equal(check({...edit,ts:now-hours*3600000}),true);
 for(const row of [{...edit,role:'view'},{...edit,role:'guest'},{...edit,idleLeftHours:1},{...edit,ts:null},{...edit,ts:now+1}])
   assert.equal(check(row),false);
 assert.equal(check(edit,now+1),false);
});
