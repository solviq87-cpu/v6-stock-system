// batch95 原反例回归:14 组离线缺陷(含并行 md18 缺口归因)。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attributeMd18Gaps, aggregateMd18Attribution,
  fetchThsDaily, parseThsYearBars }
  from '../public/nova/muse-md18-gap-attribution.mjs';
import { deriveFocusRoster }
  from '../public/nova/muse-focus-roster.mjs';
import { auditM03 } from '../public/nova/muse-p1a-m03.mjs';
import { createScanFetchBatch, createScanCoreBridge,
  normalizeScanRoster } from '../public/nova/muse-scan-core-bridge.mjs';
import { mergeFullMarketRoster, fd173CoverageEvidence,
  fetchSinaHsARoster } from '../public/nova/muse-sina-roster.mjs';
import { classifyRosterSegment, parseTencentRosterPage,
  fetchTencentRoster } from '../public/nova/muse-tencent-roster.mjs';
import { boardShell } from '../public/nova/muse-wiring-stock.mjs';
import { normalizeHubResult } from '../public/nova/muse-hub-shape.mjs';
import { buildMarketEvidence }
  from '../public/nova/muse-market-evidence.mjs';
import { validateBoundCard, fetchSinaQuotes }
  from '../public/nova/muse-closure-batch4.mjs';
import { fingerprint, createSnapshot, MaterializedCache }
  from '../public/nova/muse-storage-snapshot.mjs';
import { verifyIdemReadback } from '../public/nova/muse-p3a-idem.mjs';
import { consumeP2AQuote } from '../public/nova/muse-p2a-quote.mjs';
import { listView } from '../public/nova/muse-wiring-shell.mjs';

test('1 md18归因:null/畸形降undecided,坏代码不发请求,不存在日拒绝', async () => {
  assert.equal(attributeMd18Gaps(null).state, 'undecided');
  assert.equal(attributeMd18Gaps({ calendar: { state: 'ready',
    tradingDays: ['2026-12-18'] }, sinaDays: [],
    thsStart: '2026-01-01', thsBars: 'x' }).state, 'undecided');
  const agg = aggregateMd18Attribution([null, { state: 'attributed' }]);
  assert.equal(agg.failed, 2);
  await assert.rejects(fetchThsDaily('bad', { fetchFn: async () => {
    throw new Error('should-not-call'); } }), /ths-input-invalid/);
  assert.equal(parseThsYearBars(
    'cb({"data":"20260230,1,2,1,2,100,200"})', '600000'), null);
});

test('2 focus名单:null不抛,对象账户标识不绕串户', () => {
  assert.equal(deriveFocusRoster(null).complete, false);
  const r = deriveFocusRoster({ role: 'edit', holdingsPayload: {
    account: {}, items: [{ code: '600000', qty: 100, accountId: {} }] } });
  assert.equal(r.sources.holdings.state, 'account-cross');
  assert.deepEqual(r.codes, []);
});

test('3 m03审计:null不抛,超量样本降gap不冒充', () => {
  assert.equal(auditM03(null).total, 34);
  const big = auditM03({ poolBoardRows: Array(10001).fill({}) });
  assert.equal(big.total, 34);
});

test('4 scan桥:null明确拒绝,标签非字符串回退,超量名册不认', async () => {
  assert.throws(() => createScanFetchBatch(null),
    /supply-quoteBatch-required/);
  assert.throws(() => createScanCoreBridge(null),
    /supply-quoteBatch-required/);
  const fetchBatch = createScanFetchBatch({
    supply: { quoteBatch: async () => ({ ok: true, rows: [] }) },
    fetchImpl: async () => {} });
  await assert.rejects(fetchBatch(null), /scan-codes-required/);
  assert.equal(normalizeScanRoster(['600000'], null).size, 1);
  assert.equal(normalizeScanRoster(['600000'],
    { rosterLabel: {} }).label, '名册(非权威全名册)');
  const over = normalizeScanRoster(Array(20001).fill('600000'));
  assert.equal(over.oversize, true); assert.equal(over.size, 0);
});

test('5 新浪名册:畸形合并计数,字符串分母不算200%覆盖', async () => {
  const m = mergeFullMarketRoster({ entries: [null] },
    { entries: 'x', coverage: { expectedTotal: '5',
      missingReasons: 'x' } });
  assert.equal(m.coverage.invalidEntries, 1);
  assert.equal(m.coverage.expectedTotal, null);
  const fd = fd173CoverageEvidence(
    { coverage: { expectedTotal: '10' }, rosterComplete: true },
    { scanned: 20, complete: true });
  assert.equal(fd.coveragePct, null);
  await assert.rejects(fetchSinaHsARoster(null), /fetchImpl-required/);
});

test('6 腾讯名册:对象代码不判号段,opts null不抛,boards字符串不逐字', async () => {
  assert.equal(classifyRosterSegment(
    { toString: () => 'sh600000' }), 'invalid');
  assert.equal(parseTencentRosterPage(
    { data: { total: 0, rank_list: [] } }, null).ok, true);
  await assert.rejects(fetchTencentRoster(null), /fetchImpl-required/);
  const r = await fetchTencentRoster({ boards: 'aStock',
    gapMs: 1e15, maxPages: 1e15, sleepFn: 'x', nowFn: 'x',
    fetchImpl: async () => ({ ok: true, json: async () =>
      ({ data: { total: 0, rank_list: [] } }) }) });
  assert.equal(r.boards.length, 1);
  assert.equal(r.boards[0].board, 'aStock');
});

test('7 boardShell未知kind:error空板不抛不显正常', () => {
  const r = boardShell(null, {});
  assert.equal(r.state, 'error'); assert.deepEqual(r.rows, []);
  assert.equal(boardShell('radar', { rows: [{ code: '600000' }] }).state,
    'ready');
});

test('8 hub归一:opts null不抛不全绿', () => {
  const r = normalizeHubResult({ id: 'X', state: 'ok', ok: true,
    wired: true, evidence: 1 }, null);
  assert.equal(r.green, false);
});

test('9 market证据:minutes字符串/天文不组装SYS01', () => {
  assert.equal(buildMarketEvidence({ isTradingDay: true,
    minutes: '99999' }).marketEvidence.SYS01, undefined);
  assert.equal(buildMarketEvidence({ isTradingDay: true,
    minutes: 1e9 }).marketEvidence.SYS01, undefined);
  assert.equal(buildMarketEvidence({ isTradingDay: true,
    minutes: 600 }).marketEvidence.SYS01.minutes, 600);
});

test('10 closure4:原型链cardId无契约,opts null/重复代码拒绝', async () => {
  assert.equal(validateBoundCard('constructor', {}).status,
    'no-contract');
  assert.equal((await fetchSinaQuotes(['sh600000'], null)).status,
    'missing');
  assert.equal((await fetchSinaQuotes(['sh600000', 'sh600000'],
    { fetchImpl: async () => { throw new Error('x'); } })).status,
    'rejected');
});

test('11 storage:循环指纹不爆栈,null入参降invalid,cache上限钳', () => {
  const circ = {}; circ.self = circ;
  assert.equal(typeof fingerprint(circ), 'string');
  assert.equal(createSnapshot(null).status, 'invalid');
  const cache = new MaterializedCache(null);
  assert.equal(cache.put('d', 'v', {}, 1, 1000, null).status, 'ok');
  assert.equal(cache.get('d', 'v', {}, null).status, 'ok');
});

test('12 idem回读:原型链id不抛明确拒绝', () => {
  assert.equal(verifyIdemReadback('constructor',
    { ok: true }, { ok: true }).ok, false);
});

test('13 p2a报价:ctx非对象/now天文不失真不抛', () => {
  assert.equal(consumeP2AQuote(null, null).verdict, 'undetermined');
  assert.equal(consumeP2AQuote({}, { now: 1e15 }).verdict,
    'undetermined');
});

test('14 listView:size天文钳500分页不失效', () => {
  const rows = Array.from({ length: 600 },
    (_, i) => ({ code: String(600000 + i) }));
  const v = listView(rows, { page: 1, size: 1e15 });
  assert.equal(v.rows.length, 500);
  assert.equal(v.pages, 2);
});
