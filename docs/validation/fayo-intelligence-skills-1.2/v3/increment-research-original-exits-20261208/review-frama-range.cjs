'use strict';
// An independent scale-invariance counterexample for the exact candidate file.
// Optional third argument reads a saved Git source; no repository file is edited.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {createRequire} = require('node:module');
const repo = path.resolve(process.argv[2] || '.');
const ref = process.argv[3] || null;
const relative = 'V6_BO/src/core/research-adaptive-moving-averages.js';
const file = path.join(repo, relative);
const source = ref ? execFileSync('git', ['show', ref + ':' + relative], {cwd: repo, encoding: 'utf8'}) : fs.readFileSync(file, 'utf8');
const moduleObject = {exports: {}};
new Function('require', 'module', 'exports', source)(createRequire(file), moduleObject, moduleObject.exports);
const {adaptiveMovingAverageSeries: series} = moduleObject.exports;
const period = 500, observations = 550, scale = Number.MIN_VALUE;
function input(multiplier) {
  return Array.from({length: observations}, (_, i) => {
    const price = i % 2 ? 200 : 100;
    const high = (price + 50) * multiplier, low = (price - 50) * multiplier;
    return {price: high / 2 + low / 2, high, low};
  });
}
const ordinary = series(input(1), {period});
const tiny = series(input(scale), {period});
// Every half and full window spans exactly 200 units. Thus its dimension is
// exactly log2(2 * (1 + 1)) = 2, independent of decimal representation or scale.
const alpha = 2 / 199, expectedUnscaled = alpha * 100 + (1 - alpha) * 200;
const actualUnscaled = tiny.points[period].values.frama / scale;
// A one-MIN_VALUE quantum allows the unavoidable final subnormal rounding.
const allowedErrorInMinUnits = 1;
const corrected = Number.isFinite(actualUnscaled) && Math.abs(actualUnscaled - expectedUnscaled) <= allowedErrorInMinUnits;
console.log(JSON.stringify({
  schemaVersion: 1,
  inspectedRef: ref,
  sourcePath: relative,
  sourceSha256: crypto.createHash('sha256').update(source).digest('hex'),
  period, observations, scale,
  independentDimension: 2,
  independentAlpha: alpha,
  expectedUnscaled,
  ordinaryUnscaled: ordinary.points[period].values.frama,
  tinyNormalized: actualUnscaled,
  currentInputNormalized: tiny.points[period].values.frama === input(scale)[period].price,
  unavailable: tiny.points[period].unavailable.frama || null,
  allowedErrorInMinUnits,
  corrected,
  candidateOnly: true,
  productionDefectClaimed: false,
  mutatedFiles: 0
}, null, 2));
process.exitCode = corrected ? 0 : 1;
