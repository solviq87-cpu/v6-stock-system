#!/usr/bin/env node
'use strict';
// #168 ACT15 FN043 — exercise the authoritative settlement writer and
// restart in a test-only account. Only anonymized case names and counts
// are printed. No external order or notification is made.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const file=path.resolve('tests/corporate-settlements.test.js'),src=fs.readFileSync(file,'utf8'),end=src.indexOf("\ntest('");
assert.ok(end>0);
const {setup,event,now}=Function('require',src.slice(0,end)+'\nreturn {setup,event,now}')(require('node:module').createRequire(file));
function settle(extra) {
 const callbacks=[];
 try{
  const x=setup({after:f=>callbacks.push(f)}),before=fs.readFileSync(x.file);
  const input=event(extra),base=x.app.read(),revision=base.revision;
  let accepted=true;
  try{x.app.settle(input,revision);}catch{accepted=false;}
  const restart=x.make(),book=restart.read();
  assert.equal(book.revision,revision+Number(accepted));
  assert.equal(book.corporateEvents?.length||0,Number(accepted));
  assert.equal(book.account.cash,base.account.cash+(accepted?input.cashDelta:0));
  if(accepted){
   assert.deepEqual(restart.settle(input,revision),book,'identical request after restart');
   assert.throws(()=>restart.settle({...input,eventId:'renamed'},book.revision),/已记账|重复/);
   assert.deepEqual(x.make().read(),book);
  }else assert.ok(before.equals(fs.readFileSync(x.file)));
  return accepted;
 }finally{for(const close of callbacks.reverse())close();}
}
const controls=[{}, {knownAt:now}, {firstKnownAt:new Date(now).toISOString()}, {retracted:false,revoked:false,complete:true,status:'confirmed'}];
const negative={
 futurePublication:{publishedAt:new Date(now+1).toISOString()},
 futureKnown:{knownAt:now+1},futureFirstKnown:{firstKnownAt:new Date(now+1).toISOString()},
 futureReceipt:{receivedAt:now+1},futureRevision:{revisedAt:now+1},
 retracted:{retracted:true},withdrawn:{withdrawn:true},revoked:{revoked:true},
 invalidated:{invalidated:true},superseded:{superseded:true},conflict:{sourceConflict:true},
 status:{status:'withdrawn'},voided:{evidenceStatus:'revoked'},
 incomplete:{complete:false},revokedTime:{revokedAt:now-1},
 symbolConflict:{code:'600001'}
};
for(const patch of controls)assert.equal(settle(patch),true);
const hits=Object.keys(negative).filter(k=>settle(negative[k]));
console.log(JSON.stringify({isolated:true,controls:controls.length,negative:Object.keys(negative).length,hits}));
assert.deepEqual(hits,[]);
