import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WIRE01_IDS,
  isWire01Id,
  normalizeWire01Result,
  dispatchWire01,
  wire01HandlerFor
} from '../public/nova/muse-batch72-wire01.mjs';

const NOW = Date.parse('2026-12-19T10:00:00+08:00');
const OPTS = { now: NOW };

const SAMPLE = {
  denominator: 5582,
  numerator: 5500,
  source: 'tencent-roster',
  firstKnownAt: NOW - 86400000,
  decisionAt: NOW - 3600000,
  tradeDay: '2026-12-18',
  rosterCount: 5582
};

const VALID_PAYLOADS = {
  '04.a': {
    sample: { ...SAMPLE }
  },
  '04.b': {
    sample: {
      denominator: 200,
      numerator: 180,
      source: 'tencent-roster',
      firstKnownAt: NOW - 86400000,
      decisionAt: NOW - 3600000,
      categories: ['regular', '新股', '退市股', '停牌股', 'ST']
    }
  },
  FN110: {
    action: 'historyRefresh',
    role: 'edit',
    method: 'POST',
    route: '/api/research/history-refresh',
    from: '2026-01-01',
    to: '2026-12-18',
    readback: {
      from: '2026-01-01',
      to: '2026-12-18',
      refreshedCount: 5582
    }
  },
  MD11: {
    snapshots: [
      {
        code: '600000',
        day: '2026-12-18',
        quoteAt: NOW - 1000,
        price: 10,
        consumer: 'board'
      },
      {
        code: '600000',
        day: '20261218',
        quoteAt: NOW - 1000,
        price: 10,
        consumer: 'card'
      }
    ]
  },
  MD17: {
    sources: [
      {
        id: 'x',
        docUrl: 'https://example.com/doc',
        license: 'explicit',
        cost: 'free',
        sampleSize: 10,
        checkedAt: '2026-12-18'
      }
    ]
  },
  MD18: {
    tradingDays: ['2026-12-17', '2026-12-18'],
    barDays: ['2026-12-17']
  },
  MD27: {
    indicators: [
      {
        id: 'ma5',
        deps: ['ext:bars'],
        interface: 'x',
        calc: 'y',
        impact: 'z'
      },
      {
        id: 'signal',
        deps: ['ma5'],
        interface: 'x',
        calc: 'y',
        impact: 'z'
      }
    ]
  },
  SYS03: {
    securities: [
      {
        code: '600000',
        name: '浦发银行',
        market: 'SH',
        board: '主板',
        industry: '银行',
        validFrom: '2020-01-01'
      }
    ]
  },
  SYS04: {
    day: '20261218',
    roster: [
      {
        code: '600000',
        validFrom: '2020-01-01',
        status: 'listed'
      },
      {
        code: '000001',
        validFrom: '2020-01-01',
        validTo: '2026-12-18',
        status: 'delisted'
      }
    ]
  },
  SYS13: {
    anomalies: [
      {
        kind: 'quote',
        isolated: true,
        reason: '价格跳变',
        source: 'tencent',
        code: '600000',
        detectedAt: NOW - 1000
      }
    ]
  }
};

test('WIRE01_IDS 与十个合法 payload 均路由为 partial', () => {
  assert.deepEqual(WIRE01_IDS, [
    '04.a',
    '04.b',
    'FN110',
    'MD11',
    'MD17',
    'MD18',
    'MD27',
    'SYS03',
    'SYS04',
    'SYS13'
  ]);
  assert.equal(Object.isFrozen(WIRE01_IDS), true);

  for (const id of WIRE01_IDS) {
    const result = dispatchWire01(id, VALID_PAYLOADS[id], OPTS);

    assert.equal(result.id, id, id);
    assert.equal(result.status, 'partial', id);
    assert.deepEqual(Object.keys(result).sort(), ['evidence', 'id', 'status']);
    assert.equal(result.evidence.ok, false, id);
    assert.equal(result.evidence.level, 'partial', id);
    assert.equal(
      result.evidence.acceptance,
      'not-formally-accepted',
      id
    );
    assert.equal(result.evidence.source, 'auditClassify10', id);
  }
});

test('未知 id、大小写不符及非字符串 id 均 fail-closed', () => {
  for (const id of ['MD26', '', '04.A', null, 123, undefined]) {
    assert.doesNotThrow(() => dispatchWire01(id, VALID_PAYLOADS.MD18, OPTS));
    const result = dispatchWire01(id, VALID_PAYLOADS.MD18, OPTS);
    assert.equal(result.status, 'rejected');
    assert.equal(result.id, typeof id === 'string' ? id : null);
    assert.equal(result.evidence.ok, false);
  }

  assert.equal(isWire01Id('MD18'), true);
  assert.equal(isWire01Id('md18'), false);
  assert.equal(isWire01Id(null), false);
  assert.equal(isWire01Id(123), false);
  assert.equal(wire01HandlerFor(null), null);
  assert.equal(wire01HandlerFor('04.A'), null);
});

test('原反例经适配器仍为 rejected', () => {
  const invalidFn110 = {
    action: 'historyRefresh',
    role: 'edit',
    method: 'POST',
    route: '/api/research/history-refresh',
    from: '2026-01-01',
    to: '2026-12-18',
    readback: { code: '600000' }
  };

  const invalidMd11 = {
    snapshots: [
      {
        code: '600000',
        day: '2026-12-18',
        quoteAt: NOW - 1000,
        price: 10,
        consumer: 'board'
      },
      {
        code: '600000',
        day: '20261218',
        quoteAt: NOW - 1000,
        price: 99,
        consumer: 'card'
      }
    ]
  };

  const invalid04a = {
    sample: {
      denominator: 200,
      numerator: 180,
      source: 'tencent-roster',
      firstKnownAt: NOW - 86400000,
      decisionAt: NOW - 3600000,
      tradeDay: '2026-12-18',
      rosterCount: 10
    }
  };

  assert.equal(dispatchWire01('FN110', invalidFn110, OPTS).status, 'rejected');
  assert.equal(dispatchWire01('MD11', invalidMd11, OPTS).status, 'rejected');
  assert.equal(dispatchWire01('04.a', invalid04a, OPTS).status, 'rejected');
});

test('自报 executed 不升级、不洗白', () => {
  const payload = {
    ...VALID_PAYLOADS.MD18,
    status: 'executed',
    ok: true
  };
  const result = dispatchWire01('MD18', payload, OPTS);

  assert.notEqual(result.status, 'executed');
  assert.equal(result.evidence.ok, false);
  if (result.status === 'partial') {
    assert.equal(result.evidence.selfReportedExecutedIgnored, true);
  }

  const capped = normalizeWire01Result('MD18', {
    state: 'executed',
    reason: 'x',
    computed: {}
  });
  assert.equal(capped.status, 'partial');
  assert.equal(capped.evidence.cappedFrom, 'executed');
  assert.equal(capped.evidence.ok, false);

  assert.equal(normalizeWire01Result('MD18', null).status, 'rejected');
  assert.equal(
    normalizeWire01Result('MD18', 'executed').status,
    'rejected'
  );
  assert.equal(
    normalizeWire01Result('MD18', { state: 'weird' }).status,
    'rejected'
  );
});

test('payload getter 抛错时返回 rejected 且保留截断异常信息', () => {
  const payload = {
    tradingDays: ['2026-12-17', '2026-12-18'],
    barDays: ['2026-12-17']
  };

  Object.defineProperty(payload, 'itemId', {
    enumerable: true,
    get() {
      throw new Error('boom');
    }
  });

  let result;
  assert.doesNotThrow(() => {
    result = dispatchWire01('MD18', payload, OPTS);
  });
  assert.equal(result.status, 'rejected');
  assert.match(result.evidence.reason, /boom/);
});

test('opts.now getter 抛错时返回 rejected 且不外抛', () => {
  const opts = {};
  Object.defineProperty(opts, 'now', {
    get() {
      throw new Error('now-boom');
    }
  });

  let result;
  assert.doesNotThrow(() => {
    result = dispatchWire01('MD18', VALID_PAYLOADS.MD18, opts);
  });
  assert.equal(result.status, 'rejected');
  assert.match(result.evidence.reason, /now-boom/);
});

test('wire01HandlerFor 返回绑定处理器，空 payload 归一为 missing', () => {
  const handler = wire01HandlerFor('MD18');
  assert.equal(typeof handler, 'function');

  const result = handler(VALID_PAYLOADS.MD18, OPTS);
  assert.equal(result.id, 'MD18');
  assert.equal(result.status, 'partial');

  const missing = dispatchWire01('MD18', {}, OPTS);
  assert.equal(missing.status, 'missing');
  assert.equal(missing.evidence.ok, false);
  assert.equal(
    missing.evidence.acceptance,
    'not-formally-accepted'
  );
});
