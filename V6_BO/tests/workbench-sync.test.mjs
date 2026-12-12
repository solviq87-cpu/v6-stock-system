import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkbenchSync} from '../public/nova/workbench-sync.mjs';
import {defaultLayout,changeLayout} from '../public/nova/workbench-layout.mjs';

const copy=v=>structuredClone(v),a=defaultLayout('b'),b=changeLayout(a,{type:'resize',id:'market',w:12,h:2});
function fixture({supported=true,writable=true}={}){
 const store={layout:null,revision:0},writes=[];
 const api=async(path,options={})=>{
  assert.equal(path,'/api/config');
  if(options.method==='POST'){
   writes.push(copy(options.body));
   if(options.body.expectedRevision!==store.revision)throw Object.assign(Error('配置冲突'),{body:{code:'CONFIG_CONFLICT'}});
   store.layout=copy(options.body.workbenchLayout);store.revision++;
  }
  return {ok:true,revision:store.revision,writable,...(supported?{workbenchLayout:copy(store.layout)}:{})};
 };
 function client(){let local=copy(a),draft=false,applied=0,saved=0;const controller=new AbortController();
  const sync=createWorkbenchSync({api,role:()=> 'edit',signal:controller.signal,getLayout:()=>local,
   hasDraft:()=>draft,applyLayout:v=>{local=copy(v);applied++;draft=false;},markSaved:()=>{draft=false;saved++;}});
  return {sync,controller,get local(){return local;},set(v){local=copy(v);draft=true;},get applied(){return applied;},get saved(){return saved;}};
 }
 return {store,api,writes,client};
}
test('two mounted devices use the same CAS field and explicit readback; only layout metadata is sent',async()=>{
 const f=fixture(),first=f.client(),second=f.client();await first.sync.read({initial:true});await second.sync.read({initial:true});
 first.set({...b,secret:'not persisted',quoteAt:999});assert.equal(await first.sync.save(),true);
 assert.deepEqual(f.writes,[{workbenchLayout:b,expectedRevision:0}]);assert.deepEqual(f.store.layout,b);
 assert.equal(await second.sync.read({initial:true}),true);assert.deepEqual(second.local,b);
 assert.equal(second.sync.state.status,'synced');assert.equal(second.sync.state.revision,1);
});
test('a remote edit never overwrites a dirty draft and a CAS conflict is not retried',async()=>{
 const f=fixture(),first=f.client(),second=f.client();await first.sync.read();await second.sync.read();
 first.set(b);await first.sync.save();second.set(changeLayout(a,{type:'move',id:'risk',to:0}));const draft=copy(second.local);
 assert.equal(await second.sync.save(),false);assert.equal(f.writes.length,2);assert.deepEqual(second.local,draft);assert.equal(second.sync.state.status,'conflict');
 assert.equal(await second.sync.save(),false);assert.equal(f.writes.length,2,'no automatic retry with a new revision');
 await second.sync.read({apply:true});assert.deepEqual(second.local,b);assert.equal(second.sync.state.status,'synced');
});
test('unsupported, malformed or readonly configuration never causes a write or a false synced status',async()=>{
 const old=fixture({supported:false}),c=old.client();await c.sync.read();assert.equal(c.sync.state.status,'unsupported');assert.equal(await c.sync.save(),false);assert.equal(old.writes.length,0);
 const readOnly=fixture({writable:false}),r=readOnly.client();await r.sync.read();assert.equal(await r.sync.save(),false);assert.equal(readOnly.writes.length,0);
 let calls=0;const s=createWorkbenchSync({api:async()=>{calls++;},role:()=> 'view',getLayout:()=>a});await s.read();assert.equal(calls,0);assert.equal(s.state.status,'readonly');
 const malformed=createWorkbenchSync({api:async()=>({ok:true,revision:2,writable:true,workbenchLayout:{version:1,cards:[]}}),role:()=> 'edit',getLayout:()=>a});
 await malformed.read();assert.equal(malformed.state.status,'error');assert.equal(await malformed.save(),false);
});
test('readback mismatch cannot mark a write synced or consume edits made while saving',async()=>{
 let local=copy(a),calls=0,marked=0;
 const sync=createWorkbenchSync({api:async(path,opts={})=>{
  calls++;if(opts.method==='POST'){local=copy(b);return {ok:true,revision:1,writable:true,workbenchLayout:a};}
  return {ok:true,revision:calls===1?0:1,writable:true,workbenchLayout:calls===1?null:a};
 },role:()=> 'edit',getLayout:()=>local,markSaved:()=>{marked++;}});
 await sync.read();assert.equal(await sync.save(),true);assert.equal(sync.state.status,'draft');assert.equal(marked,0);assert.deepEqual(local,b);
 let gets=0;const mismatch=createWorkbenchSync({api:async(path,opts={})=>opts.method==='POST'?{ok:true,revision:1,writable:true,workbenchLayout:a}:
  {ok:true,revision:++gets===1?0:2,writable:true,workbenchLayout:gets===1?null:b},role:()=> 'edit',getLayout:()=>a,markSaved:()=>{throw Error('must not mark');}});
 await mismatch.read();assert.equal(await mismatch.save(),false);assert.equal(mismatch.state.status,'conflict');
});
test('stale reads and revoked sessions cannot publish a layout after the current read',async()=>{
 const pending=[];let local=a;const ctl=new AbortController();
 const sync=createWorkbenchSync({api:()=>new Promise(resolve=>pending.push(resolve)),role:()=> 'edit',signal:ctl.signal,getLayout:()=>local,applyLayout:v=>{local=v;},markSaved:()=>{}});
 const old=sync.read({initial:true});await Promise.resolve();const next=sync.read({force:true,initial:true});await Promise.resolve();
 pending[1]({ok:true,revision:2,writable:true,workbenchLayout:b});await next;
 pending[0]({ok:true,revision:1,writable:true,workbenchLayout:a});await old;assert.deepEqual(local,b);assert.equal(sync.state.revision,2);
 const revoke=sync.read({force:true});await Promise.resolve();ctl.abort();pending[2]({ok:true,revision:3,writable:true,workbenchLayout:a});await revoke;assert.deepEqual(local,b);assert.equal(sync.state.status,'readonly');
});
test('a renderer error cannot turn confirmed server persistence into a failed save',async()=>{
 const f=fixture();let local=copy(a);const sync=createWorkbenchSync({api:f.api,role:()=> 'edit',getLayout:()=>local,applyLayout:()=>{},markSaved:()=>{},onChange:()=>{throw Error('UI only');}});
 await sync.read();local=copy(b);assert.equal(await sync.save(),true);assert.equal(sync.state.status,'synced');assert.deepEqual(f.store.layout,b);
});
test('a clean device follows an invalidation, but the same revision cannot rewrite its layout',async()=>{
 const f=fixture(),other=f.client(),writer=f.client();
 await other.sync.read({initial:true});await writer.sync.read({initial:true});
 writer.set(b);assert.equal(await writer.sync.save(),true);
 await other.sync.read();assert.deepEqual(other.local,b);assert.equal(other.sync.state.status,'synced');
 f.store.layout=a;
 assert.equal(await other.sync.read(),false);assert.deepEqual(other.local,b);assert.equal(other.sync.state.writable,false);
});
