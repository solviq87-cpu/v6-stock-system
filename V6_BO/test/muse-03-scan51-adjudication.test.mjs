import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScan51Packet, SCAN51_LAST_STEP8,
  SCAN51_BACKEND8 }
  from '../public/nova/muse-03-scan51-adjudication.mjs';
import { runScanClosure }
  from '../public/nova/muse-03-scan-closure.mjs';

const HISTORY = {
  tradeDay: '2026-12-18',
  indices: [{ symbol: 'sh000001', code: '000001', name: '上证指数',
    price: 3619.74, prevClose: 3616.0424, date: '2026-12-18',
    time: '15:43:57' }],
  stocks: [{ symbol: 'sh600000', code: '600000', name: '浦发银行',
    price: 10.41, prevClose: 10.51, volume: 49476486,
    amount: 516867852, date: '2026-12-18', time: '15:34:58' }],
  ztPool: [{ c: '002045', n: '国光电器', p: 13460,
    zdp: 9.967320442199707, amount: 916563536, lbc: 3, fbt: 92500,
    zbc: 0, hybk: '消费电子' }],
  zbPool: [], klineCode: '600000',
  dayK: [{ day: '2026-12-18', open: '10.500', high: '10.570',
    low: '10.360', close: '10.410', volume: '49476486' }],
  roster: { '002045': '国光电器' },
};

test('51=裁决8+后端8+四池35，逐号唯一不销账', () => {
  const closure = runScanClosure({ history: HISTORY,
    scanRound: { expected: 4605, scanned: 4605, complete: true,
      rosterScope: 'tencent-aStock-board-not-full-market' } });
  const p = buildScan51Packet({ closure });
  assert.equal(p.total, 51);
  assert.equal(p.adjudication8.length, 8);
  assert.equal(p.backend8.length, 8);
  assert.equal(p.pool35External.length, 35);
  const ids = [...p.adjudication8, ...p.backend8,
    ...p.pool35External].map(x => x.id);
  assert.equal(new Set(ids).size, 51);
  assert.deepEqual(Object.keys(SCAN51_LAST_STEP8).sort(),
    p.adjudication8.map(x => x.id).sort());
  assert.deepEqual(Object.keys(SCAN51_BACKEND8).sort(),
    p.backend8.map(x => x.id).sort());
  assert.ok(p.pool35External.every(x => x.route && x.field
    && !x.complete));
  assert.deepEqual(p.trulyComplete, []);
  assert.equal(p.remaining326, 326);
  const fd173 = p.adjudication8.find(x => x.id === 'FD173');
  assert.equal(fd173.denominator.supplied, true);
  assert.ok(fd173.checklist.some(s => s.includes('自然交易时段')));
});

test('后端真值8：无fetched保持外部，fetched形状齐才组装', () => {
  const p0 = buildScan51Packet({});
  assert.deepEqual(p0.backendAssembled, []);
  assert.ok(p0.backend8.every(x => x.external
    === 'backend-fetched-response' && x.unlock.includes('fetched')));
  const p = buildScan51Packet({ backendSupply: {
    FD178: { sourceKind: 'fetched',
      payload: { items: [{ code: '600000' }], count: 1 } },
    FD182: { sourceKind: 'manual',
      payload: { items: [{ currentCardObservation:
        { quote: null } }] } },
    FD196: { sourceKind: 'fetched',
      payload: { items: [], count: 3 } },
    FD161: { sourceKind: 'fetched',
      payload: { items: [{ code: '600000',
        condition: { price: 10 } }] } },
  } });
  assert.deepEqual(p.backendAssembled.sort(), ['FD161', 'FD178']);
  assert.equal(p.backend8.find(x => x.id === 'FD182').assembled,
    false, 'manual 不升级为后端真值');
  assert.equal(p.backend8.find(x => x.id === 'FD196').assembled,
    false, 'count 矛盾不组装');
  assert.deepEqual(p.trulyComplete, []);
});
