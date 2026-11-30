'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const {createManualNoteRequest}=require('../src/server/manual-note-request');
const START=Date.parse('2026-11-30T10:00:00+08:00');
function fixture(overrides={}){
  const f={now:START,editor:true,revision:1,epoch:1,preferences:{enabled:true},receipts:[]};
  f.options={createdAt:START,clock:()=>f.now,authorized:()=>f.editor,privateReady:()=>true,
    readConfiguration:()=>({revision:f.revision,configured:f.preferences!==undefined,preferences:f.preferences}),
    readAuthority:()=>({revision:f.revision,epoch:f.epoch,channel:{id:'private',secret:'',revision:1}}),
    record:row=>f.receipts.push(row),isUnknown:msg=>/unknown|未知/i.test(String(msg)),...overrides};
  f.request=createManualNoteRequest(f.options);return f;
}

test('manual note async, throwing and malformed authority inputs cannot permit an attempt',()=>{
  for(const options of [{authorized:async()=>true},{privateReady:async()=>true},{clock:async()=>START},
    {readConfiguration:async()=>({})},{readAuthority:async()=>({})},{readAuthority:()=>null},
    {readConfiguration:()=>{throw Error('disk unavailable');}},{createdAt:0}]){
    const f=fixture(options);assert.equal(f.request.beforeSend().ok,false);assert.equal(f.request.admit(false).status,'blocked');
  }
  const f=fixture();f.preferences={enabled:'true'};assert.equal(f.request.beforeSend().ok,false);
});

test('observed request revocation remains denied after restoration instead of reviving the queued note',()=>{
  const f=fixture();assert.equal(f.request.beforeSend().ok,true);f.editor=false;
  assert.equal(f.request.beforeSend().ok,false);f.editor=true;assert.equal(f.request.beforeSend().ok,false);
  const g=fixture();g.epoch++;assert.equal(g.request.beforeSend().ok,false);g.epoch--;
  assert.equal(g.request.beforeSend().ok,false);
});

test('callback-side revocation during the final authority read is checked before admitting the native attempt',()=>{
  let reads=0,editor=true;
  const f=fixture({authorized:()=>editor,readAuthority:()=>{
    reads++;if(reads===2)editor=false;return {revision:1,epoch:1,channel:{id:'private',secret:'',revision:1}};
  }});
  assert.equal(f.request.beforeSend().ok,false);
});

test('contradictory and unverifiable receipt claims remain unknown and terminal unknown never becomes success',()=>{
  for(const receipt of [{ok:true,status:'unknown'},{ok:true,status:'rejected'},{ok:false,status:'accepted'},
    {ok:false,msg:''},{ok:'true',msg:'success'},null]){
    const f=fixture();f.request.admit(true);f.request.onReceipt(receipt);
    assert.equal(f.receipts.at(-1).status,'unknown');assert.equal(f.receipts.at(-1).gatewayAccepted,null);
    const count=f.receipts.length;f.request.onReceipt({ok:true,msg:'success'});assert.equal(f.receipts.length,count);
  }
  const f=fixture({isUnknown:async()=>false});f.request.admit(true);f.request.onReceipt({ok:true,msg:'success'});
  assert.equal(f.receipts.at(-1).status,'unknown');
});

test('an explicit rejected admission cannot be rewritten by a later transport callback or duplicate caller',()=>{
  const f=fixture(),first=f.request.admit(false);assert.equal(f.request.admit(true),first);
  f.request.onReceipt({ok:true,msg:'success'});assert.equal(f.receipts.length,1);assert.equal(f.receipts[0].status,'blocked');
  assert.equal(f.receipts[0].receiverConfirmed,false);assert.ok(Object.isFrozen(f.receipts[0]));
  assert.notEqual(f.request.requestId,fixture().request.requestId);
});

test('a synchronous terminal receipt before admission never regresses to queued or discards accepted or unknown evidence',()=>{
  for(const [receipt,status,accepted,ok] of [
    [{ok:true,msg:'success'},'accepted',true,true],
    [{ok:false,msg:'结果未知'},'unknown',null,true],
    [{ok:false,msg:'code=19001 rejected'},'rejected',false,false],
    [{ok:false,localReview:{ok:false},msg:'denied'},'blocked',false,false]
  ]){
    for(const sent of [false,true]){
      const f=fixture();f.request.onReceipt(receipt);
      const result=f.request.admit(sent);
      assert.equal(result.status,status);assert.equal(result.gatewayAccepted,accepted);assert.equal(result.ok,ok);
      assert.equal(result.receiverConfirmed,false);assert.equal(f.receipts.length,1);
      assert.equal(f.receipts[0].status,status);assert.equal(f.request.admit(!sent),result);
    }
  }
});
