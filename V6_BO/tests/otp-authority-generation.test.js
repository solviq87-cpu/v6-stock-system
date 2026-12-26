'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {routeFixture}=require('./helpers/private-otp');

test('delivered private challenge cannot be exchanged after primary role was revoked and restored',()=>{
  const h=routeFixture(),client=h.client();
  const issued=client.request('forgot',{phone:h.state.phone}),code=h.outbox[0].code;
  h.state.primary=false;h.state.epoch++;h.state.primary=true;
  assert.equal(client.request('verify-code',{ticket:issued.ticket,code}).ok,false);
});
test('verified private grant cannot revive when primary role returns after revocation',()=>{
  const h=routeFixture(),client=h.client({token:'editor'}),purpose='change-password';
  const issued=client.request('forgot',{purpose});
  const verified=client.request('verify-code',{purpose,ticket:issued.ticket,code:h.outbox[0].code});
  assert.equal(verified.ok,true);h.state.primary=false;h.state.epoch++;h.state.primary=true;
  assert.equal(client.consume({otpToken:verified.otpToken},purpose),false);
});
test('unverifiable original configuration cannot authorize private challenge exchange or grant use',()=>{
  const h=routeFixture(),client=h.client({token:'editor'}),purpose='bind-phone';
  const first=client.request('forgot',{purpose});
  h.state.storeAvailable=false;
  assert.equal(client.request('verify-code',{purpose,ticket:first.ticket,code:h.outbox[0].code}).ok,false);
  h.state.storeAvailable=true;
  const verified=client.request('verify-code',{purpose,ticket:first.ticket,code:h.outbox[0].code});
  assert.equal(verified.ok,true);h.state.storeAvailable=false;
  assert.equal(client.consume({otpToken:verified.otpToken},purpose),false);
});
test('ordinary configuration revision change does not renew or invalidate unrelated private challenge',()=>{
  const h=routeFixture(),client=h.client();
  const issued=client.request('forgot',{phone:h.state.phone});
  // Channel revision is part of account binding; keep it fixed while the
  // original store remains available, preserving unaffected request scopes.
  h.state.storeRevision++;h.tick(1000);
  const verified=client.request('verify-code',{ticket:issued.ticket,code:h.outbox[0].code});
  assert.equal(verified.ok,true);assert.equal(verified.expiresIn,299);
});
test('a signed-in owner cannot request a challenge for retired channel or generic settings actions',()=>{
  const h=routeFixture(),client=h.client({token:'editor'});
  for(const purpose of ['change-feishu','sensitive-settings']){
    const response=client.request('forgot',{purpose});
    assert.equal(response.ok,false);assert.equal(response.ticket,undefined);
  }
  assert.equal(h.outbox.length,0);
});
