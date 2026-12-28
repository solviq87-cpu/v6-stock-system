// 同花顺扶摇适配器离线测试: 合成回包按官方文档字段构造,
// 非真实 Key 回包验收;盘中延迟/额度/批量上限仍待真实账号验证。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFuyaoEnvelope, parseFuyaoSnapshot, parseFuyaoBoardSnapshot,
  parseFuyaoLimitUpPool, fetchFuyao, FUYAO_LIMITS }
  from '../public/nova/muse-source-fuyao.mjs';

const NOW = Date.UTC(2026, 11, 19, 2, 0, 0); // 10:00 Asia/Shanghai
const env = data => ({ code: 0, message: 'success', request_id: 'r1', data });
const snapRow = (thscode, over = {}) => ({ thscode, ticker: thscode.slice(0, 6),
  last_price: 10.5, price_change: 0.5, price_change_ratio_pct: 5,
  open_price: 10.1, high_price: 10.6, low_price: 10, prev_price: 10,
  volume: 123456, turnover: 1290000, ...over });

test('信封: 2001/2003未认证、2004端内、4001限流、3002未就绪均未判定', () => {
  for (const code of [2001, 2003, 2004, 4001, 3002, 5001]) {
    const r = parseFuyaoEnvelope({ code, message: 'x', data: null });
    assert.equal(r.status, 'undetermined', String(code));
  }
  // 无 Key 公开端点实测回包形态
  assert.equal(parseFuyaoEnvelope(
    '{"code":2003,"message":"Missing X-api-key","data":null}').status,
    'undetermined');
  assert.match(parseFuyaoEnvelope({ code: 4001, message: 'daily_limited' }).note,
    /daily-limited/);
  assert.equal(parseFuyaoEnvelope({ code: 1002 }).status, 'invalid');
  assert.equal(parseFuyaoEnvelope({ code: 0, data: null }).status, 'invalid');
  assert.equal(parseFuyaoEnvelope('not-json').status, 'invalid');
});

test('快照: 字段/单位/厂商计算标注,缺失保持null不填零', () => {
  const r = parseFuyaoSnapshot(env({ timestamp: NOW - 3000, total: 2,
    item: [snapRow('600519.SH'), snapRow('000001.SZ',
      { last_price: null, volume: null })] }),
    { expected: ['600519.SH', '000001.SZ'], now: NOW, maxAgeMs: 15000 });
  assert.equal(r.status, 'ok'); assert.equal(r.ageMs, 3000);
  assert.equal(r.rows[0].volumeShares, 123456); // 股,非手
  assert.equal(r.rows[0].kind, 'vendor-calculated');
  assert.equal(r.rows[1].lastPrice, null); assert.equal(r.rows[1].usable, false);
  assert.ok(r.rows[1].missingFields.includes('lastPrice'));
});

test('快照: 缺代码/无时点/空结果未判定,串股与重复invalid,过期stale', () => {
  const base = { timestamp: NOW, total: 1, item: [snapRow('600519.SH')] };
  assert.equal(parseFuyaoSnapshot(env(base),
    { expected: ['600519.SH', '000001.SZ'], now: NOW }).status, 'undetermined');
  assert.equal(parseFuyaoSnapshot(env({ ...base, timestamp: null }),
    { now: NOW }).status, 'undetermined');
  assert.equal(parseFuyaoSnapshot(env({ timestamp: NOW, item: [] }),
    { now: NOW }).status, 'undetermined');
  assert.equal(parseFuyaoSnapshot(env({ timestamp: NOW,
    item: [snapRow('600519.SH'), snapRow('600519.SH')] }),
    { now: NOW }).status, 'invalid');
  assert.equal(parseFuyaoSnapshot(env({ timestamp: NOW,
    item: [{ ...snapRow('600519.SH'), ticker: '000001' }] }),
    { now: NOW }).status, 'invalid');
  assert.equal(parseFuyaoSnapshot(env({ ...base, timestamp: NOW - 60000 }),
    { now: NOW, maxAgeMs: 15000 }).status, 'stale');
});

test('板块快照: .TI 板块可解析,个股后缀混入invalid', () => {
  const r = parseFuyaoBoardSnapshot(env({ timestamp: NOW, total: 1,
    item: [snapRow('886042.TI', { last_price: 1234.5 })] }),
    { expected: ['886042.TI'], now: NOW });
  assert.equal(r.status, 'ok'); assert.equal(r.rows[0].thscode, '886042.TI');
  // .SH 既可是交易所指数也可是个股,须靠 expected 消歧;北交所码必 invalid
  assert.equal(parseFuyaoBoardSnapshot(env({ timestamp: NOW,
    item: [snapRow('600519.SH')] }),
    { expected: ['886042.TI'], now: NOW }).status, 'invalid');
  assert.equal(parseFuyaoBoardSnapshot(env({ timestamp: NOW,
    item: [snapRow('430001.BJ')] }), { now: NOW }).status, 'invalid');
});

test('涨停池: 封单额/连板/涨停时间厂商计算,缺封单null,分页完整性', () => {
  const r = parseFuyaoLimitUpPool(env({ timestamp: NOW,
    pagination: { total: 51, pages: 2, size: 50, page: 1 },
    item: [{ thscode: '603986.SH', ticker: '603986', name: '示例',
      is_st: false, last_price: 11, price_change_ratio_pct: 10,
      limit_up_time: '09:34', limit_up_reason: null,
      continue_day_text: '2连板', continue_day_cnt: 2,
      seal_money: 123456789.12, max_seal_money: 234567890.12 },
    { thscode: '000001.SZ', ticker: '000001', name: '示例二',
      last_price: 11, price_change_ratio_pct: 10, limit_up_time: '10:01',
      continue_day_cnt: 1, seal_money: null, max_seal_money: null }] }),
    { now: NOW });
  assert.equal(r.status, 'ok'); assert.equal(r.complete, false);
  assert.equal(r.rows[0].sealMoneyCny, 123456789.12);
  assert.equal(r.rows[0].kind, 'vendor-calculated');
  assert.equal(r.rows[1].sealMoneyCny, null); // 不填零
  assert.ok(r.rows[1].missingFields.includes('sealMoneyCny'));
  assert.equal(parseFuyaoLimitUpPool(env({ timestamp: NOW,
    pagination: { total: 1, pages: 1, size: 201, page: 1 }, item: [] }),
    { now: NOW }).status, 'invalid'); // size 上限200
});

test('fetch: 缺Key不发请求,端内主力路径拒绝,有Key只进请求头', async () => {
  let calls = 0;
  const fake = async (url, opts) => { calls++;
    assert.ok(!url.includes('SECRET')); assert.equal(opts.headers['X-api-key'], 'SECRET');
    return { ok: true, status: 200,
      text: async () => JSON.stringify(env({ timestamp: NOW, item: [] })) }; };
  assert.equal((await fetchFuyao('/api/a-share/prices/snapshot',
    { thscodes: '600519.SH' }, { fetchImpl: fake })).status, 'undetermined');
  assert.equal(calls, 0);
  assert.equal((await fetchFuyao('/api/a-share/capital-flow/intraday',
    {}, { apiKey: 'SECRET', fetchImpl: fake })).status, 'undetermined');
  assert.equal(calls, 0); // 主力分钟端内专用,不绕
  const ok = await fetchFuyao('/api/a-share/prices/snapshot',
    { thscodes: '600519.SH' }, { apiKey: 'SECRET', fetchImpl: fake });
  assert.equal(ok.status, 'ok'); assert.equal(calls, 1);
  assert.ok(!JSON.stringify(ok).includes('SECRET'));
});

test('官方上限如实: 历史批量10/涨停页200,快照批量与额度未公布为null', () => {
  assert.equal(FUYAO_LIMITS.historicalBatchMax, 10);
  assert.equal(FUYAO_LIMITS.limitUpPoolPageMax, 200);
  assert.equal(FUYAO_LIMITS.snapshotExplicitBatchMax, null);
  assert.equal(FUYAO_LIMITS.dailyQuota, null);
  assert.equal(FUYAO_LIMITS.freeQuota, null);
});
