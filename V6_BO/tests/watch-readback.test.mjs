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

test('a re-read must confirm the saved watch list, including unrelated rows and capacity',async()=>{
 const receipt={...ok,items:[{code,name:'一',condition},{code:'600276',name:'二'}]};
 for(const changed of [{limit:21},{items:receipt.items.slice(0,1)},
     {items:[receipt.items[0],{...receipt.items[1],name:'三'}]},
     {items:[{...receipt.items[0],condition:{...condition,price:5}},receipt.items[1]]}]){
  const calls=[];
  const ctx={role:'edit',api:async(_,options)=>{
   calls.push(options.method);
   return options.method==='POST'?receipt:{...receipt,...changed};
  }};
  await assert.rejects(writeWatch(ctx,{code,enabled:true}),/自选回读/);
  assert.deepEqual(calls,['POST','GET']);
 }
 for(const patch of [{locked:true},{hidden:true},{partial:true},{items:[{code,name:0}]},
   {items:[{code:'999999'}]},{items:[{code,condition:{...condition,expiresAt:8640000000000000}}]}])
  assert.equal(validWatchList({...receipt,...patch}),false);
});
