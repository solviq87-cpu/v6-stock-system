import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTianshuSession,TIANSHU_AUTH_ENTRY} from './base/V6_BO/public/nova/tianshu-session.mjs';
import {getSession,saveSession} from './base/V6_BO/public/nova/client.js';
function setup(reply){
 const values=new Map(),requests=[],redirected=[],listeners=new Map(),buttons=[];
 globalThis.localStorage={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k)};
 globalThis.window={localStorage,addEventListener:(k,v)=>listeners.set(k,v)};
 globalThis.document={body:{textContent:'private fixture',append:el=>buttons.push(el)},createElement:()=>({})};
 globalThis.location={origin:'http://127.0.0.1',replace:path=>redirected.push(path),reload:()=>redirected.push('reload')};
 saveSession('old-local-fixture','edit');
 globalThis.fetch=async(url,options)=>{
  assert.equal(url.origin,location.origin);
  requests.push([url.pathname,options.method]);
  if(url.pathname==='/api/lock/status'||url.pathname==='/api/state')return Response.json(reply);
  throw Error('Unexpected request');
 };
 const session=createTianshuSession();
 return {session,requests,redirected,values,listeners,buttons};
}
const owner={role:'edit',local:false,hasPassword:true};
for(const [reason,response]of Object.entries({
 revoked:{...owner,role:null},retiredViewer:{...owner,role:'view'},missingRole:{local:false,hasPassword:true},
 localFallback:{...owner,local:true},missingLocal:{role:'edit',hasPassword:true},
 missingPassword:{...owner,hasPassword:false}
})){
 test('HTTP 200 lock status retires old DOM and refuses a later write when '+reason,async()=>{
  const {session,requests,redirected,values}=setup(response);
  await assert.rejects(session.api('/api/lock/status'),{name:'AbortError'});
  assert.equal(getSession(),'');assert.equal(values.size,0);assert.notEqual(document.body.textContent,'private fixture');
  assert.deepEqual(redirected,[TIANSHU_AUTH_ENTRY]);
  await assert.rejects(session.api('/api/holdings',{method:'POST',body:{}}),{name:'AbortError'});
  assert.deepEqual(requests,[['/api/lock/status','GET']]);
 });
}
for(const [reason,response]of Object.entries({downgrade:{sessionRole:'view',authenticated:true},unconfirmed:{sessionRole:'edit',authenticated:false},missing:{}})){
 test('HTTP 200 state isolates the old view when '+reason,async()=>{
  const {session,requests,redirected}=setup(response);
  await assert.rejects(session.api('/api/state'),{name:'AbortError'});
  assert.equal(getSession(),'');assert.notEqual(document.body.textContent,'private fixture');
  assert.deepEqual(redirected,[TIANSHU_AUTH_ENTRY]);
  assert.deepEqual(requests,[['/api/state','GET']]);
 });
}
test('a valid owner in the same session remains active',async()=>{
 const {session,redirected}=setup(owner);
 assert.deepEqual(await session.api('/api/lock/status'),owner);
 assert.equal(getSession(),'old-local-fixture');assert.deepEqual(redirected,[]);
});
test('a cross-tab owner replacement supersedes a held stale denial without deleting the new credential or replaying a write',async()=>{
 const {session,requests,listeners,redirected,buttons}=setup(owner);
 let release;
 globalThis.fetch=async(url,opts)=>{requests.push([url.pathname,opts.method]);return new Promise(r=>release=r)};
 const held=session.api('/api/lock/status');
 saveSession('next-local-fixture','edit');
 listeners.get('storage')({storageArea:localStorage,key:'qd_device'});
 release(Response.json({...owner,role:null}));
 await assert.rejects(held,{name:'AbortError'});
 await assert.rejects(session.api('/api/holdings',{method:'POST',body:{}}),{name:'AbortError'});
 assert.equal(getSession(),'next-local-fixture');assert.notEqual(document.body.textContent,'private fixture');
 assert.deepEqual(redirected,[]);assert.equal(buttons.length,1);
 assert.deepEqual(requests,[['/api/lock/status','GET']]);
});
