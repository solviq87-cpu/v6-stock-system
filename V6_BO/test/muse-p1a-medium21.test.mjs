import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../public/nova/muse-p1a-closeout.mjs';

const DAY = '2026-12-18';
const OK = {
  EV08: [{ poolId: 'POOL01', rowCount: 0, poolState: 'zero-hit' }],
  FN085: [{ code: '600000', memoryDay: DAY, source: 'research' }, { day: DAY }],
  FN015: [{ code: '600000', day: DAY, marks: [{ day: DAY, kind: 'buy' }] }, { day: DAY }],
  FN079: [{ code: '600000', rows: [{ code: '600000', day: DAY }] }],
  FN080: [{ queued: 1, running: 2, failed: 0, done: 3 }],
  FN084: [{ code: '600000', publishedAt: '2026-12-18T09:00:00+08:00',
    knownAt: '2026-12-18T09:05:00+08:00', source: 'wire' }],
  C02: [{ batchId: 'b1', indices: [{ code: '000001', value: 3619.74, day: DAY }],
    upCount: 3000, downCount: 2000, sampleTotal: 5582,
    updatedAt: '2026-12-18T15:00:00+08:00' }, { day: DAY }],
  C17: [{ sectorDay: DAY, constituentFrom: '2026-12-01',
    constituentTo: '2026-12-31', indexDay: DAY }],
  FN081: [{ sectorId: 's1', archiveDay: DAY, source: 'public-sectors' }],
  REVIEW06: [{ day: DAY, caliber: 'theme',
    themes: [{ name: 'a', strength: 9 }, { name: 'b', strength: 5 }] }],
  REVIEW07: [{ day: DAY, leaders: [{ code: '600000', score: 9 },
    { code: '000001', score: 5 }] }],
  C24: [{ mode: 'read', original: true, source: 'workspace' }],
  C30: [{ taskId: 't1', progressPct: 100, failed: false,
    finishedAt: '2026-12-18T16:00:00+08:00', pageClosed: false,
    claimedTerminated: false }],
  C32: [{ capacityOk: true, experimentReady: true, productionReady: true }],
  EV06: [{ conclusionDay: DAY, chartValues: [1, 2.5], rawValues: [1, 2.5] }],
  FN076: [{ page: 1, pageSize: 2, total: 3, items: [{ id: 'a' }, { id: 'b' }] }],
  FN092: [{ agentState: 'running', heartbeatAt: '2026-12-18T15:00:00+08:00',
    nowAt: '2026-12-18T15:01:00+08:00' }],
  FN094: [{ runId: 'r1', status: 'done',
    finishedAt: '2026-12-18T16:00:00+08:00' }],
  FN100: [{ runtimeReady: true, conditions: [{ name: 'data', met: true }] }],
  FN102: [{ capacity: 100, used: 40, unit: 'MB' }],
  REVIEW10: [{ day: DAY, cohortSize: 100, stillValid: 60, claimedRate: 60 }],
};

test('medium21 all dispatch to real extractors, ok sample ready', () => {
  assert.equal(M.P1A_MEDIUM21_IDS.length, 21);
  for (const id of M.P1A_MEDIUM21_IDS) {
    const [payload, opts] = OK[id];
    const r = M.dispatchP1a(id, payload, opts ?? {});
    assert.equal(r.extractor, true, id);
    assert.equal(r.tier, 'simple', id);
    assert.equal(r.state, 'ready', `${id}: ${JSON.stringify(r)}`);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    // 空载荷不得 ready、不填零
    const empty = M.dispatchP1a(id, {});
    assert.notEqual(empty.state, 'ready', id);
  }
  assert.deepEqual(M.p1aRemaining(), { total: 116, wired: 115, retiredIds: ['FN072'],
    extractorWired: 115, dedicatedExtractorWired: 52,
    specExtractorWired: 63, codeCompleteAwaitingIntegration: 93,
    extractionRemaining: 0, blockedBackendOrExternal: 22,
    complexExtractionWired: 22, sourceOrExternalBlocked: 22,
    realPayloadUnverified: 115, formallyAcceptedNew: 0 });
});

test('counterexamples: no impersonation / no zero-fill', () => {
  // EV08 没运行冒充零命中
  assert.equal(M.extractEV08({ poolId: 'P', rowCount: 0,
    poolState: 'not-run', claimedZeroHit: true }).state, 'conflict');
  // FN085 旧记忆冒充当日
  assert.equal(M.extractFN085({ code: '600000', memoryDay: '2026-12-17',
    source: 's', claimedToday: true }, { day: DAY }).state, 'conflict');
  // FN015 标记串日排除
  const m = M.extractFN015({ code: '600000', day: DAY,
    marks: [{ day: '2026-12-17' }] });
  assert.equal(m.state, 'conflict'); assert.equal(m.marks.length, 0);
  // FN079 串股行排除；前导零丢失冲突
  assert.equal(M.extractFN079({ code: '600000',
    rows: [{ code: '000001' }] }).crossStockExcluded, 1);
  assert.equal(M.extractFN079({ code: 600000, rows: [] }).state, 'conflict');
  // FN080 负计数冲突、total 复算
  assert.equal(M.extractFN080({ queued: -1, running: 0, failed: 0,
    done: 0 }).state, 'conflict');
  assert.equal(M.extractFN080({ queued: 1, running: 1, failed: 1,
    done: 1, total: 99 }).state, 'conflict');
  // FN084 未来函数 / 撤回判断
  assert.equal(M.extractFN084({ code: '600000',
    publishedAt: '2026-12-18T10:00:00+08:00',
    knownAt: '2026-12-18T09:00:00+08:00', source: 's' }).state, 'conflict');
  // C02 缺家数 missing 不填零；指数跨日冲突
  const c02 = M.extractC02({ batchId: 'b', indices: [
    { code: 'a', value: 1, day: DAY }, { code: 'b', value: 2, day: '2026-12-17' }] });
  assert.equal(c02.state, 'conflict'); assert.equal(c02.upCount, null);
  // C17 板块日≠指数日 / 超成分范围
  assert.equal(M.extractC17({ sectorDay: DAY, constituentFrom: '2026-12-01',
    constituentTo: '2026-12-31', indexDay: '2026-12-17' }).state, 'conflict');
  // FN081 快照冒充档案
  assert.equal(M.extractFN081({ sectorId: 's', snapshot: true,
    source: 'x' }).state, 'conflict');
  // REVIEW06 行业冒充题材 / 未降序；REVIEW07 重复代码
  assert.equal(M.extractREVIEW06({ day: DAY, caliber: 'industry',
    claimedTheme: true, themes: [{ name: 'a', strength: 1 }] }).state,
    'conflict');
  assert.equal(M.extractREVIEW07({ day: DAY, leaders: [
    { code: '600000', score: 9 }, { code: '600000', score: 5 }] }).state,
    'conflict');
  // C24 无 mode 先读；C30 关页冒充终止；C32 实验冒充生产
  assert.equal(M.extractC24({ original: true, source: 's' }).state, 'conflict');
  assert.equal(M.extractC30({ taskId: 't', progressPct: 50, failed: false,
    pageClosed: true, claimedTerminated: true }).state, 'conflict');
  assert.equal(M.extractC32({ capacityOk: false, rejectReason: 'full',
    experimentReady: true, productionReady: true }).state, 'conflict');
  // EV06 逐值不符
  assert.equal(M.extractEV06({ conclusionDay: DAY, chartValues: [1, 2],
    rawValues: [1, 3] }).mismatches, 1);
  // FN076 分页行数复算不符
  assert.equal(M.extractFN076({ page: 2, pageSize: 2, total: 3,
    items: [{ id: 'a' }, { id: 'b' }] }).state, 'conflict');
  // FN092 心跳过期称 running；FN094 none 冒充完成
  assert.equal(M.extractFN092({ agentState: 'running',
    heartbeatAt: '2026-12-18T15:00:00+08:00',
    nowAt: '2026-12-18T15:10:00+08:00' }).state, 'conflict');
  assert.equal(M.extractFN094({ status: 'none',
    finishedAt: '2026-12-18T16:00:00+08:00' }).state, 'conflict');
  // FN100 条件未满足称 ready；FN102 used>capacity
  assert.equal(M.extractFN100({ runtimeReady: true,
    conditions: [{ name: 'data', met: false }] }).state, 'conflict');
  assert.equal(M.extractFN102({ capacity: 10, used: 11, unit: 'MB' }).state,
    'conflict');
  // REVIEW10 率复算不符 / 分母零
  assert.equal(M.extractREVIEW10({ day: DAY, cohortSize: 100,
    stillValid: 60, claimedRate: 90 }).state, 'conflict');
  assert.equal(M.extractREVIEW10({ day: DAY, cohortSize: 0,
    stillValid: 0, claimedRate: 0 }).state, 'conflict');
  // 真实失败状态不被信封门误拒，真错误信封仍拒绝
  assert.equal(M.extractFN080({ queued: 0, running: 0, failed: 3,
    done: 1 }).state, 'ready');
  assert.equal(M.extractFN094({ runId: 'r', status: 'failed',
    finishedAt: '2026-12-18T16:00:00+08:00' }).state, 'ready');
  assert.equal(M.extractFN080({ queued: 0, running: 0, failed: 3,
    done: 1, error: 'boom' }).state, 'error');
  // route 串项冲突
  assert.equal(M.extractFN102({ route: '/api/devices', capacity: 1,
    used: 0, unit: 'MB' }).state, 'conflict');
});
