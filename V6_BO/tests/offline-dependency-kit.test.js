'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');

test('offline dependency kit verifies external pins, source contracts and hostile inputs', () => {
  const result = spawnSync(process.env.V6_NATIVE_PYTHON || 'python3',
    ['-m', 'unittest', 'test_offline_dependency_kit', '-v'],
    {cwd: __dirname, encoding: 'utf8', timeout: 30000});
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /Ran 8 tests/);
  assert.match(result.stderr, /\nOK\s*$/);
});
