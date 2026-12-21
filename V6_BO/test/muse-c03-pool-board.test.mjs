import test from 'node:test';
import assert from 'node:assert/strict';
import {poolBoard,POOL_DEFS} from '../public/nova/muse-wiring-shell.mjs';
const day='2026-12-11';
function read(id,data,close=false,role='edit'){
 const route=POOL_DEFS.find(p=>p.id===id).route;
 return poolBoard({'/api/state':{marketClock:{day},...(close?{closeSession:{tradeDate:day,cards:{[id]:data}}}:{})},
  [route]:data},role).find(p=>p.id===id);
}
const empty={items:[],count:0,ran:true,judged:true,completeForScope:true,snapshotDay:day,tradeDate:day};
for(const close of [false,true])test('C03 requires a balanced scope before reporting zero '+(close?'close':'route'),()=>{
 for(const id of ['auction','intraday','wash','matches','quant']){
  for(const patch of [{count:null},{count:2},{items:[null]},{hasMore:true},{completeForScope:false},{nextCursor:'more'},
   {scanCoverage:{unjudged:1}},{snapshotDay:'20261210'},{day:'2026-12-10'},{retracted:true},{candidates:[null]}]){
   const p=read(id,{...empty,...patch},close);
   assert.equal(p.count,null,id+JSON.stringify(patch));assert.notEqual(p.state,'empty');
  }
  const p=read(id,empty,close);
  assert.equal(p.count,['quant','matches'].includes(id)?null:0,id);
 }
 assert.equal(read('wash',empty,close,'view').state,'forbidden');
});
test('C03 keeps delivered rows separate from publisher count and hides contradictory counts',()=>{
 const data={snapshotDay:day,items:[{code:'600000'}],count:12,washCoverage:{matched:14}};
 for(const close of [false,true]){
  const p=read('wash',data,close);
  assert.equal(p.count,1);assert.equal(p.meta.reportedCount,12);
  for(const patch of [{count:0},{count:19},{count:NaN},{items:[...data.items,...data.items]}]){
   assert.equal(read('wash',{...data,...patch},close).meta?.reportedCount,undefined);
  }
 }
});
import {receiptOk} from '../public/nova/muse-wiring-state.mjs';
test('only explicit own booleans represent native positive or negative receipts',()=>{
 for(const ok of [true,false])assert.equal(receiptOk({ok}),ok);
 for(const item of [Object.create({ok:true}),{ok:1},{ok:'false'},{ok:[true]},null,{}, {get ok(){throw Error('not data')}}])
  assert.equal(receiptOk(item),null);
 for(const ok of [false,'false',0,{},null])assert.equal(read('intraday',{...empty,ok}).count,null);
});
