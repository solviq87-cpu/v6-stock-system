#!/usr/bin/env node
'use strict';
// WB-125 · 真实运行盘中修复运行时并落盘实际输出证据（不发请求、零新增费用）。
const fs = require('node:fs');
const path = require('node:path');
const rt = require('../src/core/intraday-quote-runtime.cjs');
const ROOT = path.resolve(__dirname, '../..');
const report = rt.intraday8Report(ROOT);
const summary = rt.summary(ROOT);
const out = {
  schemaVersion: 1,
  title: 'WB-125 · 盘中 8 项报价缺失/超时/涨速/评分/主备补采真实修复运行时实际输出',
  date: '2026-12-26',
  inheritedHead: '4623b9d103fcdc64a2fe303eb7da2389054f70fe',
  method: '真实运行 V6_BO/src/core/intraday-quote-runtime.cjs；主源=WB-122 已落盘新浪不复权日线（无同批分钟即时价），备用源=WB-125 落盘腾讯免费分时 484 根交易时段分钟行情；超时记录取自 09:30 隔离进程原始三轮档案 errors；盘后重复采样用于同页同值去重验证。全部为离线真实历史交易时段重放，不冒充生产实时/集合竞价/双端验收。',
  runtimeModule: 'V6_BO/src/core/intraday-quote-runtime.cjs',
  inputArchives: [
    'docs/validation/fayo-wb125-real-minute-input-20261225.json',
    'docs/validation/fayo-wb122-real-market-input-20261225.json',
    'docs/validation/fayo-1149-intraday-108.json',
  ],
  summary,
  replay: {
    rowCount: report.replay.rowCount,
    dedupedRowCount: report.replay.dedupedRowCount,
    dedupRemoved: report.replay.dedupRemoved,
    primaryMissing: report.replay.primaryMissing,
    timedOut: report.replay.timedOut,
    retries: report.replay.retries,
    backupRecovered: report.replay.backupRecovered,
    netRecovered: report.replay.netRecovered,
    unrecovered: report.replay.unrecovered,
    realTimeoutRecords: report.replay.realTimeoutRecords,
    results: report.replay.results,
  },
  realRiseSpeed: report.speed,
  factorScoreVerifier: report.score,
  intraday8: report.items,
  boundaries: [
    '离线真实历史交易时段重放，不是生产实时、集合竞价或双端验收回包',
    '不补零、不插值、不以日涨幅替代原生涨速、不人为注入超时或撞源',
    '零新增费用、不合并 dev、不部署、不实发、不实盘、不擅自正式签收',
  ],
  formallyAcceptedNew: 0,
};
fs.writeFileSync(path.join(ROOT, 'docs/validation/fayo-wb125-intraday-runtime-20261226.json'), JSON.stringify(out, null, 1) + '\n');
console.log('summary', JSON.stringify(summary));
