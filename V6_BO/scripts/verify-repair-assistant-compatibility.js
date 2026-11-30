#!/usr/bin/env node
'use strict';

// Read a specifically supplied existing assistant module. This check creates
// no preferences, channels, messages, timers or production notification state.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const {createRequire} = require('node:module');
const sha = input => crypto.createHash('sha256').update(input).digest('hex');

function verify(modulePath) {
  const file = path.resolve(modulePath);
  if (path.basename(file) !== 'investment-assistant-preferences.js' || !fs.statSync(file).isFile())
    throw Error('--module 必须指定已有 investment-assistant-preferences.js 文件');
  const bytes = fs.readFileSync(file), preferences = require(file);
  if (typeof preferences.readAssistantPreferences !== 'function' || typeof preferences.assistantSubscription !== 'function')
    throw Error('已有助理模块未提供所需偏好读取与订阅合同');
  const producerFile = path.resolve(__dirname, '../src/server/assistant-repair-pattern-producer.js');
  const source = fs.readFileSync(producerFile, 'utf8'), localRequire = createRequire(producerFile);
  const context = {module: {exports: {}}, require(name) {
    return name === '../core/investment-assistant-preferences' ? preferences : localRequire(name);
  }};
  vm.createContext(context);
  vm.runInContext(source, context, {filename: producerFile, timeout: 1000});
  const read = context.module.exports.readRepairSubscription;
  const baseSignal = {code: '600000', state: 'repair_confirmed', lifecycle: 'active',
    independentRisks: [], planReviewBlockers: []};
  const samples = [
    ['candidate', {...baseSignal, state: 'repair_candidate'}],
    ['confirmed', baseSignal],
    ['withdrawn', {...baseSignal, state: 'insufficient_evidence', lifecycle: 'invalidated'}],
    ['expired', {...baseSignal, lifecycle: 'expired'}],
    ['weakening', {...baseSignal, state: 'weakening', lifecycle: 'invalidated'}],
    ['plan-review-blocked', {...baseSignal, planReviewBlockers: ['historical-traded-volume-overhead']}]
  ];
  const rows = [];
  function check(id, configuration, signal, expected, extras = {}) {
    const result = read({configuration, signal, holdings: ['600000'], watchlist: [{code: '600000'}], ...extras});
    rows.push({id, expectedScopeMatch: expected, actualScopeMatch: result.ok === true,
      reason: result.reason ?? 'matched', scopeOnly: result.scopeOnly === true, canNotify: result.canNotify,
      policyStatus: result.policyStatus,
      pass: result.ok === expected && result.scopeOnly === true && result.canNotify === false &&
        result.policyStatus === 'assistant-policy-integration-pending'});
  }
  for (const mode of ['custom', 'ai-research', 'holdings-only', 'watchlist-only']) {
    for (const [stage, signal] of samples) check(mode + '/' + stage,
      {configured: true, preferences: {enabled: true, mode}}, signal, true);
  }
  for (const mode of ['holdings-only', 'watchlist-only']) check(mode + '/outside-symbol',
    {configured: true, preferences: {enabled: true, mode}}, {...baseSignal, code: '600001'}, false);
  for (const [stage, signal] of samples) check('risk-only/' + stage,
    {configured: true, preferences: {enabled: true, mode: 'risk-only'}}, signal, !['candidate', 'confirmed'].includes(stage));
  for (const mode of ['important-opportunities', 'market-summary', 'industries-only']) check(mode + '/no-eligible-scope',
    {configured: true, preferences: {enabled: true, mode, ...(mode === 'industries-only' ? {industries: ['电子']} : {})}}, baseSignal, false);
  check('not-configured', {configured: false}, baseSignal, false);
  check('disabled-by-default', {configured: true}, baseSignal, false);
  check('monitor-off', {configured: true, preferences: {enabled: true, schedule: {monitor: false}}}, baseSignal, false);
  check('research-category-off', {configured: true, preferences: {enabled: true, mode: 'ai-research', categories: {research: false}}}, baseSignal, false);
  check('stock-subscription-with-research-off', {configured: true, preferences: {enabled: true, mode: 'holdings-only', categories: {research: false}}}, baseSignal, true);
  check('malformed-saved-preferences', {configured: true, preferences: {enabled: true, undefinedOption: true}}, baseSignal, false);
  if (sha(fs.readFileSync(file)) !== sha(bytes) || sha(fs.readFileSync(producerFile, 'utf8')) !== sha(source))
    throw Error('兼容检查期间源文件发生变化，需要重跑而非混用版本');
  const passed = rows.filter(row => row.pass).length;
  return {schemaVersion: 1, scope: 'existing assistant preference contract compatibility only',
    checkedAt: Date.now(), module: {path: file, sha256: sha(bytes)}, producer: {path: producerFile, sha256: sha(source)},
    cases: rows.length, passed, failed: rows.length - passed, rows, actualNetworkMessages: 0,
    actualDeliveryVerified: false, strategyEffectVerified: false,
    policyIntegration: context.module.exports.POLICY_INTEGRATION_STATUS, canNotify: false,
    limitations: ['不证明完整助理发送审核、生产配置、私密通道或接收端送达',
      '行业模式缺少可靠所属行业证据时保持拒绝；研究形态不冒充已验证机会',
      '指定模块只在本次检查临时注入，不复制到项目或修改其偏好']};
}

function main(args = process.argv.slice(2)) {
  const options = {};
  for (let index = 0; index < args.length; index++) {
    if (['--module', '--output'].includes(args[index]) && args[index + 1]) options[args[index].slice(2)] = args[++index];
    else if (args[index] === '--help') {
      process.stdout.write('node scripts/verify-repair-assistant-compatibility.js --module /absolute/path/investment-assistant-preferences.js [--output REPORT.json]\n');
      return;
    } else throw Error('未知或缺值参数：' + args[index]);
  }
  if (!options.module) throw Error('必须显式指定 --module；不猜测其他工作区或读取生产偏好');
  const report = verify(options.module);
  if (options.output) fs.writeFileSync(path.resolve(options.output), JSON.stringify(report, null, 2) + '\n');
  process.stdout.write(JSON.stringify({cases: report.cases, passed: report.passed, failed: report.failed,
    moduleSha256: report.module.sha256, producerSha256: report.producer.sha256, actualNetworkMessages: 0}) + '\n');
  if (report.failed) process.exitCode = 1;
}

if (require.main === module) {
  try { main(); } catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1; }
}
module.exports = {verify, main};
