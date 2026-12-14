'use strict';
// Read the existing public capture. Do not delete, backdate or infer knowledge times.
const fs = require('node:fs'),
  path = require('node:path'),
  zlib = require('node:zlib'),
  crypto = require('node:crypto'),
  assert = require('node:assert/strict');
const root = process.cwd(),
  base = 'docs/validation/fayo-intelligence-quality-20261130/live-intake';
const hash = (data) => crypto.createHash('sha256').update(data).digest('hex');
const fingerprint = (v) => hash(JSON.stringify(v));
const refs = [];
function read(name) {
  const rel = base + '/' + name,
    b = fs.readFileSync(path.join(root, rel));
  refs.push({ path: rel, bytes: b.length, sha256: hash(b) });
  return b;
}
const index = JSON.parse(read('ARCHIVE_INDEX.json'));
const entry = index.items.find((e) => e.path === 'archive/000001.json.gz');
const compressed = read(entry.path);
assert.equal(hash(compressed), entry.compressedSha256);
const raw = zlib.gunzipSync(compressed, { maxOutputLength: entry.originalBytes + 1 });
assert.equal(raw.length, entry.originalBytes);
assert.equal(hash(raw), entry.sha256);
const event = JSON.parse(raw),
  receipt = JSON.parse(read('receipt.json')).history,
  consumer = JSON.parse(read('consumer-receipt.json')),
  packet = read('history-response.json');
assert.equal(hash(packet), receipt.rawHash);
assert.equal(hash(packet), index.items.find((i) => i.path === 'history-response.json').sha256);
assert.equal(event.hash, consumer.runId);
assert.equal(event.kind, 'analysis');
const { symbol, bars, priceBasis, provider } = event.data;
assert.equal(symbol, '600000');
assert.equal(provider, 'tencent');
assert.equal(receipt.priceBasis, priceBasis);
assert.equal(priceBasis, 'unadjusted');
assert.equal(receipt.units.volume, 'shares');
assert.equal(receipt.units.volumeMultiplier, 100);
const listed = JSON.parse(packet).data.sh600000.day,
  byDate = new Map(listed.map((row) => [row[0], row]));
assert.equal(listed.length, 120);
assert.equal(byDate.size, 120);
assert.equal(bars.length, 120);
for (const bar of bars) {
  const r = byDate.get(bar.date);
  assert.ok(r);
  for (const [k, i] of [
    ['open', 1],
    ['close', 2],
    ['high', 3],
    ['low', 4],
  ])
    assert.equal(bar[k], Number(r[i]));
  assert.equal(bar.volume, Number(r[5]) * 100);
  assert.equal(bar.knownAt, receipt.retrievedAt);
}
const history = {
  source: 'imported',
  asOf: receipt.tradeDate,
  stocks: [{ symbol, market: 'main', priceBasis, volumeUnit: receipt.units.volume, bars }],
};
const inputHash = fingerprint(history);
const { runCompleteWorkbench } = require(path.join(root, 'V6_BO/src/core/complete-workbench'));
const { finalEvaluation80: f } = runCompleteWorkbench({ history });
assert.equal(inputHash, fingerprint(history));
assert.equal(f.canTrade, false);
const matrix = f.environmentMatrix80d,
  evidence = matrix.observedEvidence,
  leaves = f.historicalEvaluation80e;
const declared = leaves.leafEvaluations;
const proof = {
  mode: 'as-of-negative-control',
  conditions: ['80.d', '80.e'],
  entryPoint: 'runCompleteWorkbench.finalEvaluation80',
  refs,
  runId: event.hash,
  originalTimestamp: receipt.retrievedAt,
  observationFirst: bars[0].date,
  observationLast: bars.at(-1).date,
  barCount: bars.length,
  originalTimePreserved: true,
  inputHash,
  receiptAfterSession: bars.filter((b) => b.knownAt > Date.parse(b.date + 'T23:59:59.999+08:00')).length,
  matrix: {
    declared: matrix.cellCount,
    observed: matrix.observedCells,
    evidenceCells: evidence.cellCount,
    datedObservations: evidence.observedCells,
    datedUnknown: evidence.unknownCells,
  },
  leaves: {
    declared: declared.length,
    evaluated: declared.filter((l) => l.evaluated > 0).length,
    unknown: declared.filter((l) => !l.evaluated).length,
    covered: declared.filter((l) => l.evaluated > 0).map((l) => [l.declaredKey, l.evaluated]),
  },
  cellsHash: fingerprint(evidence),
  leavesHash: fingerprint(declared),
  environmentDays: leaves.evidenceScope.environmentDays,
  repeatedMarketStudy: false,
  positiveStudyVerified: false,
  verifiedLive: false,
  canTrade: false,
};
assert.deepEqual(proof, JSON.parse(fs.readFileSync(path.join(__dirname, 'archive-time-result.json'))));
console.log(JSON.stringify(proof, null, 2));
