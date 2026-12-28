// P1-A 账本 7 条隔离生产者专项：落账→回读提取器 ready、缺数据
// undetermined 不填零、冲突/串日/旧状态拒绝、签收恒 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createP1aLedger7, P1A_LEDGER7_IDS }
  from '../public/nova/muse-p1a-ledger7.mjs';
import { P1A_INTERNAL_IDS } from '../public/nova/muse-backend-producers.mjs';

const ROUTES = ['/api/quant-picks', '/api/auction-resonance',
  '/api/intraday-strong', '/api/wash-trend', '/api/preseal',
  '/api/shortline', '/api/v6/matches'];
const pools7 = () => ROUTES.map((route, i) => ({ route,
  state: i === 0 ? 'ready' : 'empty', denominator: 100 + i,
  codes: i === 0 ? ['600000', '000001'] : [] }));

test('编号:7条均在P1-A内部17内,空账回读全undetermined不填零', () => {
  assert.deepEqual([...P1A_LEDGER7_IDS],
    ['C03', 'EV09', 'EV10', 'C04', 'R14', 'R15', 'R18']);
  for (const id of P1A_LEDGER7_IDS) assert.ok(P1A_INTERNAL_IDS.includes(id));
  const L = createP1aLedger7();
  for (const r of [L.readC03('2026-12-18'), L.readEV09('13', '20261218'),
    L.readEV10('20261218'), L.readC04('600000', '20261218'),
    L.readR14('r1'), L.readR15('s1'), L.readR18('20261218')]) {
    assert.equal(r.state, 'undetermined');
    assert.equal(r.payload, null);
    assert.equal(r.countsAsReal, false);
    assert.equal(r.formallyAcceptedNew, 0);
  }
  assert.equal(L.coverage().withRecords, 0);
});

test('C03:七池落账回读ready,分母≠行数,缺池/无分母/冲突拒绝', () => {
  const L = createP1aLedger7();
  assert.equal(L.recordC03({ day: '20261218', pools: pools7() }).state,
    'recorded');
  const r = L.readC03('2026-12-18');
  assert.equal(r.state, 'produced');
  assert.equal(r.extract.state, 'ready');
  assert.equal(r.extract.denominatorTotal, 721);
  assert.equal(r.extract.rowTotal, 2);
  assert.equal(L.recordC03({ day: '20261218', pools: pools7() })
    .idempotent, true);
  const changed = pools7(); changed[0].codes = ['600000'];
  assert.equal(L.recordC03({ day: '20261218', pools: changed }).state,
    'undetermined'); // 同日冲突不覆盖
  assert.equal(L.readC03('2026-12-17').state, 'undetermined'); // 串日
  const noDen = pools7(); delete noDen[1].denominator;
  assert.equal(L.recordC03({ day: '20261217', pools: noDen }).state,
    'undetermined'); // 行数不冒充分母
  assert.equal(L.recordC03({ day: '20261217',
    pools: pools7().slice(0, 6) }).state, 'undetermined');
  const locked = pools7(); locked[0] = { ...locked[0], state: 'locked',
    codes: [] };
  assert.equal(L.recordC03({ day: '20261216', pools: locked }).state,
    'recorded');
  assert.equal(L.readC03('20261216').state, 'undetermined'); // 锁池非零命中
});

test('EV09:13/14档案落账回读ready,未来档案/池外拒绝,不产poolName', () => {
  const L = createP1aLedger7();
  assert.equal(L.recordEV09({ poolId: 'POOL13', modelVersion: 'm2',
    learningProfileDay: '20261217', day: '20261218' }).state, 'recorded');
  const r = L.readEV09('13', '2026-12-18');
  assert.equal(r.state, 'produced');
  assert.equal(r.payload.learningProfileDay, '2026-12-17');
  assert.ok(!('poolName' in r.payload));
  assert.equal(L.recordEV09({ poolId: '14', modelVersion: 'm2',
    learningProfileDay: '20261219', day: '20261218' }).state,
    'undetermined'); // 未来档案
  assert.equal(L.recordEV09({ poolId: '12', modelVersion: 'm2',
    learningProfileDay: '20261217', day: '20261218' }).state,
    'undetermined');
  assert.equal(L.readEV09('14', '20261218').state, 'undetermined');
});

test('EV10:代码级隔离落账,重叠/去向未交代/纯计数拒绝', () => {
  const L = createP1aLedger7();
  assert.equal(L.recordEV10({ day: '20261218',
    inputCodes: ['600000', '000001', '300750'],
    keptCodes: ['600000', '000001'],
    invalidatedCodes: ['300750'] }).state, 'recorded');
  const r = L.readEV10('2026-12-18');
  assert.equal(r.state, 'produced');
  assert.equal(r.extract.overlapCount, 0);
  assert.equal(L.recordEV10({ day: '20261217',
    inputCodes: ['600000', '000001'], keptCodes: ['600000'],
    invalidatedCodes: ['600000'] }).state, 'undetermined'); // 重叠
  assert.equal(L.recordEV10({ day: '20261217',
    inputCodes: ['600000', '000001', '300750'],
    keptCodes: ['600000'], invalidatedCodes: ['000001'] }).state,
    'undetermined'); // 300750 去向未交代
  assert.equal(L.recordEV10({ day: '20261217', inputCount: 518,
    keptCount: 463 }).state, 'undetermined'); // 不减法补 invalidated
});

test('C04:冻结不可改,缺档undetermined,日历未覆盖不臆造', () => {
  const L = createP1aLedger7();
  const base = { code: '000001', auctionDay: '20261218',
    tradingDays: ['20261218', '20261221'] };
  assert.equal(L.recordC04({ ...base,
    frozenSignal: { signal: 'strong', frozenAt: 1766000000000 } }).state,
    'recorded');
  const r = L.readC04('000001', '2026-12-18');
  assert.equal(r.state, 'produced');
  assert.equal(r.payload.nextTradingDay, '2026-12-21');
  assert.equal(L.recordC04({ ...base,
    frozenSignal: { signal: 'weak' } }).state, 'undetermined');
  assert.equal(L.recordC04({ code: '600000', auctionDay: '20261218',
    tradingDays: ['20261218', '20261221'],
    missingReason: '存档缺失' }).archiveState, 'missing');
  const miss = L.readC04('600000', '20261218');
  assert.equal(miss.state, 'undetermined');
  assert.equal(miss.payload.missingReason, '存档缺失');
  assert.equal(L.recordC04({ code: '300750', auctionDay: '20261218',
    tradingDays: ['20261218'],
    frozenSignal: { signal: 'x' } }).state, 'undetermined');
  assert.equal(L.readC04('000002', '20261218').state, 'undetermined');
});

test('R14:只追加单调,通知日志/敏感键拒绝,回读logLines为数组', () => {
  const L = createP1aLedger7();
  assert.equal(L.appendR14({ runId: 'run1', startedAt: 1000,
    lines: [{ at: 2000, level: 'info', text: 'start' }] }).state,
    'recorded');
  assert.equal(L.appendR14({ runId: 'run1',
    lines: [{ at: 3000, level: 'warn', text: 'slow' }] })
    .logLineCount, 2);
  const r = L.readR14('run1');
  assert.equal(r.state, 'produced');
  assert.ok(Array.isArray(r.payload.logLines));
  assert.deepEqual(r.payload.levels, { info: 1, warn: 1 });
  assert.equal(L.appendR14({ runId: 'run1',
    lines: [{ at: 2500, text: 'back' }] }).state, 'undetermined');
  assert.equal(L.appendR14({ runId: 'run2', startedAt: 1000,
    source: 'push-log', lines: [{ at: 2000, text: 'x' }] }).state,
    'undetermined');
  assert.equal(L.appendR14({ runId: 'run1',
    lines: [{ at: 4000, text: 'x', token: 't' }] }).state,
    'undetermined');
  assert.equal(L.readR14('run1').payload.logLines.length, 2);
});

test('R15:状态落账回读ready,旧状态/敏感参数/无分母拒绝,过期冲突', () => {
  const L = createP1aLedger7();
  const rec = { strategyId: 's1', params: { window: 20 },
    scanning: false, lastScanAt: 100000, scannedCount: 80,
    denominator: 100 };
  assert.equal(L.recordR15(rec).state, 'recorded');
  assert.equal(L.readR15('s1').state, 'produced');
  assert.deepEqual(L.readR15('s1').extract.paramKeys, ['window']);
  assert.equal(L.recordR15({ ...rec, lastScanAt: 90000 }).state,
    'undetermined'); // 旧状态不覆盖
  assert.equal(L.recordR15({ ...rec, lastScanAt: 110000,
    params: { token: 't' } }).state, 'undetermined');
  const noDen = { ...rec, lastScanAt: 110000 }; delete noDen.denominator;
  assert.equal(L.recordR15(noDen).state, 'undetermined');
  assert.equal(L.recordR15({ ...rec, scanning: true,
    lastScanAt: 120000 }).state, 'recorded');
  const stale = L.readR15('s1', { nowAt: 120000 + 16 * 60000 });
  assert.equal(stale.state, 'undetermined');
  assert.ok(stale.conflicts.length);
});

test('R18:逐信号分母派生,未判定/零信号undetermined不报0%', () => {
  const L = createP1aLedger7();
  assert.equal(L.recordR18({ day: '20261218', signals: [
    { id: 'a', code: '600000', hit: true },
    { id: 'b', code: '000001', hit: false },
    { id: 'c', code: '300750', hit: false },
    { id: 'd', code: '600519', hit: false }] }).state, 'recorded');
  const r = L.readR18('2026-12-18');
  assert.equal(r.state, 'produced');
  assert.equal(r.payload.claimedHitRate, 25);
  assert.equal(L.recordR18({ day: '20261217', signals: [
    { id: 'a', code: '600000', hit: null }] }).state, 'recorded');
  const und = L.readR18('20261217');
  assert.equal(und.state, 'undetermined');
  assert.equal(und.payload.claimedHitRate, null); // 未判定不计未命中
  assert.equal(L.recordR18({ day: '20261216', signals: [] }).state,
    'recorded');
  const zero = L.readR18('20261216');
  assert.equal(zero.state, 'undetermined');
  assert.equal(zero.payload.claimedHitRate, null);
  assert.equal(zero.payload.sampleState, 'insufficient-samples');
  assert.equal(L.recordR18({ day: '20261218', signals: [] }).state,
    'undetermined'); // 同日冲突
});

test('快照恢复:指纹校验,篡改拒绝,恢复后回读一致', () => {
  const L = createP1aLedger7();
  L.recordEV10({ day: '20261218', inputCodes: ['600000'],
    keptCodes: ['600000'], invalidatedCodes: [] });
  const snap = L.snapshot();
  const L2 = createP1aLedger7();
  assert.equal(L2.restore(snap).state, 'recorded');
  assert.equal(L2.readEV10('20261218').state, 'produced');
  assert.equal(L2.revision, L.revision);
  const bad = JSON.parse(JSON.stringify(snap));
  bad.data.EV10[0][1].keptCount = 99;
  assert.equal(createP1aLedger7().restore(bad).state, 'undetermined');
  assert.equal(L.coverage().formallyAcceptedNew, 0);
});
