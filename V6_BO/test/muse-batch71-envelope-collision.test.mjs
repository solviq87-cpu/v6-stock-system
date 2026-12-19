// batch71 line10：信封重名同类（ACT16/FN080 failed、FN094 status 起）
// 原反例复跑 + 豁免防绕过。只测独立新模块 gate71/stripValidatedCollisions；
// 中央未集成前 dispatch423 对 FN080/FN094 的现状误拒见 batch71 文档，
// 不在此固化为期望。离线 partial 不计完成、签收新增 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { gate71, stripValidatedCollisions, COLLISION_EXEMPT_71 }
  from '../public/nova/muse-batch71-envelope-collision.mjs';
import { semanticsEntryGate } from '../public/nova/muse-wiring-envelope.mjs';

test('原反例：FN080 failed 计数 / FN094 status=failed / ACT16 failed=true 不再被 gate 误杀', () => {
  const fn080 = { route: '/api/research/stock-observation-status',
    queued: 1, running: 1, failed: 3, done: 5 };
  assert.equal(semanticsEntryGate('FN080', fn080).ok, true); // batch73 已集成
  assert.equal(gate71('FN080', fn080).ok, true);
  assert.equal(gate71('FN080', { ...fn080, failed: 0 }).ok, true);
  const fn094 = { route: '/api/research/adaptive-latest', runId: 'r1',
    finishedAt: '2026-12-19', status: 'failed' };
  assert.equal(semanticsEntryGate('FN094', fn094).ok, true); // batch73 已集成
  for (const status of ['done', 'running', 'failed', 'none'])
    assert.equal(gate71('FN094', { ...fn094, status }).ok, true, status);
  assert.equal(gate71('ACT16', { width: 375, failed: true,
    retryVisible: true, retryCount: 1, succeededAfterRetry: true }).ok, true);
});

test('同类合法值：C37 计数、EV10、R05、FN008、C04、C40、C22/C30 taskId', () => {
  assert.equal(gate71('C37', { decisionId: 'd1', batchId: 'b1', version: 'v1',
    denominator: 10, selected: 3, rejected: 2, pending: 5, arrived: 3 }).ok, true);
  assert.equal(gate71('EV10', { inputCount: 10, keptCount: 8, invalidatedCount: 2 }).ok, true);
  assert.equal(gate71('R05', { generatedAt: 1000, nowAt: 2000,
    staleThresholdSec: 60, claimedStale: true }).ok, true);
  assert.equal(gate71('FN008', { route: '/api/shortline', day: '2026-12-19',
    candidates: [{ code: '600000' }], snapshotDay: '2026-12-19',
    marketFrozen: true }).ok, true);
  assert.equal(gate71('C04', { code: '600000', auctionDay: '2026-12-18',
    frozenSignal: { code: '600000' }, nextTradingDay: '2026-12-19' }).ok, true);
  for (const outcome of ['evidence', 'no-evidence', 'timeout', 'error'])
    assert.equal(gate71('C40', { code: '600000', day: '2026-12-19',
      mode: 'deep', outcome }).ok, true, outcome);
  assert.equal(gate71('C22', { taskId: 'job-9', resultTaskId: 'job-9' }).ok, true);
  assert.equal(gate71('C30', { taskId: 'job-9', progressPct: 50 }).ok, true);
});

test('同类合法值：SYS24 回执枚举、R07 staleMs、STR10/REPORT02/MD05/STATE08/STR13', () => {
  for (const status of ['pending', 'failed', 'expired', 'unknown'])
    assert.equal(gate71('SYS24', { status, claimedState: status,
      failureReason: 'x' }).ok, true, status);
  assert.equal(gate71('R07', { total: 10, completed: 5, claimedProgressPct: 50,
    heartbeatAt: 1000, now: 2000, staleMs: 60000, claimedRunning: true }).ok, true);
  assert.equal(gate71('STR10', { frozenParamsHash: 'a'.repeat(64) }).ok, true);
  assert.equal(gate71('REPORT02', { claimedWorstStalePct: 5 }).ok, true);
  assert.equal(gate71('MD05', { claimedStaleRate: 0.1 }).ok, true);
  assert.equal(gate71('STATE08', { beforeState: 'degraded', afterState: 'normal' }).ok, true);
  assert.equal(gate71('STR13', { alertState: 'warning' }).ok, true);
});

test('防绕过：值域外不豁免（垃圾类型/负数/枚举外/哈希外）', () => {
  assert.equal(gate71('FN080', { failed: '3' }).ok, false);
  assert.equal(gate71('FN080', { failed: -1 }).ok, false);
  assert.equal(gate71('FN080', { failed: 1.5 }).ok, false);
  assert.equal(gate71('FN080', { failed: true }).ok, false);
  assert.equal(gate71('FN094', { status: 'error' }).ok, false);
  assert.equal(gate71('FN094', { status: 500 }).ok, false);
  assert.equal(gate71('C37', { rejected: '2', pending: 5 }).ok, false);
  assert.equal(gate71('R05', { staleThresholdSec: '60' }).ok, false);
  assert.equal(gate71('STR10', { frozenParamsHash: 'not-a-hash' }).ok, false);
  assert.equal(gate71('SYS24', { status: 'error', claimedState: 'error' }).ok, false);
  assert.equal(gate71('C22', { taskId: 9 }).ok, false);
  assert.deepEqual(stripValidatedCollisions('FN080', { failed: 'x' }).invalid, ['failed']);
});

test('防绕过：其他编号/嵌套同名/变体键/其余信封拒绝照常', () => {
  assert.equal(gate71('FN011', { failed: 3 }).ok, false); // 非登记编号
  assert.equal(gate71('FN080', { failed: 3, detail: { failed: true } }).ok, false);
  assert.equal(gate71('FN080', { FAILED: 3 }).ok, false); // 变体键不豁免
  assert.equal(gate71('FN080', { failed: 3, FAILED: true }).ok, false);
  assert.equal(gate71('FN080', { failed: 3, ok: false }).ok, false);
  assert.equal(gate71('FN094', { status: 'failed', simulated: true }).ok, false);
  assert.equal(gate71('FN094', { status: 'failed', id: 'OTHER' }).ok, false);
  assert.equal(gate71('C04', { frozenSignal: { ok: false } }).ok, false);
  assert.equal(gate71('C04', { frozenSignal: { simulated: true } }).ok, false);
});

test('strip 不改原 payload；登记表只含值域明确条目', () => {
  const p = { failed: 3, queued: 1 };
  const { payload, stripped } = stripValidatedCollisions('FN080', p);
  assert.deepEqual(stripped, ['failed']);
  assert.deepEqual(p, { failed: 3, queued: 1 });
  assert.deepEqual(payload, { queued: 1 });
  // 值域未定义者不登记：C30 failed / poolState 类 *State 不在表内
  assert.equal(COLLISION_EXEMPT_71.C30.failed, undefined);
  assert.equal(COLLISION_EXEMPT_71.POOL01, undefined);
});

test('门禁组：C26 mode枚举/R14 logLines行时点窄豁免，脏行不放行', () => {
  assert.equal(gate71('C26', { mode: 'read-archive' }).ok, true);
  assert.equal(gate71('C26', { mode: 'capture' }).ok, true);
  assert.equal(gate71('C26', { mode: 'simulated' }).ok, false);
  assert.equal(gate71('C26', { mode: 'archive' }).ok, false);
  assert.equal(gate71('R14', { logLines: [{ at: 1, text: 'x' }] }).ok, true);
  assert.equal(gate71('R14',
    { logLines: [{ at: 1, text: 'x', simulated: true }] }).ok, false);
  assert.equal(gate71('R14',
    { logLines: [{ at: 'x', text: 'x' }] }).ok, false);
  assert.deepEqual(
    stripValidatedCollisions('R14', { logLines: [] }).invalid,
    ['logLines']);
});
