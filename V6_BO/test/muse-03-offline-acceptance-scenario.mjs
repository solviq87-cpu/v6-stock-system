// 03下一波:扫描两轮离线模拟验收场景(确定性假时钟+注入故障)。
// 用途:下一交易日盘中验收前,离线复演 450只分片增量发布/空批与低覆盖
// 补缺切备/连续两轮10分钟开轮/异动插队时序,产出全记录供填验收表。
// 本场景是离线模拟:行数据为构造样本,不计真实回包、不计326转完整;
// 盘中验收时把 fetchBatch 换成真实供数、nowFn/sleepFn 换真实时钟即可
// 复用同一记录结构(轮次/分片/异动逐码时点)。
import { ScanExecutor } from '../public/nova/muse-market-scheduling.mjs';

// 模拟开盘 2026-12-21 09:30:00 CST(=01:30 UTC),仅作时序原点。
export const SIM_T0 = Date.UTC(2026, 11, 21, 1, 30, 0);
export const SIM_ROSTER = Array.from({ length: 450 },
  (_, i) => String(600000 + i));
// 第1轮永不返回码(高覆盖分片缺1只):验证缺码留痕与补缺边界。
export const SIM_NEVER_CODE = '600449';
export const SIM_ANOMALY_CODE = '600123';

export async function runOfflineAcceptance() {
  let t = SIM_T0;
  const dispatchLog = [], publishes = [];
  let fullCalls = 0, anomalyCalls = 0, lastAnomalySourceAt = null;

  const fetchBatch = async ({ source, codes, kind }) => {
    const dispatchedAt = t;
    const latencyMs = kind === 'anomaly' ? 300 : 800;
    t += latencyMs; // 模拟网络耗时:源时点=派发时点,收到=派发+耗时
    let fault = null, out = codes;
    if (kind === 'full') {
      fullCalls++;
      if (fullCalls === 1) { fault = 'empty-shard'; out = []; }
      else if (fullCalls === 2) {
        fault = 'low-coverage-90/200'; out = codes.slice(0, 90);
      } else if (dispatchedAt < SIM_T0 + 600000) {
        // 第1轮其余批次(含补缺):永不返回 SIM_NEVER_CODE
        out = codes.filter(c => c !== SIM_NEVER_CODE);
        if (out.length !== codes.length) fault = 'never-code-omitted';
      }
    }
    let quoteAt = dispatchedAt;
    if (kind === 'anomaly') {
      anomalyCalls++;
      if (anomalyCalls === 2) { // 同源时点旧价重报
        fault = 'same-source-at-repeat'; quoteAt = lastAnomalySourceAt;
      } else lastAnomalySourceAt = dispatchedAt;
    }
    dispatchLog.push({ seq: dispatchLog.length + 1, kind, source,
      codes: codes.length, firstCode: codes[0] ?? null,
      lastCode: codes[codes.length - 1] ?? null,
      dispatchedOffsetMs: dispatchedAt - SIM_T0,
      receivedOffsetMs: t - SIM_T0, latencyMs,
      returned: out.length, fault });
    return out.map(code => ({ code, price: 10, quoteAt }));
  };

  const ex = new ScanExecutor({
    nowFn: () => t,
    sleepFn: async ms => { t += ms; },
    fetchBatch,
    onShard: rec => publishes.push({ kind: rec.kind, source: rec.source,
      atOffsetMs: rec.receivedAt - SIM_T0, rows: rec.rows.length,
      missing: rec.missing.length, failKind: rec.failKind }),
  });

  const rounds = await ex.runFullRounds(SIM_ROSTER, 2);

  // 异动插队:先排一轮全市场(分片到期未派),异动须先于全市场派发;
  // 随后同戳旧价重报(不算刷新)、新时点再报(真刷新),三段全记录。
  const anomalyQueueAt = t;
  ex.scheduler.enqueueFullMarket(SIM_ROSTER, t);
  const a1 = await ex.runFocusRound([SIM_ANOMALY_CODE],
    { anomalyReason: 'sim-speed-anomaly' });
  t += 6000;
  const a2 = await ex.runFocusRound([SIM_ANOMALY_CODE],
    { anomalyReason: 'sim-speed-anomaly-repeat' });
  t += 6000;
  const a3 = await ex.runFocusRound([SIM_ANOMALY_CODE],
    { anomalyReason: 'sim-speed-anomaly-new' });

  const roundSummary = r => ({
    cycleId: r.cycleId,
    startedOffsetMs: r.startedAt - SIM_T0,
    publishedOffsetMs: r.publishedAt - SIM_T0,
    deadlineOffsetMs: r.deadlineAt - SIM_T0,
    expected: r.expected, scanned: r.scanned, received: r.received,
    missing: r.missing, complete: r.complete, overdue: r.overdue,
    stopReason: r.stopReason, publishes: r.publishes.map(p => ({
      atOffsetMs: p.at - SIM_T0, scannedSoFar: p.scannedSoFar })),
    shards: r.shards.map(s => ({ kind: s.kind, source: s.source,
      isBackup: s.isBackup, attempts: s.attempts,
      dispatchedOffsetMs: s.dispatchedAt - SIM_T0,
      receivedOffsetMs: s.receivedAt - SIM_T0, latencyMs: s.latencyMs,
      missing: s.missing.length,
      failKind: s.failKind, error: s.error,
      coverage: s.coverage })),
    agesCount: r.ages.length,
    maxAgeMs: Math.max(...r.ages.map(a => a.ageMs ?? -1)),
  });
  const anomalySummary = (a, label) => ({ label, kind: a.kind,
    startedOffsetMs: a.startedAt - SIM_T0,
    finishedOffsetMs: a.finishedAt - SIM_T0,
    refreshedCodes: a.refreshedCodes,
    staleRepeatCodes: a.staleRepeatCodes,
    rows: a.rows.map(r => ({ code: r.code,
      sourceAtOffsetMs: r.sourceAt - SIM_T0,
      receivedOffsetMs: r.receivedAt - SIM_T0, ageMs: r.ageMs,
      refreshed: r.refreshed, staleRepeat: r.staleRepeat })),
    records: a.records.map(s => ({ source: s.source,
      dispatchedOffsetMs: s.dispatchedAt - SIM_T0,
      receivedOffsetMs: s.receivedAt - SIM_T0, latencyMs: s.latencyMs,
      failKind: s.failKind })) });

  return { t0: SIM_T0, rosterSize: SIM_ROSTER.length,
    rounds: rounds.map(roundSummary),
    roundIntervalMs: rounds[1].startedAt - rounds[0].startedAt,
    anomalyQueueOffsetMs: anomalyQueueAt - SIM_T0,
    anomalies: [anomalySummary(a1, 'anomaly-fresh'),
      anomalySummary(a2, 'anomaly-same-source-at'),
      anomalySummary(a3, 'anomaly-new-source-at')],
    dispatchLog, publishes,
    fullQueuePendingAfterAnomaly: ex.scheduler.queue
      .filter(x => x.kind === 'full').length };
}
