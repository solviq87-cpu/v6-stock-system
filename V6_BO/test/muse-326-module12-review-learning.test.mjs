import test from 'node:test';
import assert from 'node:assert/strict';
import { runPipeline } from '../public/nova/muse-pipeline.mjs';
import { linkFourDomainCore } from '../public/nova/muse-radar-review-paper-risk-core.mjs';

const samples = Array.from({ length: 30 }, (_, i) => ({
  code: String(600000 + i), freezeHash: 'h' + i, horizonDays: 5,
  returnPct: 3, signalDate: '2026-12-10',
  source: '/api/decision-center/pick-review'
}));
const meta = { horizonDays: 5, samples: 30, signalDate: '2026-12-10', source: '/api/decision-center/pick-review' };
const base = {
  code: '600000', now: Date.parse('2026-12-19T00:00:00+08:00'),
  targetDay: '2026-12-19',
  reviewEvidence: { code: '600000', signalDate: '2026-12-10', window: 5, returnPct: 3, freezeHash: 'h0', source: '/api/decision-center/pick-review' }
};

test('12复盘: 裸收益不得判 healthy', () => {
  const r = runPipeline({ ...base, reviewReturns: Array(30).fill(3) });
  assert.notEqual(r.stages.review.detail.health.health, 'healthy');
  assert.equal(r.stages.review.detail.health.health, 'unknown');
});

test('12复盘: 与样本不一致的收益不得判 healthy', () => {
  const r = runPipeline({ ...base, reviewReturns: Array(30).fill(3),
    reviewSamples: samples.map(s => ({ ...s, returnPct: -9 })), reviewReturnsMeta: meta });
  assert.equal(r.stages.review.detail.health.health, 'unknown');
});

test('12复盘: 逐样本溯源齐备才可判健康', () => {
  const r = runPipeline({ ...base, reviewReturns: samples.map(s => s.returnPct),
    reviewSamples: samples, reviewReturnsMeta: meta });
  assert.equal(r.stages.review.detail.health.health, 'healthy');
  assert.equal(r.stages.review.detail.health.acceptance, 'not-formally-accepted');
});

test('12复盘: 四域补丁保留 samples/meta 且异源样本整组隔离', () => {
  const rows = samples.map(s => ({ code: s.code, freezeHash: s.freezeHash,
    windows: [{ days: 5, change: 3 }] }));
  const payload = { result: { day: '2026-12-10', status: 'ok', rows } };
  const derived = { reviewEvidence: base.reviewEvidence,
    reviewReturns: samples.map(s => s.returnPct), reviewSamples: samples, reviewReturnsMeta: meta };
  const ok = linkFourDomainCore({ code: '600000', role: 'edit', today: '2026-12-19',
    now: base.now, derived, pickReviewPayload: payload });
  assert.equal(ok.patch.reviewSamples.length, 30);
  assert.deepEqual(ok.patch.reviewReturnsMeta, meta);

  const bad = linkFourDomainCore({ code: '600000', role: 'edit', today: '2026-12-19',
    now: base.now,
    derived: { ...derived, reviewSamples: samples.map(s => ({ ...s, source: 'mock' })) },
    pickReviewPayload: payload });
  assert.equal(bad.patch.reviewSamples, null);
  assert.equal(bad.patch.reviewReturns, null);
  assert.ok(bad.domains.review.issues.includes('review-samples-provenance-mismatch'));
});
