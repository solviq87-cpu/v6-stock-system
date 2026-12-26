// 07下一波：ScanExecutor 真实 fetchBatch 桥 + 正式入口接线回归。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createScanFetchBatch, createScanCoreBridge }
  from '../public/nova/muse-scan-core-bridge.mjs';

const DAY = '2026-12-18';
const AT = Date.parse(`${DAY}T15:00:00+08:00`);
const sinaText = keys => keys.map(k => {
  const f = ['Name', 10, 10, 10, 10.1, 9.9, 10, 10, 10000, 100000,
    ...Array(20).fill(0), DAY, '15:00:00', '00'];
  return `hq_str_${k}="${f.join(',')}";`;
}).join('\n');
const sinaFetch = async url => {
  const keys = String(url).split('list=')[1].split(',');
  const buf = new TextEncoder().encode(sinaText(keys));
  return { ok: true, status: 200, headers: { get: () => null },
    arrayBuffer: async () => buf.buffer };
};

test('fetchBatch:腾讯经供数层过滤串日/拒绝/串股,新浪备源批量如实标源', async () => {
  const supply = { quoteBatch: async (codes, opts) => {
    assert.equal(opts.failover, false); // 调度层切备,不叠供数failover
    assert.equal(opts.crosscheck, false);
    return { status: 'ok', snapshot: { ok: false, state: 'undetermined' }, rows: [
      { code: '600000', price: 10, date: DAY, time: '15:00:00', at: AT, source: 'tencent' },
      { code: '600001', price: 10, date: '2026-12-17', time: '15:00:00', at: AT - 86400000, source: 'tencent' },
      { code: '600002', price: -1, date: DAY, time: '15:00:00', at: AT, source: 'tencent' },
      { code: '000001', price: 10, date: DAY, time: '15:00:00', at: AT, source: 'tencent' },
    ] };
  } };
  const fb = createScanFetchBatch({ supply, fetchImpl: sinaFetch,
    targetDayFn: () => DAY });
  const t = await fb({ source: 'tencent', codes: ['600000', '600001', '600002'] });
  assert.deepEqual(t.map(r => r.code), ['600000']);
  assert.equal(t[0].source, 'tencent'); assert.equal(t[0].quoteAt, AT);
  const s = await fb({ source: 'sina', codes: ['600000', '000001'] });
  assert.deepEqual(s.map(r => r.code).sort(), ['000001', '600000']);
  assert.ok(s.every(r => r.source === 'sina' && r.at === AT && r.price === 10));
  await assert.rejects(() => fb({ source: 'eastmoney', codes: ['600000'] }),
    /unknown-scan-source/);
});

test('扫描桥:全市场分片增量入库存,空批切新浪补缺,快照/wired如实', async () => {
  let t = AT; let first = true; const shardSizes = [];
  const supply = { quoteBatch: async codes => {
    if (first) { first = false; return { status: 'missing', rows: [] }; }
    return { status: 'ok', rows: codes.map(code => ({ code, price: 10,
      date: DAY, time: '15:00:00', at: AT, source: 'tencent' })) };
  } };
  const bridge = createScanCoreBridge({ supply, fetchImpl: sinaFetch,
    targetDayFn: () => DAY, nowFn: () => t,
    sleepFn: async ms => { t += ms; },
    onShard: rec => shardSizes.push(rec.rows.length) });
  const codes = Array.from({ length: 450 },
    (_, i) => String(600000 + i));
  const started = bridge.startFullRound(codes,
    { rosterLabel: 'test-roster' });
  assert.equal(started.started, true);
  assert.equal(bridge.startFullRound(codes).started, false); // 在途不重复
  const round = await bridge.inFlight;
  assert.equal(round.complete, true);
  assert.equal(round.scanned, 450);
  assert.ok(shardSizes.length >= 3); // 哪批先回先发布,不等凑齐
  const snap = bridge.snapshot({ code: '600000', now: AT + 5000 });
  assert.equal(snap.stored, 450);
  assert.equal(snap.eligible, 450); // 源时点15秒内
  assert.equal(snap.selected.gate.canSignal, true);
  assert.equal(snap.lastRound.rosterLabel, 'test-roster(非权威全名册)'); // 06:非权威强制标注
  const stale = bridge.snapshot({ code: '600000', now: AT + 60000 });
  assert.equal(stale.eligible, 0); // 过期未判定不产信号
  assert.equal(stale.selected.gate.verdict, '未判定');
  assert.match(bridge.wiredLine({ code: '600000', now: AT }),
    /scanExecutor:.*库存450只.*应扫450 实扫450/);
  assert.equal(bridge.startFullRound([]).reason, 'roster-empty');
});

test('正式入口接线:live 建桥单例共用调度器,核心链后台开轮+wired行', () => {
  const live = readFileSync(new URL('../public/nova/muse-live.html',
    import.meta.url), 'utf8');
  assert.match(live, /createScanCoreBridge\(\{ supply: coreMarketSupply/);
  assert.match(live, /scheduler: coreMarketScheduler/);
  assert.match(live, /coreScanBridge\.startAuthoritativeRound\(\s*\{ fallbackCodes: Object\.keys\(rosterFromFetched/); // 07:腾讯名册优先,页面回退
  assert.match(live, /coreScanBridge\.wiredLine\(\{ code, now \}\)/);
  assert.match(live, /非权威全名册/); // 名册范围不冒充全市场
});
