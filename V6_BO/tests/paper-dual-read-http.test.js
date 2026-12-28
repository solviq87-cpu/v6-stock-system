'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createFixture} = require('./helpers/v6-studio-fixture');

test('C10/C27 original paper and ledger HTTP reads share evidence and invalidate on write', async t => {
  const {paperView} = await import('../public/nova/muse-wiring-batch10.mjs');
  const f = await createFixture({count:1});
  t.after(() => f.close());
  for (const route of ['/api/paper', '/api/paper/ledger']) {
    for (const token of ['',f.viewerToken]) {
      const r = await f.request(route,'GET',null,token);
      assert.equal(r.body.paper,undefined);
      assert.notEqual(r.body.ok,true);
    }
  }
  const read = async route => {
    const r = await f.request(route);
    assert.equal(r.body.ok,true,r.body.error);
    return r.body;
  };
  const paper = await read('/api/paper'), ledger = await read('/api/paper/ledger');
  for (const row of paperView(paper,ledger)) {
    assert.equal(row.state,'ready',JSON.stringify(row));
    assert.equal(row.cash,row.availableCash);
    assert.equal(row.reservedCash,0);
    assert.equal(row.positionsCount,0);
    assert.equal(ledger.paper[row.key].accounting.cashEvidence.canTrade,false);
  }
  const patch = {action:'toggle',account:'pool',expectedEnabled:paper.paper.pool.enabled};
  const denied = await f.request('/api/paper','POST',patch,f.viewerToken);
  assert.notEqual(denied.body.ok,true);
  assert.equal(paperView(paper,await read('/api/paper/ledger'))[0].state,'ready');
  const changed = await f.request('/api/paper','POST',patch);
  assert.equal(changed.body.ok,true,changed.body.error);
  const updated = await read('/api/paper/ledger');
  assert.deepEqual(paperView(paper,updated).map(row=>row.state),['conflict','ready']);
  assert.deepEqual(paperView(await read('/api/paper'),updated).map(row=>row.state),['ready','ready']);
});
