#!/usr/bin/env node
'use strict';
// Read-only diagnostic entry (batch41 #1), same pattern as
// scripts/quote-dual-source-diagnostic.js: read a JSON snapshot file, print
// the report, write nothing. Input: {"views":[{view,asOf,rows|items}...],
// "codes":[...]?} or a bare views array. Exit 2 only when a same-instant
// price conflict alerts; time-skew/unknown exit 0. Never sends a notice.
const fs = require('node:fs');
const {buildQuoteSsotDiagnostic} = require('../src/core/quote-ssot-diagnostic');

function run(argv) {
  if (argv.length !== 1) throw Error('用法: node scripts/quote-ssot-diagnostic.js <views.json>');
  const input = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
  const views = Array.isArray(input) ? input : input?.views;
  const codes = Array.isArray(input) ? undefined : input?.codes;
  return buildQuoteSsotDiagnostic(views, {codes, now: Date.now()});
}

if (require.main === module) {
  try {
    const result = run(process.argv.slice(2));
    console.log(JSON.stringify(result, null, 2));
    if (result.alert.level === 'alert') process.exitCode = 2;
  } catch (e) {
    console.error('报价SSOT只读诊断失败：' + String(e.message || e).slice(0, 200));
    process.exitCode = 1;
  }
}
module.exports = {run};
