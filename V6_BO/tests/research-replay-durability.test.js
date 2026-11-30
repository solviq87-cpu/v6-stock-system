'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const S = require('../src/core/research-workspace-store');
const W = require('../src/core/research-workspace');
const D = require('../src/core/research-workspace-decision');
const F = require('../src/core/model-forward-evaluation');
const {fixture, event, at, dates} = require('./helpers/research-workspace-fixtures');

function rootFor(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-research-replay-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return path.join(dir, 'workspace');
}
function clock(now, fn) {
  const original = Date.now;
  Date.now = () => now;
  try { return fn(); } finally { Date.now = original; }
}
function blockSync(t) {
  const sync = fs.fsyncSync;
  t.mock.method(fs, 'fsyncSync', fd => {
    if (fs.fstatSync(fd).isDirectory()) throw Object.assign(Error('isolated replay sync fault'), {code:'EIO'});
    return sync(fd);
  });
}
function prediction(origin) {
  const input = F.prepareInput(origin);
  return {schemaVersion:1, inputFingerprint:input.inputFingerprint, symbol:input.symbol, provider:input.provider,
    originDate:input.originDate, generatedAt:origin.recordedAt+1000,
    model:{id:'M05', revision:'synthetic-replay-v1', weightsHash:'a'.repeat(64), trainingCutoff:dates[60], seed:0, temperature:0, sampleCount:1},
    forecasts:[{horizon:1, targetDate:input.targets[0].targetDate, point:100, pointKind:'point', quantiles:[]}]};
}

test('stored research replay rechecks commit sync without rereading the source', async t => {
  const root = rootFor(t), options = {workspaceRoot:root, observationRoot:path.join(path.dirname(root), 'observations')};
  const input = {symbol:'600000', provider:'tencent', requestId:'replay_durable_review'};
  const saved = await W.reviewStored(input, options, {read:async () => ({ok:true, result:fixture()})});
  assert.equal(saved.ok, true);
  const retry = () => W.reviewStored(input, options, {read:async () => {throw Error('must reuse captured source');}});
  blockSync(t);
  await assert.rejects(retry, /sync fault/);
  t.mock.restoreAll();
  const receipt = await retry();
  assert.equal(receipt.reused, true);
  assert.equal(receipt.runId, saved.runId);
  assert.equal(S.readEvents(root).filter(row => row.kind === 'analysis').length, 1);
});

test('the actual stored review consumer cannot return success to a revoked replay', async t => {
  const root = rootFor(t), options = {workspaceRoot:root};
  const input = {symbol:'600000', provider:'tencent', requestId:'replay_revoked_review'};
  assert.equal((await W.reviewStored(input, options, {read:async () => ({ok:true, result:fixture()})})).ok, true);
  await assert.rejects(() => W.reviewStored(input, options, {beforeCommit:() => false}), {code:'WORKSPACE_AUTHORIZATION'});
  assert.equal(S.readEvents(root).filter(row => row.kind === 'analysis').length, 1);
});

test('forecast replay checks the original committed bytes even after its freeze deadline', t => {
  const root = rootFor(t), origin = event(D.buildWorkspaceDecision(fixture()));
  const input = {action:'freeze-forecast', runId:origin.hash, requestId:'replay_durable_forecast', prediction:prediction(origin)};
  const saved = clock(origin.recordedAt+2000, () => F.freezeForecast(root, [origin], input));
  blockSync(t);
  assert.throws(() => clock(at(72), () => F.freezeForecast(root, [origin], input)), {code:'FORECAST_ARCHIVE'});
  t.mock.restoreAll();
  const retry = clock(at(72), () => F.freezeForecast(root, [origin], input));
  assert.equal(retry.forecastId, saved.forecastId);
  assert.equal(retry.reused, true);
  assert.equal(S.readEvents(F.rootFor(root)).length, 1);
});

test('research problem replay and equivalent new request both confirm the one original issue', t => {
  const root = rootFor(t), forecastIds = [];
  for (const index of [70, 71, 72, 73]) {
    const origin = clock(at(index), () => S.appendEvent(root, 'analysis', D.buildWorkspaceDecision(fixture({index})), {
      requestId:'replay_problem_source_'+index, now:at(index)
    }));
    if (index === 70 || index === 72) {
      forecastIds.push(clock(origin.recordedAt+2000, () => W.saveModelForecast(root, {
        action:'freeze-forecast', runId:origin.hash, requestId:'replay_problem_forecast_'+index, prediction:prediction(origin)
      }, {beforeCommit:() => true})).forecastId);
    }
  }
  const now = at(73)+5000;
  const evaluated = clock(now, () => F.evaluationView(root, S.readEvents(root), {asOf:now}));
  const evidence = evaluated.rows.filter(row => forecastIds.includes(row.id)).map(row => ({forecastId:row.id, horizon:row.horizon, outcomeRunId:row.outcomeRunId}));
  const input = {action:'register-research-problem', requestId:'replay_durable_problem', expectedRevision:0, evidence,
    hypothesis:'验证原预测误差记录的隔离保存和恢复', validUntil:now+86400000};
  const save = command => clock(now, () => W.saveResearchProblem(root, command, {beforeCommit:() => true}));
  const saved = save(input);
  blockSync(t);
  assert.throws(() => save(input), /sync fault/);
  assert.throws(() => save({...input, requestId:'replay_same_problem_new_request'}), /sync fault/);
  t.mock.restoreAll();
  assert.equal(save({...input, requestId:'replay_same_problem_new_request'}).problemId, saved.problemId);
  assert.equal(S.readEvents(root).filter(row => row.kind === 'diagnostic').length, 1);
});
