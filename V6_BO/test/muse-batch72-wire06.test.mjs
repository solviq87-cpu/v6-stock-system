import test from 'node:test';
import assert from 'node:assert/strict';

import {
  wireBatch71Line06,
  applyWire06ToCoreInputs,
  summarizeWire06,
} from '../public/nova/muse-batch72-wire06.mjs';

const clone = (value) => JSON.parse(JSON.stringify(value));

const basePickReviewPayload = {
  result: {
    day: '2026-12-17',
    status: 'ok',
    asOf: '2026-12-18T15:00:00+08:00',
    rows: [
      {
        code: '600000',
        freezeHash: 'h1',
        price: 10,
        windows: [
          { days: 1, change: 1 },
          { days: 3, change: 0 },
          { days: 5, change: 3 },
          { days: 10, change: 4 },
          { days: 20, change: 5 },
        ],
      },
      {
        code: '600001',
        freezeHash: 'h2',
        price: 9,
        windows: [{ days: 20, change: 2 }],
      },
    ],
  },
};

const baseLearnPayload = {
  status: 'done',
  success: true,
  updatedAt: '2026-12-18T10:00:00+08:00',
  sampleCount: 42,
  rows: [
    { feature: 'f1', enabled: false },
    { feature: 'f2', missingFactors: ['m1'] },
    { feature: 'f3', outOfSample: true },
  ],
};

function makeInput() {
  return {
    pickReviewPayload: clone(basePickReviewPayload),
    learnPayload: clone(baseLearnPayload),
    agentStatus: { model: { version: 'v9' } },
    code: '600000',
    day: '2026-12-17',
    today: '2026-12-19',
  };
}

function segment(wire, id) {
  return wire.evidenceSegments.find((item) => item.id === id);
}

function field(wire, segmentId, name) {
  return segment(wire, segmentId).fields.find((item) => item.name === name);
}

test('完整输入提取真实三段证据和核心链', () => {
  const wire = wireBatch71Line06(makeInput());

  assert.equal(wire.evidenceSegments.length, 3);
  assert.deepEqual(
    wire.evidenceSegments.map(({ id, cardId }) => ({ id, cardId })),
    [
      { id: 'C23', cardId: 'C23' },
      { id: 'FN098', cardId: 'C23' },
      { id: 'C21', cardId: 'C21' },
    ],
  );

  for (const item of wire.evidenceSegments) {
    assert.equal(item.responseVerified, false);
    assert.equal(item.cardAudit.responseVerified, false);
    for (const itemField of item.fields) {
      assert.equal(typeof itemField.name, 'string');
      assert.ok(
        ['present', 'missing', 'invalid', 'conflict'].includes(itemField.state),
      );
      assert.ok(Object.hasOwn(itemField, 'value'));
    }
  }

  assert.equal(wire.coreChain.reviewEvidence.window, 20);
  assert.equal(wire.coreChain.reviewEvidence.returnPct, 5);
  assert.equal(wire.coreChain.review.day, '2026-12-17');
  assert.equal(wire.coreChain.review.observedWindows, 5);
  assert.deepEqual(wire.coreChain.reviewReturns, [5, 2]);
  assert.equal(wire.coreChain.reviewReturnsMeta.horizonDays, 20);
  assert.equal(wire.coreChain.reviewReturnsMeta.samples, 2);

  assert.equal(wire.coreChain.learning.learningState, 'pending'); // f2缺因子行,核心口径降级
  assert.equal(wire.coreChain.learning.disabled, 1);
  assert.equal(wire.coreChain.learning.missingFactor, 1);
  assert.equal(wire.coreChain.learning.outOfSample, 1);
  assert.equal(wire.coreChain.learning.sampleCount, 42);
  assert.equal(wire.coreChain.learning.modelVersion, 'v9');

  assert.deepEqual(field(wire, 'C23', 'windows.T+3').value, {
    state: 'observed',
    change: 0,
    zeroChange: true,
  });
});

test('success=true且无缺因子行映射reviewed不冒充learned', () => {
  const input = makeInput();
  input.learnPayload.rows = input.learnPayload.rows.filter(r => !r.missingFactors);
  const wire = wireBatch71Line06(input);
  assert.equal(wire.coreChain.learning.success, true);
  assert.equal(wire.coreChain.learning.learningState, 'reviewed');
});

test('summarizeWire06 包含 responseVerified=false', () => {
  const summary = summarizeWire06(wireBatch71Line06(makeInput()));
  assert.ok(String(summary).includes('responseVerified=false'));
});

test('重复 T+20 值冲突时标记 conflict 并回退到 T+10', () => {
  const input = makeInput();
  input.pickReviewPayload.result.rows[0].windows = [
    { days: 10, change: 4 },
    { days: 20, change: 5 },
    { days: 'T+20', change: 6 },
  ];

  const wire = wireBatch71Line06(input);
  const t20 = field(wire, 'C23', 'windows.T+20');

  assert.equal(t20.state, 'conflict');
  assert.equal(t20.value.state, 'conflict');
  assert.equal(t20.value.change, null);
  assert.equal(wire.coreChain.reviewEvidence.window, 10);
  assert.equal(wire.coreChain.reviewEvidence.returnPct, 4);
});

test('跨卡 overlap 非空时 C21 overlap 为 conflict 并记录来源 gap', () => {
  const input = makeInput();
  input.learnPayload = {
    status: 'done',
    success: true,
    updatedAt: '2026-12-18T10:00:00+08:00',
    sampleCount: 42,
    modelVersion: 'v1',
    rows: [
      {
        feature: 'm1',
        enabled: false,
        missingFactors: ['m1'],
      },
    ],
  };

  const wire = wireBatch71Line06(input);
  const c21 = segment(wire, 'C21');
  const overlap = field(wire, 'C21', 'overlap');

  assert.equal(overlap.state, 'conflict');
  assert.deepEqual(overlap.value, ['m1']);
  assert.ok(c21.gaps.some((gap) => gap.startsWith('cross-card-source:')));
});

test('缺失 sampleCount 和 updatedAt 时不把 sampleCount 补成零', () => {
  const input = makeInput();
  delete input.learnPayload.sampleCount;
  delete input.learnPayload.updatedAt;

  const wire = wireBatch71Line06(input);
  const sampleCount = field(wire, 'FN098', 'sampleCount');
  const updatedAt = field(wire, 'FN098', 'updatedAt');

  assert.equal(sampleCount.state, 'missing');
  assert.equal(sampleCount.value, null);
  assert.equal(updatedAt.state, 'missing');
  assert.equal(updatedAt.value, null);
  assert.equal(wire.coreChain.learning.sampleCount, null);
});

test('sampleCount 为零时保持 present 和数值零', () => {
  const input = makeInput();
  input.learnPayload.sampleCount = 0;

  const wire = wireBatch71Line06(input);
  const sampleCount = field(wire, 'FN098', 'sampleCount');

  assert.equal(sampleCount.state, 'present');
  assert.equal(sampleCount.value, 0);
  assert.equal(wire.coreChain.learning.sampleCount, 0);
});

test('success=false为拒绝信封不接learning；缺因子行或success缺失映射pending', () => {
  const rejectedInput = makeInput();
  rejectedInput.learnPayload.success = false;
  const rejectedWire = wireBatch71Line06(rejectedInput);
  assert.equal(rejectedWire.evidenceSegments[1].state, 'error');
  assert.equal(rejectedWire.coreChain.learning, null);

  // 完整样本含缺因子行 f2，核心口径 success 降级 pending
  const pendingWire = wireBatch71Line06(makeInput());
  assert.equal(pendingWire.coreChain.learning.rawSuccess, true);
  assert.equal(pendingWire.coreChain.learning.success, false);
  assert.equal(pendingWire.coreChain.learning.learningState, 'pending');
  assert.equal(pendingWire.coreChain.learning.missingFactor, 1);

  const missingInput = makeInput();
  delete missingInput.learnPayload.success;
  const missingWire = wireBatch71Line06(missingInput);
  assert.equal(field(missingWire, 'FN098', 'success').state, 'missing');
  assert.equal(missingWire.coreChain.learning.learningState, 'pending');
});

test('缺少 T+20 时标记 missing 并使用 T+10 reviewEvidence', () => {
  const input = makeInput();
  input.pickReviewPayload.result.rows[0].windows = [
    { days: 1, change: 1 },
    { days: 3, change: 0 },
    { days: 5, change: 3 },
    { days: 10, change: 4 },
  ];

  const wire = wireBatch71Line06(input);
  const t20 = field(wire, 'C23', 'windows.T+20');

  assert.equal(t20.state, 'missing');
  assert.equal(t20.value.state, 'missing');
  assert.equal(t20.value.change, null);
  assert.equal(wire.coreChain.reviewEvidence.window, 10);
  assert.equal(wire.coreChain.reviewEvidence.returnPct, 4);
});

test('无 freezeHash 时 review 与 reviewEvidence 均不接线', () => {
  const input = makeInput();
  delete input.pickReviewPayload.result.rows[0].freezeHash;

  const wire = wireBatch71Line06(input);

  assert.equal(wire.coreChain.review, null);
  assert.equal(wire.coreChain.reviewEvidence, null);
  assert.ok(wire.coreChain.skipped.includes('review:no-freezeHash'));
});

test('today 缺失或回顾日位于未来时 review 为 null', () => {
  const noTodayInput = makeInput();
  delete noTodayInput.today;

  const noTodayWire = wireBatch71Line06(noTodayInput);
  assert.equal(noTodayWire.coreChain.review, null);
  assert.ok(
    noTodayWire.coreChain.skipped.includes('review:today-missing-or-future'),
  );

  const futureInput = makeInput();
  futureInput.pickReviewPayload.result.day = '2026-12-20';
  futureInput.day = '2026-12-20';
  futureInput.today = '2026-12-19';

  const futureWire = wireBatch71Line06(futureInput);
  assert.equal(futureWire.coreChain.review, null);
});

test('mock 来源只生成模拟证据而不接入核心链', () => {
  const input = makeInput();
  input.pickReviewPayload.source = 'mock';
  input.learnPayload.source = 'mock';

  const wire = wireBatch71Line06(input);

  assert.equal(wire.coreChain.reviewEvidence, null);
  assert.equal(wire.coreChain.review, null);
  assert.equal(wire.coreChain.reviewReturns, null);
  assert.equal(wire.coreChain.learning, null);

  for (const item of wire.evidenceSegments) {
    assert.equal(item.simulated, true);
    assert.ok(item.gaps.includes('simulated-not-wired'));
  }
});

test('apply 不覆盖已有 review，返回新对象且不修改原 core', () => {
  const wire = wireBatch71Line06(makeInput());
  const existingReview = { keep: true };
  const core = {
    review: existingReview,
    skipped: ['base'],
  };
  const before = clone(core);

  const applied = applyWire06ToCoreInputs(core, wire);

  assert.notEqual(applied, core);
  assert.deepEqual(core, before);
  assert.equal(applied.review, existingReview);
  assert.ok(
    applied.skipped.includes('wire06:review-already-present-not-overwritten'),
  );
});

test('apply 向空 core 填入四项核心输入', () => {
  const wire = wireBatch71Line06(makeInput());
  const core = {};
  const applied = applyWire06ToCoreInputs(core, wire);

  assert.notEqual(applied, core);
  assert.deepEqual(applied.reviewEvidence, wire.coreChain.reviewEvidence);
  assert.deepEqual(applied.review, wire.coreChain.review);
  assert.deepEqual(applied.reviewReturns, wire.coreChain.reviewReturns);
  assert.deepEqual(applied.learning, wire.coreChain.learning);
  assert.deepEqual(core, {});
});

test('apply 收到 null wire 时追加 invalid-wire 且保留原 skipped', () => {
  const core = { skipped: ['base'] };
  const applied = applyWire06ToCoreInputs(core, null);

  assert.notEqual(applied, core);
  assert.deepEqual(applied.skipped, ['base', 'wire06:invalid-wire']);
  assert.deepEqual(core, { skipped: ['base'] });
});

test('空输入返回三段 missing 证据并将四项核心链置空', () => {
  const wire = wireBatch71Line06();

  assert.equal(wire.evidenceSegments.length, 3);
  assert.deepEqual(
    wire.evidenceSegments.map(({ id, state }) => ({ id, state })),
    [
      { id: 'C23', state: 'missing' },
      { id: 'FN098', state: 'missing' },
      { id: 'C21', state: 'missing' },
    ],
  );

  assert.equal(wire.coreChain.reviewEvidence, null);
  assert.equal(wire.coreChain.review, null);
  assert.equal(wire.coreChain.reviewReturns, null);
  assert.equal(wire.coreChain.learning, null);
});
