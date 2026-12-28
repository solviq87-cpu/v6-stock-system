'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createFixture}=require('./helpers/v6-studio-fixture');

test('SYS49 protected HTTP fixtures bind atomically even when a second listener starts first',async t=>{
 // Reproduce the real collision deterministically in an isolated child. A
 // listener asking the OS for its own port cannot race the dashboard.
 const extraGuard=`
 const other=require('node:net').createServer(socket=>socket.destroy());
 other.listen(Number(process.env.PORT),'127.0.0.1',()=>{
  console.log('neighbour-bound='+other.address().port);
 });
 `;
 const fixture=await createFixture({count:1,extraGuard});
 t.after(()=>fixture.close());
 const unrelated=Number(fixture.logs().match(/neighbour-bound=(\d+)/)?.[1]);
 assert.ok(unrelated>0&&fixture.port>0);
 assert.notEqual(unrelated,fixture.port);
 const state=await fixture.request('/api/state');
 assert.equal(state.status,200);
 assert.equal(state.body.authenticated,true);
 const anonymous=await fixture.request('/api/state','GET',null,'');
 assert.equal(anonymous.body.locked,true);
 assert.equal(anonymous.body.stocks,undefined);
 assert.equal(anonymous.body.sessionRole,undefined);
 const denied=await fixture.request('/api/state','GET',null,'unrecognized-device-session');
 assert.equal(denied.status,403);
 t.diagnostic(JSON.stringify({distinct:true,authenticated:state.status,anonymousLocked:anonymous.body.locked,invalid:denied.status}));
});
