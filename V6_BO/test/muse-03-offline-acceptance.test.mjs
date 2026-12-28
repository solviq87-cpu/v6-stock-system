// 03下一波:扫描两轮离线模拟验收(450只分片增量/补缺切备/异动插队时序)。
// 离线模拟不计真实回包;断言锁定时序记录结构,供下一交易日盘中同表验收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOfflineAcceptance, SIM_NEVER_CODE, SIM_ANOMALY_CODE }
  from './muse-03-offline-acceptance-scenario.mjs';

test('离线两轮:10分钟开轮,增量发布不等凑齐,空批/低覆盖补缺切备', async () => {
  const r = await runOfflineAcceptance();
  const [r1, r2] = r.rounds;
  assert.equal(r.roundIntervalMs, 600000);
  assert.equal(r1.startedOffsetMs, 0);
  assert.equal(r2.startedOffsetMs, 600000);
  // 增量发布:90→200→400→449,全部在第1轮截止(600000)前逐批可见
  assert.deepEqual(r1.publishes.map(p => p.scannedSoFar),
    [90, 200, 400, 449]);
  assert.ok(r1.publishes.every(p => p.atOffsetMs < r1.deadlineOffsetMs));
  assert.deepEqual(r2.publishes.map(p => p.scannedSoFar), [200, 400, 450]);
  // 派发全记录:空批→新浪备源补200;低覆盖90/200→只补缺110回主源
  const d = r.dispatchLog;
  assert.equal(d[0].fault, 'empty-shard'); assert.equal(d[0].returned, 0);
  assert.equal(d[1].source, 'sina'); assert.equal(d[1].codes, 200);
  assert.equal(d[1].fault, 'low-coverage-90/200');
  assert.equal(d[2].codes, 110); assert.equal(d[2].returned, 110);
  assert.equal(d[2].firstCode, '600090'); // 已收90只不重复打源
  assert.equal(r1.shards[0].failKind, 'empty-rows');
  assert.equal(r1.shards[1].isBackup, true);
  assert.equal(r1.shards[1].failKind, 'low-coverage');
  // 高覆盖分片缺1只(49/50):只补缺码有界2次仍缺,不冒充complete,逐码留痕
  assert.equal(r1.expected, 450); assert.equal(r1.scanned, 449);
  assert.equal(r1.complete, false); assert.equal(r1.overdue, false);
  assert.deepEqual(r1.missing,
    [{ code: SIM_NEVER_CODE, reason: 'missing-in-shard',
      fillAttempts: 2, fillExhausted: true }]);
  assert.equal(r1.agesCount, 450); assert.equal(r2.agesCount, 450);
  // 第2轮干净:450/450 complete,截止前发布
  assert.equal(r2.scanned, 450); assert.equal(r2.complete, true);
  assert.deepEqual(r2.missing, []);
  assert.ok(r2.publishedOffsetMs < r2.deadlineOffsetMs);
});

test('离线异动插队:先于全市场派发,同戳旧价不刷新,新时点真刷新', async () => {
  const r = await runOfflineAcceptance();
  const [a1, a2, a3] = r.anomalies;
  // 全市场3分片在队未派,异动先派发(源限频使派发晚于入队,时序全记录)
  assert.equal(r.fullQueuePendingAfterAnomaly, 3);
  assert.ok(a1.records[0].dispatchedOffsetMs > a1.startedOffsetMs);
  assert.deepEqual(a1.refreshedCodes, [SIM_ANOMALY_CODE]);
  assert.equal(a1.rows[0].ageMs, 300);
  assert.ok(a1.rows[0].ageMs <= 15000); // 15秒即时门内
  // 同源时点重报:年龄虽<15秒,仍 staleRepeat 不计刷新
  assert.deepEqual(a2.refreshedCodes, []);
  assert.deepEqual(a2.staleRepeatCodes, [SIM_ANOMALY_CODE]);
  assert.equal(a2.rows[0].sourceAtOffsetMs, a1.rows[0].sourceAtOffsetMs);
  assert.equal(a2.rows[0].ageMs, 6600);
  // 新源时点:真刷新
  assert.deepEqual(a3.refreshedCodes, [SIM_ANOMALY_CODE]);
  assert.ok(a3.rows[0].sourceAtOffsetMs > a1.rows[0].sourceAtOffsetMs);
  // 派发日志尾三条均为异动,无全市场插队抢派
  assert.deepEqual(r.dispatchLog.slice(-3).map(x => x.kind),
    ['anomaly', 'anomaly', 'anomaly']);
});
