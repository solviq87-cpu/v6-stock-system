import test from 'node:test';
import assert from 'node:assert/strict';

import {
  dispatchWire02,
  WIRE02_IDS,
  wire02Handles
} from '../public/nova/muse-batch72-wire02.mjs';
import { PATTERNS6 } from '../public/nova/muse-wiring-batch1.mjs';

const NOW = Date.parse('2026-12-19T12:00:00Z');

function st(extra = {}) {
  return {
    sample: {
      denominator: 100,
      numerator: 60,
      source: 'tencent-history',
      firstKnownAt: NOW - 86400000,
      decisionAt: NOW - 3600000,
      ...extra
    }
  };
}

const VALID_PAYLOADS = {
  '17.a': st({ pattern: '假突破' }),
  '27.a': {
    sample: {
      denominator: 6,
      numerator: 5,
      source: 's',
      firstKnownAt: NOW - 2,
      decisionAt: NOW - 1,
      regimes: ['牛', '熊', '震荡'],
      strategies: ['A', 'B']
    }
  },
  '28.a': st({ regime: '连续跌停' }),
  '31.a': st({
    strategies: ['A', 'B'],
    strategyKind: 'formal'
  }),
  '31.b': st({
    strategies: ['A'],
    strategyKind: 'research'
  }),
  '32.j': st({
    patterns: [...PATTERNS6],
    tradability: true
  }),
  FN090: {
    action: 'strategy36Observe',
    role: 'edit',
    code: '600000',
    date: '2026-12-18'
  },
  FN115: {
    action: 'ruleComparison',
    role: 'edit',
    systems: ['a', 'b', 'c', 'd'],
    sampleId: 's1'
  },
  SYS05: {
    strategyVersion: 'v1',
    paramsHash: 'a'.repeat(64),
    inputHash: 'b'.repeat(64),
    outputHash: 'c'.repeat(64),
    replayOutputHash: 'c'.repeat(64)
  },
  SYS06: {
    signalId: 's1',
    code: '600000',
    day: '2026-12-18',
    hitCriteria: 'h',
    excludeCriteria: 'e',
    riskCriteria: 'r',
    notifyCriteria: 'n',
    freezeHash: 'a'.repeat(64)
  },
  STR05: st({
    singleRatePct: 50,
    combinedRatePct: 60,
    claimedGainPct: 10
  }),
  EV01: {
    patterns: [...PATTERNS6],
    conditions: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']
  },
  FLOW02: {
    sampleId: 's1',
    chain: [
      { stage: 'scan', sampleId: 's1' },
      { stage: 'strategy', sampleId: 's1' }
    ]
  }
};

test('WIRE02 精确覆盖 evidence13 的13个编号', () => {
  assert.deepEqual(WIRE02_IDS, [
    '17.a',
    '27.a',
    '28.a',
    '31.a',
    '31.b',
    '32.j',
    'FN090',
    'FN115',
    'SYS05',
    'SYS06',
    'STR05',
    'EV01',
    'FLOW02'
  ]);

  for (const id of WIRE02_IDS) {
    assert.equal(wire02Handles(id), true);
  }

  for (const id of [
    'XX99',
    ' EV01',
    'EV01 ',
    'ev01',
    '',
    null,
    123,
    undefined
  ]) {
    assert.equal(wire02Handles(id), false);
  }
});

test('13条合法载荷均保持 partial 且不冒充正式签收', () => {
  for (const id of WIRE02_IDS) {
    const result = dispatchWire02(id, VALID_PAYLOADS[id], { now: NOW });

    assert.deepEqual(Object.keys(result), ['id', 'status', 'evidence']);
    assert.equal(result.id, id);
    assert.equal(result.status, 'partial');
    assert.equal(result.evidence.state, 'partial');
    assert.equal(result.evidence.ok, false);
    assert.equal(result.evidence.acceptance, 'not-formally-accepted');
    assert.equal(result.evidence.source, 'muse-batch71-evidence13');
    assert.equal(typeof result.evidence.reason, 'string');
  }
});

test('未知、非字符串及空白大小写变体编号均失败关闭', () => {
  const cases = [
    ['XX99', 'XX99'],
    [' EV01', ' EV01'],
    ['ev01', 'ev01'],
    [null, null],
    [123, null],
    [undefined, null]
  ];

  for (const [input, expectedId] of cases) {
    let result;

    assert.doesNotThrow(() => {
      result = dispatchWire02(input, VALID_PAYLOADS.EV01, { now: NOW });
    });

    assert.deepEqual(Object.keys(result), ['id', 'status', 'evidence']);
    assert.equal(result.id, expectedId);
    assert.equal(result.status, 'rejected');
    assert.equal(result.evidence.state, 'rejected');
    assert.equal(result.evidence.ok, false);
    assert.equal(result.evidence.computed, null);
    assert.equal(result.evidence.acceptance, 'not-formally-accepted');
  }
});

test('反例被拒绝且不得升级', () => {
  const cases = [
    [
      '17.a',
      st({ pattern: 123 })
    ],
    [
      'SYS05',
      {
        strategyVersion: 'v1',
        paramsHash: 'a'.repeat(64),
        inputHash: 'a'.repeat(64),
        outputHash: 'a'.repeat(64),
        replayOutputHash: 'a'.repeat(64)
      }
    ],
    [
      'EV01',
      {
        patterns: [...PATTERNS6],
        conditions: ['任意', '任意', '任意', '任意', '任意', '任意']
      }
    ],
    [
      'FLOW02',
      {
        sampleId: 's1',
        chain: [
          { stage: 'strategy', sampleId: 's1' },
          { stage: 'scan', sampleId: 's1' }
        ]
      }
    ]
  ];

  for (const [id, payload] of cases) {
    const result = dispatchWire02(id, payload, { now: NOW });

    assert.equal(result.status, 'rejected');
    assert.equal(result.evidence.state, 'rejected');
    assert.equal(result.evidence.ok, false);
  }
});

test('缺失载荷保持 missing', () => {
  const cases = [
    ['17.a', null],
    ['SYS05', {}]
  ];

  for (const [id, payload] of cases) {
    const result = dispatchWire02(id, payload, { now: NOW });

    assert.equal(result.status, 'missing');
    assert.equal(result.evidence.state, 'missing');
    assert.equal(result.evidence.ok, false);
    assert.equal(result.evidence.acceptance, 'not-formally-accepted');
  }
});

test('itemId 串项被拒绝', () => {
  const payload = st({ pattern: '假突破' });
  payload.itemId = '27.a';

  const result = dispatchWire02('17.a', payload, { now: NOW });

  assert.equal(result.status, 'rejected');
  assert.equal(result.evidence.state, 'rejected');
  assert.equal(result.evidence.ok, false);
});

test('Proxy载荷、异常opts及非常规载荷均不向外抛错', () => {
  const throwingPayload = new Proxy({}, {
    get() {
      throw new Error('payload getter exploded');
    }
  });

  const throwingOpts = new Proxy({}, {
    get() {
      throw new Error('opts getter exploded');
    }
  });

  const cases = [
    () => dispatchWire02('17.a', throwingPayload, { now: NOW }),
    () => dispatchWire02('17.a', VALID_PAYLOADS['17.a'], throwingOpts),
    () => dispatchWire02('17.a', [], { now: NOW }),
    () => dispatchWire02('17.a', 'payload', { now: NOW }),
    () => dispatchWire02('17.a', 123, { now: NOW })
  ];

  for (const invoke of cases) {
    let result;

    assert.doesNotThrow(() => {
      result = invoke();
    });

    assert.deepEqual(Object.keys(result), ['id', 'status', 'evidence']);
    assert.ok(['rejected', 'missing'].includes(result.status));
    assert.equal(result.evidence.ok, false);
    assert.equal(result.evidence.acceptance, 'not-formally-accepted');
  }
});

test('无效或缺省 now 时返回 partial 且 evidence.ok 为 false', () => {
  const now = Date.now();
  const payload = {
    sample: {
      denominator: 100,
      numerator: 60,
      source: 'tencent-history',
      firstKnownAt: now - 86400000,
      decisionAt: now - 3600000,
      pattern: '假突破'
    }
  };

  for (const opts of [{ now: NaN }, { now: 'x' }, null, undefined, {}]) {
    let result;
    assert.doesNotThrow(() => {
      result = dispatchWire02('17.a', payload, opts);
    });
    assert.equal(result.status, 'partial');
    assert.equal(result.evidence.ok, false);
  }
});

test('所有代表性结果均不产生executed/full或ok true', () => {
  const results = [];

  for (const id of WIRE02_IDS) {
    results.push(dispatchWire02(id, VALID_PAYLOADS[id], { now: NOW }));
  }

  results.push(
    dispatchWire02('XX99', {}, { now: NOW }),
    dispatchWire02(' EV01', VALID_PAYLOADS.EV01, { now: NOW }),
    dispatchWire02('ev01', VALID_PAYLOADS.EV01, { now: NOW }),
    dispatchWire02(null, {}, { now: NOW }),
    dispatchWire02(123, {}, { now: NOW }),
    dispatchWire02(undefined, {}, { now: NOW }),
    dispatchWire02('17.a', st({ pattern: 123 }), { now: NOW }),
    dispatchWire02('17.a', null, { now: NOW }),
    dispatchWire02('SYS05', {}, { now: NOW }),
    dispatchWire02('17.a', [], { now: NOW }),
    dispatchWire02('17.a', 'payload', { now: NOW }),
    dispatchWire02('17.a', 123, { now: NOW }),
    dispatchWire02('17.a', VALID_PAYLOADS['17.a'], { now: Number.NaN }),
    dispatchWire02('17.a', VALID_PAYLOADS['17.a'], { now: 'x' })
  );

  const throwingPayload = new Proxy({}, {
    get() {
      throw new Error('payload getter exploded');
    }
  });
  const throwingOpts = new Proxy({}, {
    get() {
      throw new Error('opts getter exploded');
    }
  });

  results.push(
    dispatchWire02('17.a', throwingPayload, { now: NOW }),
    dispatchWire02('17.a', VALID_PAYLOADS['17.a'], throwingOpts)
  );

  for (const result of results) {
    assert.notEqual(result.status, 'executed');
    assert.notEqual(result.status, 'full');
    assert.equal(result.evidence.ok, false);
    assert.equal(result.evidence.acceptance, 'not-formally-accepted');
  }
});
