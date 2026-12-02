'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createOpenFixture}=require('./helpers/v6-studio-fixture');
const version=html=>/<meta\s+name="application-version"\s+content="([^"]+)"/.exec(html)?.[1];
const readonly=r=>r?.protocol==='fayo-system-readiness-v1'&&r.readOnly===true&&r.canTrade===false&&r.canNotify===false&&r.writesAccount===false;
test('desktop and mobile share original server authority, current permission projection and independent readiness receipts',{timeout:90000},async()=>{
 const f=await createOpenFixture({count:0});
 try{
  const [desktop,mobile,status]=await Promise.all([f.request('/'),f.request('/m'),f.request('/api/lock/status')]);
  assert.equal(desktop.status,200);assert.equal(mobile.status,200);assert.ok(version(desktop.raw));
  assert.equal(version(desktop.raw),version(mobile.raw));assert.equal(version(desktop.raw),status.body.appVer);
  for(const [token,expected]of [[f.token,'edit'],[f.viewerToken,'view']]){
   const [a,b]=await Promise.all(['/api/state','/api/mobile-digest'].map(p=>f.request(p,'GET',null,token)));
   for(const r of [a,b]){
    assert.equal(r.status,200);assert.equal(r.body.sessionRole,expected);assert.ok(r.body.marketClock);
    if(expected==='edit'){assert.ok(readonly(r.body.systemReadiness));assert.equal(r.body.systemReadiness.version,status.body.appVer);}
    else assert.equal(r.body.systemReadiness,undefined);
   }
   assert.equal(a.body.marketClock.day,b.body.marketClock.day);
   assert.equal(a.body.marketClock.trading,b.body.marketClock.trading);
   if(expected==='edit'){
    const ids=r=>r.components.map(c=>c.id).sort();
    assert.deepEqual(ids(a.body.systemReadiness),ids(b.body.systemReadiness));
    const direct=await f.request('/api/system/readiness','GET',null,token);
    assert.equal(direct.status,200);assert.ok(readonly(direct.body.result));assert.deepEqual(ids(direct.body.result),ids(a.body.systemReadiness));
   }
  }
  const denied=await f.request('/api/system/readiness','GET',null,f.viewerToken);
  assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.result,undefined);
  for(const path of ['/api/state','/api/mobile-digest']){
   const result=await f.request(path,'GET',null,'');
   assert.notEqual(result.body?.sessionRole,'edit');assert.equal(result.body?.systemReadiness,undefined);
  }
 }finally{await f.close();}
});
