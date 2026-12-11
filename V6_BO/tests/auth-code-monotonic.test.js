'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const path=require('node:path'),{createRequire}=require('node:module');
const file=require.resolve('./auth-code-boundary.test'),raw=fs.readFileSync(file,'utf8');
const boundary=raw.indexOf("\ntest('authorization code has one original");
assert.ok(boundary>raw.indexOf('function fixture(){'),'actual original fixture definitions');
const holder={exports:{}};
new Function('require','module','exports','__filename','__dirname',raw.slice(0,boundary)+'\nmodule.exports=fixture;')(
 createRequire(file),holder,holder.exports,file,path.dirname(file));
const fixture=holder.exports;
test('frozen and slow wall clocks cannot extend device authorization beyond elapsed five minutes',()=>{
 for(const wallElapsed of [0,75000]){
  const f=fixture(),issued=f.issue('view');f.at+=wallElapsed;f.monotonic=300000;
  assert.equal(f.outbox[0].guard.isCurrent(),false);
  assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
 }
});
test('an observed intermediate wall rollback permanently invalidates the device code',()=>{
 const f=fixture(),issued=f.issue();f.at+=120000;f.monotonic=120000;
 assert.equal(f.outbox[0].guard.isCurrent(),true);f.at-=60000;f.monotonic++;
 assert.equal(f.outbox[0].guard.isCurrent(),false);
 f.at+=60001;f.monotonic++;assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
});
test('observed expiry cannot revive after the wall clock returns below the deadline',()=>{
 const f=fixture(),issued=f.issue();f.at+=300000;
 assert.equal(f.outbox[0].guard.isCurrent(),false);f.at--;
 assert.equal(f.outbox[0].guard.isCurrent(),false);
 assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
});
test('invalid or regressed monotonic readings irreversibly invalidate an issued code',()=>{
 for(const invalid of [NaN,Infinity,-1,9]){
  const f=fixture();f.monotonic=10;const issued=f.issue();f.monotonic=invalid;
  assert.equal(f.outbox[0].guard.isCurrent(),false);f.monotonic=11;
  assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
 }
});
test('invalid clocks never issue or dispatch device authorization',()=>{
 for(const kind of ['wall','monotonic']){
  const f=fixture();if(kind==='wall')f.at=NaN;else f.monotonic=NaN;
  assert.equal(f.issue().ok,false);assert.equal(f.outbox.length,0);assert.equal(f.devices,0);
 }
});
test('a wall-clock forward jump followed by freezing cannot extend a fresh device code',()=>{
 const f=fixture();f.issue();f.at+=86400000;f.monotonic=1;const issued=f.issue();
 f.monotonic=300001;assert.equal(f.outbox.at(-1).guard.isCurrent(),false);
 assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
});
test('authorization checks cannot finish past the original elapsed deadline',()=>{
 const f=fixture(),issued=f.issue();f.beforeIssuerCheck=()=>{f.monotonic=300000;};
 assert.equal(f.outbox[0].guard.isCurrent(),false);
 assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
});
test('a failed device save preserves only the original unexpired deadline',()=>{
 const f=fixture(),issued=f.issue();f.failSave=true;f.monotonic=299999;
 assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.context.codes.has(issued.code),true);
 f.failSave=false;f.monotonic=300000;
 assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
});
test('fractional monotonic intervals are not discarded before the deadline',()=>{
 const f=fixture(),issued=f.issue();
 for(let i=1;i<=2501;i++){f.monotonic=i*0.4;assert.equal(f.outbox[0].guard.isCurrent(),true);}
 f.monotonic=300000;assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
});
test('a clock failure during the final reply boundary cannot revive a device code',()=>{
 for(const final of [NaN,-1,300000]){
  const f=fixture(),issued=f.issue(),base=f.at;let reads=0;
  f.context.Date.now=()=>++reads===4?(Number.isNaN(final)?NaN:base+final):base;
  assert.equal(f.outbox[0].guard.isCurrent(),false);
  assert.equal(f.outbox[0].guard.isCurrent(),false);
  assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
 }
});
test('a throwing monotonic reading revokes the code even after clock recovery',()=>{
 const f=fixture(),issued=f.issue();
 Object.defineProperty(f,'monotonic',{get(){throw Error('synthetic clock unavailable');},configurable:true});
 assert.equal(f.outbox[0].guard.isCurrent(),false);
 Object.defineProperty(f,'monotonic',{value:1,writable:true,configurable:true});
 assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
});
test('temporary configuration verification failure preserves an otherwise current grant',()=>{
 const f=fixture(),issued=f.issue();
 f.context.userConfigStore.verify=()=>{throw Error('synthetic configuration unavailable');};
 assert.equal(f.outbox[0].guard.isCurrent(),false);
 assert.equal(f.context.codes.has(issued.code),true);
 f.context.userConfigStore.verify=()=>f.revision;
 assert.equal(f.redeem(issued.code).ok,true);assert.equal(f.devices,1);
});
