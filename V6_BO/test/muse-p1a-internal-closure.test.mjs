// P1-A 内部余项隔离闭环回归（2026-12-19，任务2）：
// C22/C31/C37/C39/REVIEW09/11/13/R20/REVIEW12/C26。
// 口径：closed 只代表离线证据链自洽；提取非 ready 不升级；
// 无联结键跨项不对账不猜；真实回包未验、签收新增恒 0。
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  INTERNAL_CLOSURE_IDS, closeItem, crossCheck,
  summarizeInternalClosure,
} from '../public/nova/muse-p1a-internal-closure.mjs';

const READY = {
  C22: { taskId: 'bt-1', resultTaskId: 'bt-1', cancelQueried: true, claimedStopped: false },
  C31: { scanState: 'done', cacheState: 'hit', persisted: true, writeConfirmed: true, readbackOk: true, priorStateKept: true },
  C37: { decisionId: 'd1', batchId: 'b1', version: 'v6', day: '2026-12-18', denominator: 100, selected: 10, rejected: 80, pending: 10, arrived: 8 },
  C39: { mode: 'preview', historyAvailable: true, historyShownEmpty: false, deliveredClaimed: false },
  REVIEW09: { day: '2026-12-18', batchId: 'b1', denominator: 100, selected: 10, hitCount: 6 },
  REVIEW11: { day: '2026-12-18', strategyId: 's1', sampleSize: 50, winCount: 30, claimedWinRate: 60 },
  REVIEW12: { day: '2026-12-18', planDay: '2026-12-19', watchCodes: ['600000', '000001'], planSource: 'review' },
  REVIEW13: { day: '2026-12-18', archiveDay: '2026-12-17', source: 'workspace-archive', batchId: 'b1', denominator: 100 },
  R20: { rankedBy: 'winRate', sampleFrom: '2026-01-01', sampleTo: '2026-12-18', rows: [{ rank: 1, strategyId: 's1', value: 60 }, { rank: 2, strategyId: 's2', value: 55 }] },
  C26: { code: '000001', provider: 'tencent', mode: 'read-archive', impactChecked: true },
};
const STEPS = {
  C22: [{ kind: 'started', taskId: 'bt-1', at: 1000 }, { kind: 'result', taskId: 'bt-1', resultTaskId: 'bt-1', at: 2000 }],
  C31: [{ kind: 'scan', at: 1 }, { kind: 'confirm', at: 2 }, { kind: 'write', digest: 'h1', at: 3 }, { kind: 'readback', digest: 'h1', readbackOk: true, at: 4 }],
  C26: [{ kind: 'read-archive', code: '000001', provider: 'tencent', at: 1 }],
};

test('编号对账：恰 10 条无重复，表外编号返回 null 不冒充覆盖', () => {
  assert.equal(INTERNAL_CLOSURE_IDS.length, 10);
  assert.equal(new Set(INTERNAL_CLOSURE_IDS).size, 10);
  assert.equal(closeItem('C03', { payload: {} }), null);
  assert.equal(closeItem('', {}), null);
});

test('全量正样本：10 条 closed、跨项无冲突、签收新增 0', () => {
  const s = summarizeInternalClosure({ payloadById: READY, stepsById: STEPS });
  assert.deepEqual(s.closed.sort(), [...INTERNAL_CLOSURE_IDS].sort());
  assert.deepEqual(s.crossConflicts, []);
  assert.equal(s.overallClosed, true);
  assert.equal(s.formallyAcceptedNew, 0);
  assert.equal(s.realPayloadVerified, 0);
  for (const i of s.items) assert.ok(i.externalRemaining, i.id);
});

test('空载荷：全部 unjudged 不填零不升级，overallClosed=false', () => {
  const s = summarizeInternalClosure({});
  assert.equal(s.unjudged.length, 10);
  assert.equal(s.closed.length, 0);
  assert.equal(s.overallClosed, false);
  assert.equal(s.crossUnjudged.length, 4);
});

test('C22：无步序 open；串任务/停后结果/声称停止无回读步冲突或 open', () => {
  assert.equal(closeItem('C22', { payload: READY.C22 }).closure, 'open');
  const cross = closeItem('C22', { payload: READY.C22, steps: [
    { kind: 'started', taskId: 'bt-2' }, { kind: 'result', taskId: 'bt-1' }] });
  assert.equal(cross.closure, 'conflict');
  const claimed = { ...READY.C22, claimedStopped: true, status: 'stopped', stoppedAt: '2026-12-18T10:00:00Z' };
  const noStep = closeItem('C22', { payload: claimed, steps: STEPS.C22 });
  assert.equal(noStep.closure, 'open');
  assert.ok(noStep.missingSteps.includes('stopped-readback'));
  const withStep = closeItem('C22', { payload: claimed, steps: [
    ...STEPS.C22, { kind: 'cancel-query', at: 3000 },
    { kind: 'stopped-readback', status: 'stopped', stoppedAt: '2026-12-18T10:00:00Z', at: 4000 }] });
  assert.equal(withStep.closure, 'closed');
  const afterStop = closeItem('C22', { payload: claimed, steps: [
    { kind: 'started', taskId: 'bt-1' },
    { kind: 'stopped-readback', status: 'stopped', stoppedAt: '2026-12-18T10:00:00Z' },
    { kind: 'result', taskId: 'bt-1' }] });
  assert.equal(afterStop.closure, 'conflict');
});

test('C31：回读摘要不符/未确认先写/失败后沿用旧成功均冲突', () => {
  const badDigest = closeItem('C31', { payload: READY.C31, steps: [
    { kind: 'scan' }, { kind: 'confirm' },
    { kind: 'write', digest: 'h1' }, { kind: 'readback', digest: 'h2', readbackOk: true }] });
  assert.equal(badDigest.closure, 'conflict');
  const noConfirm = closeItem('C31', { payload: READY.C31, steps: [
    { kind: 'scan' }, { kind: 'write', digest: 'h1' },
    { kind: 'confirm' }, { kind: 'readback', digest: 'h1', readbackOk: true }] });
  assert.equal(noConfirm.closure, 'conflict');
  const stale = closeItem('C31', { payload: READY.C31, steps: [
    ...STEPS.C31, { kind: 'failure', at: 5 }] });
  assert.equal(stale.closure, 'conflict');
  const noDigest = closeItem('C31', { payload: READY.C31, steps: [
    { kind: 'scan' }, { kind: 'confirm' }, { kind: 'write' },
    { kind: 'readback', readbackOk: true }] });
  assert.equal(noDigest.closure, 'open');
});

test('C39：保存须回读同哈希；送达须回执入历史；分页后旧结论失效', () => {
  const saved = { mode: 'config', historyAvailable: true, historyShownEmpty: false, deliveredClaimed: false, configSaved: true };
  assert.equal(closeItem('C39', { payload: saved }).closure, 'open');
  assert.equal(closeItem('C39', { payload: saved, steps: [
    { kind: 'preview' }, { kind: 'save', configHash: 'c1' },
    { kind: 'save-readback', configHash: 'c2' }] }).closure, 'conflict');
  assert.equal(closeItem('C39', { payload: saved, steps: [
    { kind: 'preview' }, { kind: 'save', configHash: 'c1' },
    { kind: 'save-readback', configHash: 'c1' }] }).closure, 'closed');
  const delivered = { mode: 'config', historyAvailable: true, historyShownEmpty: false, deliveredClaimed: true, deliveryReceiptId: 'r1' };
  assert.equal(closeItem('C39', { payload: delivered, steps: [
    { kind: 'delivery', receiptId: 'r1' },
    { kind: 'history', receiptIds: ['r9'] }] }).closure, 'conflict');
  assert.equal(closeItem('C39', { payload: delivered, steps: [
    { kind: 'history', receiptIds: ['r1'] },
    { kind: 'delivery', receiptId: 'r1' },
    { kind: 'pagination-change' }] }).closure, 'conflict');
  assert.equal(closeItem('C39', { payload: delivered, steps: [
    { kind: 'delivery', receiptId: 'r1' },
    { kind: 'history', receiptIds: ['r1'] }] }).closure, 'closed');
});

test('C26：采集须触发+授权在先、影响核查在后；只读含执行步冲突', () => {
  const cap = { code: '000001', provider: 'tencent', mode: 'capture', explicitTrigger: true, authorized: true, impactChecked: true };
  assert.equal(closeItem('C26', { payload: cap, steps: [
    { kind: 'capture', code: '000001' }] }).closure, 'open');
  assert.equal(closeItem('C26', { payload: cap, steps: [
    { kind: 'trigger' }, { kind: 'authorize' },
    { kind: 'capture', code: '000001', provider: 'tencent' },
    { kind: 'impact-check' }] }).closure, 'closed');
  assert.equal(closeItem('C26', { payload: cap, steps: [
    { kind: 'capture' }, { kind: 'trigger' }, { kind: 'authorize' },
    { kind: 'impact-check' }] }).closure, 'open');
  assert.equal(closeItem('C26', { payload: READY.C26, steps: [
    { kind: 'read-archive', writeExecuted: true }] }).closure, 'conflict');
  assert.equal(closeItem('C26', { payload: READY.C26, steps: [
    { kind: 'read-archive', code: '600000' }] }).closure, 'conflict');
});

test('快照型串日/串批次冲突；无快照步以提取 ready 闭环', () => {
  assert.equal(closeItem('REVIEW09', { payload: READY.REVIEW09,
    steps: [{ kind: 'snapshot', day: '2026-12-17' }] }).closure, 'conflict');
  assert.equal(closeItem('C37', { payload: READY.C37,
    steps: [{ kind: 'snapshot', batchId: 'b2' }] }).closure, 'conflict');
  assert.equal(closeItem('R20', { payload: READY.R20 }).closure, 'closed');
});

test('通用步序门：时间倒退/未知步种/幂等同键异内容冲突，同键重放去重', () => {
  const back = closeItem('C22', { payload: READY.C22, steps: [
    { kind: 'started', taskId: 'bt-1', at: 2000 },
    { kind: 'result', taskId: 'bt-1', at: 1000 }] });
  assert.equal(back.closure, 'conflict');
  const unknown = closeItem('C22', { payload: READY.C22, steps: [
    ...STEPS.C22, { kind: 'teleport' }] });
  assert.equal(unknown.closure, 'conflict');
  const replay = closeItem('C22', { payload: READY.C22, steps: [
    { kind: 'started', taskId: 'bt-1', idempotencyKey: 'k1' },
    { kind: 'started', taskId: 'bt-1', idempotencyKey: 'k1' },
    { kind: 'result', taskId: 'bt-1' }] });
  assert.equal(replay.closure, 'closed');
  const clash = closeItem('C22', { payload: READY.C22, steps: [
    { kind: 'started', taskId: 'bt-1', idempotencyKey: 'k1' },
    { kind: 'started', taskId: 'bt-9', idempotencyKey: 'k1' },
    { kind: 'result', taskId: 'bt-1' }] });
  assert.equal(clash.closure, 'conflict');
  assert.equal(closeItem('C22', { payload: READY.C22, steps: 'x' }).closure, 'conflict');
});

test('跨项：无联结键 unjudged 不猜；同批次分母不符/排行胜率不符冲突', () => {
  const noLink = crossCheck({ ...READY, REVIEW09: { day: '2026-12-18', denominator: 999, selected: 10, hitCount: 6 } });
  assert.equal(noLink.find((c) => c.pair === 'C37xREVIEW09').status, 'unjudged');
  const badDenom = crossCheck({ ...READY, REVIEW09: { ...READY.REVIEW09, denominator: 90, selected: 10 } });
  assert.equal(badDenom.find((c) => c.pair === 'C37xREVIEW09').status, 'conflict');
  const badRank = crossCheck({ ...READY, R20: { ...READY.R20, rows: [{ rank: 1, strategyId: 's1', value: 88 }] } });
  assert.equal(badRank.find((c) => c.pair === 'REVIEW11xR20').status, 'conflict');
  const otherMetric = crossCheck({ ...READY, R20: { ...READY.R20, rankedBy: 'sharpe' } });
  assert.equal(otherMetric.find((c) => c.pair === 'REVIEW11xR20').status, 'unjudged');
  const futureArchive = crossCheck({ ...READY, REVIEW13: { ...READY.REVIEW13, archiveDay: '2026-12-19' } });
  assert.equal(futureArchive.find((c) => c.pair === 'REVIEW12xREVIEW13').status, 'conflict');
  const ok = crossCheck(READY);
  assert.ok(ok.every((c) => c.status === 'consistent'));
});

test('提取冲突不被步序洗白：分母矛盾载荷即使步序齐也 conflict', () => {
  const bad = { ...READY.C37, denominator: 99 };
  const r = closeItem('C37', { payload: bad,
    steps: [{ kind: 'snapshot', batchId: 'b1', day: '2026-12-18' }] });
  assert.equal(r.closure, 'conflict');
  assert.equal(r.formallyAcceptedNew, 0);
});
