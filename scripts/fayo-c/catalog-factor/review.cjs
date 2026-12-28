'use strict';
// Existing module tests establish their own contracts, never a grade for the whole candidate.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const read = p => fs.readFileSync(path.join(root, p));
const hash = p => createHash('sha256').update(read(p)).digest('hex');
const originalTests = {
  'historical-indicators': 'indicators-ladder',
  'market-breadth': 'market-breadth-observed',
  'research-sector-structure': 'research-stage4-sector-d',
  'total-taskbook-closure-runtime': 'wb127-total-taskbook-closure',
  'model-features': 'model-research',
  'research-risk-adjusted-strength': 'research-stage4-indicators-a',
  'advanced-portfolio-evidence#previewPlanBatch': 'c-batch-budget-exit',
  'lhb-evidence': 'fayo-d-lhb-evidence-integrity',
  'security-lifecycle-evidence': 'fayo-d-security-lifecycle-evidence',
  'research-announcement-chain': 'research-stage4-announce-h',
};

function review() {
  const { distillationLoop } = require('../../../V6_BO/src/core/total-taskbook-closure-runtime.cjs');
  const { factorGroups, formallyAcceptedNew } = distillationLoop(root, {});
  assert.equal(formallyAcceptedNew, 0);
  const sources = {}, records = [], files = {};
  for (const {group, entries} of factorGroups) {
    for (const row of entries) {
      const [file, method] = row.source.split('#');
      assert.match(file, /^V6_BO\/src\/(core|strategy)\/[a-z0-9-]+\.c?js$/);
      const moduleName = path.basename(file, path.extname(file));
      const name = originalTests[moduleName + '#' + method] ?? originalTests[moduleName] ?? moduleName;
      const test = 'V6_BO/tests/' + name + '.test.' + (name.startsWith('wb') ? 'mjs' : 'js');
      assert.equal(typeof require(path.join(root, file))[method], 'function', row.source);
      const testContent = read(test).toString();
      assert.ok(testContent.includes('/' + moduleName), test);
      sources[row.source] = {
        test, methodNamedInTest: testContent.includes(method),
      };
      files[file] ??= hash(file);
      files[test] ??= hash(test);
      records.push({ group: group[0], ...row });
    }
  }
  return {
    mode: 'catalog-and-module-links-only',
    counts: { entries: records.length, formula: records.filter(e => e.coverage === 'formula').length,
      component: records.filter(e => e.coverage === 'component').length,
      distinctSourceMethods: Object.keys(sources).length, formallyAcceptedNew },
    records, sources, files,
  };
}
if (require.main === module) {
  const report = review();
  console.log(process.argv.includes('--tests') ? [...new Set(Object.values(report.sources).map(s => s.test))].sort().join('\n') :
    JSON.stringify(report, null, 2));
}
module.exports = { root, review };
