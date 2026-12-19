// test/muse-batch72-wire08.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WIRE08_IDS,
  WIRE08_SPECS,
  adaptWire08,
  crossCheckDualSource,
  summarizeWire08,
} from '../public/nova/muse-batch72-wire08.mjs';
import { fieldView } from '../public/nova/muse-wiring-batch13.mjs';

const now = Date.parse('2026-12-19T09:00:00+08:00');
const tradeDay = '2026-12-18';
const ctx = {
  now,
  tradeDay,
  maxQuoteAgeMs: 15000,
  roster: { '600000': '浦发银行' },
};

const indexSH = {
  key: 'sh000001',
  name: '上证指数',
  price: 3619.74,
  prevClose: 3616.0424,
  date: tradeDay,
  volume: 423009350,
  volumeUnit: 'hands',
  amount: 620427172292,
  amountUnit: 'CNY',
};

const quote = (code = '600000', overrides = {}) => ({
  code,
  price: 10.41,
  priceType: 'close',
  at: now - 1000,
  source: 'sina',
  tradeDay,
  ...overrides,
});

function validInput() {
  return {
    indices: [structuredClone(indexSH)],
    watchItems: [{ code: '600000', name: '浦发银行' }],
    klineRows: [{
      date: tradeDay,
      volume: 494765,
      volumeUnit: 'hands',
      amount: 51686.7852,
      amountUnit: 'wanCNY',
      amountMethod: 'reported',
      close: 10.41,
    }],
    holdingsSummary: {
      market: 10410,
      valuationStatus: 'complete',
    },
    holdingsItems: [{
      code: '600000',
      qtyShares: 1000,
      price: 10.41,
    }],
    pickReview: {
      day: tradeDay,
      rows: [{
        code: '600000',
        price: 10.41,
        priceType: 'frozen-close',
      }],
    },
    pools: {
      FD182: { items: [{ code: '600000', currentCardObservation: { quote: quote() } }] },
      FD200: { items: [{ code: '600000', currentCardObservation: { quote: quote() } }] },
      FD229: { items: [{ code: '600000', currentCardObservation: { quote: quote() } }] },
    },
  };
}

function byId(rows, id) {
  return rows.find((row) => row.id === id);
}

function single(id, patch, localCtx = ctx) {
  const input = validInput();
  patch(input);
  return byId(adaptWire08(input, localCtx), id);
}

function assertNear(actual, expected, tolerance = 1e-8) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `期望 ${actual} 接近 ${expected}，容差 ${tolerance}`,
  );
}

test('常量、规格和全合法九行', () => {
  assert.deepEqual(WIRE08_IDS, [
    'FD138', 'FD160', 'FD024', 'FD025', 'FD105',
    'FD157', 'FD182', 'FD200', 'FD229',
  ]);
  assert.ok(Object.isFrozen(WIRE08_IDS));
  assert.ok(Object.isFrozen(WIRE08_SPECS));
  assert.equal(WIRE08_SPECS.length, 9);
  WIRE08_SPECS.forEach((item) => {
    assert.equal(item.method, 'GET');
    assert.equal(item.label, `${item.id} ${item.path}`);
  });

  const rows = adaptWire08(validInput(), ctx);
  assert.equal(rows.length, 9);
  rows.forEach((row) => {
    assert.equal(row.state, 'ok');
    assert.equal(row.valid, true);
    assert.equal(row.success, false);
    assert.equal(row.level, 'partial');
    assert.equal(row.acceptance, 'not-formally-accepted');
  });

  const volume = byId(rows, 'FD024');
  assert.equal(volume.evidence.rows[0].normalized, 49476500);
  assert.equal(volume.evidence.rows[0].normalizedUnit, 'shares');
  assert.equal(volume.unit, '股（原始手×100）');

  const amount = byId(rows, 'FD025');
  assertNear(amount.evidence.rows[0].normalized, 516867852, 1e-6);
  assert.equal(amount.evidence.rows[0].normalizedUnit, 'CNY');
  assert.equal(amount.unit, '元（原始万元×10000）');

  assert.equal(byId(rows, 'FD105').evidence.recomputedMarket, 10410);
  assertNear(byId(rows, 'FD138').evidence.rows[0].changePctCalc, 0.102255, 0.0001);

  const summary = summarizeWire08(rows);
  assert.deepEqual(summary.counts, {
    total: 9,
    ok: 9,
    okNull: 0,
    missing: 0,
    invalid: 0,
    stale: 0,
  });
  assert.equal(summary.total, 9);
  assert.equal(summary.success, false);
  assert.equal(summary.level, 'partial');
});

test('FD138逐行适配真数组，规避旧fieldView误判', () => {
  const fd138 = WIRE08_SPECS.find((item) => item.id === 'FD138');
  const legacy = fieldView(
    { dashboard: { indices: [structuredClone(indexSH)] } },
    [fd138],
  );
  assert.equal(legacy[0].state, 'invalid');

  const current = byId(adaptWire08({ indices: [structuredClone(indexSH)] }, ctx), 'FD138');
  assert.equal(current.state, 'ok');
  assert.equal(current.valid, true);
});

test('quote必填全集拒绝原假成功反例', () => {
  const cases = [
    { value: { source: 'x' }, issue: 'quote.code必填' },
    { value: { price: 10.41 }, issue: 'quote.code必填' },
    { value: { at: now }, issue: 'quote.code必填' },
    {
      value: {
        close: 10.41,
        ts: now,
        src: 'x',
        code: '600000',
        priceType: 'close',
        tradeDay,
      },
      issue: '别名close不接受',
    },
    { value: quote('000001'), issue: '疑似串股' },
  ];

  for (const item of cases) {
    const row = single('FD182', (input) => {
      input.pools.FD182.items[0].currentCardObservation.quote = item.value;
    });
    assert.equal(row.state, 'invalid');
    assert.equal(row.valid, false);
    assert.ok(row.issues.some((text) => text.includes(item.issue)));
  }
});

test('quote null为ok-null，quote缺失为missing', () => {
  const nullRow = single('FD182', (input) => {
    input.pools.FD182.items[0].currentCardObservation.quote = null;
  });
  assert.equal(nullRow.state, 'ok-null');
  assert.equal(nullRow.valid, true);
  assert.match(nullRow.text, /null，合契约/);

  const missingRow = single('FD182', (input) => {
    delete input.pools.FD182.items[0].currentCardObservation.quote;
  });
  assert.equal(missingRow.state, 'missing');
  assert.equal(missingRow.valid, false);
  assert.equal(missingRow.text, '—');
});

test('FD024与FD025单位、方法不猜', () => {
  const volume = single('FD024', (input) => {
    delete input.klineRows[0].volumeUnit;
  });
  assert.equal(volume.state, 'missing');
  assert.equal(volume.evidence.rows[0].normalized, null);
  assert.ok(volume.issues.some((item) => item.includes('不猜股/手')));

  const amountUnit = single('FD025', (input) => {
    delete input.klineRows[0].amountUnit;
  });
  assert.equal(amountUnit.state, 'missing');
  assert.equal(amountUnit.evidence.rows[0].normalized, null);
  assert.ok(amountUnit.issues.some((item) => item.includes('不猜元/万元')));

  const method = single('FD025', (input) => {
    delete input.klineRows[0].amountMethod;
  });
  assert.equal(method.state, 'missing');
  assert.ok(method.issues.some((item) => item.includes('amountMethod')));

  const estimate = single('FD025', (input) => {
    input.klineRows[0].amountMethod = 'close-times-volume-estimate';
  });
  assert.equal(estimate.state, 'ok');
  assert.ok(estimate.notes.some((item) => item.includes('估算额')));
});

test('双源个股量额正确归一', () => {
  const sina = {
    code: '600000',
    name: '浦发银行',
    price: 10.41,
    volume: 49476486,
    volumeUnit: 'shares',
    amount: 516867852,
    amountUnit: 'CNY',
    source: 'sina',
  };
  const tencent = {
    code: '600000',
    name: '浦发银行',
    price: 10.41,
    volume: 494765,
    volumeUnit: 'hands',
    amount: 51686.7852,
    amountUnit: 'wanCNY',
    source: 'tencent',
  };
  const result = crossCheckDualSource(sina, tencent);
  assert.equal(result.state, 'ok');
  assert.equal(result.valid, true);
  assert.equal(result.success, false);
  assert.equal(result.evidence.a.volume.normalized, 49476486);
  assert.equal(result.evidence.b.volume.normalized, 49476500);
  assertNear(result.evidence.amountDiffYuan, 0, 1e-6);
});

test('双源深成指数正确单位通过，误标hands失败', () => {
  const sina = {
    code: '399001',
    name: '深证成指',
    price: 10722.548,
    volume: 52137751434,
    volumeUnit: 'shares',
    source: 'sina',
  };
  const tencent = {
    code: '399001',
    name: '深证成指',
    price: 10722.548,
    volume: 521377514,
    volumeUnit: 'hands',
    source: 'tencent',
  };

  assert.equal(crossCheckDualSource(sina, tencent).state, 'ok');

  const wrong = crossCheckDualSource(
    { ...sina, volumeUnit: 'hands' },
    tencent,
  );
  assert.equal(wrong.state, 'invalid');
  assert.ok(wrong.issues.some((item) => item.includes('股/手单位误标')));
});

test('双源额误标CNY失败，单位缺失为missing', () => {
  const base = {
    code: '600000',
    name: '浦发银行',
    price: 10.41,
    amount: 516867852,
    amountUnit: 'CNY',
  };
  const wrong = crossCheckDualSource(base, {
    ...base,
    amount: 51686.7852,
    amountUnit: 'CNY',
  });
  assert.equal(wrong.state, 'invalid');
  assert.ok(wrong.issues.some((item) => item.includes('元/万元误标')));

  const missing = crossCheckDualSource(
    {
      code: '600000',
      name: '浦发银行',
      price: 10.41,
      volume: 49476486,
    },
    {
      code: '600000',
      name: '浦发银行',
      price: 10.41,
      volume: 494765,
      volumeUnit: 'hands',
    },
  );
  assert.equal(missing.state, 'missing');
  assert.equal(missing.valid, false);
  assert.ok(missing.issues.some((item) => item.includes('不猜股/手')));
});

test('FD160名称非空且绑定roster', () => {
  const empty = single('FD160', (input) => {
    input.watchItems[0].name = '  ';
  });
  assert.equal(empty.state, 'invalid');

  const mismatch = single('FD160', (input) => {
    input.watchItems[0].name = '别的银行';
  });
  assert.equal(mismatch.state, 'invalid');
  assert.ok(mismatch.issues.some((item) => item.includes('roster')));
});

test('FD105缺价、null状态、空持仓和复算规则', () => {
  const missingPrice = single('FD105', (input) => {
    delete input.holdingsItems[0].price;
  });
  assert.equal(missingPrice.state, 'invalid');
  assert.ok(missingPrice.issues.some((item) => item.includes('整项null')));

  const incomplete = single('FD105', (input) => {
    input.holdingsSummary.market = null;
    input.holdingsSummary.valuationStatus = 'incomplete';
    delete input.holdingsItems[0].price;
  });
  assert.equal(incomplete.state, 'ok-null');
  assert.equal(incomplete.valid, true);

  const empty = single('FD105', (input) => {
    input.holdingsSummary.market = 0;
    input.holdingsItems = [];
  });
  assert.equal(empty.state, 'ok');
  assert.ok(empty.notes.some((item) => item.includes('空持仓')));

  const nonEmptyZero = single('FD105', (input) => {
    input.holdingsSummary.market = 0;
  });
  assert.equal(nonEmptyZero.state, 'invalid');

  const mismatch = single('FD105', (input) => {
    input.holdingsSummary.market = 9999;
  });
  assert.equal(mismatch.state, 'invalid');
  assert.equal(mismatch.evidence.recomputedMarket, 10410);
});

test('FD157三元绑定与null规则', () => {
  const noType = single('FD157', (input) => {
    delete input.pickReview.rows[0].priceType;
  });
  assert.equal(noType.state, 'missing');

  const latestOld = single('FD157', (input) => {
    input.pickReview.rows[0].priceType = 'latest';
  }, { ...ctx, tradeDay: '2026-12-19' });
  assert.equal(latestOld.state, 'stale');

  const frozen = single('FD157', (input) => {
    input.pickReview.rows[0].priceType = 'frozen-close';
  }, { ...ctx, tradeDay: '2026-12-19' });
  assert.equal(frozen.state, 'ok');
  assert.ok(frozen.notes.some((item) => item.includes('绑定day')));

  const nullPrice = single('FD157', (input) => {
    input.pickReview.rows[0].price = null;
    input.pickReview.rows[0].priceType = 'close';
  });
  assert.equal(nullPrice.state, 'ok-null');
  assert.equal(nullPrice.valid, true);
});

test('FD138空数组、日期不一致和量单位缺失', () => {
  const empty = single('FD138', (input) => {
    input.indices = [];
  });
  assert.equal(empty.state, 'missing');

  const dates = single('FD138', (input) => {
    input.indices.push({
      ...structuredClone(indexSH),
      key: 'sz399001',
      name: '深证成指',
      price: 10722.548,
      prevClose: 10813.229,
      date: '2026-12-17',
      volume: 52137751434,
      volumeUnit: 'shares',
    });
  });
  assert.equal(dates.state, 'invalid');
  assert.ok(dates.issues.some((item) => item.includes('date不一致')));

  const noUnit = single('FD138', (input) => {
    delete input.indices[0].volumeUnit;
  });
  assert.equal(noUnit.state, 'missing');
  assert.equal(noUnit.evidence.rows[0].volume.normalized, null);
});

test('quote latest过期，close旧日不因年龄过期', () => {
  const latest = single('FD182', (input) => {
    input.pools.FD182.items[0].currentCardObservation.quote = quote('600000', {
      priceType: 'latest',
      at: now - 20000,
    });
  });
  assert.equal(latest.state, 'stale');
  assert.match(latest.text, /已过期/);

  const close = single('FD182', (input) => {
    input.pools.FD182.items[0].currentCardObservation.quote = quote('600000', {
      priceType: 'close',
      at: now - 86400000 * 30,
      tradeDay: '2026-11-18',
    });
  });
  assert.equal(close.state, 'ok');
  assert.ok(close.notes.some((item) => item.includes('收盘价日级')));
});

test('聚合优先级invalid高于missing和stale', () => {
  const row = single('FD182', (input) => {
    input.pools.FD182.items = [
      {
        code: '600000',
        currentCardObservation: {
          quote: quote('000001'),
        },
      },
      {
        code: '600000',
        currentCardObservation: {},
      },
      {
        code: '600000',
        currentCardObservation: {
          quote: quote('600000', {
            priceType: 'latest',
            at: now - 60000,
          }),
        },
      },
    ];
  });
  assert.equal(row.state, 'invalid');
  assert.deepEqual(row.counts, {
    total: 3,
    ok: 0,
    okNull: 0,
    missing: 1,
    invalid: 1,
    stale: 1,
  });
});

test('空input九行全missing', () => {
  const rows = adaptWire08({}, { now, tradeDay });
  assert.equal(rows.length, 9);
  rows.forEach((row) => {
    assert.equal(row.state, 'missing');
    assert.equal(row.valid, false);
    assert.equal(row.success, false);
    assert.equal(row.text, '—');
  });

  const summary = summarizeWire08(rows);
  assert.deepEqual(summary.counts, {
    total: 9,
    ok: 0,
    okNull: 0,
    missing: 9,
    invalid: 0,
    stale: 0,
  });
});
