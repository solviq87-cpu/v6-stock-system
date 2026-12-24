'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {workload} = require('../src/server/observation-workload');
test('queue counts reject concurrent rounds, damaged denominators and duplicate archive IDs', () => {
  const common = {researchOnly:true, canNotify:false, canTrade:false, pending:[], completed:[],
    counts:{total:0,pending:0,completed:0,due:0}};
  const queue = {...common, asOf:Date.now(), failed:[], counts:{...common.counts,failed:0}};
  const researchFollowups = {...common, unknown:[], counts:{...common.counts,unknown:0}};
  const input = {queue,researchFollowups};
  assert.equal(workload(input).total,0);
  assert.throws(()=>workload(input,{inFlight:true},{}));
  assert.throws(()=>workload(input,{},{last:{status:'checked'}}));
  queue.counts.total=1;
  assert.throws(()=>workload(input));
  queue.counts.total=queue.counts.pending=2;
  queue.pending=['a','a'].map(id=>({id,status:'pending',queuedAt:queue.asOf,nextAttemptAt:queue.asOf+1}));
  assert.throws(()=>workload(input));
  queue.pending[1].id='b';
  assert.equal(workload(input).queued,2);
  queue.counts.due=1;
  assert.throws(()=>workload(input));
});
