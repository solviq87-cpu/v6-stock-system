'use strict';
const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const m=src.match(/function viewIdleKeys\(devs, now, idleMs, opts\) \{[\s\S]*?\n\}/);
assert.ok(m,'must find idle logic');
const fn=vm.runInNewContext('('+m[0]+')');const H=3600000;
test('23h59m59s 不过期',()=>assert.deepEqual(Array.from(fn({a:{ts:1000}},1000+24*H-1000,24*H)),[]));
test('恰好24h过期',()=>assert.deepEqual(Array.from(fn({a:{ts:1000}},1000+24*H,24*H)),['a']));
test('跨周末同样按24h清理',()=>{const fri=Date.parse('2026-11-06T18:00:00+08:00');assert.deepEqual(Array.from(fn({a:{ts:fri}},fri+24*H,24*H)),['a']);});
test('有效访问刷新后不清理',()=>assert.deepEqual(Array.from(fn({a:{ts:1000+23*H}},1000+24*H,24*H)),[]));
test('非法时间戳跳过，多个设备分别判断',()=>assert.deepEqual(Array.from(fn({bad:{ts:0},old:{ts:1000},new:{ts:1000+23*H}},1000+24*H,24*H)),['old']));
test('服务端统计和前端均使用小时而非交易日',()=>{assert.match(src,/idleLeftHours = Math\.max/);assert.match(src,/const idleAsOf = Date\.now\(\)/);assert.match(src,/idleAsOf - v\.ts/);assert.match(src,/idleAsOf - it\.ts/);const app=fs.readFileSync(path.join(__dirname,'../public/assets/app.js'),'utf8');assert.match(app,/idleLeftHours/);assert.match(app,/小时后自动清理/);});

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

test('C15核对全部只读计时，不把编辑、不适用或空行算成实值',async()=>{
 const {validateCardPayload}=await import('../public/nova/muse-closure-batch3.mjs');
 const now=Date.now(),edit={role:'edit',ts:now,id:'aceab123'},
  view={role:'view',ts:now-86400000,id:'defca123',idleLeftHours:0};
 const check=(items,at=now)=>validateCardPayload('C15',{'/api/lock/devices':{
  ok:true,items,idleAsOf:at,viewIdleHours:24}},{role:'edit',now}).fields.find(f=>f.path==='items[].idleLeftHours').state;
 assert.equal(check([edit,view]),'ok');
 assert.equal(check([edit]),'missing');
 assert.equal(check([view,{...view,id:'abcdef64',idleLeftHours:null}]),'missing');
 assert.equal(check([view,{...view,id:'abcdef64',idleLeftHours:1}]),'invalid');
 assert.equal(check([view],now+1000),'invalid');
 assert.equal(check([{...view,ts:view.ts+1,idleLeftHours:1}]),'ok');
 assert.equal(check([{...edit,idleLeftHours:24},view]),'invalid');
});
