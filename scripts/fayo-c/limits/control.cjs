'use strict';
// The two ex-date receipts are historical diagnostics. The original
// spreadsheet set and original point-in-time eligibility are not available.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const root = path.resolve(__dirname, '../../..');
const {businessLoop} = require('../../../V6_BO/src/core/total-taskbook-closure-runtime.cjs');
const bytes = fs.readFileSync(path.join(root, 'docs/validation/fayo-c/limits/execution.json'));
const proof = JSON.parse(bytes);
const check = (data = bytes, cutoff) => businessLoop(root, {postCloseSZSEProof:data, evidenceCutoff:cutoff});
const sha = v => require('node:crypto').createHash('sha256').update(v).digest('hex');

test('STR06 · 两处深交所除息日收盘后证据与未改版四组模拟逐单对账', () => {
  const original = businessLoop(root);
  const comparison = check();
  const cases = [];
  for (const section of ['legacy', 'fixedHorizon']) {
    for (const arm of ['candidate', 'baseline']) {
      const base = (section === 'legacy' ? original : original[section])[arm];
      const next = (section === 'legacy' ? comparison : comparison[section])[arm];
      const {limitEvidence, ...rest} = next;
      assert.ok(limitEvidence);
      assert.equal(limitEvidence.eligibilityConfirmed, false);
      assert.equal(limitEvidence.verifiedAtOpen, false);
      assert.equal(limitEvidence.postCloseOnly, true);
      assert.equal(limitEvidence.sourceDigest, sha(bytes));
      assert.deepEqual(rest, base);
      const expected = proof.counterexamples.filter(r => r.arm === arm);
      assert.equal(limitEvidence.corrected.length, expected.length);
      for (const row of expected) {
        const hit = limitEvidence.corrected.find(r => r.code === row.code && r.day === row.day);
        assert.equal(hit.pre, row.exchangeReferenceFen);
        assert.equal(hit.prior, row.yesterdayCloseFen);
        assert.deepEqual({upper:hit.upper, lower:hit.lower}, row.exchangeBoundsFen);
        assert.notDeepEqual({upper:hit.upper, lower:hit.lower}, row.previousBoundsFen);
        const fill = next.fillsDetail.find(f => f.tradeId === row.executionId);
        assert.equal(Math.round(100 * fill.price), row.reportedPriceFen);
        assert.equal(fill.side, row.side);
      }
      cases.push({section, arm, fills:base.totalFills, ...limitEvidence});
    }
  }
  assert.equal(comparison.fixedHorizon.canTrade, false);
  assert.equal(comparison.fixedHorizon.performanceCertified, false);
  console.log(JSON.stringify(cases));
});

test('STR06 · 不接受重写的证券、日期、参考价、凭据、重复和替换，拒绝早于回执的历史截止', () => {
  for (const edit of [
    p => { p.counterexamples[0].code = '600519'; },
    p => { p.counterexamples[0].day = '2026-07-30'; },
    p => { p.counterexamples[0].exchangeReferenceFen++; },
    p => { p.counterexamples[0].exchangeReferenceFen = 0; },
    p => { p.counterexamples[0].exchangeReferenceFen += 0.1; },
    p => { p.counterexamples[0].reportedPriceFen++; },
    p => { p.counterexamples.push(p.counterexamples[0]); },
    p => { p.workbooks[1].sha256 = 'f'.repeat(64); },
    p => { p.workbooks[1].knownAt = '2026-07-31T09:00:00+08:00'; },
    p => { p.checks.riskName = 1; },
  ]) {
    const p = structuredClone(proof);
    edit(p);
    assert.throws(() => check(Buffer.from(JSON.stringify(p, null, 2) + '\n')), /凭据/);
  }
  assert.throws(() => check(null), /凭据/);
  const receipts = proof.workbooks.filter(w => proof.counterexamples.some(r => {
    const q = new URL(w.url).searchParams;
    return q.get('txtBeginDate') <= r.day && q.get('txtEndDate') >= r.day;
  }));
  const latest = Math.max(...receipts.map(r => Date.parse(r.knownAt)));
  for (const t of [NaN, null, latest - 1, Date.now() + 1e7]) assert.throws(() => check(bytes, t), /截止|回执/);
  assert.equal(check(bytes, latest).fixedHorizon.candidate.limitEvidence.corrected.length, 2);
});

test('STR06 · 仅适用于同一份 WB122 档案，不允许换根后沿用历史参考价', t => {
  const isolated = fs.mkdtempSync(path.join(__dirname, '.archive.'));
  t.after(() => fs.rmSync(isolated, {recursive:true, force:true}));
  const native = 'V6_BO/src/core/daily-pick-review.js';
  fs.mkdirSync(path.dirname(path.join(isolated, native)), {recursive:true});
  fs.copyFileSync(path.join(root, native), path.join(isolated, native));
  const target = path.join(isolated, proof.source);
  fs.mkdirSync(path.dirname(target), {recursive:true});
  fs.writeFileSync(target, Buffer.concat([fs.readFileSync(path.join(root, proof.source)), Buffer.from(' ')]));
  assert.throws(() => businessLoop(isolated, {postCloseSZSEProof:bytes}), /档案/);
});
