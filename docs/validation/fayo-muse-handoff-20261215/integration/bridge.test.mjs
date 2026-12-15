import test from 'node:test';
import assert from 'node:assert/strict';
import {createBridge,windowsByDay} from './bridge.mjs';
import {createRequire} from 'node:module';
const repo=process.cwd()+'/V6_BO/';
const {createFixture}=createRequire(import.meta.url)(repo+'tests/helpers/v6-studio-fixture.js');
const {createClient,assertAuthoritySnapshot}=await import(repo+'public/nova/client.js');
const {projectPushLogReadout}=await import(repo+'public/nova/push-log-readout.mjs');
test('session expiry, role projection, original settings revision and read-back',async t=>{
  const f=await createFixture({count:2});
  t.after(()=>f.close());
  globalThis.location={origin:'http://127.0.0.1:'+f.port};
  let ticket=f.token, revocations=0;
  const {api}=createClient({getToken:()=>ticket,onUnauthorized:()=>revocations++});
  const x=createBridge({api,assertAuthoritySnapshot,projectPushLogReadout});
  const prefs=await x.assistant();
  assert.equal(prefs.data.writable,true);
  const enabled=!prefs.data.prefs.enabled;
  const next=await x.saveAssistant({enabled},prefs.data.revision);
  assert.equal(next.data.prefs.enabled,enabled);
  await assert.rejects(()=>x.saveAssistant({enabled:!enabled},prefs.data.revision),e=>e.status===409||e.body?.code==='CONFIG_CONFLICT');
  const after=await x.assistant();
  assert.equal(after.data.revision,next.data.revision);assert.equal(after.data.prefs.enabled,enabled);
  await assert.rejects(()=>x.saveAssistant({bad:true},after.data.revision),{code:'INVALID_SHAPE'});
  assert.equal((await x.market()).data.sessionRole,'edit');
  assert(Array.isArray((await x.pushLog()).data.logs));
  assert(Array.isArray((await x.review()).data.rows));
  assert(Array.isArray((await x.risk()).data.items));
  assert.equal((await x.templates()).status,'ok');
  await assert.rejects(()=>x.pool('matches'),e=>e.body?.status==='not-ready');
  ticket=f.viewerToken;
  await assert.rejects(()=>x.saveAssistant({enabled:!enabled},next.data.revision));
  ticket='';
  await assert.rejects(()=>x.pushLog(),e=>e.body?.locked===true);
  assert.equal(revocations,1);
});
test('never replace unavailable observations by zero or treat acceptance as delivery',async()=>{
 const rows=windowsByDay({windows:[{days:1,status:'observed',changePct:0},{days:3,status:'pending',changePct:10}]});
 assert.equal(rows[1].changePct,0);assert.equal(rows[3].changePct,null);assert.equal(rows[5],undefined);
 assert.throws(()=>windowsByDay({windows:[{days:1,status:'observed'}]}));
 const x=createBridge({api:async path=>({
  '/api/shortline':{candidates:[{code:'600000',score:0}]},
  '/api/preseal':{freezeUnavailable:true,items:[]},
  '/api/push-log':{log:[{deliveryStatus:'gateway-accepted',gatewayAccepted:true}]},
  '/api/quant-picks':{wrong:[]}
 }[path]),projectPushLogReadout});
 assert.equal((await x.pool('shortline')).data.rows[0].score,0);
 assert.equal((await x.pool('preseal')).status,'unavailable');
 await assert.rejects(()=>x.pool('quant'),{code:'INVALID_SHAPE'});
 const receipt=(await x.pushLog()).data.logs[0].receipt;
 assert.equal(receipt.deviceConfirmed,false);assert.equal(receipt.category,'accepted');assert.equal(receipt.recordedAt,null);
});
test('declared holdings, day identity and pending results are not empty signals',async t=>{
 const f=await createFixture({count:0});
 t.after(()=>f.close());
 globalThis.location={origin:'http://127.0.0.1:'+f.port};
 const {api}=createClient({getToken:()=>f.token});
 const x=createBridge({api,assertAuthoritySnapshot,projectPushLogReadout});
 assert.equal((await x.risk()).data.items.length,0);
 const calls=[];
 const y=createBridge({api:async path=>{
   calls.push(path);
   if(path.startsWith('/api/decision-center'))return {result:{rows:[]}};
   if(path==='/api/preseal')return {sealedN:null,items:[]};
   if(path==='/api/wash-trend')return {status:'computing',items:[]};
   return {items:[],note:'计算失败：原数据缺失'};
 }});
 await y.review('20261215');
 assert.equal(calls[0],'/api/decision-center/pick-review?day=2026-12-15');
 await assert.rejects(()=>y.review('20260230'),{code:'INVALID_SHAPE'});
 assert.equal((await y.pool('preseal')).status,'unavailable');
 assert.equal((await y.pool('wash')).status,'computing');
 assert.equal((await y.pool('intraday')).status,'unavailable');
});
