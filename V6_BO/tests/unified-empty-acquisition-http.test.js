'use strict';
// Exercise the actual shared reader and diagnostic route during cold boot.
// Empty market input must not be interpreted as a successful publication.
const test = require('node:test');
const assert = require('node:assert/strict');
const {createFixture} = require('./helpers/v6-studio-fixture');

test('cold boot serves both roles without a published market acquisition', async t => {
  const fixture = await createFixture({count: 3});
  t.after(() => fixture.close());
  for (const [role, token] of [['edit', fixture.token], ['view', fixture.viewerToken]]) {
    for (const path of ['/api/state', '/api/diag']) {
      const {status, body, headers} = await fixture.request(path, 'GET', null, token);
      assert.equal(status, 200, role + ' ' + path);
      assert.match(headers['cache-control'], /no-store/);
      assert.ok(!Object.hasOwn(body, 'marketQuoteGovernance'));
      if (path === '/api/state') {
        assert.equal(body.authenticated, true);
        assert.equal(body.sessionRole, role);
        assert.equal(body.marketAcquisition == null, true);
        if (role === 'view') assert.ok(!Object.hasOwn(body, 'systemReadiness'));
      } else {
        assert.equal(body.ok, true);
        assert.ok(Number.isSafeInteger(body.at));
        assert.equal(body.notificationArchive.receiverDeliveryCertified, false);
      }
      t.diagnostic(JSON.stringify({role, path, status, keys: Object.keys(body).length}));
    }
  }
});
