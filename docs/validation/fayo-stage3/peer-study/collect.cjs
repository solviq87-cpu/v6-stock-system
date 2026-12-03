'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { fetchPublicStockHistory } = require('../../../../V6_BO/src/core/public-stock-history');
const { symbols } = require('./protocol.json');

async function collect(destination) {
  if (!destination) throw Error('需要新的私有输出目录');
  fs.mkdirSync(destination, { mode: 0o700 });
  for (const { code } of symbols) {
    const result = await fetchPublicStockHistory({ symbol: code, provider: 'tencent', historyDays: 120 });
    fs.writeFileSync(path.join(destination, code + '.json'), JSON.stringify(result), { flag: 'wx', mode: 0o600 });
    if (result.status !== 'observed-unverified') throw Error(code + ': ' + JSON.stringify(result.errors));
  }
}
collect(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
