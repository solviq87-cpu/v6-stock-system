// 任务E 专项：C1 17 + B1 9 账本供数与分母指纹真实计算链。
// 行集为隔离合成样本，只证明落账→派生→指纹→提取/复算/双读链
// 自洽；countsAsReal=false、签收新增 0，真实回包/全集未验。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createP1aSupplyLedger, createReconSupplyStore,
  ledger26Report, verifyDenominatorManifest, LEDGER26_IDS }
  from '../public/nova/muse-p1a-p1b-ledger26-supply.mjs';
import { createReconHealthReadbackHandler, verifyReadbackPair }
  from '../public/nova/muse-p1b-recon-health-readback.mjs';
import { createReconReadHandlers }
  from '../server/muse-server-recon.mjs';

const AT = Date.parse('2026-12-19T10:00:00Z');
const DAY = '2026-12-19';
const code = i => String(600000 + i);

function supplyC1() {
  const S = createP1aSupplyLedger();
  const routes = ['/api/quant-picks', '/api/auction-resonance',
    '/api/intraday-strong', '/api/wash-trend', '/api/preseal',
    '/api/shortline', '/api/v6/matches'];
  const rec7 = {
    C03: S.recordLedger7('C03', { day: DAY, pools: routes.map(
      (route, i) => ({ route, state: i ? 'empty' : 'ready',
        denominator: 100 + i, codes: i ? [] : ['600000', '000001'] })) }),
    EV09: S.recordLedger7('EV09', { poolId: '13', day: DAY,
      modelVersion: 'v13.1', learningProfileDay: '2026-12-18' }),
    EV10: S.recordLedger7('EV10', { day: DAY,
      inputCodes: ['600000', '000001', '000002'],
      keptCodes: ['600000', '000001'], invalidatedCodes: ['000002'] }),
    C04: S.recordLedger7('C04', { code: '600000', auctionDay: DAY,
      frozenSignal: { signal: 'auction-strong', hash: 'abc123',
        frozenAt: AT },
      tradingDays: [DAY, '2026-12-22'] }),
    R14: S.recordLedger7('R14', { runId: 'run1', startedAt: AT,
      lines: [{ at: AT, level: 'info', text: 'scan start' },
        { at: AT + 1000, level: 'info', text: 'scan done' }] }),
    R15: S.recordLedger7('R15', { strategyId: 's1',
      params: { threshold: 0.5 }, scanning: false, lastScanAt: AT,
      scannedCount: 80, denominator: 100 }),
    R18: S.recordLedger7('R18', { day: DAY, signals: [
      { id: 'sig1', code: '600000', hit: true },
      { id: 'sig2', code: '000001', hit: false }] }),
  };
  S.recordC37({ decisionId: 'd1', batchId: 'b1', version: 'v1',
    day: DAY, at: AT, rows: [
      { code: '600000', outcome: 'selected', arrived: true },
      { code: '000001', outcome: 'selected', arrived: false },
      { code: '000002', outcome: 'rejected', arrived: false },
      { code: '000003', outcome: 'pending', arrived: false }] });
  S.recordReview09({ day: DAY, batchId: 'b1', at: AT, rows: [
    { code: '600000', selected: true, hit: true },
    { code: '000001', selected: true, hit: false },
    { code: '000002', selected: false, hit: false },
    { code: '000003', selected: false, hit: false }] });
  S.recordReview11({ day: DAY, strategyId: 's1', at: AT, rows:
    Array.from({ length: 10 }, (_, i) => ({ id: `w${i}`,
      returnPct: i < 6 ? 2 : -1 })) });
  S.recordR20({ at: AT, rows: [
    { id: 'a1', strategyId: 'alpha', returnPct: 4, day: '2026-12-17' },
    { id: 'a2', strategyId: 'alpha', returnPct: 2, day: '2026-12-18' },
    { id: 'b1', strategyId: 'beta', returnPct: 1, day: '2026-12-18' },
    { id: 'b2', strategyId: 'beta', returnPct: -1, day: '2026-12-19' }] });
  S.recordReview12({ day: DAY, planDay: '2026-12-22',
    planSource: 'ledger26-plan', at: AT, rows: [
      { code: '600000', watch: true, score: 9 },
      { code: '000001', watch: true, score: 7 },
      { code: '000002', watch: false, score: 1 }] });
  S.recordReview13({ day: DAY, archiveDay: '2026-12-18',
    source: 'export-a', archiveId: 'arc1', at: AT, rows: [
      { id: 'r1', code: '600000', returnPct: 3 },
      { id: 'r2', code: '000001', returnPct: -2 }] });
  S.startC22({ taskId: 'bt1', at: AT });
  S.resultC22({ taskId: 'bt1', at: AT + 1000, rows: [
    { id: 'x1', returnPct: 5 }, { id: 'x2', returnPct: -3 }] });
  S.executeC31({ key: 'cache1', content: { rows: [1, 2, 3] },
    confirmed: true, at: AT });
  S.previewC39({ config: { watch: ['600000'] }, at: AT });
  S.saveC39({ config: { watch: ['600000'] }, at: AT + 1000 });
  S.deliverC39({ receiptId: 'rcpt1', at: AT + 2000 });
  S.archiveC26({ code: '600000', provider: 'archive-src', at: AT,
    rows: [{ id: 'k1', day: '2026-12-18', close: 10.5 },
      { id: 'k2', day: DAY, close: 11 }] });
  return { S, rec7 };
}
const readC1 = S => ({
  C03: S.dispatchLedger7('C03', { day: DAY }),
  EV09: S.dispatchLedger7('EV09', { poolId: '13', day: DAY }),
  EV10: S.dispatchLedger7('EV10', { day: DAY }),
  C04: S.dispatchLedger7('C04', { code: '600000', day: DAY }),
  R14: S.dispatchLedger7('R14', { runId: 'run1' }),
  R15: S.dispatchLedger7('R15', { strategyId: 's1', nowAt: AT + 1000 }),
  R18: S.dispatchLedger7('R18', { day: DAY }),
  C37: S.readC37('b1'), REVIEW09: S.readReview09('b1'),
  REVIEW11: S.readReview11('s1', DAY), R20: S.readR20(),
  REVIEW12: S.readReview12(DAY, '2026-12-22'),
  REVIEW13: S.readReview13('arc1'), C22: S.readC22('bt1'),
  C31: S.readC31('cache1'), C39: S.readC39(), C26: S.readC26('600000'),
});

test('C1:17条供数落账→派发ready/闭环closed/分母指纹verified', () => {
  const { S, rec7 } = supplyC1();
  for (const [id, r] of Object.entries(rec7)) {
    assert.equal(r.state, 'recorded', id);
    assert.equal(r.denominator.state, 'verified', id);
    assert.equal(r.countsAsReal, false, id);
  }
  const reads = readC1(S);
  assert.equal(Object.keys(reads).length, 17);
  for (const id of ['C03', 'EV09', 'EV10', 'C04', 'R14', 'R15', 'R18']) {
    assert.equal(reads[id].state, 'ready', id);
    assert.equal(reads[id].ledger.state, 'produced', id);
    assert.equal(reads[id].payloadSource, 'p1a-ledger7-isolated', id);
  }
  for (const id of ['C37', 'REVIEW09', 'REVIEW11', 'R20', 'REVIEW12',
    'REVIEW13', 'C22', 'C31', 'C39', 'C26']) {
    assert.equal(reads[id].state, 'produced', id);
    assert.equal(reads[id].dispatch.state, 'ready', id);
    assert.equal(reads[id].dispatch.closure.closure, 'closed', id);
    assert.equal(reads[id].denominator.state, 'verified', id);
    assert.equal(reads[id].formallyAcceptedNew, 0, id);
  }
  // 分母由行派生而非声称：C37 4=2+1+1、到账1；REVIEW11 胜率60%
  assert.deepEqual(
    [reads.C37.payload.denominator, reads.C37.payload.selected,
     reads.C37.payload.rejected, reads.C37.payload.pending,
     reads.C37.payload.arrived], [4, 2, 1, 1, 1]);
  assert.equal(reads.REVIEW11.payload.claimedWinRate, 60);
  assert.equal(reads.R20.payload.rows[0].strategyId, 'alpha');
  assert.equal(reads.R20.payload.rows[0].value, 3);
  assert.deepEqual(reads.REVIEW12.payload.watchCodes,
    ['600000', '000001']);
  const cross = S.crossCheckSupplied(
    { C37: reads.C37.payload, REVIEW09: reads.REVIEW09.payload });
  assert.equal(cross[0].status, 'consistent');
  assert.equal(S.coverage().closure10Missing.length, 0);
});

test('C1:空账undetermined不填零;冲突/串日/域外行拒绝', () => {
  const S = createP1aSupplyLedger();
  for (const r of [S.readC37('none'), S.readReview09('none'),
    S.readR20(), S.readC22('none'), S.readC31('none'), S.readC39(),
    S.readC26('600000')]) {
    assert.equal(r.state, 'undetermined');
    assert.equal(r.countsAsReal, false);
  }
  assert.equal(S.dispatchLedger7('C03', { day: DAY }).state, 'missing');
  // arrived 非 selected / hit 非 selected / 未来档案 / planDay 不晚于 day
  assert.equal(S.recordC37({ decisionId: 'd', batchId: 'b',
    version: 'v', day: DAY, rows: [{ code: '600000',
      outcome: 'rejected', arrived: true }] }).state, 'undetermined');
  assert.equal(S.recordReview09({ day: DAY, rows: [{ code: '600000',
    selected: false, hit: true }] }).state, 'undetermined');
  assert.equal(S.recordReview13({ day: DAY, archiveDay: '2026-12-22',
    source: 's', archiveId: 'a', rows: [{ id: 'r1' }] }).state,
    'undetermined');
  assert.equal(S.recordReview12({ day: DAY, planDay: DAY,
    planSource: 'p', rows: [{ code: '600000', watch: true }] }).state,
    'undetermined');
  assert.equal(S.recordReview11({ day: DAY, strategyId: 's', rows:
    [{ id: 'w1', win: true, returnPct: -2 }] }).state, 'undetermined');
  // 同 id 异内容冲突不覆盖；同内容幂等
  const row = { code: '600000', outcome: 'selected', arrived: true };
  const inp = { decisionId: 'd', batchId: 'b', version: 'v', day: DAY,
    at: AT, rows: [row] };
  assert.equal(S.recordC37(inp).state, 'recorded');
  assert.equal(S.recordC37(inp).idempotent, true);
  assert.equal(S.recordC37({ ...inp, rows: [{ ...row,
    outcome: 'pending', arrived: false }] }).state, 'undetermined');
  assert.equal(S.readC37('b').payload.selected, 1);
  // meta 串批次拒绝
  assert.equal(S.recordC37({ ...inp, version: 'v2' }).state,
    'undetermined');
});

test('C1:分母指纹链—追加后旧manifest mismatch,篡改行mismatch', () => {
  const { S } = supplyC1();
  const before = S.readC37('b1');
  const oldManifest = before.denominator.manifest;
  S.recordC37({ decisionId: 'd1', batchId: 'b1', version: 'v1',
    day: DAY, at: AT + 5000, rows: [{ code: '000004',
      outcome: 'pending', arrived: false }] });
  const after = S.readC37('b1');
  assert.equal(after.payload.denominator, 5);
  assert.equal(after.denominator.state, 'verified');
  assert.notEqual(after.denominator.fingerprints.denominatorIdHash,
    before.denominator.fingerprints.denominatorIdHash);
  // 旧 manifest 对新行集复算：分母停显
  const stale = verifyDenominatorManifest(
    [{ sampleId: '600000' }], oldManifest);
  assert.equal(stale.ok, false);
  assert.equal(stale.denominator, null);
  const tampered = verifyDenominatorManifest(
    [{ sampleId: '600000', outcome: 'pending' },
     { sampleId: '000001' }, { sampleId: '000002' },
     { sampleId: '000003' }], oldManifest);
  assert.equal(tampered.ok, false);
});

test('C1:C22取消≠停止/C31未确认不写/C39预览≠送达/C26写不执行', () => {
  const S = createP1aSupplyLedger();
  S.startC22({ taskId: 'bt', at: AT });
  S.resultC22({ taskId: 'bt', at: AT + 1, rows: [{ id: 'x1' }] });
  S.cancelQueryC22({ taskId: 'bt', at: AT + 2 });
  let r = S.readC22('bt');
  assert.equal(r.payload.cancelQueried, true);
  assert.equal(r.payload.claimedStopped, false);
  assert.equal(r.state, 'produced');
  assert.equal(S.stoppedC22({ taskId: 'bt', status: 'running',
    at: AT + 3 }).state, 'undetermined');
  assert.equal(S.stoppedC22({ taskId: 'bt', status: 'stopped',
    stoppedAt: AT + 4 }).state, 'recorded');
  r = S.readC22('bt');
  assert.equal(r.payload.claimedStopped, true);
  assert.equal(r.state, 'produced');
  assert.equal(S.resultC22({ taskId: 'bt', rows: [{ id: 'x2' }] })
    .state, 'undetermined'); // 停止后结果不落账

  assert.equal(S.executeC31({ key: 'k', content: { a: 1 }, at: AT })
    .state, 'undetermined');
  assert.equal(S.readC31('k').state, 'undetermined');
  assert.equal(S.executeC31({ key: 'k', content: { a: 1 },
    confirmed: true, at: AT }).readbackOk, true);
  assert.equal(S.readC31('k').state, 'produced');

  S.previewC39({ config: { watch: ['600000'] }, at: AT });
  assert.equal(S.deliverC39({ receiptId: 'r1', at: AT }).state,
    'undetermined'); // 预览未保存不冒充送达
  assert.equal(S.readC39().payload.deliveredClaimed, false);
  assert.equal(S.readC39().state, 'produced');

  const w = S.requestC26Write({ mode: 'capture' });
  assert.equal(w.state, 'blocked');
  assert.equal(w.writeExecuted, false);
  assert.ok(w.missing.includes('explicitTrigger'));
  const w2 = S.requestC26Write({ mode: 'import',
    explicitTrigger: true, authorized: true });
  assert.equal(w2.state, 'blocked'); // 授权后执行仍归外部通道
  assert.equal(w2.writeExecuted, false);
});

// ---- B1 供数仓 ----
const base = i => ({ sampleId: `s${i}`, source: 'export-a',
  firstKnownAt: AT, decisionAt: AT + 1000 });
const rowsB1 = {
  '11.a': Array.from({ length: 40 }, (_, i) => ({ ...base(i),
    code: code(i), tradeDate: '2026-12-18', sector: `S${i % 4}`,
    selected: i % 2 === 0, returnPct: i % 3 === 0 ? -6 : i % 3 === 1
      ? -2 : 1 })),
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
async function supplyB1() {
  const store = createReconSupplyStore();
  const results = {};
  for (const id of Object.keys(rowsB1)) {
    const a = store.appendRows(id, rowsB1[id],
      { source: 'export-a', window: '2026-12-18',
        asOf: AT, ctx: ctxB1[id] ?? {} });
    assert.equal(a.state, 'recorded', id);
    assert.equal(a.denominator.state, 'verified', id);
    results[id] = await store.verify(id);
  }
  return { store, results };
}

test('B1:9条供数→双读一致+严格manifest+分母口径交叉核对ok', async () => {
  const { store, results } = await supplyB1();
  assert.equal(Object.keys(results).length, 9);
  for (const [id, r] of Object.entries(results)) {
    assert.equal(r.ok, true, `${id}:${r.state}`);
    assert.equal(r.manifestStrict.state, 'verified', id);
    assert.equal(r.readback.state, 'consistent', id);
    assert.equal(r.denominatorChain.manifestEqualsRows, true, id);
    assert.equal(r.denominatorChain.computedEqualsBasis, true, id);
    assert.equal(r.countsAsReal, false, id);
    assert.equal(r.formallyAcceptedNew, 0, id);
  }
  // 分母口径：11.b=通过集20、13.a=可判命中集8、40.a=可判集40、其余=行集全集
  assert.equal(results['11.b'].denominatorChain.computedDenominator, 20);
  assert.equal(results['11.b'].denominatorChain.manifestDenominator, 40);
  assert.equal(results['13.a'].denominatorChain.computedDenominator, 8);
  assert.equal(results.STR04.denominatorChain.computedDenominator, 70);
  assert.deepEqual(store.coverage().missing, []);
  // 声称对照派生标注 derived，不自动注入导出
  const claimed = store.derivedClaimed('11.a');
  assert.equal(claimed.derived, true);
  assert.equal(claimed.denominator, 40);
  const okClaim = await store.verify('11.a', { claimed: {
    denominator: claimed.denominator, numerator: claimed.numerator } });
  assert.equal(okClaim.ok, true);
  const badClaim = await store.verify('11.a',
    { claimed: { denominator: 39 } });
  assert.equal(badClaim.ok, false); // 声称分母≠复算停显
});

test('B1:空仓unknown/样本不足/阈值缺失/冲突追加/串ctx拒绝', async () => {
  const store = createReconSupplyStore();
  const empty = await store.verify('11.a');
  assert.equal(empty.ok, false);
  assert.equal(empty.state, 'unknown');
  assert.equal(store.exportRows('11.a'), null);
  // 统计类样本不足如实 insufficient-samples，不报 ok
  store.appendRows('11.a', rowsB1['11.a'].slice(0, 10),
    { ctx: ctxB1['11.a'], asOf: AT });
  const few = await store.verify('11.a');
  assert.equal(few.ok, false);
  assert.equal(few.state, 'insufficient-samples');
  // 同 sampleId 异内容冲突；同内容幂等；ctx 串版拒绝
  assert.equal(store.appendRows('11.a', [{ ...rowsB1['11.a'][0],
    returnPct: 99 }]).state, 'undetermined');
  assert.equal(store.appendRows('11.a', [rowsB1['11.a'][0]])
    .idempotent, true);
  assert.equal(store.appendRows('11.a', [rowsB1['11.a'][20]],
    { ctx: { ...ctxB1['11.a'], panicThresholdPct: -3 } }).state,
    'undetermined');
  // 阈值缺失（恐慌阈值未定版）复算拒绝，不自定正式值
  const s2 = createReconSupplyStore();
  s2.appendRows('11.a', rowsB1['11.a'],
    { ctx: { tradeDate: '2026-12-18' }, asOf: AT });
  const noThr = await s2.verify('11.a');
  assert.equal(noThr.ok, false);
  assert.equal(noThr.state, 'rejected');
  // 排除行无理由：manifest 签发拒绝→导出为空→unknown，不静默缩分母
  const s3 = createReconSupplyStore();
  s3.appendRows('40.a', rowsB1['40.a'].map((r, i) => i === 0
    ? { ...r, inDenominator: false } : r),
    { ctx: ctxB1['40.a'], asOf: AT });
  assert.equal(s3.exportRows('40.a'), null);
  assert.equal((await s3.verify('40.a')).state, 'unknown');
});

test('B1:双读漂移停算;loadRows直插既有handler与server注入点', async () => {
  const { store } = await supplyB1();
  const first = store.exportRows('13.a');
  store.appendRows('13.a', [{ ...base(999), code: code(999),
    tradeDate: '2026-12-18', atLimitUp: false, hit: false,
    fillable: true }], { asOf: AT + 1000 });
  const second = store.exportRows('13.a');
  const drift = verifyReadbackPair('13.a', first, second,
    { requireStrictManifest: true });
  assert.equal(drift.ok, false);
  assert.equal(drift.state, 'readback-drift');
  // 既有回读 handler（严格 manifest）直插供数仓 loadRows
  const handler = createReconHealthReadbackHandler(store.loadRows,
    { manifestOpts: { requireStrictManifest: true } });
  const r = await handler({ query: { id: '40.a' } });
  assert.equal(r.ok, true);
  assert.equal(r.manifestStrict.state, 'verified');
  // server 注入点同链
  const handlers = createReconReadHandlers({ loadRows: store.loadRows,
    manifestOpts: { requireStrictManifest: true } });
  const route = handlers['/api/research/recon-health-readback'];
  assert.ok(route);
  const r2 = await route.handle({ query: { id: 'STR09' } });
  assert.equal(r2.ok, true);
});

test('26条汇总:供数齐备=候选待外部,未供数=非候选,不自报转完整', async () => {
  const { S } = supplyC1();
  const { results } = await supplyB1();
  const report = ledger26Report({ c1: readC1(S), b1: results });
  assert.equal(report.total, 26);
  assert.equal(report.candidateCount, 26);
  assert.deepEqual(report.notCandidate, []);
  assert.equal(report.formallyAcceptedNew, 0);
  assert.ok(report.items.every(i =>
    i.candidate === 'candidate-pending-external'
    && i.blockers.length >= 4));
  const empty = ledger26Report();
  assert.equal(empty.candidateCount, 0);
  assert.equal(empty.notCandidate.length, 26);
  assert.equal(LEDGER26_IDS.length, 26);
  assert.equal(new Set(LEDGER26_IDS).size, 26);
});

// wave08(08路 C1 17):原反例回归——假候选/伪造步序/模拟标记剥除/
// 未来账本/分母膨胀/旧摘要/同股双计数。
test('wave08 C1:直用ledger7绕供数层指纹未登记,报告不成候选', () => {
  const S = createP1aSupplyLedger();
  S.ledger7.recordEV10({ day: DAY, inputCodes: ['600000'],
    keptCodes: ['600000'], invalidatedCodes: [] });
  const d = S.dispatchLedger7('EV10', { day: DAY });
  assert.equal(d.state, 'ready'); // 提取可达
  assert.equal(d.denominator.state, 'not-registered'); // 指纹未验
  const item = ledger26Report({ c1: { EV10: d } })
    .items.find(i => i.id === 'EV10');
  assert.equal(item.denominatorVerified, false);
  assert.equal(item.candidate, 'not-candidate');
  // 经供数层落账则随附 verified 指纹且成候选(合成只到候选)
  const S2 = createP1aSupplyLedger();
  S2.recordLedger7('EV10', { day: DAY, inputCodes: ['600000'],
    keptCodes: ['600000'], invalidatedCodes: [] });
  const d2 = S2.dispatchLedger7('EV10', { day: DAY });
  assert.equal(d2.denominator.state, 'verified');
  assert.equal(ledger26Report({ c1: { EV10: d2 } })
    .items.find(i => i.id === 'EV10').candidate,
    'candidate-pending-external');
  // 最小伪造结果不成候选(缺闭环证据)
  assert.equal(ledger26Report({ c1: { C37: { state: 'produced',
    denominator: { state: 'verified' } } } })
    .items.find(i => i.id === 'C37').candidate, 'not-candidate');
});

test('wave08 C1:C39未预览保存不伪造preview步;送达回执不覆盖', () => {
  const S = createP1aSupplyLedger();
  assert.equal(S.saveC39({ config: { a: 1 }, at: AT }).state,
    'undetermined');
  assert.equal(S.readC39().state, 'undetermined');
  S.previewC39({ config: { a: 1 }, at: AT });
  assert.equal(S.saveC39({ config: { a: 1 }, at: AT + 1 }).state,
    'recorded');
  assert.equal(S.deliverC39({ receiptId: 'r1', at: AT + 2 }).state,
    'recorded');
  assert.equal(S.deliverC39({ receiptId: 'r1', at: AT + 3 })
    .idempotent, true);
  assert.equal(S.deliverC39({ receiptId: 'r2', at: AT + 4 }).state,
    'undetermined');
  assert.equal(S.readC39().payload.deliveryReceiptId, 'r1');
  assert.equal(S.readC39().state, 'produced');
});

test('wave08 C1:行级模拟标记/未来账本/同股双计数拒绝', () => {
  const S = createP1aSupplyLedger();
  const c37 = { decisionId: 'd', batchId: 'b', version: 'v',
    day: DAY, at: AT };
  assert.equal(S.recordC37({ ...c37, rows: [{ code: '600000',
    outcome: 'selected', arrived: true, simulated: true }] }).state,
    'undetermined');
  assert.equal(S.recordC37({ ...c37, day: '2099-01-01', rows:
    [{ code: '600000', outcome: 'selected', arrived: true }] }).state,
    'undetermined');
  assert.equal(S.recordC37({ ...c37, rows: [
    { id: '1', code: '600000', outcome: 'selected', arrived: true },
    { id: '2', code: '600000', outcome: 'rejected', arrived: false }] })
    .state, 'undetermined');
  assert.equal(S.recordR20({ at: AT, rows: [{ id: 'a',
    strategyId: 's', returnPct: 1, day: '2099-01-01' }] }).state,
    'undetermined');
  assert.equal(S.archiveC26({ code: '600000', provider: 'p', at: AT,
    rows: [{ id: 'k1', day: '2099-01-01', close: 10 }] }).state,
    'undetermined');
  assert.equal(S.archiveC26({ code: '600000', provider: 'p', at: AT,
    rows: [{ id: 'k1', day: DAY, close: -5 }] }).state,
    'undetermined');
  assert.equal(S.recordReview12({ day: DAY, planDay: '2026-12-22',
    planSource: 'p', at: AT, noWatch: true,
    rows: [{ code: '600000', watch: true }] }).state, 'undetermined');
  assert.equal(S.recordLedger7('EV10', { day: DAY, simulated: true,
    inputCodes: ['600000'], keptCodes: ['600000'],
    invalidatedCodes: [] }).state, 'undetermined');
});

test('wave08 C1:R14重放分母不膨胀/C31二次写指纹随新摘要/C22时序', () => {
  const S = createP1aSupplyLedger();
  const inp = { runId: 'r1', startedAt: AT,
    lines: [{ at: AT, level: 'info', text: 'a' }] };
  const first = S.recordLedger7('R14', inp);
  const replay = S.recordLedger7('R14', inp);
  assert.equal(replay.denominator.manifest.rowCount,
    first.denominator.manifest.rowCount);
  assert.equal(replay.denominator.duplicateCount, 0);
  assert.equal(replay.denominator.revision,
    first.denominator.revision);

  S.executeC31({ key: 'k', content: { a: 1 }, confirmed: true, at: AT });
  const h1 = S.readC31('k').denominator.fingerprints.contentHash;
  S.executeC31({ key: 'k', content: { a: 2 }, confirmed: true,
    at: AT + 1 });
  const r = S.readC31('k');
  assert.equal(r.state, 'produced');
  assert.notEqual(r.denominator.fingerprints.contentHash, h1);
  assert.equal(r.denominator.denominator, 2); // 两次写入两行

  S.startC22({ taskId: 'bt', at: AT });
  assert.equal(S.stoppedC22({ taskId: 'bt', status: 'stopped',
    stoppedAt: AT - 1 }).state, 'undetermined');
  assert.equal(S.resultC22({ taskId: 'bt', at: AT - 1,
    rows: [{ id: 'x1' }] }).state, 'undetermined');
});

test('wave08b C1:C39预览绑配置/送达不串配置;opts不覆盖落账day', () => {
  const S = createP1aSupplyLedger();
  // 无配置预览、预览A保存B 均不形成步序证据
  assert.equal(S.previewC39({ at: AT }).state, 'undetermined');
  S.previewC39({ config: { watch: ['600000'] }, at: AT });
  assert.equal(S.saveC39({ config: { watch: ['000001'] }, at: AT + 1 })
    .state, 'undetermined');
  assert.equal(S.saveC39({ config: { watch: ['600000'] }, at: AT + 2 })
    .state, 'recorded');
  assert.equal(S.deliverC39({ receiptId: 'r1', at: AT + 3 }).state,
    'recorded');
  assert.equal(S.readC39().payload.deliveredClaimed, true);
  // 变更配置后旧回执不冒充新配置送达,新回执可登记
  S.previewC39({ config: { watch: ['300750'] }, at: AT + 4 });
  assert.equal(S.saveC39({ config: { watch: ['300750'] }, at: AT + 5 })
    .state, 'recorded');
  assert.equal(S.readC39().payload.deliveredClaimed, false);
  assert.equal(S.readC39().payload.deliveryReceiptId, null);
  assert.equal(S.deliverC39({ receiptId: 'r2', at: AT + 6 }).state,
    'recorded');
  assert.equal(S.readC39().payload.deliveryReceiptId, 'r2');
  assert.equal(S.readC39().state, 'produced');
  // opts.day 不得覆盖落账日上下文
  const T = createP1aSupplyLedger();
  T.recordC37({ decisionId: 'd1', batchId: 'b1', version: 'v1',
    day: DAY, at: AT, rows: [
      { code: '600000', outcome: 'selected', arrived: true }] });
  assert.equal(T.readC37('b1', { day: '2099-01-01' }).state,
    'produced');
});

test('13.a/40.a 供数仓按已知分母复核，同时保留全量指纹和未知项', async () => {
  const store = createReconSupplyStore();
  const upper = { price: 11, limitUp: 11, limitDown: 9, volume: 10000 };
  const rows = rowsB1['40.a'].map((r, i) => i === 0 ? { ...r, price: null }
    : i === 1 ? { ...r, ...upper }
    : i === 2 ? { ...r, plannedAmount: 6000, volume: null } : r);
  store.appendRows('40.a', rows, { asOf: AT, ctx: { maxParticipationPct: 100 } });
  const loose = await store.verify('40.a');
  assert.equal(loose.ok, true);
  assert.equal(loose.denominatorChain.basisCount, 37);
  const pinned = await store.verify('40.a', { thresholdOpts: {
    configVersion: 3, values: { maxParticipationPct: 5, minSamples: 30 } } });
  assert.equal(pinned.ok, true);
  const d = pinned.denominatorChain;
  assert.equal(d.manifestDenominator, 40);
  assert.equal(d.unknownCount, 2);
  assert.equal(d.basisCount, 38);
  assert.equal(d.computedDenominator, 38);
  assert.equal(d.coverageMatches, true);
  assert.equal(pinned.computed.numerator, 37);
  const crowd = rowsB1['13.a'].map((r, i) => {
    if (i > 1) return r;
    const { fillable, ...rest } = r;
    return i === 0 ? { ...rest, ...upper } : { ...rest, price: null };
  });
  store.appendRows('13.a', crowd, { asOf: AT, ctx: ctxB1['13.a'] });
  const v = await store.verify('13.a');
  assert.equal(v.ok, true);
  assert.equal(v.denominatorChain.manifestDenominator, 40);
  assert.equal(v.denominatorChain.poolCount, 8);
  assert.equal(v.denominatorChain.unknownCount, 2);
  assert.equal(v.denominatorChain.computedDenominator, 6);
  assert.equal(v.computed.numerator, 3);
  assert.equal(v.denominatorChain.coverageMatches, true);
  const empty = createReconSupplyStore();
  empty.appendRows('13.a', crowd.slice(0, 2), { asOf: AT, ctx: ctxB1['13.a'] });
  const allMissing = await empty.verify('13.a');
  assert.equal(allMissing.ok, false);
  assert.equal(allMissing.state, 'unknown');
  assert.equal(allMissing.computed.ratePct, null);
  assert.equal(allMissing.denominatorChain.manifestDenominator, 2);
  assert.equal(allMissing.denominatorChain.unknownCount, 2);
});
