'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,START}=require('./helpers/view-device-notice');

test('only the original live pending request can be manually approved once',()=>{
  for(const mutation of ['denied','superseded','allowed','expired','future','invalid-time']){
    const f=fixture();f.request();const it=f.c.accessSecret.view.pending[f.id];
    if(['denied','superseded','allowed'].includes(mutation))it.state=mutation;
    if(mutation==='expired')f.at+=86400000;
    if(mutation==='future')it.ts=f.at+1;
    if(mutation==='invalid-time')it.ts='today';
    assert.equal(f.approve(true).ok,false,mutation);assert.equal(Object.keys(f.c.accessSecret.view.devices).length,0);
  }
  const f=fixture();f.request();f.at+=86399999;assert.equal(f.approve(true).ok,true);
  assert.equal(Object.keys(f.c.accessSecret.view.devices).length,1);assert.equal(f.approve(true).ok,false);
  assert.equal(Object.keys(f.c.accessSecret.view.devices).length,1,'duplicate approval cannot create another token');
});

test('request selection retains original editor and own-property protection',()=>{
  const f=fixture();f.request();f.editor=false;assert.equal(f.approve(true),undefined);
  assert.equal(Object.keys(f.c.accessSecret.view.devices).length,0);f.editor=true;
  for(const req of ['__proto__','constructor',{},[],null])assert.equal(f.call('/api/lock/pending-approve',{req}).ok,false);
  assert.equal(f.approve(true).ok,true);
});

test('normal device approval is durably committed and its token can be picked up only once',()=>{
  const f=fixture();f.request();assert.equal(f.approve(true).ok,true);
  const first=f.status();assert.equal(first.ok,true);assert.equal(first.role,'view');assert.equal(typeof first.token,'string');
  assert.equal(f.status().state,'gone');assert.equal(Object.keys(f.c.accessSecret.view.pending).length,0);
  assert.equal(JSON.stringify(f.c.accessSecret),f.saved);
});

test('expired, replaced, revoked or generation-invalid grants are not returned by pending-status',()=>{
  for(const mutation of ['expired','superseded','revoked','generation','device-missing']){
    const f=fixture();f.request();assert.equal(f.approve(true).ok,true);
    const it=f.c.accessSecret.view.pending[f.id],key=Object.keys(f.c.accessSecret.view.devices)[0];
    if(mutation==='expired')f.at+=86400000;
    if(mutation==='superseded')it.state='superseded';
    if(mutation==='revoked')assert.equal(f.call('/api/lock/revoke',{id:key.slice(0,8)}).revoked,1);
    if(mutation==='generation')f.c.accessSecret.view.gen++;
    if(mutation==='device-missing')delete f.c.accessSecret.view.devices[key];
    const result=f.status();assert.equal(result.ok,false,mutation);assert.equal(result.state,'gone');assert.equal(result.token,undefined);
  }
});

test('failed original reject, approval and token-pickup writes preserve the complete previous authority',()=>{
  const f=fixture();f.request();const original=f.saved,requests=f.jobs.length;
  f.failSave=true;assert.equal(f.approve(false).ok,false);assert.equal(JSON.stringify(f.c.accessSecret),original);
  assert.equal(f.approve(true).ok,false);assert.equal(JSON.stringify(f.c.accessSecret),original);assert.equal(f.jobs.length,requests);
  f.failSave=false;assert.equal(f.approve(true).ok,true);const granted=f.saved;
  f.failSave=true;assert.equal(f.status().ok,false);assert.equal(JSON.stringify(f.c.accessSecret),granted);
  f.failSave=false;assert.equal(f.status().ok,true);assert.equal(f.status().state,'gone');
});

test('expiry cleanup restores records if original persistence fails without authorizing those expired records',()=>{
  const f=fixture();f.request();const original=f.saved;f.at+=86400000;f.failSave=true;
  f.call('/api/lock/pending-list');assert.equal(JSON.stringify(f.c.accessSecret),original);
  assert.equal(f.approve(true).ok,false);assert.equal(f.status().state,'gone');
  f.failSave=false;f.call('/api/lock/pending-list');assert.equal(Object.keys(f.c.accessSecret.view.pending).length,0);
  assert.equal(JSON.stringify(f.c.accessSecret),f.saved);
});

test('native private queue cancels invalidated pending security notices after all original request transitions',async()=>{
  for(const change of ['denied','superseded','consumed','expired','view-generation','account-generation','account-password','replacement','clock']){
    const f=fixture();f.request();const it=f.c.accessSecret.view.pending[f.id];
    if(change==='denied')f.approve(false);
    if(change==='superseded')it.state='superseded';
    if(change==='consumed')delete f.c.accessSecret.view.pending[f.id];
    if(change==='expired')f.at+=86400000;
    if(change==='view-generation')f.c.accessSecret.view.gen++;
    if(change==='account-generation')f.c.accessSecret.gen++;
    if(change==='account-password')f.c.accessSecret.hash='changed isolated account';
    if(change==='replacement')f.c.accessSecret.view.pending[f.id]={...it};
    if(change==='clock')f.at--;
    await f.flush();assert.equal(f.rawCalls.length,0,change);
  }
});

test('request refresh cannot extend the already queued security notice deadline',async()=>{
  const f=fixture();f.request();const id=f.id;f.at+=3600000;f.request();assert.equal(f.id,id);
  assert.equal(f.jobs.length,1,'original duplicate password submission does not create another notice');
  f.at=START+86400000;assert.ok(f.c.accessSecret.view.pending[id].ts>START);
  await f.flush();assert.equal(f.rawCalls.length,0);
});

test('native approval notice is cancelled by actual original revoke, generation change or idle expiry',async()=>{
  for(const change of ['revoked','view-generation','account-generation','idle-expired']){
    const f=fixture();f.request();await f.flush();assert.equal(f.rawCalls.length,1);f.rawCalls=[];
    assert.equal(f.approve(true).ok,true);const key=Object.keys(f.c.accessSecret.view.devices)[0];
    if(change==='revoked')assert.equal(f.call('/api/lock/revoke',{id:key.slice(0,8)}).revoked,1);
    if(change==='view-generation')f.c.accessSecret.view.gen++;
    if(change==='account-generation')f.c.accessSecret.gen++;
    if(change==='idle-expired')f.at+=86400000;
    await f.flush();assert.equal(f.rawCalls.length,0,change);
  }
});

test('configured shorter device inactivity uses the original continuous-time policy across a weekend',async()=>{
  for(const elapsed of [6*3600000-1,6*3600000]){
    const f=fixture();f.at=Date.parse('2026-11-27T22:00:00+08:00');f.c.viewIdleMs=()=>6*3600000;
    f.request();await f.flush();f.rawCalls=[];assert.equal(f.approve(true).ok,true);f.at+=elapsed;
    const key=Object.keys(f.c.accessSecret.view.devices)[0],device=f.c.accessSecret.view.devices[key];
    const expired=f.c.viewIdleKeys({[key]:device},f.at,f.c.viewIdleMs()).length>0;
    assert.equal(expired,elapsed===6*3600000,'original device policy still applies on Saturday');
    const status=f.status();assert.equal(status.ok,!expired);assert.equal(status.state,expired?'gone':'allowed');
    await f.flush();assert.equal(f.rawCalls.length,expired?0:1);
  }
});

test('security notice does not depend on ordinary assistant preferences or an already-consumed pending row',async()=>{
  const f=fixture();f.request();assert.equal(f.c.S.config.investmentAssistant.enabled,false);
  await f.flush();assert.equal(f.rawCalls.length,1);f.rawCalls=[];
  assert.equal(f.approve(true).ok,true);assert.equal(f.status().state,'allowed');
  assert.equal(Object.keys(f.c.accessSecret.view.pending).length,0);
  await f.flush();assert.equal(f.rawCalls.length,1,'the original approved device remains authorized after token pickup');
});

test('original primary, config and channel queue authority are preserved',async()=>{
  for(const change of ['primary','revision','epoch']){
    const f=fixture();f.request();
    if(change==='primary')f.primary=false;else f[change]++;
    await f.flush();assert.equal(f.rawCalls.length,0,change);
  }
});

test('an observed device-notice invalidation remains denied when old state is restored',()=>{
  const f=fixture();f.request();const guard=f.jobs[0].opts.beforeSend,it=f.c.accessSecret.view.pending[f.id];
  it.state='superseded';assert.equal(guard().ok,false);it.state='pending';assert.equal(guard().ok,false);
});

test('pending decisions must explicitly name exactly one boolean outcome',()=>{
 assert.equal(fixture().call('/api/lock/pending-approve',null).ok,false);
 for(const allow of [undefined,null,'false',1,0,{},[]]){
  const f=fixture();f.request();
  const r=f.call('/api/lock/pending-approve',{req:f.id,allow});
  assert.equal(r.ok,false);assert.equal(f.c.accessSecret.view.pending[f.id].state,'pending');
  assert.equal(Object.keys(f.c.accessSecret.view.devices).length,0);
  assert.equal(f.approve(false).state,'denied');
 }
});

test('shared addresses never join distinct applications or transfer an uncollected approval',()=>{
 const f=fixture();f.request();
 const original=f.id;
 const second=f.request('isolated-second');
 assert.ok(second.req!==original);
 // NAT siblings must neither cancel nor inherit the first request.
 f.id=original;assert.equal(f.status().state,'pending');
 assert.equal(f.status().token,undefined);
 f.id=second.req;
 assert.equal(f.approve(true).state,'allowed');
 const third=f.request('isolated-third');
 assert.ok(third.req!==second.req);
 assert.equal(f.c.accessSecret.view.pending[third.req].state,'pending');
 assert.equal(f.c.accessSecret.view.pending[second.req].state,'allowed');
 const repeated=f.request('isolated-third');
 assert.ok(repeated.req===third.req);
 f.id=original;assert.equal(f.status().state,'pending');
 assert.equal(f.approve(false).state,'denied');
 assert.equal(f.status().token,undefined);
 f.id=second.req;assert.equal(f.status().state,'allowed');
 f.id=third.req;assert.equal(f.status().state,'pending');
});

test('shared exit queue limit preserves earlier requests and duplicate retries',()=>{
 const f=fixture(),ids=Array.from({length:16},(_,i)=>f.request('device-'+i).req);
 assert.equal(new Set(ids).size,16);
 let reply;f.c.json=(_res,value)=>{reply=value;};
 f.call('audit-request',{fp:'overflow'});
 assert.equal(reply.ok,false);assert.equal(reply.req,undefined);
 assert.equal(f.request('device-0').req,ids[0]);
 assert.ok(ids.every(id=>f.c.accessSecret.view.pending[id].state==='pending'));
});
