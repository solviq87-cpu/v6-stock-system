// P1-B 82 样本/后端契约隔离层专项（合成数据，只验隔离逻辑）
import test from 'node:test';
import assert from 'node:assert/strict';
import { P1B82_IDS, P1B82_RESEARCH_IDS, P1B82_BACKEND_IDS,
  p1b82Contract, ingestP1b82Samples, createP1b82IsolatedBackend }
  from '../public/nova/muse-p1b82-isolation.mjs';
import { C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';

test('注册表恰 82=38+44、唯一、且逐条在 C329 标题真源中（防漂移）', () => {
  assert.equal(P1B82_RESEARCH_IDS.length, 38);
  assert.equal(P1B82_BACKEND_IDS.length, 44);
  assert.equal(P1B82_IDS.length, 82);
  assert.equal(new Set(P1B82_IDS).size, 82);
  const titles = new Set(C329_BINDINGS.map(b => b.id));
  for (const id of P1B82_IDS) assert.ok(titles.has(id), id);
  // 集成 10 与外部 12 不在本层冒充覆盖
  for (const id of ['R01', 'R11', '15.b', '04.a', 'R21', 'SYS31'])
    assert.equal(p1b82Contract(id), null, id);
});

// ---- 样本行工厂：按逐编号规格填必填字段（值满足逐行语义复核）----
const FIELD_VAL = { stageId: 's1', windowFrom: '2026-01-01',
  windowTo: '2026-06-30', legalData: true, rejectionReason: 'risk-gate',
  outcomePct: 2, strategyId: 'strat-a', baselinePct: 5, recentPct: 1,
  anomalyType: 'quote-gap', quoteAgeSec: 90, selected: false,
  excludedFromPool: true, exclusionReason: 'gate', benchmarkPct: 1,
  excessPct: 1, risePct: 9, missReason: 'gate', filterId: 'f1',
  withFilterPct: 3, withoutFilterPct: 1, factorId: 'fac1', withPct: 3,
  withoutPct: 1, dataFingerprint: 'df1', score: 1.5,
  windowFingerprint: 'wf1', benchmarkId: 'idx1',
  tradabilityFingerprint: 'tf1', regime: 'range', regimeControlled: true,
  auctionPct: 4, openPct: -1, minutesToWeak: 5, validWindowMin: 10,
  failureFeature: 'volume-fade', sector: 'tech', switchCount: 3,
  fundMigrationPct: 2, segment: 'small', segmentReturnPct: 3,
  volumeRatio: 0.6, returnPct: 1, regimeLabel: 'weak-rebound',
  breadthPct: 55, intradayHighPct: 6, closePct: 0.5, fundFlowPct: -2,
  extremeRegime: 'crash', strategyKind: 'formal', patternId: 'pat1',
  tradable: true, fillRatePct: 80, resonanceCount: 3, singlePct: 1,
  resonancePct: 3, sourceId: 'src1', license: 'free',
  officialDocChecked: true, sampleRows: 100, prevTradeDate: '2026-06-29',
  hasDailyBar: true, recommendCount: 5, daysRecommended: 20,
  limitDownDays: 3, turnoverPct: 0.2, exitable: false,
  dataKind: 'fund' };
function rowFor(id, i, hit) {
  const c = p1b82Contract(id);
  const r = { sampleId: `S-${id}-${i}`, code: '600000',
    tradeDate: '2026-06-30', tier: 'native',
    featureAt: 1000, decisionAt: 2000, outcomeAt: 3000 };
  for (const f of c.required) r[f] = FIELD_VAL[f];
  if (id === '49.e') r.dataKind = 'fundamental';
  if (id === '49.g') r.dataKind = 'history';
  if (id === '31.b') r.strategyKind = 'research';
  if (id === '25.a') r.regimeLabel = 'range';
  if (id === '48.e') { r.withPct = 1.05; r.withoutPct = 1; }
  r[c.hitField] = hit;
  // 命中值与数值复核对齐（非命中行同步翻转数值语义）
  if (!hit) {
    if (id === '42.b') { r.outcomePct = 0; r.excessPct = -1; }
    if (id === '45.b') { r.withFilterPct = 0; }
    if (id === '48.c') { r.withPct = 1.05; }
    if (id === '48.e') { r.withPct = 3; }
    if (id === 'STR05') { r.resonancePct = 0; }
    if (id === 'MD18') { r.hasDailyBar = false; }
  }
  return r;
}
const payloadFor = (id, n = 4) => ({ rows: Array.from({ length: n },
  (_, i) => rowFor(id, i, i % 2 === 0)), datasetId: 'ds1', source: 'free-chain',
  window: { from: '2026-01-01', to: '2026-12-31' } });
const trusted = { expectedDatasetId: 'ds1', expectedSource: 'free-chain',
  minSamples: 4 };

test('样本38逐条：达门槛才 computed，比率由逐行复算（2/4=50%）', () => {
  for (const id of P1B82_RESEARCH_IDS) {
    const r = ingestP1b82Samples(id, payloadFor(id), trusted);
    assert.equal(r.state, 'computed', `${id}: ${JSON.stringify(r.errors)}`);
    assert.equal(r.denominator, 4); assert.equal(r.numerator, 2);
    assert.equal(r.ratePct, 50);
    assert.equal(r.countsAsReal, false);
    assert.equal(r.formallyAcceptedNew, 0);
    assert.ok(!JSON.stringify(r).includes('S-'), '不回显 sampleId');
  }
});

test('样本反例：自报门槛剥离/不足停显/未来函数/冲突/无理由排除/串集', () => {
  const p = payloadFor('09.o', 2); p.minSamples = 1; // 自报不得生效
  let r = ingestP1b82Samples('09.o', p, { ...trusted, minSamples: 30 });
  assert.equal(r.state, 'insufficient-samples');
  assert.equal(r.ratePct, null);
  assert.deepEqual(r.strippedSelfReported, ['minSamples']);
  r = ingestP1b82Samples('09.o', payloadFor('09.o'),
    { expectedDatasetId: 'ds1' }); // 无可信门槛
  assert.equal(r.state, 'insufficient-samples'); assert.equal(r.ratePct, null);

  const look = payloadFor('09.o'); look.rows[0].featureAt = 9999;
  r = ingestP1b82Samples('09.o', look, trusted);
  assert.equal(r.state, 'rejected'); assert.equal(r.denominator, null);
  assert.ok(r.errors.some(e => e.includes('lookahead')));

  const dup = payloadFor('09.o');
  dup.rows.push({ ...dup.rows[0], outcomePct: 99 }); // 同 ID 异内容
  r = ingestP1b82Samples('09.o', dup, trusted);
  assert.equal(r.state, 'rejected');
  assert.ok(r.errors.some(e => e.includes('duplicate-conflict')));
  const dupOk = payloadFor('09.o'); dupOk.rows.push({ ...dupOk.rows[0] });
  r = ingestP1b82Samples('09.o', dupOk, trusted);
  assert.equal(r.state, 'computed'); assert.equal(r.duplicateCount, 1);
  assert.equal(r.denominator, 4);

  const excl = payloadFor('09.o');
  excl.rows.push({ sampleId: 'X1', excluded: true }); // 无理由排除
  r = ingestP1b82Samples('09.o', excl, trusted);
  assert.equal(r.state, 'rejected');
  excl.rows[4].exclusionReason = 'suspended';
  r = ingestP1b82Samples('09.o', excl, trusted);
  assert.equal(r.state, 'computed'); assert.equal(r.excludedCount, 1);
  assert.equal(r.denominator, 4); // 排除显式、不静默缩分母

  r = ingestP1b82Samples('09.o', payloadFor('09.o'),
    { ...trusted, expectedDatasetId: 'other' });
  assert.equal(r.state, 'rejected');
  assert.ok(r.errors.includes('dataset-mismatch'));
  r = ingestP1b82Samples('R01', payloadFor('09.o'), trusted);
  assert.equal(r.state, 'out-of-scope');
});

test('样本反例：公平指纹不一致/消融矛盾/数据种类串类/估算降级/缺失层', () => {
  const fair = payloadFor('51.a'); fair.rows[1].dataFingerprint = 'df2';
  let r = ingestP1b82Samples('51.a', fair, trusted);
  assert.equal(r.state, 'rejected');
  assert.ok(r.errors.some(e => e.includes('fairness-mismatch')));

  const abl = payloadFor('48.c'); abl.rows[0].withPct = 1.01; // 声称有效但差≈0
  r = ingestP1b82Samples('48.c', abl, trusted);
  assert.equal(r.state, 'rejected');

  const kind = payloadFor('49.b'); kind.rows[0].dataKind = 'news';
  r = ingestP1b82Samples('49.b', kind, trusted);
  assert.equal(r.state, 'rejected');

  const est = payloadFor('09.o'); est.rows[0].tier = 'estimated';
  r = ingestP1b82Samples('09.o', est, trusted);
  assert.equal(r.state, 'computed');
  assert.equal(r.tierCounts.estimated, 1);
  assert.equal(r.conclusionScope, 'given-rows-including-estimated');

  const miss = payloadFor('09.o'); miss.rows[0].tier = 'missing';
  r = ingestP1b82Samples('09.o', miss, trusted);
  assert.equal(r.state, 'rejected'); // 缺失不进分母冒充
});

// ---- 后端 44 ----
const ctx = { accountId: 'acct-a', permissions: ['V', 'M', 'E'] };
const ctxB = { accountId: 'acct-b', permissions: ['V', 'M', 'E'] };
let seq = 0;
const call = (be, id, payload, c = ctx, extra = {}) => {
  const k = p1b82Contract(id);
  return be.dispatch(id, { method: 'POST', route: k.route,
    action: k.action, payload, idempotencyKey: `k${++seq}`, ...extra }, c);
};

test('后端：持仓11状态机+巡检不发通知+批量删除原子性', () => {
  const be = createP1b82IsolatedBackend();
  let r = call(be, 'FN022', { code: '600000', qty: 100, cost: 10 });
  assert.equal(r.state, 'executed-isolated'); assert.equal(r.countsAsReal, false);
  assert.equal(call(be, 'FN022', { code: '600000', qty: 1, cost: 1 }).error,
    'holding-exists');
  r = call(be, 'FN023', { code: '600000', qty: 200 });
  assert.equal(r.result.holding.qty, 200);
  assert.equal(call(be, 'FN027', { code: '600000', muted: true })
    .result.holding.muted, true);
  assert.equal(call(be, 'FN029', { code: '600000' }).result.holding.locked,
    true);
  assert.equal(call(be, 'FN028', { code: '600000', locked: false })
    .result.holding.locked, false);
  call(be, 'FN030', { capital: 100000 });
  call(be, 'FN031', { cfg: { maxDrawdownPct: 5 } });
  call(be, 'FN027', { code: '600000', muted: false });
  r = call(be, 'FN032', { prices: { '600000': 9 } }); // -10% 触发
  assert.equal(r.result.alerts[0].kind, 'drawdown');
  assert.equal(r.result.notifySent, false);
  r = call(be, 'FN025', { codes: ['600000', '000001'] }); // 含不存在→全拒
  assert.equal(r.state, 'rejected');
  assert.equal(be.snapshot(ctx).holdings.length, 1);
  assert.equal(call(be, 'FN024', { code: '600000' }).state,
    'executed-isolated');
  call(be, 'FN022', { code: '000001', qty: 10, cost: 5 });
  assert.equal(call(be, 'FN026', {}).result.cleared, 1);
  assert.equal(be.snapshot(ctx).holdings.length, 0);
});

test('后端：模拟盘5（改本金两态/账实修复/虚假交易归档不删）', () => {
  const be = createP1b82IsolatedBackend();
  call(be, 'FN036', { initial: 50000 });
  let snap = be.snapshot(ctx);
  assert.equal(snap.paper.cash, 50000); assert.deepEqual(snap.paper.positions, []);
  // 经修复注入持仓+手工塞交易需走内部状态：用 repair 建仓
  let r = call(be, 'FN038', { ledgerPositions: [{ code: '600000', qty: 100 }] });
  assert.deepEqual(r.result.diffs, [{ code: '600000', before: null, after: 100 }]);
  r = call(be, 'FN037', { initial: 60000 }); // 只改本金、保留持仓
  assert.equal(r.result.paper.initial, 60000);
  assert.equal(r.result.paper.positions.length, 1);
  r = call(be, 'FN035', {}); // 重置清仓、现金回本金
  assert.equal(r.result.paper.cash, 60000);
  assert.deepEqual(r.result.paper.positions, []);
  r = call(be, 'FN039', {});
  assert.equal(r.result.archived, 0);
  assert.equal(call(be, 'FN038', { ledgerPositions: [{ code: 'X', qty: 1 }] })
    .error, 'ledger-positions-invalid');
});

test('后端：权威账本7预检令牌绑定+结算勾稽+证据齐备', () => {
  const be = createP1b82IsolatedBackend();
  call(be, 'FN042', { limits: { maxExposurePct: 80 } });
  let r = call(be, 'FN043', { date: '2026-06-30', cash: 100,
    marketValue: 50, equity: 999 });
  assert.equal(r.error, 'equity-mismatch');
  r = call(be, 'FN043', { date: '2026-06-30', cash: 100,
    marketValue: 50, equity: 150 });
  assert.equal(r.state, 'executed-isolated');
  const ev = [{ kind: 'risk', ref: 'r1' }];
  r = call(be, 'FN044', { evidence: ev, requiredKinds: ['risk', 'equity'] });
  const token = r.result.previewToken;
  // 预检后换证据提交→拒绝
  r = call(be, 'FN045', { previewToken: token,
    evidence: [{ kind: 'equity', ref: 'e1' }] });
  assert.equal(r.error, 'evidence-differs-from-preview');
  r = call(be, 'FN045', { previewToken: token, evidence: ev });
  assert.equal(r.result.imported, 1);
  r = call(be, 'FN045', { previewToken: token, evidence: ev });
  assert.equal(r.error, 'preview-already-consumed');
  r = call(be, 'FN046', {});
  assert.equal(r.result.complete, false);
  assert.deepEqual(r.result.missingKinds, ['equity']);
  r = call(be, 'FN040', {});
  assert.equal(r.result.settlements.length, 1);
  r = call(be, 'FN097', { rows: [{ code: '600000' }] });
  assert.equal(r.result.accountKind, 'historical-isolated');
});

test('后端：research16逐 handler 校验（交集复算/K线物理域/阶段顺序等）', () => {
  const be = createP1b82IsolatedBackend();
  let r = call(be, 'FN113', { marketCodes: ['600000', '000001'],
    candidateCodes: ['000001', '300001', '000001'] });
  assert.deepEqual(r.result.intersection, ['000001']);
  assert.equal(call(be, 'FN113', { marketCodes: ['X'],
    candidateCodes: [] }).error, 'codes-required');
  assert.equal(call(be, 'FN107', { code: '600000',
    bars: [{ open: 10, high: 9, low: 8, close: 9.5 }] }).error, 'bar-invalid');
  assert.equal(call(be, 'FN107', { code: '600000',
    bars: [{ open: 10, high: 11, low: 9, close: 10.5 }] })
    .result.barCount, 1);
  assert.equal(call(be, 'FN114', { stages: ['market', 'pool'] }).error,
    'stage-order-invalid');
  assert.equal(call(be, 'FN114', { stages: ['market', 'scan'] })
    .result.stagesComplete, false);
  assert.equal(call(be, 'FN106', { cash: 1, marketValue: 2, equity: 9 })
    .error, 'equity-mismatch');
  for (const id of ['FN095', 'FN096', 'FN099'])
    assert.equal(call(be, id, { datasetId: 'd',
      window: { from: '2026-01-01', to: '2026-06-30' } }).state,
      'executed-isolated', id);
  // 326 波次 12 路：逐 handler 行校验，任意对象行不再通用放行
  const rowOk = { FN103: [{ code: '600000', pct: 1 }],
    FN104: [{ code: '600000', equity: 100 }],
    FN111: [{ regime: 'range', from: '2026-01-01' }],
    FN116: [{ code: '600000', tradeDate: '2026-06-30' }],
    FN117: [{ code: '600000', qty: 100 }],
    FN090: [{ code: '600000', rule: 'r1' }],
    FN115: [{ system: 'native', score: 1 },
      { system: 'reference', score: 2 }] };
  for (const [id, rows] of Object.entries(rowOk)) {
    assert.equal(call(be, id, { rows }).result.rowCount, rows.length, id);
    assert.equal(call(be, id, { rows: [{ a: 1 }] }).error,
      `rows-invalid:${id}`, id);
  }
  assert.equal(call(be, 'FN115',
    { rows: [{ system: 'native', score: 1 }] }).error,
    'comparison-systems-required');
  assert.equal(call(be, 'FN103', { rows: [] }).error, 'rows-required');
  assert.equal(call(be, 'FN109', { cash: 1, marketValue: 2, equity: 3 })
    .result.storage, 'disk-isolated');
  assert.equal(call(be, 'FN110', { from: '2026-06-30', to: '2026-01-01' })
    .error, 'range-required');
});

test('后端：RT5 逐方法字母矩阵（错方法/错字母/错路由全拒）', () => {
  const be = createP1b82IsolatedBackend();
  const rt = (id, method, perms) => { const k = p1b82Contract(id);
    return be.dispatch(id, { method, route: k.route },
      { accountId: 'a', permissions: perms }); };
  assert.equal(rt('RT041', 'GET', ['M']).error, 'permission-denied');
  assert.equal(rt('RT041', 'GET', ['E', 'M']).state, 'allowed-isolated');
  assert.equal(rt('RT041', 'GET', ['E']).error, 'permission-denied');
  assert.equal(rt('RT041', 'POST', ['E']).state, 'allowed-isolated');
  for (const method of ['GET', 'POST']) {
    assert.equal(rt('RT042', method, ['V']).error, 'permission-denied');
    assert.equal(rt('RT042', method, ['E']).state, 'allowed-isolated');
  }
  for (const invalid of [{ accountId: 'acct-a', permissions: ['V'] }, { accountId: 'acct-a' }]) {
    assert.equal(be.readback('r1', invalid).error, 'permission-denied');
    assert.equal(be.snapshot(invalid).error, 'permission-denied');
  }
  assert.equal(rt('RT011', 'GET', ['E']).state, 'allowed-isolated');
  assert.equal(rt('RT011', 'POST', ['E']).error, 'method-not-allowed');
  assert.equal(rt('RT065', 'POST', ['V']).error, 'permission-denied');
  assert.equal(rt('RT071', 'POST', ['E']).state, 'allowed-isolated');
  assert.equal(be.dispatch('RT041', { method: 'GET', route: '/api/other' },
    ctx).error, 'route-mismatch');
});

test('后端：幂等重放/冲突、revision、自报权限剥离、跨账号、敏感剥离', () => {
  const be = createP1b82IsolatedBackend();
  const k = p1b82Contract('FN022');
  const req = { method: 'POST', route: k.route, action: 'add',
    payload: { code: '600000', qty: 100, cost: 10, permissions: ['E'],
      apiKey: 'SECRET-XYZ' }, idempotencyKey: 'same-key' };
  const r1 = be.dispatch('FN022', req, ctx);
  assert.equal(r1.state, 'executed-isolated');
  assert.ok(!JSON.stringify(r1).includes('SECRET-XYZ'));
  assert.ok(r1.strippedSelfReported.includes('apiKey'));
  const r2 = be.dispatch('FN022', req, ctx); // 同键同载荷重放不重复执行
  assert.equal(r2.replayed, true);
  assert.equal(be.snapshot(ctx).holdings.length, 1);
  const r3 = be.dispatch('FN022', { ...req,
    payload: { code: '000001', qty: 1, cost: 1 } }, ctx);
  assert.equal(r3.error, 'idempotency-key-conflict');
  // 无幂等键的写拒绝；revision 冲突拒绝
  assert.equal(be.dispatch('FN026', { method: 'POST', route: k.route,
    action: 'clear', payload: {} }, ctx).error, 'idempotency-key-required');
  assert.equal(call(be, 'FN026', {}, ctx, { expectedRevision: 999 }).error,
    'revision-conflict');
  // 载荷自报 E、ctx 无 E → 拒绝（权限只认 ctx）
  const denied = be.dispatch('FN026', { method: 'POST', route: k.route,
    action: 'clear', payload: { permissions: ['E'] },
    idempotencyKey: 'x1' }, { accountId: 'acct-a', permissions: ['V'] });
  assert.equal(denied.error, 'permission-denied');
  // 跨账号回读不可见；同账号可回读
  assert.equal(be.readback(r1.receiptId, ctxB).error, 'receipt-not-found');
  assert.equal(be.readback(r1.receiptId, ctx).readback, true);
  assert.equal(be.snapshot(ctxB).holdings.length, 0);
  // 范围外不冒充
  assert.equal(be.dispatch('R21', { method: 'POST', route: '/x' }, ctx).state,
    'out-of-scope');
});
