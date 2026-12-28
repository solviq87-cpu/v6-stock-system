#!/usr/bin/env node
'use strict';
// Local read-only review. Do not copy into an active deployment. Keep the
// snapshot and the qfq series separate: older qfq prices and estimated
// amounts cannot substitute for the exchange's reported cash turnover.
const fs = require('node:fs');
const path = require('node:path');
const {isAShareCalendarDate, assessDailyBarFinality, aShareCalendarDate} = require('../src/core/a-share-calendar');
const {dailyKlineMetadataValid, dailyProviderRowsValid, dailySecurityIdentity} = require('../src/core/kline-source-continuity');

async function prepare([root, day, ...codes], provider = require('../em')) {
  if (!root || !isAShareCalendarDate(day) || day > aShareCalendarDate(Date.now()) ||
      codes.length < 1 || codes.length > 20 || new Set(codes).size !== codes.length ||
      codes.some(c => !/^(?:60|68|00|30)\d{4}$/.test(c))) {
    throw Error('用法 node --use-env-proxy scripts/prepare-local-market.js 新目录 YYYY-MM-DD 沪深六位代码...（最多20股）');
  }
  if (fs.existsSync(root)) throw Error('请使用新目录，禁止覆盖现有行情');
  const quotes = await provider.fetchBatchSnapshotTx(codes);
  if (!Array.isArray(quotes) || quotes.length !== codes.length) throw Error('快照覆盖不全');
  const histories = [];
  for (const code of codes) {
    const quote = quotes.find(q => q.code === code);
    if (!quote || quote.quoteSource !== 'tencent' || quote.priceBasis !== 'unadjusted' || quote.tradeDate !== day ||
        quote.canTrade !== false || quote.canNotify !== false || quote.volumeUnit !== 'lots' ||
        !Number.isSafeInteger(quote.quoteAt) || !Number.isSafeInteger(quote.receivedAt) ||
        quote.receivedAt > Date.now() || quote.receivedAt < quote.quoteAt ||
        aShareCalendarDate(quote.quoteAt) !== day || quote.quoteAt < Date.parse(day + 'T15:00:00+08:00') ||
        !assessDailyBarFinality(day, {observedAt: quote.receivedAt}).usable) {
      throw Error(code + ' 收盘快照无效或日期不匹配');
    }
    const k = await provider.fetchKlineTx(code, 250);
    if (!k || k.code !== code || k.src !== 'tx' || k.adjust !== 'qfq' || k.volumeUnit !== 'lots' ||
        dailySecurityIdentity(k, code) !== 'matched' || !dailyKlineMetadataValid(k, {expectedBasis:'qfq'}) ||
        !Number.isSafeInteger(k.receivedAt) || !assessDailyBarFinality(day, {observedAt: k.receivedAt}).usable ||
        !dailyProviderRowsValid(k.rows, Date.now())) throw Error(code + ' 前复权日线校验失败');
    const bar = k.rows.at(-1);
    if (bar.date !== day || bar.close !== quote.price ||
        ['open','high','low','volume'].some(key => bar[key] !== quote[key])) {
      throw Error(code + ' 同日量价与快照不一致');
    }
    histories.push({...k, name:quote.name});
  }
  // Exclusive creation after the entire batch passes. Never delete an
  // existing directory, including one created concurrently by another run.
  fs.mkdirSync(root, {mode:0o700});
  try {
    const cache = path.join(root, '.kline_cache');
    fs.mkdirSync(cache, {mode:0o700});
    const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value), {flag:'wx',mode:0o600});
    for (const k of histories) write(path.join(cache,k.code+'.json'), k);
    write(path.join(root,'quotes.json'), quotes);
  } catch (err) {
    fs.rmSync(root,{recursive:true,force:true});
    throw err;
  }
  return {day, source:'tencent', canTrade:false, canNotify:false,
    stocks:histories.map(k => ({code:k.code, bars:k.rows.length, close:k.rows.at(-1).close}))};
}
module.exports = {prepare};
if (require.main === module) prepare(process.argv.slice(2)).then(console.log).catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
