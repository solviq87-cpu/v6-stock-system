import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WIRE07_IDS,
  normalizeRoute07,
  adaptPoolBoard07,
  dispatchWire07,
  wire07Offline
} from '../public/nova/muse-batch72-wire07.mjs';

const DAY = '2026-12-18';

function verdictOf(result, id) {
  return result.items.find(item => item.id === id)?.verdict;
}

test('normalizeRoute07仅做路径归一，不升级别名或大小写', () => {
  assert.deepEqual(normalizeRoute07('/api/quant-picks/'), {
    raw: '/api/quant-picks/',
    normalized: '/api/quant-picks',
    known: true,
    upgraded: false
  });

  assert.equal(normalizeRoute07('api//quant-picks?day=2026-12-18').normalized, '/api/quant-picks');
  assert.equal(normalizeRoute07('api//quant-picks?day=2026-12-18').known, true);
  assert.equal(normalizeRoute07('/api/quant-picks/#x').normalized, '/api/quant-picks');
  assert.equal(normalizeRoute07('/api/not-exists').known, false);
  assert.equal(normalizeRoute07('/API/quant-picks').known, false);
  assert.equal(normalizeRoute07('/api/learn').known, false);
  assert.equal(normalizeRoute07(123).normalized, null);
  assert.equal(normalizeRoute07(null).known, false);
  assert.equal(normalizeRoute07('/API/quant-picks').upgraded, false);
});

test('adaptPoolBoard07保留C03分母元数据，缺池不计零', () => {
  const adapted = adaptPoolBoard07({
    '/api/quant-picks': {
      rows: [{ code: '000001', name: '样本A' }],
      totalScanned: 321,
      tradeDate: DAY
    }
  }, 'view', { expectDay: DAY });

  const quant = adapted.input.c03Pools.find(item => item.pool === '量化发现');
  const auction = adapted.input.c03Pools.find(item => item.pool === '竞价引力');

  assert.equal(quant.totalScanned, 321);
  assert.equal(Object.prototype.hasOwnProperty.call(quant, 'reportedCount'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(quant, 'count'), false);
  assert.equal(Array.isArray(quant.rows), true);

  assert.equal(auction.rows, null);
  assert.notEqual(auction.state, 'zero-hit');

  const offline = wire07Offline({
    payloadByRoute: {
      '/api/quant-picks': {
        rows: [{ code: '000001' }],
        totalScanned: 321,
        tradeDate: DAY
      }
    },
    expectDay: DAY
  });

  // 七池名齐全但六池无数据：partial（如实降级），不得 complete。
  assert.equal(verdictOf(offline, 'C03'), 'partial');
  assert.equal(offline.summary.complete, 0);
});

test('adaptPoolBoard07拒绝归一后的路由碰撞且不合并', () => {
  const adapted = adaptPoolBoard07(new Map([
    ['/api/quant-picks', { rows: [{ code: '000001' }], totalScanned: 10 }],
    ['/api/quant-picks/', { rows: [{ code: '000002' }], totalScanned: 20 }]
  ]), 'view', { expectDay: DAY });

  assert.equal(adapted.routeCollisions.length, 1);
  assert.equal(adapted.routeCollisions[0].route, '/api/quant-picks');

  const quantBoard = adapted.rows.find(row => row.pool === '量化发现');
  const quantInput = adapted.input.c03Pools.find(row => row.pool === '量化发现');

  assert.equal(quantBoard?.rows ?? null, null);
  assert.equal(quantInput.rows, null);
});

test('EV08不从empty或missing推断运行状态，显式ran=false可判not-run', () => {
  const withoutRunFlags = adaptPoolBoard07({
    '/api/quant-picks': {
      rows: [],
      reportedCount: 0,
      tradeDate: DAY
    }
  }, 'view', { expectDay: DAY });

  assert.equal(withoutRunFlags.ev08ByPool['量化发现'].poolState, 'unknown');
  assert.equal(withoutRunFlags.ev08ByPool['量化发现'].verdict, 'gap');

  const explicitNotRun = adaptPoolBoard07({
    '/api/quant-picks': {
      rows: [],
      reportedCount: 0,
      tradeDate: DAY
    }
  }, 'view', {
    expectDay: DAY,
    ev08ByPool: {
      量化发现: {
        ran: false,
        judged: false,
        rowCount: 0
      }
    }
  });

  assert.equal(explicitNotRun.ev08ByPool['量化发现'].poolState, 'not-run');
  assert.equal(explicitNotRun.input.ev08.ran, false);

  // 审查回归：只有 ran=true、无 judged 不得升级为 zero-hit；
  // ran=false 却有行须保留 conflict，不被适配层重算掩盖。
  const ranOnly = adaptPoolBoard07({
    '/api/quant-picks': { rows: [], tradeDate: DAY }
  }, 'view', { expectDay: DAY, ev08ByPool: { 量化发现: { ran: true, rowCount: 0 } } });
  assert.equal(ranOnly.ev08ByPool['量化发现'].poolState, 'unknown');
  const ranFalseWithRows = adaptPoolBoard07({
    '/api/quant-picks': { rows: [{ code: '000001' }], tradeDate: DAY }
  }, 'view', { expectDay: DAY, ev08ByPool: { 量化发现: { ran: false, rowCount: 1 } } });
  assert.equal(ranFalseWithRows.ev08ByPool['量化发现'].poolState, 'conflict');
});

test('EV09读取归一后的学习回包，不从pool13借modelVersion且最高partial', () => {
  const learning = {
    modelVersion: 'offline-model-v1',
    learningProfileDay: DAY
  };

  const adapted = adaptPoolBoard07({
    '/api/learn-status/': learning,
    '/api/state': {
      snapshotDay: DAY,
      marketClock: { day: DAY },
      yierList: [],
      lianbanList: [],
      ztPre: [{ code: '000013', modelVersion: 'must-not-borrow' }],
      trendScan: [{ code: '000014' }],
      dashboard: { rows: [] }
    }
  }, 'view', { expectDay: DAY });

  assert.equal(adapted.input.ev09.learning, learning);
  assert.equal(adapted.input.ev09.learning.modelVersion, 'offline-model-v1');

  const noLearning = adaptPoolBoard07({
    '/api/state': {
      snapshotDay: DAY,
      marketClock: { day: DAY },
      yierList: [],
      lianbanList: [],
      ztPre: [{ code: '000013', modelVersion: 'pool-model' }],
      trendScan: [],
      dashboard: { rows: [] }
    }
  }, 'view', { expectDay: DAY });

  assert.equal(noLearning.input.ev09.learning, null);

  // 模拟 learning 载荷丢弃，不借模拟模型字段。
  const simLearning = adaptPoolBoard07({
    '/api/learn-status': { simulated: true, modelVersion: 'sim-v', learningProfileDay: DAY }
  }, 'view', { expectDay: DAY });
  assert.equal(simLearning.input.ev09.learning, null);

  const dispatched = dispatchWire07('EV09', {
    poolId: '13',
    modelVersion: 'offline-model-v1',
    learningProfileDay: DAY,
    pool13: { rows: [{ code: '000013' }] },
    pool14: { rows: [{ code: '000014' }] }
  });

  assert.notEqual(dispatched.verdict, 'complete');
  assert.equal(dispatched.acceptance, 'not-formally-accepted');
});

test('EV10不借系统精选行数，显式计数可完整核算', () => {
  const statePayload = {
    snapshotDay: DAY,
    marketClock: { day: DAY },
    yierList: [],
    lianbanList: [],
    ztPre: [],
    trendScan: [],
    dashboard: {
      rows: [{ code: '000001' }, { code: '000002' }]
    }
  };

  const absent = adaptPoolBoard07({
    '/api/state': statePayload
  }, 'view', { expectDay: DAY });

  assert.equal(absent.input.ev10, null);

  const explicit = {
    inputCount: 3,
    keptCount: 2,
    invalidatedCount: 1,
    inputCodes: ['000001', '000002', '000003'],
    keptCodes: ['000001', '000002'],
    invalidatedCodes: ['000003']
  };

  const present = adaptPoolBoard07({
    '/api/state': statePayload
  }, 'view', {
    expectDay: DAY,
    ev10: explicit
  });

  assert.equal(present.input.ev10, explicit);
  assert.equal(present.input.ev10.keptCount, 2);

  // 审查发现：EV10 必填 invalidatedCount 被 dispatch423 入口 gate
  // 信封词表误杀（batch71 已登记豁免待中央集成）。适配层不绕过
  // dispatch423、不升级：gapItem 直核 complete，但最终 conflict 并标注。
  const dispatched = dispatchWire07('EV10', explicit);
  assert.equal(dispatched.gapItem.verdict, 'complete');
  assert.equal(dispatched.verdict, 'conflict');
  assert.match(dispatched.gaps.join('\n'), /信封碰撞/);

  // 离线整包同理逐项隔离：EV10 直核 complete，其余四项照常核验不连带。
  const offline = wire07Offline({ ev10: explicit });
  assert.equal(verdictOf(offline, 'EV10'), 'complete');
  assert.equal(offline.items.length, 5);
  assert.match(offline.errors.join('\n'), /隔离/);

  // 模拟池只打 C03 一项，不连带其余四项全 gap。
  const sim = wire07Offline({
    payloadByRoute: {
      '/api/quant-picks': { simulated: true, rows: [{ code: '000001' }], tradeDate: DAY }
    },
    expectDay: DAY
  });
  assert.notEqual(verdictOf(sim, 'C03'), 'complete');
  assert.equal(sim.items[0].gapItem.items[0].state, 'simulated');
  assert.equal(sim.items[0].gapItem.items[0].dedup.rawCount, null);
  assert.equal(verdictOf(sim, 'EV09'), 'partial'); // 未被连带打成 gap
  assert.equal(sim.items.length, 5);
});

test('EV12查看角色保持forbidden空值，编辑角色可取得三组接力行', () => {
  const statePayload = {
    snapshotDay: DAY,
    marketClock: { day: DAY },
    yierList: [{
      code: '000005',
      sealedAmount: 5000000,
      promoted: true,
      sealVerified: true
    }],
    lianbanList: [{
      code: '000006',
      isSecondBoard: true,
      sealedAmount: 6000000,
      promoted: true,
      sealVerified: true
    }, {
      code: '000007',
      isSecondBoard: false,
      sealedAmount: 7000000,
      promoted: true,
      sealVerified: true
    }],
    ztPre: [],
    trendScan: [],
    dashboard: { rows: [] }
  };

  const viewed = adaptPoolBoard07({
    '/api/state': statePayload
  }, 'view', { expectDay: DAY });

  assert.equal(viewed.input.ev12['05'].rows, null);
  assert.equal(viewed.input.ev12['05'].rowCount, null);
  assert.equal(viewed.input.ev12['06'].rows, null);
  assert.equal(viewed.input.ev12['07'].rows, null);

  const edited = adaptPoolBoard07({
    '/api/state': statePayload
  }, 'edit', { expectDay: DAY });

  assert.equal(Array.isArray(edited.input.ev12['05'].rows), true);
  assert.equal(Array.isArray(edited.input.ev12['06'].rows), true);
  assert.equal(Array.isArray(edited.input.ev12['07'].rows), true);
  assert.equal(edited.input.ev12['06'].rows.length, 1);
  assert.equal(edited.input.ev12['06'].rows[0].code, '000006');
  assert.equal(edited.input.ev12['07'].rows.length, 2);

  const checked = dispatchWire07('EV12', {
    poolId: '05',
    code: '000005',
    sealedAmount: 5000000,
    promoted: true,
    sealVerified: true
  });

  assert.ok(['complete', 'partial'].includes(checked.verdict));
  assert.equal(checked.acceptance, 'not-formally-accepted');
});

test('dispatchWire07执行更严合并并拒绝未知标识和计数冲突', () => {
  const poolStateOnly = dispatchWire07('EV08', {
    poolId: '01',
    rowCount: 0,
    poolState: 'zero-hit'
  });

  assert.equal(poolStateOnly.verdict, 'gap');
  assert.equal(poolStateOnly.state, 'missing');
  assert.match(poolStateOnly.gaps.join('\n'), /poolState|ran\/judged/);

  const unknown = dispatchWire07('UNKNOWN', null);
  assert.equal(unknown.state, 'rejected');
  assert.equal(unknown.verdict, 'gap');

  const conflict = dispatchWire07('EV10', {
    inputCount: 10,
    keptCount: 8,
    invalidatedCount: 1
  });

  assert.equal(conflict.verdict, 'conflict');
  assert.equal(conflict.state, 'rejected');

  const ev09 = dispatchWire07('EV09', {
    poolId: '13',
    modelVersion: 'offline-v1',
    learningProfileDay: DAY,
    pool13: { rows: [{ code: '000013' }] },
    pool14: { rows: [{ code: '000014' }] }
  });

  assert.notEqual(ev09.verdict, 'complete');
  assert.equal(ev09.acceptance, 'not-formally-accepted');
});

test('wire07Offline空输入与异常输入均不抛且保留p1a缺口', () => {
  const empty = wire07Offline();

  assert.equal(empty.total, 5);
  assert.equal(empty.unverifiedRealPayload, 5);
  assert.equal(empty.summary.complete, 0);
  assert.deepEqual(empty.items.map(item => item.id), WIRE07_IDS);
  assert.ok(empty.items.every(item => item.m03Verdict === 'gap'));
  assert.equal(empty.acceptance, 'not-formally-accepted');

  const cycle = {};
  cycle.self = cycle;

  const throwing = {};
  Object.defineProperty(throwing, 'payloadByRoute', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    }
  });
  Object.defineProperty(throwing, 'dispatchPayloads', {
    enumerable: true,
    get() {
      throw new Error('dispatch getter boom');
    }
  });
  throwing.cycle = cycle;

  assert.doesNotThrow(() => wire07Offline(throwing));
  const degraded = wire07Offline(throwing);
  assert.equal(degraded.total, 5);
  assert.equal(degraded.items.length, 5);
  assert.ok(degraded.errors.length > 0);

  assert.doesNotThrow(() => wire07Offline(new Set([cycle])));
  assert.doesNotThrow(() => adaptPoolBoard07('bad-input', null));
  assert.doesNotThrow(() => dispatchWire07('EV10', cycle));
});
