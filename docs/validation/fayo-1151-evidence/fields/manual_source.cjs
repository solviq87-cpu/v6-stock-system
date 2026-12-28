#!/usr/bin/env node
'use strict';
// #168 ACT15 STATE01. Original manual import and simulation use their own
// 180-second threshold. No live-only 15s limit or required optional fields.
// Temporary accounts and original fill / read / cancel paths.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const file=path.resolve('tests/paper-application-service.test.js'),src=fs.readFileSync(file,'utf8'),end=src.indexOf("\ntest('");
assert.ok(end>0);
const {setup}=Function('require',src.slice(0,end)+'\nreturn {setup}')(require('node:module').createRequire(file));
function execute(source,patch) {
 const cleanup=[];
 try{
  const x=setup({after:f=>cleanup.push(f)}),pre=x.app.submit(x.order),q=x.quote(),at=q.timestamp;
  const before=fs.readFileSync(x.file),quote={...q,source,timestamp:at-10,...patch(at)};
  let ok=true;
  try{x.app.fill('buy1','f1',quote);}catch{ok=false;}
  const app=x.make(),post=app.read();
  assert.equal(post.revision,pre.revision+Number(ok));
  assert.equal(post.account.events.length,Number(ok));
  assert.equal(post.orders.buy1.events.length,Number(ok));
  assert.equal(post.orders.buy1.state.status,ok?'partial':'pending');
  assert.equal(post.account.cash,ok?98995:pre.account.cash);
  if(ok)assert.deepEqual(app.fill('buy1','f1',quote),post);
  else assert.ok(before.equals(fs.readFileSync(x.file)));
  assert.equal(app.cancel('buy1','cancel').account.cash,post.account.cash);
  assert.equal(x.make().read().orders.buy1.state.terminal,true);
  return ok;
 }finally{for(const f of cleanup.reverse())f();}
}
const controls={plain:()=>({}),old:at=>({timestamp:at-180000}),known:at=>({firstKnownAt:at}),exact:at=>({validUntil:at}),quality:()=>({quality:{complete:true,stale:false}})};
const negative={
 old:at=>({timestamp:at-180001}),sameDayLimit:()=>({price:11}),
 explicitExpiry:at=>({validUntil:at-1}),expires:at=>({expiresAt:at-1}),
 futureKnown:at=>({knownAt:at+1}),futureFirstKnown:at=>({firstKnownAt:new Date(at+1).toISOString()}),
 futureReceipt:at=>({receivedAt:at+1}),futureAvailable:at=>({availableAt:at+1}),
 qualityRisk:()=>({quality:{revoked:true}}),feedRisk:()=>({feed:{withdrawn:true}}),
 qualityStatus:()=>({quality:{status:'invalidated'}}),feedStale:()=>({feed:{stale:true}}),
 nestedDelayed:()=>({quality:{delayed:true}}),nestedConflict:()=>({feed:{sourceConflict:true}}),
 incomplete:()=>({quality:{complete:false}}),nestedExpired:at=>({feed:{validUntil:at-1}}),
 sourceConflict:()=>({sourceConflict:true}),withdrawn:()=>({withdrawn:true})
};
const hits=[];
for(const source of ['simulated','imported']){
 for(const [name,val] of Object.entries(controls))assert.equal(execute(source,val),true,source+'/'+name);
 for(const [name,val] of Object.entries(negative))if(execute(source,val))hits.push(source+'/'+name);
}
console.log(JSON.stringify({isolated:true,controls:2*Object.keys(controls).length,negative:2*Object.keys(negative).length,hits}));
assert.deepEqual(hits,[]);
