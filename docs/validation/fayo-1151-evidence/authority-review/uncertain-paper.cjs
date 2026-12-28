'use strict';
// From V6_BO. A known rollback and a failed rollback must not become fabricated
// business refusals. Use only original synthetic snapshots in private temp dirs.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {createPaperApplicationService}=require(path.resolve('src/core/paper-application-service'));
const now=Date.parse('2026-12-21T09:50:00+08:00'), tradeDate='2026-12-21',symbol='600000';
const quote={symbol,source:'simulated',tradeDate,timestamp:now,volumeUnit:'shares',volume:10000,
             price:10,upperLimit:11,lowerLimit:9,suspended:false,tradable:true};
function writeFault(file,action,second){
  const sync=fs.fsyncSync,rename=fs.renameSync;
  const eio=()=>Object.assign(Error('synthetic storage interruption'),{code:'EIO'});
  let replaced=false,failed=false,restoreFailed=false;
  fs.renameSync=function(src,dest){
    if(dest===file&&failed&&second&&src.endsWith('.bak')){restoreFailed=true;throw eio();}
    const result=rename.apply(this,arguments);
    if(dest===file&&src.endsWith('.tmp'))replaced=true;
    return result;
  };
  fs.fsyncSync=function(fd){
    if(replaced&&!failed&&fs.fstatSync(fd).isDirectory()){failed=true;throw eio();}
    return sync.apply(this,arguments);
  };
  try{assert.throws(action,e=>e.code===(second?'PAPER_WRITE_UNCERTAIN':'PAPER_WRITE_FAILED'));}
  finally{fs.fsyncSync=sync;fs.renameSync=rename;}
  assert.ok(failed);
  assert.equal(restoreFailed,second);
}
function scenario(dir,second){
  const file=path.join(dir,'pool.json');
  const create=()=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:()=>true}});
  const audit=()=>create().audit({afterSequence:0,limit:20});
  const app=create();
  app.initialize(100000);
  app.submit({orderId:'local',symbol,side:'buy',quantity:200,limitPrice:10,tradeDate});
  assert.throws(()=>app.fill('local','over-limit',{...quote,price:10.01}),/价格超出委托保护/);
  const genuine=audit();
  assert.ok(genuine.verified&&genuine.total===1);
  const original=fs.readFileSync(file);
  const issue=()=>create().fill('local','only-once',quote);
  writeFault(file,issue,second);
  const before=create().read(),journal=audit();
  assert.equal(before.account.events.length,second?1:0);
  assert.equal(before.revision,second?3:2);
  assert.equal(before.account.cash,second?98995:100000);
  assert.equal(original.equals(fs.readFileSync(file)),!second);
  assert.ok(journal.verified);
  assert.deepEqual(journal.events[0],genuine.events[0]);
  const faultRows=journal.events.slice(1);
  assert.deepEqual(faultRows.map(e=>e.reasonCodes),[[second?'PAPER_WRITE_UNCERTAIN':'PAPER_WRITE_FAILED']]);
  const business=faultRows.filter(row=>row.reasonCodes?.includes('BUSINESS_REJECTED')).length;
  issue();
  const after=create().read();
  assert.equal(after.account.events.length,1);
  assert.equal(after.revision,3);
  assert.equal(after.account.cash,98995);
  assert.equal(after.orders.local.state.filledQuantity,100);
  assert.equal(create().reconcile().internallyConsistent,true);
  if(second)assert.deepEqual(before,after);
  assert.equal(audit().head,journal.head);
  console.log(JSON.stringify({rollback:second?'failed':'confirmed',verified:true,ordinaryDenials:genuine.total,
      afterReopen:before.account.events.length,afterSameEvent:after.account.events.length,
      businessDenialsForStorageFault:business,faultCodes:faultRows.map(row=>row.reasonCodes)}));
  return business;
}
let incorrect=0;
for(const second of [false,true]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'paper-restart-'));
  try{incorrect+=scenario(dir,second);}
  finally{fs.rmSync(dir,{recursive:true,force:true});}
}
assert.equal(incorrect,0,'a storage failure is not a business denial');
