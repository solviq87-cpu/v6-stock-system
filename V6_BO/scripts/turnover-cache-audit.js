#!/usr/bin/env node
'use strict';
// Read-only scan entry (batch41 #2): read a cache-export JSON file, print
// the suspected wrong-volume listing, write/delete/quarantine nothing.
// Input: {"entries":[{code,date,low,high,volume,amount}...]} or a bare
// entries array. Exit 2 when suspects are listed, 0 when clean, 1 on error.
// Production disposition of listed entries stays with the owner (主Codex).
const fs = require('node:fs');
const {scanTurnoverCache} = require('../src/core/turnover-cache-audit');

function run(argv) {
  if (argv.length !== 1) throw Error('用法: node scripts/turnover-cache-audit.js <cache-export.json>');
  const input = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
  return scanTurnoverCache(Array.isArray(input) ? input : input?.entries);
}

if (require.main === module) {
  try {
    const result = run(process.argv.slice(2));
    console.log(JSON.stringify(result, null, 2));
    if (result.summary.suspects > 0) process.exitCode = 2;
  } catch (e) {
    console.error('存量错量缓存只读扫描失败：' + String(e.message || e).slice(0, 200));
    process.exitCode = 1;
  }
}
module.exports = {run};
