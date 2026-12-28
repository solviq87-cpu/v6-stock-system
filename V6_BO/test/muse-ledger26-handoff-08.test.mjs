// 08再下一波：账本26解锁清单完整性 + 本地落账入口（正式入口
// 挂载持久化实例）合成样本全链复跑。合成只证明回包一到可转
// 候选的计算/落账/重启链，countsAsReal=false 不签收不转完整。
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEDGER26_HANDOFF, ledger26Handoff, LEDGER26_IDS,
  RECON_DENOMINATOR_BASIS, ledger26Report,
  createLedger26MemoryStorage }
  from '../public/nova/muse-p1a-p1b-ledger26-supply.mjs';
import { p1aSourceRouteFor }
  from '../public/nova/muse-p1a-closeout.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';

const AT = Date.parse('2026-12-19T10:00:00Z');
const DAY = '2026-12-19';
const code = i => String(600000 + i);

test('08交接清单:26条逐项路由/分母指纹/阈值/样本导出齐备且不漂移', () => {
  const h = ledger26Handoff();
  assert.equal(h.total, 26);
  assert.deepEqual(h.items.map(i => i.id), [...LEDGER26_IDS]);
  assert.equal(h.countsAsReal, false);
  assert.equal(h.formallyAcceptedNew, 0);
  for (const i of h.items) {
    assert.ok(i.entry && i.denominatorBasis && i.threshold
      && i.sampleExport.length >= 3 && i.unlock, i.id);
    assert.match(i.fingerprint, /sampleIdHash/, i.id);
    assert.match(i.fingerprint, /denominatorIdHash/, i.id);
    assert.match(i.fingerprint, /contentHash/, i.id);
    if (i.group === 'C1')
      assert.deepEqual(i.route, p1aSourceRouteFor(i.id), i.id);
    else {
      assert.equal(i.denominatorBasis,
        RECON_DENOMINATOR_BASIS[i.id], i.id);
      assert.match(i.route, /recon-health-readback/, i.id);
      for (const f of ['sampleId', 'source', 'firstKnownAt'])
        assert.ok(i.sampleExport.some(x => x.startsWith(f)),
          `${i.id}:${f}`);
    }
  }
  // 未登记路由如实列明（须主工程登记/直供），不冒充已接
  assert.deepEqual(h.unregisteredRoutes,
    ['EV09', 'EV10', 'R14', 'R15', 'R18', 'REVIEW09',
      'REVIEW11', 'REVIEW13', 'R20', 'REVIEW12', 'C26']);
  // 正式阈值未定版者明示待定版，不自定
  for (const id of ['11.a', '40.a', 'STR04'])
    assert.match(h.items.find(i => i.id === id).threshold,
      /待主工程定版/, id);
  assert.equal(LEDGER26_HANDOFF.length, 26);
});

function supplyAll(L) {
  const routes = ['/api/quant-picks', '/api/auction-resonance',
    '/api/intraday-strong', '/api/wash-trend', '/api/preseal',
    '/api/shortline', '/api/v6/matches'];
  const writes = [
    L.c1.recordLedger7('C03', { day: DAY, pools: routes.map(
      (route, i) => ({ route, state: i ? 'empty' : 'ready',
        denominator: 100 + i,
        codes: i ? [] : ['600000', '000001'] })) }),
    L.c1.recordLedger7('EV09', { poolId: '13', day: DAY,
      modelVersion: 'v13.1', learningProfileDay: '2026-12-18' }),
    L.c1.recordLedger7('EV10', { day: DAY,
      inputCodes: ['600000', '000001', '000002'],
      keptCodes: ['600000', '000001'],
      invalidatedCodes: ['000002'] }),
    L.c1.recordLedger7('C04', { code: '600000', auctionDay: DAY,
      frozenSignal: { signal: 'auction-strong', hash: 'abc123',
        frozenAt: AT }, tradingDays: [DAY, '2026-12-22'] }),
    L.c1.recordLedger7('R14', { runId: 'run1', startedAt: AT,
      lines: [{ at: AT, level: 'info', text: 'scan start' },
        { at: AT + 1000, level: 'info', text: 'scan done' }] }),
    L.c1.recordLedger7('R15', { strategyId: 's1',
      params: { threshold: 0.5 }, scanning: false,
      lastScanAt: AT, scannedCount: 80, denominator: 100 }),
    L.c1.recordLedger7('R18', { day: DAY, signals: [
      { id: 'sig1', code: '600000', hit: true },
      { id: 'sig2', code: '000001', hit: false }] }),
    L.c1.recordC37({ decisionId: 'd1', batchId: 'b1',
      version: 'v1', day: DAY, at: AT, rows: [
        { code: '600000', outcome: 'selected', arrived: true },
        { code: '000001', outcome: 'selected', arrived: false },
        { code: '000002', outcome: 'rejected', arrived: false },
        { code: '000003', outcome: 'pending', arrived: false }] }),
    L.c1.recordReview09({ day: DAY, batchId: 'b1', at: AT, rows: [
      { code: '600000', selected: true, hit: true },
      { code: '000001', selected: true, hit: false },
      { code: '000002', selected: false, hit: false },
      { code: '000003', selected: false, hit: false }] }),
    L.c1.recordReview11({ day: DAY, strategyId: 's1', at: AT,
      rows: Array.from({ length: 10 }, (_, i) => ({ id: `w${i}`,
        returnPct: i < 6 ? 2 : -1 })) }),
    L.c1.recordR20({ at: AT, rows: [
      { id: 'a1', strategyId: 'alpha', returnPct: 4,
        day: '2026-12-17' },
      { id: 'a2', strategyId: 'alpha', returnPct: 2,
        day: '2026-12-18' },
      { id: 'b1', strategyId: 'beta', returnPct: 1,
        day: '2026-12-18' },
      { id: 'b2', strategyId: 'beta', returnPct: -1,
        day: '2026-12-19' }] }),
    L.c1.recordReview12({ day: DAY, planDay: '2026-12-22',
      planSource: 'ledger26-plan', at: AT, rows: [
        { code: '600000', watch: true, score: 9 },
        { code: '000001', watch: true, score: 7 },
        { code: '000002', watch: false, score: 1 }] }),
    L.c1.recordReview13({ day: DAY, archiveDay: '2026-12-18',
      source: 'export-a', archiveId: 'arc1', at: AT, rows: [
        { id: 'r1', code: '600000', returnPct: 3 },
        { id: 'r2', code: '000001', returnPct: -2 }] }),
    L.c1.startC22({ taskId: 'bt1', at: AT }),
    L.c1.resultC22({ taskId: 'bt1', at: AT + 1000, rows: [
      { id: 'x1', returnPct: 5 }, { id: 'x2', returnPct: -3 }] }),
    L.c1.executeC31({ key: 'cache1', content: { rows: [1, 2, 3] },
      confirmed: true, at: AT }),
    L.c1.previewC39({ config: { watch: ['600000'] }, at: AT }),
    L.c1.saveC39({ config: { watch: ['600000'] }, at: AT + 1000 }),
    L.c1.deliverC39({ receiptId: 'rcpt1', at: AT + 2000 }),
    L.c1.archiveC26({ code: '600000', provider: 'archive-src',
      at: AT, rows: [{ id: 'k1', day: '2026-12-18', close: 10.5 },
        { id: 'k2', day: DAY, close: 11 }] }),
  ];
  const base = i => ({ sampleId: `s${i}`, source: 'export-a',
    firstKnownAt: AT, decisionAt: AT + 1000 });
  const rowsB1 = {
    '11.a': Array.from({ length: 40 }, (_, i) => ({ ...base(i),
      code: code(i), tradeDate: '2026-12-18', sector: `S${i % 4}`,
      selected: i % 2 === 0,
      returnPct: i % 3 === 0 ? -6 : i % 3 === 1 ? -2 : 1 })),
    '11.b': Array.from({ length: 40 }, (_, i) => ({ ...base(i),
      strategy: i % 2 ? 'beta' : 'alpha', code: code(i),
      passedFilter: i % 4 < 2, wrongPick: i % 5 === 0,
      exposurePct: i % 4 < 2 ? 2 : 0 })),
    '13.a': Array.from({ length: 40 }, (_, i) => ({ ...base(i),
      code: code(i), tradeDate: '2026-12-18', atLimitUp: i < 10,
      hit: i < 8, fillable: i >= 5 })),
    '30.d': Array.from({ length: 12 }, (_, i) => ({ ...base(i),
      sector: `SEC${i}`, troughDate: '2026-12-10',
      recovered: i < 9,
      ...(i < 9 ? { recoverDate: `2026-12-${11 + i}` } : {}) })),
    '30.f': Array.from({ length: 12 }, (_, i) => ({ ...base(i),
      code: code(i), isCore: true, troughDate: '2026-12-10',
      recovered: i < 9,
      ...(i < 9 ? { recoverDate: `2026-12-${11 + i}` } : {}) })),
    '30.g': Array.from({ length: 12 }, (_, i) => ({ ...base(i),
      strategy: `ST${i}`, troughDate: '2026-12-10',
      recovered: i < 9,
      ...(i < 9 ? { recoverDate: `2026-12-${11 + i}` } : {}) })),
    '40.a': Array.from({ length: 40 }, (_, i) => ({ ...base(i),
      code: code(i), plannedAmount: 100 + i * 10,
      avgDailyAmount: 100000, price: 10, limitUp: 11, limitDown: 9, volume: 10000 })),
    STR04: Array.from({ length: 70 }, (_, i) => ({ ...base(i),
      regime: i < 35 ? 'bull' : 'bear',
      returnPct: i % 2 ? 2 : -1, decisionAt: AT + i * 1000 })),
    STR09: Array.from({ length: 40 }, (_, i) => ({ ...base(i),
      code: code(i),
      rosterStatus: i < 3 ? 'delisted' : i < 6 ? 'trading-halt'
        : i < 8 ? 'ST' : 'listed',
      includedInStudy: true, listedDate: '2020-01-01' })),
  };
  const ctxB1 = {
    '11.a': { panicThresholdPct: -5, tradeDate: '2026-12-18',
      minSamples: 30 },
    '13.a': { tradeDate: '2026-12-18' },
    '40.a': { maxParticipationPct: 5 },
    STR04: { minSamples: 30 },
    STR09: { asOfDay: '2026-12-18' },
  };
  for (const [id, rows] of Object.entries(rowsB1))
    writes.push(L.recon.appendRows(id, rows,
      { source: 'export-a', window: '2026-12-18', asOf: AT,
        ctx: ctxB1[id] ?? {} }));
  return writes;
}

async function readAll(L) {
  const c1 = {
    C03: L.c1.dispatchLedger7('C03', { day: DAY }),
    EV09: L.c1.dispatchLedger7('EV09', { poolId: '13', day: DAY }),
    EV10: L.c1.dispatchLedger7('EV10', { day: DAY }),
    C04: L.c1.dispatchLedger7('C04', { code: '600000', day: DAY }),
    R14: L.c1.dispatchLedger7('R14', { runId: 'run1' }),
    R15: L.c1.dispatchLedger7('R15',
      { strategyId: 's1', nowAt: AT + 1000 }),
    R18: L.c1.dispatchLedger7('R18', { day: DAY }),
    C37: L.c1.readC37('b1'), REVIEW09: L.c1.readReview09('b1'),
    REVIEW11: L.c1.readReview11('s1', DAY), R20: L.c1.readR20(),
    REVIEW12: L.c1.readReview12(DAY, '2026-12-22'),
    REVIEW13: L.c1.readReview13('arc1'), C22: L.c1.readC22('bt1'),
    C31: L.c1.readC31('cache1'), C39: L.c1.readC39(),
    C26: L.c1.readC26('600000'),
  };
  const b1 = {};
  for (const id of Object.keys(RECON_DENOMINATOR_BASIS))
    b1[id] = await L.recon.verify(id);
  return { c1, b1 };
}

test('08本地落账入口:合成26全链落账→重启重放→全候选待外部', async () => {
  const storage = createLedger26MemoryStorage();
  const mount = role => createLiveEntryMount({
    getSessionRole: () => role,
    getCtx: () => ({ tradeDay: DAY, now: AT }),
    ledger26Storage: storage });
  const m1 = mount('edit');
  const writes = supplyAll(m1.ledger26Supply());
  assert.equal(writes.length, 29); // C1 20写(含步序)+B1 9
  for (const [wi, w] of writes.entries()) {
    assert.equal(w.state, 'recorded',
      `${wi}:${w.id}:${w.error ?? ''}:${JSON.stringify(w.missing)}`);
    assert.equal(w.persisted, true);
    assert.equal(w.countsAsReal, false);
  }
  assert.equal(m1.ledger26Summary().status.journalEntries, 29);
  // 重启：新 mount 同 storage 只读会话重放回读全链
  const m2 = mount('view');
  assert.equal(m2.ledger26Summary().status.state, 'ready');
  assert.equal(m2.ledger26Summary().status.journalEntries, 29);
  const { c1, b1 } = await readAll(m2.ledger26Supply());
  const report = ledger26Report({ c1, b1 });
  assert.equal(report.candidateCount, 26,
    JSON.stringify(report.notCandidate));
  assert.deepEqual(report.notCandidate, []);
  assert.equal(report.formallyAcceptedNew, 0);
  assert.equal(report.countsAsReal, false);
  // 正式入口派发同链可达（C03 账本 produced，非 not-supplied）
  assert.equal(m2.dispatchLive('C03', {}).ownerResult.ledger.state,
    'produced');
  // 缺一条即少一候选：回包未到不冒充
  const partial = ledger26Report({ c1, b1: { ...b1, STR09: null } });
  assert.equal(partial.candidateCount, 25);
  assert.deepEqual(partial.notCandidate, ['STR09']);
  assert.equal(ledger26Report().candidateCount, 0);
  // 敏感键仍拒绝（整键匹配修复不放宽）：apiKey 不执行不落盘，
  // 而 11.b passedFilter 已在上全链正常落账（原反例回归）。
  const secret = m1.ledger26Supply().c1.executeC31(
    { key: 'k2', at: AT, confirmed: true,
      content: { apiKey: 'x' } });
  assert.equal(secret.state, 'rejected');
  assert.equal(secret.error, 'ledger26-secret-field-refused');
  assert.equal(m1.ledger26Summary().status.journalEntries, 29);
});
