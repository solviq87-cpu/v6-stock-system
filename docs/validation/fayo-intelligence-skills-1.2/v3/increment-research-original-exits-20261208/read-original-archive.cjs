'use strict';
// Read the preserved public original journal through the original consumers.
// No collection, new experiment, frozen-record write, training, approval or trade.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');

const repo = path.resolve(__dirname, '../../../../..');
const original = path.join(repo, 'docs/validation/fayo-intelligence-quality-20261130/live-intake');
const { readEventReceipt } = require(path.join(repo, 'V6_BO/src/core/research-workspace-store'));
const { workspaceView } = require(path.join(repo, 'V6_BO/src/core/research-workspace'));
const { buildCrossAssetResearch } = require(path.join(repo, 'V6_BO/src/core/research-stage4-crossasset'));
const { buildStage4ValidationReview } = require(path.join(repo, 'V6_BO/src/core/research-stage4-validation-review'));
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const read = name => JSON.parse(fs.readFileSync(path.join(original, name), 'utf8'));
const index = read('ARCHIVE_INDEX.json');
const receipt = read('consumer-receipt.json');
const asOf = Date.now();
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-original-exits-readonly-'));
fs.chmodSync(root, 0o700);

function projection(view) {
  return {
    asOf: view.asOf,
    run: {
      id: view.selectedRun.id,
      recordedAt: view.selectedRun.recordedAt,
      symbol: view.selectedRun.symbol,
      sourceStatus: view.selectedRun.sourceStatus,
      bars: view.selectedRun.bars.length,
      evaluationProtocol: view.selectedRun.evaluationProtocol
    },
    screenRuns: view.screenRuns,
    evaluation: view.scorecard.evaluation,
    attemptTotal: view.scorecard.attemptTotal,
    observations: view.scorecard.observations,
    groups: view.scorecard.groups,
    attempts: view.scorecard.attempts,
    dailyConclusion: {
      sourceScreenId: view.dailyConclusion.sourceScreenId,
      coverage: view.dailyConclusion.coverage,
      delivery: view.dailyConclusion.delivery,
      noOpportunityReason: view.dailyConclusion.noOpportunityReason
    },
    researchOnly: view.researchOnly,
    canTrade: view.canTrade,
    canNotify: view.canNotify,
    productionWeightsChanged: view.productionWeightsChanged
  };
}

(async () => {
  try {
    const originals = [];
    for (const item of index.items) {
      const file = path.join(original, item.path);
      const archived = fs.readFileSync(file);
      if (item.compressedSha256) assert.equal(sha(archived), item.compressedSha256);
      const raw = item.path.endsWith('.gz') ? zlib.gunzipSync(archived) : archived;
      assert.equal(raw.length, item.originalBytes);
      assert.equal(sha(raw), item.sha256);
      if (item.path.startsWith('archive/')) {
        fs.writeFileSync(path.join(root, path.basename(item.path, '.gz')), raw, { mode: 0o600 });
      }
      originals.push({path: path.relative(repo, file), archivedSha256: sha(archived), rawSha256: sha(raw), originalBytes: raw.length});
    }
    const copiedBefore = fs.readdirSync(root).sort().map(name => ({name, sha256: sha(fs.readFileSync(path.join(root, name)))}));
    const originalCutoff = projection(workspaceView(root, {asOf: receipt.asOf, runId: receipt.runId, symbol: receipt.symbol}, {now: receipt.asOf}));
    const currentCutoff = projection(workspaceView(root, {asOf, runId: receipt.runId, symbol: receipt.symbol}, {now: asOf}));
    const storage = readEventReceipt(root, {asOf});
    const crossasset = buildCrossAssetResearch({events: storage.rows, asOf});
    // No original shortline model archive or matched paired-cohort evidence is
    // available in this public research journal. Passing empty inputs preserves
    // that absence; the consumer may not invent them from the single run.
    const validation = await buildStage4ValidationReview({events: storage.rows, asOf});
    assert.equal(originalCutoff.run.id, receipt.runId);
    assert.equal(currentCutoff.run.id, receipt.runId);
    assert.equal(originalCutoff.attemptTotal, 16);
    assert.equal(currentCutoff.attemptTotal, 16);
    for (const view of [originalCutoff, currentCutoff]) {
      assert.equal(view.run.bars, 120);
      assert.equal(view.evaluation.invalidProtocolAttempts, 0);
      assert.equal(view.groups.reduce((total, group) => total + group.modeledCount, 0), 0);
      assert.equal(view.canTrade, false);
      assert.equal(view.canNotify, false);
    }
    const copiedAfter = fs.readdirSync(root).sort().map(name => ({name, sha256: sha(fs.readFileSync(path.join(root, name)))}));
    assert.deepEqual(copiedAfter, copiedBefore);
    for (const item of originals) assert.equal(sha(fs.readFileSync(path.join(repo, item.path))), item.archivedSha256);
    const {rows, ...storageReceipt} = storage;
    console.log(JSON.stringify({
      schemaVersion: 1,
      scope: 'current-consumers-read-exact-preserved-original-public-journal',
      inspectedAt: new Date(asOf).toISOString(),
      inspectedAtShanghai: new Date(asOf).toLocaleString('sv-SE', {timeZone: 'Asia/Shanghai'}) + ' Asia/Shanghai',
      originalArchive: path.relative(repo, original),
      originals,
      storageReceipt,
      originalEventCount: rows.length,
      originalKinds: rows.map(event => ({kind: event.kind, hash: event.hash, recordedAt: event.recordedAt})),
      originalCutoff,
      currentCutoff,
      crossasset,
      validation,
      sourceBytesUnchanged: true,
      copiedBytesUnchanged: true,
      newOriginalRecords: 0,
      newMarketObservations: 0,
      newExperimentRuns: 0,
      networkRequests: 0,
      productionWrites: 0,
      messagesSent: 0,
      scopeLimits: [
        'This is one original public research sample, not separate samples for each older evidence copy.',
        'A later read cutoff supplies no new prices, frozen signals, complete selected/failed/control cohort, or source certification.',
        'No missing candidate archive, paired cohort or preregistration is reconstructed from narrative receipts.',
        'Original research paper horizons 1/5/20/60 do not become original daily-pick horizons 1/3/5/10/20.'
      ]
    }, null, 2));
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
