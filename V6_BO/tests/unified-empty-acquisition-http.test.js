'use strict';
// Exercise the actual shared reader and diagnostic route during cold boot.
// Empty market input must not be interpreted as a successful publication.
const test = require('node:test');
const assert = require('node:assert/strict');
const {createFixture} = require('./helpers/v6-studio-fixture');

test('cold boot serves the owner without a market publication and rejects historical viewers', async t => {
  const fixture = await createFixture({count: 3});
  t.after(() => fixture.close());
  for (const [role, token] of [['edit', fixture.token], ['view', fixture.viewerToken]]) {
    for (const path of ['/api/state', '/api/diag']) {
      const {status, body, headers} = await fixture.request(path, 'GET', null, token);
      if(role==='view'){
        assert.equal(status,403);assert.equal(body.locked,true);assert.equal(body.systemReadiness,undefined);
        assert.equal(body.marketAcquisition,undefined);assert.equal(body.notificationArchive,undefined);
        assert.match(headers['cache-control'],/no-store/);
        continue;
      }
      assert.equal(status, 200, role + ' ' + path);
      assert.match(headers['cache-control'], /no-store/);
      assert.ok(!Object.hasOwn(body, 'marketQuoteGovernance'));
      if (path === '/api/state') {
        assert.equal(body.authenticated, true);
        assert.equal(body.sessionRole, role);
        assert.equal(body.marketAcquisition == null, true);
      } else {
        assert.equal(body.ok, true);
        assert.ok(Number.isSafeInteger(body.at));
        assert.equal(body.notificationArchive.receiverDeliveryCertified, false);
      }
      t.diagnostic(JSON.stringify({role, path, status, keys: Object.keys(body).length}));
    }
  }
});
