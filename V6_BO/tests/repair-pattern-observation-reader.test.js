'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {fetchPublicStockHistory} = require('../src/core/public-stock-history');
const {archiveRawEvidence} = require('../src/core/stock-observation-research');
const {retainStockObservation} = require('../src/core/stock-observation-store');
const {createRepairObservationReader, CACHE_TTL_MS, MAX_BARS} = require('../src/server/repair-pattern-observation-reader');
const {repairInputFromCachedBars} = require('../src/server/repair-pattern-runtime');
const {evaluateRepairPattern} = require('../src/strategy/repair-pattern-research');
const calendar = require('../config/research-calendar-2026.json');
const NOW = Date.parse('2026-11-30T10:00:00+08:00');

function rows(count = 80, end = '2026-11-27', confirmed = true) {
  const dates = calendar.sessions.filter(row => row.open && row.date <= end).map(row => row.date).slice(-count);
  assert.equal(dates.length, count);
  const tail = [13.6, 13.5, 13.4, 13.3, 13.2, 13.1, 13, 13, 13.02, 13.05, 13.08, 13.1, 13.15, 13.2, confirmed ? 13.7 : 13.22];
  return dates.map((date, i) => {
    const close = i < count - 15 ? +(8.4 + i * .08).toFixed(4) : tail[i - (count - 15)];
    return {date, open: +(close - .06).toFixed(4), high: +(close + .02).toFixed(4), low: +(close - .12).toFixed(4), close,
      volume: i === count - 1 && confirmed ? 1500000 : i >= count - 15 ? 500000 : 1000000, amount: 8e7};
  });
}

// Real collector normalization and original append-only archive, with byte-only
// local response injection. No network, transport or fabricated context shape.
function fixture(t, now = NOW) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-repair-original-'));
  const state = {now};
  t.mock.method(Date, 'now', () => state.now);
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const reader = createRepairObservationReader({root, clock: () => state.now});
  async function persist({provider = 'eastmoney', code = '600000', bars = rows(), patch} = {}) {
    const prefix = code.startsWith('6') ? 'sh' : /^(?:0|3)/.test(code) ? 'sz' : 'bj', key = prefix + code;
    const data = provider === 'eastmoney' ? {rc: 0, data: {code, market: prefix === 'sh' ? 1 : 0, name: '隔离原响应',
      klines: bars.map(row => [row.date, row.open, row.close, row.high, row.low, row.volume / 100,
        row.amount ?? '-', 0, 0, 0, 0].join(','))}} : {code: 0, data: {[key]: {day: bars.map(row =>
          [row.date, String(row.open), String(row.close), String(row.high), String(row.low), String(row.volume / 100)]),
        qt: {[key]: ['1', '隔离原响应', code]}}}};
    const history = await fetchPublicStockHistory({symbol: code, provider, historyDays: Math.max(40, bars.length)},
      {now: () => state.now, requestJson: async () => ({raw: Buffer.from(JSON.stringify(data))})});
    assert.equal(history.status, 'observed-unverified', JSON.stringify(history.errors));
    const context = {sourceEvidence: history.provenance, units: history.units,
      rawEvidence: archiveRawEvidence(root, history.rawEvidence), trigger: 'manual-research'};
    if (patch) patch(history.stock, context);
    const observation = retainStockObservation(root, {stock: history.stock, observedAt: history.retrievedAt, context});
    return {history, observation, context};
  }
  return {root, reader, state, persist};
}

function treeBytes(root) {
  const out = {};
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(file);
      else out[path.relative(root, file)] = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    }
  }
  visit(root); return out;
}

test('original public unadjusted archive enters the real repair evaluator with exact units and original receipt', async t => {
  const x = fixture(t), archived = await x.persist();
  const before = treeBytes(x.root), result = x.reader.read('600000', {asOf: NOW, minimumDate: '2026-11-27'});
  assert.equal(result.rows.length, 80);
  assert.equal(result.observationHash, archived.observation.observationHash);
  assert.deepEqual({...result.readMeta.snapshot, observationHash: undefined}, {
    source: 'eastmoney', provider: 'eastmoney', priceBasis: 'unadjusted', receivedAt: NOW,
    volumeUnit: 'shares', amountUnit: 'CNY', amountMethod: 'reported', observationHash: undefined,
    supplierFinalityConfirmed: false, originalArchive: true});
  assert.equal(result.rows.at(-1).volume, 1500000);
  assert.equal(result.rows.at(-1).amount, 8e7);
  const input = repairInputFromCachedBars({stock: {code: '600000', name: '隔离原响应', price: 13.7, quoteAt: NOW - 1000},
    rows: result.rows, readMeta: result.readMeta, now: NOW});
  const signal = evaluateRepairPattern(input);
  assert.equal(signal.priceBasis, 'unadjusted');
  assert.equal(signal.state, 'repair_confirmed');
  assert.equal(signal.availableAt, NOW);
  assert.equal(signal.source, 'eastmoney');
  assert.equal(result.verifiedLive, false); assert.equal(result.canTrade, false);
  assert.deepEqual(treeBytes(x.root), before, 'reader never rewrites an original archive');
});

test('unknown original amount remains null for both missing eastmoney amount and Tencent annotation data', async t => {
  const x = fixture(t);
  await x.persist({bars: rows().map(row => ({...row, amount: null}))});
  await x.persist({provider: 'tencent', code: '000001'});
  const em = x.reader.read('600000'), tx = x.reader.read('000001');
  assert.ok(em.rows.every(row => row.amount === null));
  assert.equal(em.readMeta.snapshot.amountUnit, 'CNY');
  assert.ok(tx.rows.every(row => row.amount === null));
  assert.equal(tx.readMeta.snapshot.amountUnit, null);
  assert.equal(tx.readMeta.snapshot.amountMethod, 'unknown');
  const signal = evaluateRepairPattern(repairInputFromCachedBars({stock: {code: '000001', price: 13.7}, rows: tx.rows,
    readMeta: tx.readMeta, now: NOW}));
  assert.equal(signal.state, 'insufficient_evidence');
});

test('archive older than minimumDate and future or malformed query clocks cannot supply a current signal', async t => {
  const x = fixture(t); await x.persist();
  assert.ok(x.reader.read('600000', {minimumDate: '2026-11-27'}));
  assert.equal(x.reader.read('600000', {minimumDate: '2026-11-30'}), null);
  assert.equal(x.reader.read('600000', {asOf: NOW - 1}), null, 'later observation cannot leak into historical cut');
  assert.equal(x.reader.read('600000', {asOf: NOW + 1}), null);
  assert.equal(x.reader.read('600000', {minimumDate: '2026-11-31'}), null);
  assert.equal(x.reader.read('../600000'), null);
});

test('fewer than forty original bars cannot become a shape window', async t => {
  const x = fixture(t); await x.persist({bars: rows(39)});
  assert.equal(x.reader.read('600000'), null);
});

test('the original window is bounded to 240 bars without changing the retained archive', async t => {
  const now = Date.parse('2026-12-31T15:20:00+08:00'), x = fixture(t, now);
  const archived = await x.persist({bars: rows(242, '2026-12-31')}), before = treeBytes(x.root);
  const result = x.reader.read('600000');
  assert.equal(result.rows.length, MAX_BARS);
  assert.equal(result.rows[0].date, archived.history.stock.bars[2].date);
  assert.equal(archived.history.stock.bars.length, 242);
  assert.deepEqual(treeBytes(x.root), before);
});

for (const [name, patch] of [
  ['missing source proof', (_stock, context) => { delete context.sourceEvidence; }],
  ['missing unit mapping', (_stock, context) => { delete context.units.volumeMultiplier; }],
  ['raw hash mismatch', (_stock, context) => { context.sourceEvidence.rawHash = 'f'.repeat(64); }],
  ['wrong provider identity', (stock) => { stock.source = 'manual'; }],
  ['adjusted request', (_stock, context) => { context.sourceEvidence.requestUrl = context.sourceEvidence.requestUrl.replace('fqt=0', 'fqt=1'); }],
  ['receipt time mismatch', (_stock, context) => { context.sourceEvidence.retrievedAt--; }],
  ['manual input declaration', (_stock, context) => { context.manualInput = true; }],
  ['nonstandard sample declaration', (_stock, context) => { context.testSample = true; }],
  ['public provider label over changed manual prices', (stock) => { const bar = stock.bars.at(-1); bar.close -= .01; }]
]) test(name + ' stays unavailable instead of manufacturing an authenticated source', async t => {
  const x = fixture(t); await x.persist({patch});
  assert.equal(x.reader.read('600000'), null);
});

test('an adjusted original archive cannot be relabelled to the current quote basis', async t => {
  const x = fixture(t);
  await x.persist({patch: stock => { stock.priceBasis = 'forward-adjusted'; }});
  assert.equal(x.reader.read('600000'), null);
});

test('raw file damage, absence or symlink fails closed without using a provider label alone', async t => {
  const x = fixture(t), {context} = await x.persist();
  const file = path.join(x.root, 'source-responses', context.rawEvidence.sha256 + '.json');
  const raw = fs.readFileSync(file); fs.appendFileSync(file, '\n');
  assert.equal(x.reader.read('600000'), null);
  fs.unlinkSync(file); x.state.now += CACHE_TTL_MS;
  assert.equal(x.reader.read('600000'), null);
  const replacement = path.join(x.root, 'replacement.json'); fs.writeFileSync(replacement, raw, {mode: 0o600});
  fs.symlinkSync(replacement, file); x.state.now += CACHE_TTL_MS;
  assert.equal(x.reader.read('600000'), null);
});

test('calendar-closed rows and an unclosed current session are never completed by the reader', async t => {
  const x = fixture(t), weekend = rows(); weekend.at(-1).date = '2026-11-29';
  await x.persist({bars: weekend});
  assert.equal(x.reader.read('600000'), null);
  const current = rows(); current.push({...current.at(-1), date: '2026-11-30'});
  const archived = await x.persist({code: '000001', bars: current});
  assert.equal(archived.history.unclosedObservations.length, 1);
  assert.equal(x.reader.read('000001', {minimumDate: '2026-11-30'}), null);
  const safe = x.reader.read('000001', {minimumDate: '2026-11-27'});
  assert.equal(safe.rows.at(-1).date, '2026-11-27');
});

test('bounded TTL rereads later revisions and callers cannot mutate the cached observation', async t => {
  const x = fixture(t), first = await x.persist(), initial = x.reader.read('600000');
  initial.rows.at(-1).close = 1;
  assert.equal(x.reader.read('600000').rows.at(-1).close, 13.7);
  x.state.now += 10000;
  const corrected = rows(); corrected.at(-1).close = 13.71;
  const newer = await x.persist({bars: corrected});
  assert.notEqual(newer.observation.observationHash, first.observation.observationHash);
  assert.equal(x.reader.read('600000').observationHash, first.observation.observationHash);
  x.state.now = NOW + CACHE_TTL_MS;
  const reread = x.reader.read('600000');
  assert.equal(reread.observationHash, newer.observation.observationHash);
  assert.equal(reread.readMeta.snapshot.receivedAt, NOW + 10000, 'reading does not re-date original receipt');
  assert.equal(reread.rows.at(-1).close, 13.71);
  x.state.now = NOW + 9000;
  assert.equal(x.reader.read('600000'), null, 'clock rollback cannot revive a later revision');
});

test('unavailable archive roots are read-only and do not create a new collection location', t => {
  const x = fixture(t), absent = path.join(x.root, 'absent');
  assert.equal(createRepairObservationReader({root: absent, clock: () => NOW}).read('600000'), null);
  assert.equal(fs.existsSync(absent), false);
});

test('snapshot review alone reads Sina shares and rejects altered bytes or mismatched codes', async t => {
  const {root, reader} = fixture(t);
  const {fetchSinaHistory, archivedSinaRows} = require('../src/research/public-history-fallback');
  const data = rows().map(({date, open, high, low, close, volume}) => ({day: date, open, high, low, close, volume}));
  const raw = Buffer.from(JSON.stringify({result: {status: {code: 0}, data}}));
  const symbol = '688049', request = async () => ({raw, status: 200});
  const f = await fetchSinaHistory({symbol}, {request});
  assert.equal((await fetchSinaHistory({symbol}, {request: async () => ({raw, status: 503})})).stock, null);
  assert.throws(() => archivedSinaRows('688048', f.provenance, raw));
  const rawEvidence = archiveRawEvidence(root, f.rawEvidence);
  retainStockObservation(root, {stock: f.stock, observedAt: NOW,
    context: {sourceEvidence: f.provenance, units: f.units, rawEvidence}});
  assert.equal(reader.read(symbol), null);
  const review = () => createRepairObservationReader({root, closeReview: true}).read(symbol);
  assert.equal(review().rows.at(-1).volume, data.at(-1).volume);
  raw[1] ^= 1;
  fs.writeFileSync(path.join(root, 'source-responses', rawEvidence.sha256 + '.json'), raw);
  assert.equal(review(), null);
});

test('C26/C29 verify the contiguous same-source archive behind a short incremental response', async t => {
  const {root, state} = fixture(t);
  const {fetchSinaHistory} = require('../src/research/public-history-fallback');
  const {verifiedSinaBars} = require('../src/server/repair-pattern-observation-reader');
  const {readObservedStock} = require('../src/core/stock-observation-store');
  const symbol = '600884';
  const data = rows().map(({date, open, high, low, close, volume}) => ({day: date, open, high, low, close, volume}));
  async function save(part) {
    const raw = Buffer.from(JSON.stringify({result: {status: {code: 0}, data: part}}));
    const f = await fetchSinaHistory({symbol, historyDays: part.length}, {request: async () => ({raw, status: 200})});
    const rawEvidence = archiveRawEvidence(root, f.rawEvidence);
    const saved = retainStockObservation(root, {stock: f.stock, observedAt: state.now,
      context: {sourceEvidence: f.provenance, units: f.units, rawEvidence}});
    return {saved, rawEvidence};
  }
  const {saved, rawEvidence} = await save(data.slice(0, -4));
  state.now += 1000;
  await save(data.slice(-4, -2));
  state.now += 1000;
  const last = await save(data.slice(-2));
  const review = () => createRepairObservationReader({root, closeReview: true}).read(symbol);
  const read = untilHash => verifiedSinaBars(root, symbol, state.now, readObservedStock(root, symbol,
    {provider: 'sina', priceBasis: 'unadjusted', untilHash}));
  const series = read();
  assert.equal(series.length, 80);
  assert.equal(series[75].knownAt, NOW);
  assert.equal(series[76].knownAt, NOW + 1000);
  assert.equal(series[79].knownAt, NOW + 2000);
  assert.deepEqual(series.slice(0, 76), read(saved.observationHash));
  assert.deepEqual(review().rows, series);
  assert.equal(review().observationHash, last.saved.observationHash);
  assert.equal(createRepairObservationReader({root}).read(symbol), null);
  fs.writeFileSync(path.join(root, 'source-responses', rawEvidence.sha256 + '.json'), '[]');
  assert.equal(review(), null);
  assert.throws(() => read(), /原响应/);
});
