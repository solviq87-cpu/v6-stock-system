'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { bindingFindings, isManifest } = require('../../scripts/ci/preflight.cjs');
const pins = file => file.endsWith('store.js') ? ['V6_BO/docs/manifest.json', 'V6_BO/archive/manifest.json'] : [];
test('pinned file without manifest change is a hard finding', () => {
  const r = bindingFindings([{ st: 'M', file: 'V6_BO/src/store.js' }], pins);
  assert.equal(r.hard.length, 1); assert.match(r.hard[0], /V6_BO\/docs\/manifest\.json/);
});
test('pinned file with manifest change only warns', () => {
  const r = bindingFindings([{ st: 'M', file: 'V6_BO/src/store.js' }, { st: 'M', file: 'V6_BO/docs/manifest.json' }], pins);
  assert.equal(r.hard.length, 0); assert.equal(r.warn.length, 1);
});
test('added/test files and archive manifests never hard-fail', () => {
  assert.equal(bindingFindings([{ st: 'A', file: 'V6_BO/src/store.js' }], pins).hard.length, 0);
  assert.equal(isManifest('V6_BO/archive/manifest.json'), false);
  assert.equal(isManifest('V6_BO/acceptance-80.json'), true);
});
