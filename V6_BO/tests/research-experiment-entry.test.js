'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const E = require('../src/core/research-experiment-entry');
const S = require('../src/core/research-workspace-store');
function root(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-exp-entry-'));
  fs.chmodSync(dir, 0o700); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const hyp = { statement: '双源分歧集中于同一供应商对', falsification: '分歧日不足门槛或同日结论冲突' };
const fp = i => i.toString(16).padStart(64, '0');
const report = (n, consensus) => ({ schemaVersion: 1, mode: 'independent-feed-shape-and-value-consensus',
  canTrade: false, verifiedExternal: false, releaseReady: false, consensus,
  discrepancies: consensus ? 0 : 2, comparedBars: 39,
  asOf: new Date(Date.UTC(2026, 0, n)).toISOString().slice(0, 10),
  priceAdjustmentMode: 'qfq', timestampComparable: true, observationSkewMs: 500,
  primary: { provider: 'A', datasetId: 'set-' + n, fingerprint: fp(2 * n + 1) },
  secondary: { provider: 'B', datasetId: 'set-' + n, fingerprint: fp(2 * n + 2) } });
const feedReg = (id, maxTrials = 2) => ({ experimentId: id, kind: 'feed-discrepancy-quarantine',
  hypothesis: hyp, budget: { maxTrials, maxInputRows: 10 },
  parameters: { minimumReports: 3, minimumFailures: 2 } });

test('unregistered run is refused; registration binds hypothesis/budget and is immutable', t => {
  const dir = root(t);
  assert.throws(() => E.runFeedQuarantineExperiment(dir, 'feed-1', [report(1, false)]), /未登记/);
  const reg = E.registerExperiment(dir, feedReg('feed-1'));
  assert.equal(reg.reused, false);
  assert.equal(E.registerExperiment(dir, feedReg('feed-1')).reused, true);
  assert.throws(() => E.registerExperiment(dir, feedReg('feed-1', 6)), /已冻结/);
  assert.throws(() => E.registerExperiment(dir, { ...feedReg('feed-2'), hypothesis: { statement: 'x' } }), /假设/);
  assert.throws(() => E.registerExperiment(dir, feedReg('feed-3', 99)), /预算/);
});

test('feed quarantine runs under registered thresholds, archives, semantics not relaxed', t => {
  const dir = root(t);
  E.registerExperiment(dir, feedReg('feed-q'));
  const out = E.runFeedQuarantineExperiment(dir, 'feed-q',
    [report(1, false), report(2, true), report(3, false)]);
  assert.equal(out.trialNumber, 1); assert.equal(out.trialsRemaining, 1);
  assert.equal(out.summary.pairs[0].status, 'quarantined-pair');
  assert.equal(out.summary.pairs[0].attribution, 'unknown');
  assert.equal(out.summary.canAutoSelectProvider, false);
  assert.equal(out.summary.providerIndependenceVerified, false);
  assert.match(out.summary.warning, /不停用供应商/);
  const read = E.readExperimentResults(dir);
  assert.equal(read.results.length, 1); assert.equal(read.invalid.length, 0);
  assert.equal(read.results[0].hypothesis.statement, hyp.statement);
  assert.equal(read.results[0].status, 'completed-research-not-certified');
  // Input beyond registered row budget is refused and still consumes a trial.
  assert.throws(() => E.runFeedQuarantineExperiment(dir, 'feed-q',
    Array.from({ length: 11 }, (_, i) => report(i + 1, true))), /预算行数/);
  const after = E.readExperimentResults(dir);
  assert.equal(after.results.length, 2);
  assert.equal(after.results[1].status, 'failed-research-experiment');
  // Budget exhausted: no bypass, no further archive growth.
  assert.throws(() => E.runFeedQuarantineExperiment(dir, 'feed-q', [report(1, true)]), /预算已耗尽/);
  assert.equal(E.readExperimentResults(dir).results.length, 2);
});

test('ablation driver runs only as registered experiment and archives summary', t => {
  const dir = root(t);
  assert.throws(() => E.runAblationExperiment(dir, 'abl-1'), /未登记/);
  E.registerExperiment(dir, { experimentId: 'abl-1', kind: 'subcondition-ablation',
    hypothesis: { statement: '去掉量能门禁只增加少量新匹配', falsification: '新匹配数或未知掩码与登记预期不符' },
    budget: { maxTrials: 1, maxInputRows: 1000 } });
  const out = E.runAblationExperiment(dir, 'abl-1');
  assert.equal(out.summary.methodId, 'DTL46-48-49-subcondition-ablation-v1');
  assert.equal(out.summary.summaries.length, 4);
  assert.equal(out.summary.rowCount, 120);
 // DTL data-kind consumer: subcondition ablation is not data-kind removal.
 assert.equal(out.summary.dataKindContribution.status,'unknown');
 assert.equal(out.summary.dataKindContribution.results[0].reason,
  'scope-not-with-vs-without-data-kind');
 assert.deepEqual(out.summary.dataKindContribution.missingKinds,['market-quote']);
  assert.match(out.summary.outputFingerprint, /^[a-f0-9]{64}$/);
  assert.equal(out.autoPromotion, false); assert.equal(out.canTrade, false);
  assert.throws(() => E.runAblationExperiment(dir, 'abl-1'), /预算已耗尽/);
  const read = E.readExperimentResults(dir);
  assert.equal(read.results.length, 1); assert.equal(read.invalid.length, 0);
});

test('orphan attempt without registration is invalid, never consumed; projection bounded', t => {
  const dir = root(t);
  S.appendEvent(dir, 'diagnostic', { schemaVersion: 1, mode: E.RESULT, registrationId: 'a'.repeat(64),
    experimentId: 'ghost', kind: 'feed-discrepancy-quarantine', trialNumber: 1,
    hypothesisFingerprint: 'b'.repeat(64), parametersFingerprint: 'c'.repeat(64),
    researchOnly: true, canTrade: false, canNotify: false, productionWeightsChanged: false,
    canTrain: false, autoPromotion: false, rankingAuthorized: false, verifiedLive: false,
    sourceAuthenticityVerified: false, summary: {} },
    { requestId: 'exp_result_ghost_1' });
  const read = E.readExperimentResults(dir);
  assert.equal(read.results.length, 0); assert.equal(read.invalid.length, 1);
  const events = S.readEvents(dir);
  // Orphan projection must not masquerade as a completed experiment in the
  // workspace diagnostics consumer, with or without journal context.
  const proj = E.projectDiagnostic(events[0], events);
  assert.equal(proj.experimentId, 'ghost'); assert.equal(proj.summary, undefined);
  assert.equal(proj.status, 'invalid-orphan-research-experiment');
  assert.equal(proj.valid, false); assert.equal(proj.maxTrials, null);
  assert.equal(E.projectDiagnostic(events[0]).status, 'unverified-research-experiment-projection');
  assert.equal(E.projectDiagnostic({ data: { mode: 'other' } }), null);
  // The original workspace view consumes the same validated projection.
  const view = require('../src/core/research-workspace').workspaceView(dir, {}, {});
  const shown = view.diagnostics.find(x => x.experimentId === 'ghost');
  assert.equal(shown.status, 'invalid-orphan-research-experiment');
});

test('duplicate registration identity and duplicate trialNumber are invalid, never consumed', t => {
  const dir = root(t);
  const reg = E.registerExperiment(dir, feedReg('feed-dup', 2));
  E.runFeedQuarantineExperiment(dir, 'feed-dup', [report(1, false), report(2, true), report(3, false)]);
  const events = S.readEvents(dir);
  const result = events.find(e => e.data.mode === E.RESULT);
  // A second attempt reusing trialNumber 1 cannot inflate the budget.
  S.appendEvent(dir, 'diagnostic', { ...result.data },
    { requestId: 'exp_result_feed-dup_forged-trial' });
  let read = E.readExperimentResults(dir);
  assert.equal(read.results.length, 1); assert.equal(read.invalid.length, 1);
  const after = S.readEvents(dir);
  const forged = after.at(-1);
  assert.equal(E.projectDiagnostic(forged, after).status, 'invalid-orphan-research-experiment');
  assert.equal(E.projectDiagnostic(result, after).status, 'completed-research-not-certified');
  // A second registration claiming the same experimentId poisons linkage.
  const registration = events.find(e => e.data.mode === E.REGISTER);
  S.appendEvent(dir, 'diagnostic', { ...registration.data, asOf: (registration.data.asOf || 0) + 1 },
    { requestId: 'exp_register_feed-dup-second' });
  read = E.readExperimentResults(dir);
  assert.equal(read.results.length, 0); assert.equal(read.invalid.length, 2);
  const final = S.readEvents(dir);
  assert.equal(E.projectDiagnostic(result, final).valid, false);
  assert.equal(E.projectDiagnostic(registration, final).status,
    'invalid-registration-research-experiment');
  assert.equal(reg.experimentId, 'feed-dup');
});

test('concurrent runners occupy budget atomically before execution, never overrun', async t => {
  const dir = root(t);
  E.registerExperiment(dir, feedReg('feed-race', 2));
  const { spawn } = require('node:child_process');
  const entry = path.resolve(__dirname, '../src/core/research-experiment-entry.js');
  const reports = JSON.stringify([report(1, false), report(2, true), report(3, false)]);
  // Each child would execute the classifier if it got a slot; losers must be
  // refused at reservation time, before any execution/archive of a result.
  const child = `
    const E = require(${JSON.stringify(entry)});
    try {
      const out = E.runFeedQuarantineExperiment(${JSON.stringify(dir)}, 'feed-race', ${reports});
      process.stdout.write('OK ' + out.trialNumber);
    } catch (e) { process.stdout.write('ERR ' + (e.code || e.message)); }`;
  const run = () => new Promise((resolve, reject) => {
    const c = spawn(process.execPath, ['-e', child], { encoding: 'utf8' });
    let out = '', err = '';
    c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { err += d; });
    c.on('error', reject); c.on('close', () => resolve(out || ('STDERR ' + err)));
  });
  const outcomes = await Promise.all(Array.from({ length: 6 }, run));
  const ok = outcomes.filter(x => x.startsWith('OK '));
  const refused = outcomes.filter(x => x === 'ERR RESEARCH_EXPERIMENT_BUDGET_EXHAUSTED');
  assert.equal(ok.length, 2, outcomes.join(' | '));
  assert.deepEqual(ok.map(x => x.slice(3)).sort(), ['1', '2']);
  assert.equal(refused.length, 4, outcomes.join(' | '));
  const read = E.readExperimentResults(dir);
  assert.equal(read.reservations, 2);
  assert.equal(read.results.length, 2);
  assert.equal(read.invalid.length, 0);
  assert.deepEqual(read.results.map(r => r.trialNumber).sort(), [1, 2]);
  // A reservation whose runner died still occupies its slot (no refund):
  // budget stays exhausted for a later sequential runner too.
  assert.throws(() => E.runFeedQuarantineExperiment(dir, 'feed-race',
    [report(1, true)]), /预算已耗尽/);
});

test('knowledge-source projection + workspace summary consume validated results only', t => {
  const dir = root(t);
  E.registerExperiment(dir, feedReg('feed-k'));
  E.runFeedQuarantineExperiment(dir, 'feed-k', [report(1, false), report(2, true), report(3, false)]);
  const read = E.readExperimentResults(dir);
  assert.equal(read.results.length, 1);
  const proj = E.projectExperimentKnowledgeSource(dir, read.results[0].id);
  assert.equal(proj.status, 'available-for-knowledge-registration');
  assert.equal(proj.source.type, 'experiment-result');
  assert.equal(proj.source.identity.experimentId, 'feed-k');
  assert.equal(proj.adoption.status, 'adopted-in-research-knowledge-index');
  assert.equal(proj.adoption.decisionEligible, false);
  const orphan = E.projectExperimentKnowledgeSource(dir, 'f'.repeat(64));
  assert.equal(orphan.source, null);
  const view = require('../src/core/research-workspace').workspaceView(dir, {}, {});
  assert.equal(view.experimentResults.results.length, 1);
  assert.equal(view.experimentResults.readOnly, true);
  assert.equal(view.experimentResults.autoPromotion, false);
});
