import test from 'node:test';
import assert from 'node:assert/strict';
import {accountRows,ledgerReadout,accountOverview} from '../public/nova/account-readout.mjs';

test('only an explicit well-formed collection can be shown as an empty account',()=>{
 for(const value of [undefined,null,false,0,'',{},[null],[false],[1]])assert.equal(accountRows(value),null);
 assert.deepEqual(accountRows([]),[]);
 assert.deepEqual(accountRows([{code:'600001'}]),[{code:'600001'}]);
 assert.deepEqual(accountRows({},{keyed:true}),[]);
 assert.deepEqual(accountRows({'600001':{code:'600001'}},{keyed:true}),[{code:'600001'}]);
 assert.equal(accountRows({'600001':null},{keyed:true}),null);
});
test('modern accounting remains authoritative when older fallback fields contradict its evidence',()=>{
 const value={accounting:{cash:0,realizedPnl:0,positions:null,auditStatus:'incomplete'},positions:[],events:null,ledger:[],audit:{ok:true}};
 const before=JSON.stringify(value),v=ledgerReadout(value);
 assert.equal(v.totals.cash,0);assert.equal(v.totals.realizedPnl,0);
 assert.equal(v.positions,null);assert.equal(v.events,null);assert.equal(v.audit,'对账证据不完整');
 assert.equal(JSON.stringify(value),before);
});
test('explicit authoritative empty collections and a passed audit are preserved',()=>{
 const v=ledgerReadout({accounting:{cash:0,positions:[],auditStatus:'passed'},events:[]});
 assert.deepEqual(v.positions,[]);assert.deepEqual(v.events,[]);assert.equal(v.audit,'已核对');
});
test('replica and missing accounting cannot acquire a successful audit from old fields',()=>{
 for(const accounting of [null,{}, {auditStatus:'replica'}]){
  const v=ledgerReadout({accounting,summary:{cash:9},positions:[],audit:{ok:true}});
  assert.equal(v.positions,null);assert.equal(v.totals.cash,undefined);
  assert.notEqual(v.audit,'已核对');
 }
});
test('old explicitly keyed holdings and event arrays remain readable without inventing missing arrays',()=>{
 const v=ledgerReadout({summary:{cash:0},positions:{'600001':{code:'600001'}},ledger:[],audit:{ok:true}});
 assert.equal(v.totals.cash,0);assert.equal(v.positions.length,1);assert.deepEqual(v.events,[]);assert.equal(v.audit,'已核对');
 assert.equal(ledgerReadout({summary:{cash:1}}).positions,null);
});
test('overview preserves independent account results and respects the private hidden marker',()=>{
 const pre={equity:0,totalPct:0};
 assert.deepEqual(accountOverview({pre}),{pool:null,pre,hidden:false});
 assert.deepEqual(accountOverview({pre,hidden:true}),{pool:null,pre:null,hidden:true});
 assert.equal(accountOverview({pool:false}).pool,null);
});
