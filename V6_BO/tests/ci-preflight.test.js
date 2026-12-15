'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { deletedLiterals, removedExports } = require('../../scripts/ci/preflight.cjs');

test('preflight extracts deleted UI literals, skips paths/ids', () => {
  const diff = [
    "-  el.textContent = '所选日期尚无可见归档记录。';",
    "-  const p = 'some/path-name';",
    "+  el.textContent = '暂未取得记录。';",
  ].join('\n');
  assert.deepEqual(deletedLiterals(diff), ['所选日期尚无可见归档记录。']);
});

test('preflight extracts removed exports', () => {
  const diff = [
    '-exports.oldHelper = oldHelper;',
    '-module.exports = { alpha, beta: betaFn };',
    '-export function gamma() {}',
    '+exports.newHelper = newHelper;',
  ].join('\n');
  assert.deepEqual(removedExports(diff).sort(), ['alpha', 'beta', 'gamma', 'oldHelper']);
});
