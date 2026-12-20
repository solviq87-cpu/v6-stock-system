import test from 'node:test';
import assert from 'node:assert/strict';
import {validWatchList,writeWatch} from '../public/nova/account-write.mjs';
const code='002077',condition={direction:'above',price:2,approachDistance:0,expiresAt:1};
const ok={ok:true,limit:20,items:[{code,condition}]};
test('expired conditions still describe saved records, malformed lists never mean empty',()=>{
 assert.ok(validWatchList(ok));
 assert.ok(validWatchList({...ok,items:[]}));
 for(const c of [{direction:'bad'},{price:NaN},{approachDistance:2},{expiresAt:1e16}]){
  assert.equal(validWatchList({...ok,items:[{code,condition:{...condition,...c}}]}),false);
 }
 for(const items of [[null],ok.items.concat(ok.items),[{code:123456}]]){
  assert.equal(validWatchList({...ok,items}),false);
 }
});
test('an invalid unrelated row prevents a successful write acknowledgement without retry',async()=>{
 const calls=[];
 const ctx={role:'edit',api:async(_,options)=>{
  calls.push(options.method);
  return calls.length===1?ok:{...ok,items:[...ok.items,{code:'000001',condition:{}}]};
 }};
 await assert.rejects(writeWatch(ctx,{code,enabled:true,condition}),/自选回读/);
 assert.deepEqual(calls,['POST','GET']);
});
