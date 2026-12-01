#!/usr/bin/env node
'use strict';
const {collect} = require('../src/core/treasury-yield-curve');
async function main(args) {
  const [year, archiveRoot] = args;
  if (args.length !== 2 || !/^\d{4}$/.test(year) || !archiveRoot) throw Error('用法: node scripts/collect-treasury-yields.js <年份> <私有研究档案目录>');
  const result = await collect({year:Number(year),archiveRoot});
  console.log(JSON.stringify({provider:result.provider, sourceUrl:result.sourceUrl, year:result.year,
    records:result.rows.length, observedAt:result.observedAt, receipt:result.archiveReceipt, canTrade:false}));
}
if (require.main === module) main(process.argv.slice(2)).catch(error => {console.error(error.message); process.exitCode = 1;});
