import test from 'node:test';
import assert from 'node:assert/strict';
import {closedPoolArchiveState as state} from '../public/nova/market.js';
const friday='20261211';
test('old archives are historical even when their original scope declared complete and empty',()=>{
 assert.deepEqual(state({snapshotDay:'20261207',completeForScope:true,count:0},friday),{state:'historical',day:'2026-12-07'});
 assert.equal(state({snapshotDay:'2026-12-07',items:[{code:'600000'}]},friday).state,'historical');
});
test('current close, live results, and unverifiable dates remain separate',()=>{
 assert.equal(state({snapshotDay:'2026-12-11',count:0},friday).state,'same-session');
 assert.equal(state({items:[{code:'600000'}]},null).state,'live');
 assert.equal(state({isSnapshot:true,snapshotDay:'20261207'},null).state,'undated');
 assert.equal(state({count:0},friday).state,'undated');
 assert.equal(state({snapshotDay:friday,freezeUnavailable:true},friday).state,'unavailable');
 assert.equal(state({snapshotDay:'20261214'},friday).state,'date-conflict');
});
test('noncanonical or nonexistent archive dates can never validate a complete zero or masquerade as history',()=>{
 for(const bad of ['2026-02-30','20260230','20261211-unknown','2026/12/11',20261211,'2026-00-10','2026-13-11']){
  const data={snapshotDay:bad,completeForScope:true,count:0};
  assert.equal(state(data,friday).state,'date-conflict',String(bad));
  assert.equal(state(data,null).state,'date-conflict',String(bad));
 }
 assert.equal(state({snapshotDay:friday,completeForScope:true,count:0},'2026-02-30').state,'date-conflict');
});
