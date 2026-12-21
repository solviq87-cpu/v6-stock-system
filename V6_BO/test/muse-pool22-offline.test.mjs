import test from 'node:test';
import assert from 'node:assert/strict';
import { poolBoard, POOL_DEFS } from '../public/nova/muse-wiring-shell.mjs';

// 并行线E：22池离线逻辑核对（2026-12-19 周六）
const DAY = '2026-12-18';
const byId = (pb, id) => pb.find(p => p.id === id);

test('POOL_DEFS 恰22池且 id/pool 名唯一', () => {
  assert.equal(POOL_DEFS.length, 22);
  assert.equal(new Set(POOL_DEFS.map(d => d.id)).size, 22);
  assert.equal(new Set(POOL_DEFS.map(d => d.pool)).size, 22);
});

test('route池仅candidates回包不得误报真实空池', () => {
  const pb = poolBoard({
    '/api/quant-picks': { snapshotDay: DAY, candidates: [{ code: '600000' }] },
    '/api/v6/matches': { snapshotDay: DAY, candidates: [{ code: '600001' }, { code: '600002' }] },
    '/api/auction-resonance': { snapshotDay: DAY, rows: [], candidates: [{ code: '600003' }] },
    '/api/intraday-strong': { snapshotDay: DAY, candidates: [] },
  }, 'edit', { expectDay: DAY });
  assert.equal(byId(pb, 'quant').state, 'ready');
  assert.equal(byId(pb, 'quant').count, 1);
  assert.equal(byId(pb, 'matches').count, 2);
  assert.equal(byId(pb, 'auction').count, 1);
  assert.equal(byId(pb, 'intraday').state, 'missing'); // 缺少运行及判定回执
  assert.equal(byId(pb, 'intraday').count, null);
  const judged=poolBoard({'/api/intraday-strong':{snapshotDay:DAY,items:[],count:0,
    ran:true,judged:true,completeForScope:true}},'edit',{expectDay:DAY});
  assert.equal(byId(judged,'intraday').state,'empty');
  assert.equal(byId(judged,'intraday').count,0);
  const bad = poolBoard({
    '/api/shortline': { snapshotDay: DAY, candidates: [{ code: '600000', revoked: true }] },
  }, 'edit', { expectDay: DAY });
  assert.equal(byId(bad, 'shortline').state, 'error'); // 全坏不误报 empty
  assert.equal(byId(bad, 'shortline').count, null);
});

test('state池无行数组结构不得误报真实空池', () => {
  const pb = poolBoard({ '/api/state': {
    snapshotDay: DAY, marketClock: { day: DAY },
    trendPool: { count: 3 }, ztPre: 'oops', trendScan: { rows: [] },
    steadyUp: [], smallyang: { candidates: [{ code: '600000' }] },
    dashboard: { pool: { count: 9 } },
  } }, 'edit', { expectDay: DAY });
  assert.equal(byId(pb, 'trend').state, 'missing');
  assert.equal(byId(pb, 'trend').count, null);
  assert.equal(byId(pb, 'ztpre').state, 'missing');
  assert.equal(byId(pb, 'scan').state, 'empty');
  assert.equal(byId(pb, 'steady').state, 'empty');
  assert.equal(byId(pb, 'smallyang').state, 'ready');
  assert.equal(byId(pb, 'ranked').state, 'missing');
});

test('limits池日期旧于期望日判stale、无池日期判missing', () => {
  const mk = meta => poolBoard({ '/api/state': {
    snapshotDay: DAY, marketClock: { day: DAY },
    ztReviewPool: [{ code: '600001' }], ztReviewPoolMeta: meta,
  } }, 'edit', { expectDay: DAY });
  assert.equal(byId(mk({ tradeDate: '2026-12-10' }), 'limits').state, 'stale');
  assert.equal(byId(mk({ tradeDate: '2026-12-10' }), 'limits').count, null);
  assert.equal(byId(mk(null), 'limits').state, 'missing');
  assert.equal(byId(mk({ tradeDate: DAY }), 'limits').state, 'ready');
});

test('state类池返回tradeDate供核心链展示', () => {
  const pb = poolBoard({ '/api/state': {
    snapshotDay: DAY, marketClock: { day: DAY },
    trendPool: [{ code: '600000' }],
    dashboard: { rows: [{ code: '600000', focused: true }] },
  } }, 'edit', { expectDay: DAY });
  assert.equal(byId(pb, 'trend').tradeDate, DAY);
  assert.equal(byId(pb, 'ranked').tradeDate, DAY);
  assert.equal(byId(pb, 'focused').tradeDate, DAY);
});
