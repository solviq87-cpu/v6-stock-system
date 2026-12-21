'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const {createFixture}=require('./helpers/v6-studio-fixture');
const root=path.resolve(__dirname,'..');
async function adapter(t,{invalid=false,apiBase='',search=''}={}){
 const f=await createFixture({count:2});t.after(()=>f.close());
 const prior=Object.fromEntries(['location','localStorage','document','fetch'].map(k=>[k,global[k]]));
 t.after(()=>{for(const [k,v]of Object.entries(prior)){if(v===undefined)delete global[k];else global[k]=v;}});
 const values=new Map([['qd_device',invalid?'invalid-fixture-token':f.token],['qd_role','edit']]),redirects=[],requests=[];
 const storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const origin='http://127.0.0.1:'+f.port,location={origin,href:origin+'/nova/tianshu.html'+search,pathname:'/nova/tianshu.html',search,replace:p=>redirects.push(p)};
 global.location=location;global.localStorage=storage;global.document={body:{textContent:'private fixture view'}};
 global.fetch=(url,options)=>{requests.push(new URL(url,origin).origin);return prior.fetch(url,options);};
 const native=await import(pathToFileURL(path.join(root,'public/nova/tianshu-session.mjs')).href);
 const html=fs.readFileSync(path.join(root,'public/nova/tianshu.html'),'utf8');
 const source=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)][0][1];
 const marker='import("/nova/tianshu-session.mjs")';assert.equal(source.split(marker).length,2);
 // Resolve only the browser's module URL in this disposable VM. The actual
 // reviewed session module and client perform real local HTTP authentication.
 const ctx={location,localStorage:storage,document:global.document,console,setTimeout,clearTimeout,URLSearchParams,URL,AbortController,Date,__nativeSessionModule:native};ctx.window=ctx;
 vm.createContext(ctx);vm.runInContext(source.replace(marker,'Promise.resolve(__nativeSessionModule)'),ctx,{timeout:1000});
 ctx.TIANSHU_CONFIG.apiBase=apiBase;
 return {f,api:ctx.TianShuAPI,config:ctx.TIANSHU_CONFIG,values,redirects,requests,native};
}
test('TianShu consumes the existing edit session through the original client and a real local HTTP backend',async t=>{
 const a=await adapter(t),baseline=await a.f.request('/api/holdings?view=declared');assert.equal(baseline.body.ok,true);
 const result=await a.api.holdings();assert.equal(result.status,'ok');assert.equal(result.data.raw.ok,true);assert.equal(result.sourceAt,null,'receipt time must not fabricate a missing source time');
 const asset=await a.f.request('/nova/tianshu-session.mjs');assert.equal(asset.status,200);assert.match(asset.raw,/createTianshuSession/);assert.deepEqual(a.redirects,[]);
});
test('a revoked session clears private DOM and storage and returns to the original authentication entry',async t=>{
 const a=await adapter(t,{invalid:true}),result=await a.api.holdings();assert.equal(result.status,'error');assert.equal(result.error.code,'LOCKED');
 assert.equal(a.values.has('qd_device'),false);assert.equal(a.values.has('qd_role'),false);assert.notEqual(global.document.body.textContent,'private fixture view');assert.deepEqual(a.redirects,['/nova/index.html?fayoReturn=tianshu']);
});
test('logout actually ends the local session and cross-origin API bases cannot receive its token',async t=>{
 const a=await adapter(t,{apiBase:'https://example.invalid'}),result=await a.api.holdings();assert.equal(result.status,'error');assert.deepEqual(a.requests,[]);
 await a.api.auth.logout();assert.equal(a.values.has('qd_device'),false);assert.equal(a.values.has('qd_role'),false);assert.deepEqual(a.redirects,['/nova/index.html?fayoReturn=tianshu']);
});
test('native authentication returns only to the fixed TianShu live entry after an accepted role snapshot',async()=>{
 const {returnToTianshu}=await import(pathToFileURL(path.join(root,'public/nova/tianshu-session.mjs')).href),dest=[];
 for(const snapshot of [null,{}, {sessionRole:null},{sessionRole:'unknown'}])assert.equal(returnToTianshu({url:'https://fixture.invalid/nova/index.html?fayoReturn=tianshu',snapshot,replace:p=>dest.push(p)}),false);
 assert.equal(returnToTianshu({url:'https://fixture.invalid/nova/index.html?fayoReturn=https://example.invalid',snapshot:{sessionRole:'edit'},replace:p=>dest.push(p)}),false);
 assert.equal(returnToTianshu({url:'https://fixture.invalid/nova/index.html?fayoReturn=tianshu',snapshot:{sessionRole:'view'},replace:p=>dest.push(p)}),true);assert.deepEqual(dest,['/nova/tianshu.html?live=1']);
});
test('real local editor writes work and viewer denials preserve the valid view session',async t=>{
 const a=await adapter(t);
 const edit=await a.api.auth.genAuthCode('view');assert.equal(edit.status,'ok');assert.match(edit.data.code,/^\d{6}$/);
 a.values.set('qd_device',a.f.viewerToken);a.values.set('qd_role','view');
 const viewer=await a.api.auth.me();assert.equal(viewer.status,'ok');assert.equal(viewer.data.identity.role,'只读身份');
 const denied=await a.api.auth.genAuthCode('view');assert.equal(denied.status,'error');assert.equal(denied.error.code,'READ_ONLY');
 assert.equal(a.values.get('qd_device'),a.f.viewerToken);assert.deepEqual(a.redirects,[]);
});
test('push self-test uses the session transport and requires explicit acceptance without sending externally',async t=>{
 const a=await adapter(t);let reply={},calls=0;
 global.fetch=async(url,options)=>{
  assert.equal(new URL(url).pathname,'/api/test-push');assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer '+a.f.token);calls++;
  return {ok:true,status:200,json:async()=>reply};
 };
 for(const body of [{},{ok:true},{ok:true,gatewayStatus:'unknown'},{ok:false,gatewayStatus:'unknown'}]){
  reply=body;const r=await a.api.testPush();assert.equal(r.status,'error');assert.match(r.error.message,/勿盲目重/);
 }
 reply={ok:true,gatewayStatus:'accepted'};assert.equal((await a.api.testPush()).status,'ok');
 reply={ok:false,code:'OTP_REQUIRED',purpose:'test-fixture',error:'需要验证'};
 const otp=await a.api.testPush();assert.equal(otp.error.code,'OTP_REQUIRED');assert.equal(otp.error.purpose,'test-fixture');
 global.fetch=async()=>{throw Error('fixture uncertain network failure');};
 const uncertain=await a.api.testPush();assert.equal(uncertain.status,'error');assert.match(uncertain.error.message,/先回读.*勿盲目重试/);assert.equal(calls,6);
});

test('formal aliases serve the exact TianShu document and use real APIs without a live query',async t=>{
 const a=await adapter(t);assert.equal(a.config.mode,'live');
 const page=fs.readFileSync(path.join(root,'public/nova/tianshu.html'),'utf8');
 const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
 const list=server.match(/const fayoEntries = new Set\(\[([^\]]+)\]\)/)[1];
 const aliases=[...list.matchAll(/'([^']+)'/g)].map(m=>m[1]);assert.equal(aliases.length,16);
 for(const alias of aliases){const r=await a.f.request(alias);assert.equal(r.status,200,alias);assert.equal(r.raw,page,alias);}
 const identity=await a.api.auth.me();assert.equal(identity.status,'ok');assert.equal(identity.data.identity.role,'编辑身份');
 const auth=await a.f.request('/nova/index.html?fayoReturn=tianshu');assert.equal(auth.status,200);assert.notEqual(auth.raw,page);assert.match(auth.raw,/\/nova\/app\.js/);
});
test('demonstration mode requires an explicit choice and remains marked as simulation',async t=>{
 const a=await adapter(t,{search:'?mode=mock'});assert.equal(a.config.mode,'mock');
 const result=await a.api.testPush();assert.equal(result.data.simulated,true);assert.equal(a.requests.length,0);
});

test('a nested URL parameter cannot accidentally select demonstration mode',async t=>{
 const a=await adapter(t,{search:'?next=/foo?mode=mock'});assert.equal(a.config.mode,'live');
 const result=await a.api.auth.me();assert.equal(result.status,'ok');assert.equal(result.data.identity.name,'当前会话');
});
test('C13 keeps missing configuration unknown and never copies recovery identifiers into its summary',async t=>{
 const a=await adapter(t);
 let fields={};
 global.fetch=async url=>{
  assert.equal(new URL(url).pathname,'/api/lock/status');
  return {ok:true,status:200,json:async()=>({role:'edit',local:false,...fields})};
 };
 for(const bad of [{},{hasPassword:'false',hasViewPassword:0,appVer:[],hasBoundPhone:true,boundPhone:'unmasked'},
                   {hasBoundPhone:false,boundPhone:'120******23'}]){
  fields=bad;
  const r=await a.api.auth.me();
  assert.equal(r.status,'ok');
  assert.deepEqual(Array.from(r.data.rows,row=>row[1]),['编辑身份','待核对','待核对','待核对','未知']);
  assert.doesNotMatch(JSON.stringify(r.data),/unmasked|120\*+/);
 }
 fields={hasPassword:false,hasViewPassword:false,hasBoundPhone:false,boundPhone:null,appVer:'test'};
 const r=await a.api.auth.me();
 assert.deepEqual(Array.from(r.data.rows,row=>row[1]),['编辑身份','未设置','未设置','未配置','test']);
});
