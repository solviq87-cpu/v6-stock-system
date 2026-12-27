'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFixture}=require('./helpers/v6-studio-fixture');
test('C27/C28 editor projection never initializes or writes an account, and denies viewer reads',async t=>{
 const f=await createFixture({count:0});
 t.after(()=>f.close());
 const path='/api/research/order-account';
 const read=async(q,token=f.token)=>(await f.request(path+'?accountId=pool&view='+q,'GET',null,token)).body;
 const before=await read("read");assert.equal(before.ok,true);
 const post=async b=>(await f.request(path,"POST",{accountId:"pool",...b})).body;
 const original=(await post({action:'read'})).result;
 for(const view of ['read','audit','reconcile','risk-evidence-status&tradeDate=2026-12-17&symbol=600000']){
  assert.notEqual((await read(view,f.viewerToken)).ok,true);
  const r=await read(view);assert.equal(r.ok,true,view);assert.equal(r.paperOnly,true);assert.equal(r.brokerConnected,false);
  if(view==='read')assert.deepEqual(r.result,original);
  if(view==='audit')assert.deepEqual(r.result.events,[]);
  if(view.startsWith('risk'))assert.equal(r.result.symbol,'600000');
 }
 for(const q of ['submit','configure','read&view=submit','read&action=submit','read&accountId=pre','audit&afterSequence=-2','risk-evidence-status','import-risk-evidence-batch','initialize','set-defense']){
  assert.equal((await read(q)).ok,false,q);
 }
 assert.deepEqual((await post({action:'read'})).result,original);
});
