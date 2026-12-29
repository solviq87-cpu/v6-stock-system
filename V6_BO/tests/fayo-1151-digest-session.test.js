'use strict';
// SITE02 REPORT09. Exercise the native session and client together. These
// responses and the device are in memory. No connection leaves the test.
const test=require('node:test'),assert=require('node:assert/strict');
const state='/api/state',digest='/api/mobile-digest',archive=digest+'?scope=close&day=2026-12-29';
const owner={sessionRole:'edit',authenticated:true};
async function setup(t){
 const {createTianshuSession}=await import('../public/nova/tianshu-session.mjs');
 const names=['document','window','localStorage','location','fetch'];
 const prior=new Map(names.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 t.after(()=>{for(const [key,d]of prior)d?Object.defineProperty(globalThis,key,d):delete globalThis[key];});
 return ()=>{
  const entries=new Map([['qd_device','fixture-device'],['qd_role','edit']]),tasks=[],redirects=[];
  globalThis.localStorage={getItem:k=>entries.get(k)||null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)};
  globalThis.location={origin:'https://session.invalid',replace:v=>redirects.push(v)};
  globalThis.document={body:{textContent:'prior private view',append(){}},createElement(){return {};}};
  globalThis.window={localStorage,addEventListener(){}};
  globalThis.fetch=async(url,options)=>new Promise(resolve=>tasks.push((status,value)=>resolve({
   ok:status>=200&&status<300,status,json:async()=>{if(value===undefined)throw SyntaxError('bad json');return value;}
  })));
  const session=createTianshuSession();
  const read=path=>session.api(path).then(value=>({value}),e=>({error:e.name}));
  const check=(retired,device=retired?undefined:'fixture-device')=>{
   assert.deepEqual(redirects,retired?['/nova/index.html?fayoReturn=tianshu']:[]);
   assert.equal(document.body.textContent==='prior private view',!retired&&device==='fixture-device');
   assert.equal(entries.get('qd_device'),device);
   assert.equal(entries.has('qd_role'),!retired);
  };
  return {read,check,tasks,entries};
 };
}
test('SITE02 a refused state or ordinary digest retires the old owner, including business-error envelopes',async t=>{
 const fixture=await setup(t);
 for(const path of [digest,state,digest+'?t=1'])for(const [status,value]of [
  [200,{...owner,sessionRole:'view'}],[200,{...owner,authenticated:false}],[200,{...owner,readOnly:true}],
  [200,{...owner,denied:true}],[200,{...owner,locked:true,readOnly:true}],[200,{ok:false,denied:true}],
  [403,{ok:false,denied:true}],[403,{locked:true,needPassword:true}],[401,undefined]]){
  const x=fixture(),read=x.read(path);x.tasks[0](status,value);
  assert.ok((await read).error);x.check(true);
  assert.equal((await x.read(state)).error,'AbortError');
  assert.equal(x.tasks.length,1);x.check(true);
 }
});
test('SITE02 late successes cannot restore a retired session, late denials cannot clear a replacement device',async t=>{
 const fixture=await setup(t);
 for(const path of [state,digest])for(const order of ['late-success','late-denial','changed']){
  const y=fixture(),a=y.read(path),b=y.read(path===state?digest:state);
  y.tasks[1](200,order==='late-success'?{...owner,readOnly:true}:owner);
  const second=await b;
  if(order==='late-success')assert.equal(second.error,'AbortError');else assert.deepEqual(second.value,owner);
  if(order==='changed')y.entries.set('qd_device','replacement-device');
  y.tasks[0](200,order==='late-success'?owner:{...owner,authenticated:false});
  assert.equal((await a).error,'AbortError');
  if(order==='changed')y.check(false,'replacement-device');else y.check(true);
 }
});
test('SITE02 a temporary failure is isolated, a dated close has its own read-only contract',async t=>{
 const fixture=await setup(t);
 for(const [path,status,value]of [[state,503,{ok:false}],[digest,503,undefined],[digest,200,{}],
  [digest,200,undefined],[digest,429,{ok:false}],[state,502,{ok:false}],[digest,200,{sessionRole:'edit'}],
  ['/api/paper',403,{denied:true}]]){
  const y=fixture(),first=y.read(path);y.tasks[0](status,value);
  assert.ok((await first).error);y.check(false);
  const next=y.read(digest);y.tasks[1](200,owner);
  assert.deepEqual((await next).value,owner);y.check(false);
 }
 const y=fixture(),first=y.read(archive);
 const dated={ok:true,source:'dated-close-digest',historicalOnly:true,sessionRole:'edit'};
 y.tasks[0](200,dated);assert.deepEqual((await first).value,dated);y.check(false);
 const downgraded=y.read(archive);
 y.tasks[1](200,{...dated,sessionRole:'view'});
 assert.ok((await downgraded).error);y.check(true);
});
test('SITE02 a read-only handoff never enters the owner shell',async()=>{
 const {returnToTianshu}=await import('../public/nova/tianshu-session.mjs');
 const url='https://session.invalid/nova/index.html?fayoReturn=tianshu';
 for(const flag of ['readOnly','invalid','needAuth'])assert.equal(returnToTianshu({url,
  snapshot:{...owner,[flag]:true},replace:()=>assert.fail('no navigation on denial')}),false);
});
