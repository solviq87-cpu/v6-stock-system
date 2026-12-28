import test from 'node:test';
import assert from 'node:assert/strict';

import {
  adaptCoreChainHealth,
  adaptPipelineHealth,
  adaptStudy21FromCore,
  coreChainSamplesToRows,
  normalizeRecalcEvidence
} from '../public/nova/muse-batch72-wire04.mjs';

const signalDate = '2026-12-10';
const returns40 = Array.from(
  { length: 40 },
  (_, i) => (i < 25 ? 4 : -2)
);

function makeSamples(count = 40, extras = {}) {
  return Array.from({ length: count }, (_, i) => {
    const change =
      i < Math.ceil(count * 0.625) ? 4 : -2;

    return {
      code: `CODE${i}`,
      freezeHash: `freeze-${i}`,
      signalDate,
      horizonDays: 20,
      change,
      ...extras
    };
  });
}

function makeMeta(samples = 40) {
  return {
    horizonDays: 20,
    samples,
    signalDate,
    source: '/api/decision-center/pick-review'
  };
}

function makePipelineHealth(overrides = {}) {
  return {
    stages: {
      review: {
        status: 'ok',
        reasons: [],
        detail: {
          hitRate: 62.5,
          payoff: 2,
          evidence: null,
          learning: null,
          health: {
            health: 'healthy',
            expectancy: 1.75,
            winRate: 62.5,
            total: 40,
            ...overrides
          }
        }
      }
    }
  };
}

test('裸 reviewReturns 不得提升为健康复算结论', () => {
  const out = adaptCoreChainHealth({
    reviewReturns: returns40,
    reviewReturnsMeta: makeMeta(40)
  });

  assert.equal(out.status, 'unknown-no-provenance');
  assert.equal(out.health, 'unknown');
  assert.equal(out.samples, 40);
  assert.equal(out.computed, null);
  assert.equal(out.evidenceTier, 'no-return-rows');
  assert.notEqual(out.health, 'healthy');
});

test('40 个有溯源样本可运行策略健康复算', () => {
  const samples = makeSamples(40);
  const out = adaptCoreChainHealth({
    reviewSamples: samples,
    reviewReturns: returns40,
    reviewReturnsMeta: makeMeta(40)
  });

  assert.ok(
    ['ok-recalculated', 'recalculated-unclaimed'].includes(
      out.status
    )
  );
  assert.equal(out.health, 'healthy');
  assert.equal(out.samples, 40);
  assert.equal(out.evidenceTier, 'claimed-returns');
  assert.equal(out.dropped.length, 0);
});

test('少于 30 个样本恒为 unknown 并保留不足状态', () => {
  const samples = makeSamples(10);
  const reviewReturns = samples.map(
    (sample) => sample.change
  );
  const out = adaptCoreChainHealth({
    reviewSamples: samples,
    reviewReturns,
    reviewReturnsMeta: makeMeta(10)
  });

  assert.equal(out.health, 'unknown');
  assert.match(out.status, /^insufficient/);
  assert.ok(
    out.reasons.includes('sample-count-below-30')
  );
});

test('不足样本不得覆盖 rejected、mismatch 或 incomplete-denominator 状态', () => {
  for (const status of [
    'rejected',
    'mismatch',
    'incomplete-denominator'
  ]) {
    const out = normalizeRecalcEvidence(
      {
        status,
        computed: {
          total: 10,
          health: 'healthy'
        },
        reasons: [],
        violations: [],
        mismatches: []
      },
      makeMeta(10)
    );

    assert.equal(out.status, status);
    assert.equal(out.health, 'unknown');
    assert.ok(
      out.reasons.includes('sample-count-below-30')
    );
  }
});

test('meta 样本数不一致时不得返回 ok', () => {
  const samples = makeSamples(40);
  const out = adaptCoreChainHealth({
    reviewSamples: samples,
    reviewReturns: returns40,
    reviewReturnsMeta: makeMeta(41)
  });

  assert.notEqual(out.status, 'ok-recalculated');
  assert.notEqual(
    out.status,
    'recalculated-unclaimed'
  );
  assert.equal(out.health, 'unknown');
  assert.ok(
    out.reasons.some((reason) =>
      reason.startsWith('meta-samples-mismatch')
    )
  );
});

test('逐样本收益集合与 reviewReturns 不一致时降级', () => {
  const samples = makeSamples(40);
  const mismatchedReturns = [...returns40];
  mismatchedReturns[0] = 99;

  const out = adaptCoreChainHealth({
    reviewSamples: samples,
    reviewReturns: mismatchedReturns,
    reviewReturnsMeta: makeMeta(40)
  });

  assert.equal(
    out.status,
    'incomplete-adapter-input'
  );
  assert.equal(out.health, 'unknown');
  assert.ok(
    out.reasons.includes(
      'sample-returns-reviewReturns-mismatch'
    )
  );
});

test('混合期限样本不得返回 ok 或 healthy', () => {
  const samples = makeSamples(40);
  samples[39] = {
    ...samples[39],
    horizonDays: 30
  };

  const out = adaptCoreChainHealth({
    reviewSamples: samples,
    reviewReturns: samples.map(
      (sample) => sample.change
    ),
    reviewReturnsMeta: makeMeta(40)
  });

  assert.notEqual(out.status, 'ok-recalculated');
  assert.notEqual(
    out.status,
    'recalculated-unclaimed'
  );
  assert.equal(out.health, 'unknown');
  assert.ok(
    out.violations.some((reason) =>
      reason.startsWith('horizonDays-conflict')
    )
  );
});

test('缺少真实身份组合的样本会被记录为 dropped', () => {
  const samples = makeSamples(40);
  samples[0] = {
    signalDate,
    horizonDays: 20,
    change: 4
  };

  const out = adaptCoreChainHealth({
    reviewSamples: samples,
    reviewReturns: samples.map(
      (sample) => sample.change
    ),
    reviewReturnsMeta: makeMeta(40)
  });

  assert.ok(out.dropped.length > 0);
  assert.equal(
    out.dropped[0].reason,
    'missing-sample-identity'
  );
  assert.notEqual(out.status, 'ok-recalculated');
  assert.notEqual(
    out.status,
    'recalculated-unclaimed'
  );
});

test('非法 YYYY-MM-DD 日期不得被自动滚动为有效日期', () => {
  const samples = makeSamples(40);
  samples[0] = {
    ...samples[0],
    signalDate: '2026-02-30'
  };

  const converted = coreChainSamplesToRows({
    reviewSamples: samples,
    reviewReturnsMeta: makeMeta(40)
  });

  assert.equal(converted.rows.length, 39);
  assert.equal(converted.dropped.length, 1);
  assert.equal(
    converted.dropped[0].reason,
    'missing-decisionAt-and-valid-signalDate'
  );
});

test('pipeline 声称 healthy 但没有逐样本溯源时降级', () => {
  const out = adaptPipelineHealth(
    makePipelineHealth(),
    {
      reviewReturns: returns40,
      meta: makeMeta(40)
    }
  );

  assert.equal(out.status, 'unknown-no-provenance');
  assert.equal(out.health, 'unknown');
  assert.equal(out.evidenceTier, 'no-return-rows');
  assert.equal(out.claimedHealth.health, 'healthy');
  assert.ok(
    out.downgradeReasons.includes(
      'pipeline-health-derived-without-per-sample-provenance'
    )
  );
});

test('pipeline 声称 expectancy 与逐样本复算不符时为 mismatch', () => {
  const samples = makeSamples(40);
  const out = adaptPipelineHealth(
    makePipelineHealth({ expectancy: 999 }),
    {
      samples,
      reviewReturns: returns40,
      meta: makeMeta(40)
    }
  );

  assert.equal(out.status, 'mismatch');
  assert.ok(
    out.mismatches.some((item) =>
      String(item).includes('expectancy')
    )
  );
});

test('pipeline 的 null 声称字段不得产生伪 mismatch', () => {
  const samples = makeSamples(40);
  const out = adaptPipelineHealth(
    makePipelineHealth({
      expectancy: null,
      winRate: null
    }),
    {
      samples,
      reviewReturns: returns40,
      meta: makeMeta(40)
    }
  );

  assert.ok(
    !out.mismatches.some((item) =>
      String(item).includes('expectancy')
    )
  );
  assert.ok(
    !out.mismatches.some((item) =>
      String(item).includes('winRate')
    )
  );
});

test('Study21 42.b 透传 marketReturnPct 并运行复算', () => {
  const samples = makeSamples(40, {
    marketReturnPct: 1
  });
  const core = {
    reviewSamples: samples,
    reviewReturns: returns40,
    reviewReturnsMeta: makeMeta(40)
  };

  const out = adaptStudy21FromCore('42.b', core);

  assert.equal(out.id, '42.b');
  assert.ok(
    [
      'ok-recalculated',
      'recalculated-unclaimed',
      'insufficient-or-unknown'
    ].includes(out.status)
  );
  assert.notEqual(
    out.status,
    'unknown-no-provenance'
  );
  assert.equal(out.dropped.length, 0);
});

test('Study21 无逐样本数据时不运行冒充复算', () => {
  const out = adaptStudy21FromCore('42.b', {
    reviewReturns: returns40,
    reviewReturnsMeta: makeMeta(40)
  });

  assert.equal(out.status, 'unknown-no-provenance');
  assert.equal(out.health, 'unknown');
  assert.equal(out.computed, null);
  assert.equal(out.evidenceTier, 'no-return-rows');
});

test('模拟标记输入被拒绝且健康状态 unknown', () => {
  const out = adaptCoreChainHealth({
    simulated: true,
    reviewSamples: makeSamples(40),
    reviewReturns: returns40,
    reviewReturnsMeta: makeMeta(40)
  });

  assert.equal(out.health, 'unknown');
  assert.notEqual(out.status, 'ok-recalculated');
});

test('opts.samples 中的模拟标记不得绕过 core 检查', () => {
  const samples = makeSamples(40);
  samples[0] = {
    ...samples[0],
    simulated: true
  };

  const core = {
    reviewReturns: returns40,
    reviewReturnsMeta: makeMeta(40)
  };

  const converted = coreChainSamplesToRows(core, {
    samples
  });

  assert.equal(converted.rows.length, 0);
  assert.ok(
    converted.violations.includes(
      'samples-rejected-or-simulated'
    )
  );

  const health = adaptCoreChainHealth(core, {
    samples
  });

  assert.equal(health.status, 'rejected');
  assert.equal(health.health, 'unknown');
  assert.ok(
    health.violations.includes(
      'samples-rejected-or-simulated'
    )
  );

  const pipeline = adaptPipelineHealth(
    makePipelineHealth(),
    {
      samples,
      reviewReturns: returns40,
      meta: makeMeta(40)
    }
  );

  assert.equal(pipeline.status, 'rejected');
  assert.equal(pipeline.health, 'unknown');
  assert.ok(
    pipeline.violations.includes(
      'samples-rejected-or-simulated'
    )
  );

  const study = adaptStudy21FromCore(
    '42.b',
    core,
    { samples }
  );

  assert.equal(study.status, 'rejected');
  assert.equal(study.health, 'unknown');
  assert.ok(
    study.violations.includes(
      'samples-rejected-or-simulated'
    )
  );
});

test('firstKnownAt 缺省假设会明确记录', () => {
  const samples = makeSamples(40);
  const core = {
    reviewSamples: samples,
    reviewReturns: returns40,
    reviewReturnsMeta: makeMeta(40)
  };

  const converted = coreChainSamplesToRows(core);
  assert.ok(
    converted.notes.some((note) =>
      note.startsWith(
        'firstKnownAt-assumed-equal-decisionAt'
      )
    )
  );

  const out = adaptCoreChainHealth(core);
  assert.ok(
    out.reasons.some((reason) =>
      reason.startsWith(
        'firstKnownAt-assumed-equal-decisionAt'
      )
    )
  );
});
