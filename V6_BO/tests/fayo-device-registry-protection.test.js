'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
function take(name){const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}',start);assert.ok(start>=0&&end>start);return source.slice(start,end+2);}
function run(devices,{save=true,view={}}={}){
 const logs=[],state={accessSecret:{devices:structuredClone(devices),view:{devices:structuredClone(view)},revoked:{}},SYSTEM_FP:new Set(['FPUBLISH01']),DEVICE_GRACE_MS:86400000,structuredClone,
  console:{log:v=>logs.push(v),error:()=>{}},Date};
 state._revokedBag=()=>state.accessSecret.revoked;
 state.saveAccessOrRestore=before=>{if(!save)state.accessSecret=before;return save;};
 const context=vm.createContext(state),result=vm.runInContext(take('compactDeviceRegistry')+'\ncompactDeviceRegistry()',context);
 return {state,result,logs};
}
test('real fingerprints and restored real records survive every verification-looking name',()=>{
 const rows={};for(const [i,name] of ['verify-phone','my hp-route-probe phone','kline-verify Alice','发布校验我的手机'].entries())rows['device'+i]={name,fp:'real-'+i,ts:i,restored:i===0};
 const r=run(rows);assert.deepEqual(r.state.accessSecret.devices,rows);assert.deepEqual(r.state.accessSecret.revoked,{});assert.equal(r.logs.length,0);
});
test('only explicit isolated records and no-fingerprint restored placeholders are removed',()=>{
 const rows={normal:{name:'verify user',fp:'FAYO_QA_DESKTOP'},restored:{restored:true},isolated:{fp:'FAYO_QA_MOBILE',acceptance:{schemaVersion:1,kind:'isolated-fixture',fp:'FAYO_QA_MOBILE'}},mismatch:{fp:'real',acceptance:{schemaVersion:1,kind:'isolated-fixture',fp:'FAYO_QA_MOBILE'}},system:{restored:true,fp:'FPUBLISH01'}};
 const r=run(rows);assert.equal(r.result.edit,2);assert.deepEqual(Object.keys(r.state.accessSecret.devices).sort(),['mismatch','normal','system']);assert.ok(r.state.accessSecret.revoked.restored);assert.ok(r.state.accessSecret.revoked.isolated);
 assert.match(r.logs[0],/before 5, after 3; restored 1, isolated 1, duplicate 0/);assert.doesNotMatch(r.logs[0],/FAYO_QA|verify user|FPUBLISH01/);
});
test('duplicate compaction retains latest owner record without touching archived credentials, original revocation and 24h grace',()=>{
 const r=run({old:{fp:'phone',ts:1},latest:{fp:'phone',ts:2}},{view:{viewer:{fp:'phone',ts:3}}});assert.deepEqual(Object.keys(r.state.accessSecret.devices),['latest']);assert.deepEqual(Object.keys(r.state.accessSecret.view.devices),['viewer']);assert.ok(r.state.accessSecret.revoked.old.graceUntil>Date.now()+86000000);assert.equal(r.result.view,undefined);
});
test('failed compaction persistence restores the complete old authority state',()=>{
 const rows={old:{fp:'same',ts:1},new:{fp:'same',ts:2},placeholder:{restored:true}};const r=run(rows,{save:false});assert.deepEqual(r.state.accessSecret.devices,rows);assert.deepEqual(r.state.accessSecret.revoked,{});assert.equal(r.result.edit,0);assert.deepEqual(r.logs,[]);
});
test('only an isolated server can issue acceptance metadata; client naming alone cannot',()=>{
 const issue=take('issueDevice');for(const isolated of [false,true]){
  let token=0;const state={accessSecret:{devices:{},revoked:{}},process:{env:{V6_ISOLATED_BOOT_SMOKE:isolated?'1':'0'}},structuredClone,Date,mkDeviceToken:()=>String(++token),devDigest:x=>x,DEVICE_GRACE_MS:86400000,saveAccessOrRestore:()=>true};state._revokedBag=()=>state.accessSecret.revoked;
  vm.runInNewContext(issue+"\nissueDevice({fp:'FAYO_QA_DESKTOP',name:'verify-phone',acceptance:{kind:'isolated-fixture'}},'edit')",state);assert.equal(Boolean(state.accessSecret.devices['1'].acceptance),isolated);
 }
});
