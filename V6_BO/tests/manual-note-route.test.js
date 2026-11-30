'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,START}=require('./helpers/manual-note');

test('manual note reports queued and the effective private route, never gateway or device acceptance',async()=>{
  const f=fixture(),result=f.call();
  assert.equal(result.ok,true);assert.equal(result.status,'queued');assert.equal(result.private,true);
  assert.equal(result.gatewayAccepted,null);assert.equal(result.receiverConfirmed,false);assert.equal(f.rawCalls.length,0);
  assert.equal(f.jobs.length,1);await f.flush();assert.equal(f.rawCalls.length,1);
  const receipt=f.receipts().at(-1);assert.equal(receipt.status,'accepted');assert.equal(receipt.gatewayAccepted,true);
  assert.equal(receipt.receiverConfirmed,false);assert.equal(receipt.requestId,result.requestId);
});

test('manual note preserves viewer denial, empty body and original size bounds',async()=>{
  const f=fixture();assert.equal(f.call({text:'private'},'invalid-viewer').ok,false);assert.equal(f.jobs.length,0);
  assert.equal(f.call({text:'   '}).ok,false);assert.equal(f.jobs.length,0);
  const result=f.call({title:'T'.repeat(100),text:'X'.repeat(5000),private:true});assert.equal(result.len,4000);
  await f.flush();assert.equal(f.rawCalls.length,1);assert.equal(f.rawCalls[0],'═══ '+'T'.repeat(40)+' ═══\n'+'X'.repeat(4000));
});

test('saved overall pause blocks manual notes while explicit manual content is never guessed into a category',async()=>{
  const paused=fixture();paused.c.S.config.investmentAssistant={enabled:false};
  const denied=paused.call();assert.equal(denied.ok,false);assert.equal(denied.status,'blocked');assert.equal(denied.gatewayAccepted,false);
  assert.equal(paused.jobs.length,0);
  const manual=fixture();manual.c.S.config.investmentAssistant={enabled:true,mode:'holdings-only',categories:{operations:false,stock:false}};
  const result=manual.call({text:'用户自填的记录，不是系统股票建议。',private:true});
  assert.equal(result.ok,true);assert.equal(result.purpose,'editor-manual-note');assert.equal(result.automaticClassification,false);
  await manual.flush();assert.equal(manual.rawCalls.length,1);
});

test('quiet hours and missing channel return blocked instead of a false successful submission',async()=>{
  for(const kind of ['quiet','private','configuration','primary']){
    const f=fixture();if(kind==='quiet')f.quiet=true;if(kind==='private')f.private=false;
    if(kind==='configuration')f.configError=true;if(kind==='primary')f.primary=false;
    const result=f.call();assert.equal(result.ok,false,kind);assert.equal(result.status,'blocked',kind);
    assert.equal(result.gatewayAccepted,false);assert.equal(result.receiverConfirmed,false);await f.flush();assert.equal(f.rawCalls.length,0);
  }
  const f=fixture();f.quiet=true;assert.equal(f.call({text:'显式允许本条穿过静默。',force:true,private:true}).status,'queued');
  await f.flush();assert.equal(f.rawCalls.length,1);
});

test('native private queue rechecks the actual editor session after natural expiry or logout',async()=>{
  for(const change of ['expiry','logout','device-revoked']){
    const f=fixture();f.call();assert.equal(f.jobs.length,1);
    if(change==='expiry')f.at=START+3600001;
    if(change==='logout'){f.c._tokens.delete('isolated-editor');f.c._editSessionDevices.delete('isolated-editor');}
    if(change==='device-revoked')delete f.c.accessSecret.devices['isolated-device'];
    await f.flush();assert.equal(f.rawCalls.length,0,change);
    assert.equal(f.receipts().at(-1).status,'blocked',change);
  }
});

test('queued notes retain original configuration, route, role generation and overall pause checks',async()=>{
  for(const change of ['revision','epoch','channel','secret','channel-revision','primary-aba','disabled','removed','clock-backward']){
    const f=fixture();f.c.S.config.investmentAssistant={enabled:true};f.call();
    if(change==='revision')f.revision++;
    if(change==='epoch'||change==='primary-aba')f.epoch++;
    if(change==='channel')f.channel.id='other-private';
    if(change==='secret')f.channel.secret='other-secret';
    if(change==='channel-revision')f.channel.revision++;
    if(change==='disabled')f.c.S.config.investmentAssistant.enabled=false;
    if(change==='removed')delete f.c.S.config.investmentAssistant;
    if(change==='clock-backward')f.at--;
    await f.flush();assert.equal(f.rawCalls.length,0,change);
  }
});

test('manual note unknown transport stays unknown without automatic retry or public fallback',async()=>{
  const f=fixture();f.reply={ok:false,status:'unknown',msg:'送达结果未知：ETIMEDOUT'};
  const result=f.call();await f.flush();assert.equal(f.rawCalls.length,1);
  const receipt=f.receipts().at(-1);assert.equal(receipt.requestId,result.requestId);assert.equal(receipt.status,'unknown');
  assert.equal(receipt.gatewayAccepted,null);assert.equal(receipt.receiverConfirmed,false);
  assert.equal(f.sleeps.length,0);assert.equal(f.jobs.length,1);
});

test('manual note definite rejection is recorded separately from unknown and accepted',async()=>{
  const f=fixture();f.reply={ok:false,status:'rejected',msg:'code=19001 rejected'};f.call();await f.flush();
  const receipt=f.receipts().at(-1);assert.equal(receipt.status,'rejected');assert.equal(receipt.gatewayAccepted,false);
  assert.equal(receipt.receiverConfirmed,false);assert.equal(f.rawCalls.length,1);
});

test('manual note receipt metadata excludes editor credentials, channel secrets and user prose',async()=>{
  const f=fixture();f.call({text:'private prose sentinel'});await f.flush();
  const metadata=JSON.stringify(f.receipts());assert.doesNotMatch(metadata,/isolated-editor|isolated-secret|private prose sentinel/);
  assert.ok(f.receipts().length>=2);assert.ok(f.receipts().every(row=>row.receiverConfirmed===false));
});
