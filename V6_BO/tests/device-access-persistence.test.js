'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const start=source.indexOf('function saveAccessOrRestore(previousAccess) {');
const end=source.indexOf('// ── 所有者会话',start);
assert.ok(start!==-1&&end>start,'must contain persist rollback helper');
function harness(initial,save){
  const ctx={accessSecret:structuredClone(initial),saveAccess:save};
  vm.createContext(ctx);
  vm.runInContext(source.slice(start,end)+'\nthis.commit=saveAccessOrRestore;',ctx);
  return ctx;
}
test('access state is reverted exactly if atomic save fails',()=>{
  const original={devices:{edit:{ts:1}},view:{devices:{viewer:{ts:2}}},revoked:{old:3}};
  const ctx=harness(original,()=>false);
  ctx.accessSecret.devices={};ctx.accessSecret.view.devices={};ctx.accessSecret.revoked.new=4;
  assert.equal(ctx.commit(structuredClone(original)),false);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.accessSecret)),original);
});
test('successful device commit retains changed state',()=>{
  const ctx=harness({devices:{one:{}}},()=>true);
  const original=structuredClone(ctx.accessSecret);
  delete ctx.accessSecret.devices.one;
  assert.equal(ctx.commit(original),true);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.accessSecret.devices)),{});
});
test('manual revoke and prune use durable commit before SSE/session invalidation',()=>{
  const revoke=source.slice(source.indexOf("if (p === '/api/lock/revoke'"),source.indexOf("if (p === '/api/lock/devices' && req.method === 'POST')"));
  const prune=source.slice(source.indexOf("if (p === '/api/lock/devices' && req.method === 'POST')"),source.indexOf("if (p === '/api/auth/code'"));
  for(const block of [revoke,prune]){
    assert.ok(block.indexOf('saveAccessOrRestore(')>=0);
    assert.ok(block.indexOf('saveAccessOrRestore(')<block.indexOf('closeRevokedSseConnections()'));
  }
  assert.match(prune,/revokeEditSessionsForDevices\(prunedEditDigests\)/);
  assert.match(prune,/if \(removed\) closeRevokedSseConnections\(\)/);
});

test('manual cleanup removes stale and duplicate grants exactly once after durable save',()=>{
 const block=source.slice(source.indexOf("if (p === '/api/lock/devices' && req.method === 'POST')"));
 const run=env=>vm.runInNewContext('(()=>{'+block.slice(0,block.indexOf('\n  }')+4)+'})()', {structuredClone,...env});
 const now=Date.now(),fresh={ts:now,fp:'same'},old={ts:now-31*86400000,fp:'old'};
 const SYSTEM_FP=new Set(require('../src/core/maintenance-fingerprints'));
 const maintenance={ts:now-365*86400000,fp:'FPUB_SYNC02',role:'edit'};
 const store={devices:{fresh,old,maintenance,earlier:{ts:now-10000,fp:'same'}},view:{devices:{archived:fresh}},revoked:{}};
 const events=[];
 let save=false;
 const env={SYSTEM_FP,p:'/api/lock/devices',req:{method:'POST'},res:{},authInput:{confirm:true},body:JSON.stringify({action:'prune',days:30,confirm:true}),
  isEditorReq:()=>true,_clampInt:x=>x,accessSecret:store,_revokedBag:()=>store.revoked,
  saveAccessOrRestore:before=>{if(!save)Object.assign(store,before);else events.push('saved');return save;},
  revokeEditSessionsForDevices:keys=>events.push(...keys),
  closeRevokedSseConnections:()=>events.push('close'),json:(_,data)=>data};
 const before=structuredClone(store);
 assert.equal(run(env).ok,false);
 assert.deepEqual(store,before);
 assert.deepEqual(events,[]);
 save=true;
 assert.equal(run(env).removed,2);
 assert.deepEqual(events,['saved','old','earlier','close']);
 assert.deepEqual(Object.keys(store.devices),['fresh','maintenance']);
 assert.deepEqual(store.devices.maintenance,maintenance);
 assert.deepEqual(Object.keys(store.view.devices),['archived']);
 assert.equal(run(env).removed,0);
 assert.deepEqual(Object.keys(store.revoked).sort(),['earlier','old']);
});
