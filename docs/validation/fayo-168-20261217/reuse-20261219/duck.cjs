// Offline reference for duck.py. Only the original archived receipt may enter this comparison.
'use strict';
const path = require('node:path');
const assert = require('node:assert/strict');
const {performance} = require('node:perf_hooks');
const root = process.argv[2] || path.resolve(__dirname, '../../../..');
const {readBoundedEvidenceBytes} = require(path.join(root, 'V6_BO/src/core/bounded-evidence-json'));
const {verifyHistoryReceipt} = require(path.join(root, 'V6_BO/src/core/history-receipt-projection'));
const {adaptCachedKline} = require(path.join(root, 'V6_BO/src/strategy/cached-kline-adapter'));
const input = 'docs/validation/fayo-strategy-comparison-20261128/source-receipt.json';
const filename = path.join(root, input);
const data = () => readBoundedEvidenceBytes(filename, {maxBytes: 1024 * 1024}).raw;
const receiptHash = '042fd41c068be02d11110510239b1e507fc8385e65c13619867fb760dd490e5a';
function project(r, asOf, basis) {
  const s = r.stock;
  if (s.symbol !== '600000' || s.provider !== 'sina' || r.provider !== s.provider ||
      s.priceBasis !== basis || r.priceBasis !== basis || r.units.volume !== 'shares' ||
      r.retrievedAt > asOf || s.observedAt !== r.retrievedAt) return [];
  return s.bars.filter(b => b.knownAt <= asOf).map(b =>
    [b.date, b.open, b.high, b.low, b.close, b.volume, b.knownAt]);
}
async function run() {
  const start = performance.now();
  const receipt = await verifyHistoryReceipt(data());
  const at = receipt.retrievedAt;
  const basis = 'unadjusted';
  const expected = project(receipt.receipt, at, basis);
  const firstVerifiedMs = performance.now() - start;
  assert.equal(receipt.receiptHash, receiptHash);
  assert.equal(expected.length, 120);
  assert(expected.every((b,i) => b[6] === at && (i === 0 || b[0] > expected[i-1][0])));
  assert.deepEqual(project(receipt.receipt, at - 1, basis), []);
  assert.deepEqual(project(receipt.receipt, at, 'qfq'), []);
  // Production's qfq cache is intentionally ineligible for these unadjusted bars.
  const qfq = adaptCachedKline(receipt.symbol, {rows: receipt.bars, priceBasis: basis},
    {cachedAt: at, now: at});
  assert.match(qfq.error, /复权/);
  for (const patch of [{priceBasis: 'qfq'}, {retrievedAt: at + 1}]) {
    const changed = Buffer.from(JSON.stringify({...receipt.receipt, ...patch}));
    await assert.rejects(verifyHistoryReceipt(changed));
  }
  // Each result fully materializes the same seven columns. Assertions are outside timing.
  const kinds = {
    nodeVerified: async () => project((await verifyHistoryReceipt(data())).receipt, at, basis),
    nodeJson: () => project(JSON.parse(data()), at, basis),
    nodeReused: () => project(receipt.receipt, at, basis),
  };
  const samples = Object.fromEntries(Object.keys(kinds).map(k => [k, []]));
  for (let round=0; round<34; round++) {
    const keys = Object.keys(kinds);
    for (const k of round % 2 ? keys.reverse() : keys) {
      const t = performance.now();
      const result = await kinds[k]();
      const ms = performance.now() - t;
      assert.deepEqual(result, expected);
      if (round >= 3) samples[k].push(ms);
    }
  }
  console.log(JSON.stringify({node: process.version, input, receiptHash,
    rawHash: receipt.rawHash, firstVerifiedMs, samples, qfqCacheRejected: qfq.error,
    asOf: at, basis, expected}));
}
run().catch(error => {console.error(error); process.exitCode = 1;});
