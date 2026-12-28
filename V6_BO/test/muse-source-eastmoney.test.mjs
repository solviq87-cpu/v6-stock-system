// 离线测试：node --test muse-source-eastmoney.test.mjs
// 全部用注入的假 fetch，不发真实请求（真实小量验证见适配器文件头与任务报告）。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EASTMONEY_HOSTS,
  EastMoneyUnavailableError,
  unavailableResult,
  codeToSecid,
  parseClist,
  parseFundFlow,
  parseStockChanges,
  parseBoardChanges,
  BOARD_ZJL_UNIT,
  reconcileBoardZjlUnit,
  applyBoardZjlReconciliation,
  parseDt,
  createEastMoneyClient,
} from '../public/nova/muse-source-eastmoney.mjs';

const jsonResp = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

test('hosts: only canonical three, no numbered mirror / push2delay evasion', () => {
  assert.deepEqual(Object.values(EASTMONEY_HOSTS).sort(), [
    'https://push2.eastmoney.com',
    'https://push2ex.eastmoney.com',
    'https://push2his.eastmoney.com',
  ]);
});

test('codeToSecid: SH/SZ inferred, BJ refused rather than guessed', () => {
  assert.equal(codeToSecid('600519'), '1.600519');
  assert.equal(codeToSecid('300750'), '0.300750');
  assert.throws(() => codeToSecid('920097'), /explicit secid/);
});

test('clist parse: units, missing -> null (never 0), f22 window uncalibrated', () => {
  const { total, rows } = parseClist({
    data: {
      total: 5582,
      diff: [{
        f12: '600519', f14: '贵州茅台', f13: 1, f2: 1516.44, f3: 2.02, f5: 12345,
        f6: 1.8e9, f10: 1.23, f11: 0.45, f22: 0.67, f62: -137194160, f184: -2.72,
        f66: 11150688, f72: -148344848, f78: '-', f84: '--', f9: '-',
      }],
    },
  });
  assert.equal(total, 5582);
  const r = rows[0];
  assert.equal(r.volumeHands, 12345); // 手
  assert.equal(r.amountYuan, 1.8e9); // 元
  assert.equal(r.fiveMinPct, 0.45);
  assert.equal(r.speedPct, 0.67);
  assert.equal(r.speedWindow, 'uncalibrated');
  assert.equal(r.mainNetYuan, -137194160);
  assert.equal(r.mediumNetYuan, null);
  assert.equal(r.smallNetYuan, null);
  assert.equal(r.peDynamic, null);
  assert.ok(r.vendorCalculated.includes('f22'));
});

test('clist parse: data.diff missing throws unavailable, not empty list', () => {
  assert.throws(() => parseClist({ data: null }), EastMoneyUnavailableError);
  assert.throws(() => parseClist({ data: {} }), EastMoneyUnavailableError);
});

test('fund flow daily: column order, yuan/%, main = large + super (vendor calc)', () => {
  // 2026-12-18 贵州茅台真实回包行（周末小量验证样本）
  const { rows } = parseFundFlow({
    data: {
      code: '600519', name: 'XD贵州茅',
      klines: ['2026-12-18,-137194160.0,-98481.0,137292640.0,-148344848.0,11150688.0,-2.72,-0.00,2.72,-2.94,0.22,1516.44,2.02,0.00,0.00'],
    },
  });
  const r = rows[0];
  assert.equal(r.time, '2026-12-18');
  assert.equal(r.mainNetYuan, r.largeNetYuan + r.superLargeNetYuan);
  assert.ok(Math.abs(r.smallNetYuan + r.mediumNetYuan + r.mainNetYuan) <= 2); // 厂商舍入差 1 元
  assert.equal(r.mainNetPct, -2.72);
  assert.equal(r.close, 1516.44);
  assert.equal(r.pct, 2.02);
  assert.equal(r.columnsPresent, 15);
  assert.equal(r.vendorCalculated, true);
});

test('fund flow minute: 6-column rows, pct columns null not zero', () => {
  const { rows } = parseFundFlow({
    data: { code: '600519', klines: ['2026-12-18 14:59,1000,200,300,-400,1400'] },
  });
  assert.equal(rows[0].mainNetYuan, 1000);
  assert.equal(rows[0].superLargeNetYuan, 1400);
  assert.equal(rows[0].mainNetPct, null);
  assert.equal(rows[0].close, null);
});

test('stock changes: tm HHMMSS, type label, info kept raw, unknown type -> null label', () => {
  const { total, asOf, rows } = parseStockChanges({
    data: {
      tc: 1589,
      allstock: [
        { tm: 144712, c: '000045', m: 0, n: '深纺织Ａ', t: 8201, i: '0.039581,8.93000,0.039581' },
        { tm: 93001, c: '600519', m: 1, n: '贵州茅台', t: 9999, i: 'x' },
      ],
    },
  });
  assert.equal(total, 1589);
  assert.equal(asOf, null); // 该接口不带 dt，不臆造日期
  assert.equal(rows[0].time, '14:47:12');
  assert.equal(rows[0].typeLabel, '火箭发射');
  assert.deepEqual(rows[0].infoParts, [0.039581, 8.93, 0.039581]);
  assert.equal(rows[1].time, '09:30:01');
  assert.equal(rows[1].typeLabel, null);
});

test('board changes: new fields, dt asOf, zjl wan-yuan reconciled to yuan, distribution', () => {
  const { total, asOf, rows } = parseBoardChanges({
    data: {
      dt: 20261218150000, tc: 1069,
      allbk: [{
        c: 'BK0596', m: 90, n: '融资融券', u: '-0.86', zjl: -3556528.128, ct: 6110,
        ms: { c: '920097', m: 0, n: 'N泓毅', t: 8194 },
        ydl: [{ t: 8201, ct: 956 }, { t: 64, ct: 646 }],
      }],
    },
  });
  assert.equal(total, 1069);
  assert.equal(asOf, '2026-12-18T15:00:00+08:00');
  assert.equal(rows[0].pctRaw, -0.86);
  assert.equal(rows[0].pct, -0.86); // %
  assert.equal(rows[0].mainNetRaw, -3556528.128); // 万元
  assert.equal(rows[0].mainNetWanYuan, -3556528.128);
  assert.equal(rows[0].mainNetYuan, -3556528.128 * 10000);
  assert.equal(rows[0].mainNetUnit, 'wan-yuan');
  assert.equal(rows[0].mainNetScaleToYuan, 10000);
  assert.equal(rows[0].unitStatus, 'reconciled-2026-12-19');
  assert.equal(rows[0].changeCount, 6110);
  assert.equal(rows[0].topStock.name, 'N泓毅');
  assert.equal(rows[0].distribution[0].typeLabel, '火箭发射');
  assert.equal(rows[0].distribution[1].typeLabel, null); // 64 未核实不臆测
  assert.equal(parseDt('bad'), null);
});

test('board changes: legacy field names still parse', () => {
  const { rows } = parseBoardChanges({
    data: { tc: 1, allbk: [{ bkn: '银行', bkz: 1.2, bkj: 345, bkc: 7, bkdf: { a: 1 } }] },
  });
  assert.equal(rows[0].boardName, '银行');
  assert.equal(rows[0].mainNetRaw, 345);
  // 旧字段 bkj 未参与单位对账：不套用万元换算，元值保持 null 不冒充
  assert.equal(rows[0].mainNetYuan, null);
  assert.equal(rows[0].mainNetUnit, 'unknown');
  assert.equal(rows[0].unitStatus, 'unreconciled-legacy-field');
});

test('zjl unit evidence: 2026-12-18 twelve boards, zjl wan-yuan vs clist f62 yuan', () => {
  assert.equal(BOARD_ZJL_UNIT.rawUnit, 'wan-yuan');
  assert.equal(BOARD_ZJL_UNIT.scaleToYuan, 10000);
  assert.equal(BOARD_ZJL_UNIT.evidence.length, 12);
  const boardRows = BOARD_ZJL_UNIT.evidence.map(([boardCode, boardName, zjl, , pct]) =>
    ({ boardCode, boardName, mainNetRaw: zjl, pct }));
  const refs = BOARD_ZJL_UNIT.evidence.map(([boardCode, , , yi, pct]) =>
    ({ code: boardCode, mainNetYuan: yi * 1e8, pct }));
  const r = reconcileBoardZjlUnit(boardRows, refs, { tolerance: 0.002 });
  assert.equal(r.status, 'reconciled');
  assert.equal(r.matched, 12);
  assert.ok(r.maxRelError < 0.002, `maxRelError=${r.maxRelError}`);
  assert.ok(Math.abs(r.medianRatio - 10000) / 10000 < 0.002);
});

test('zjl reconcile guard: wrong scale -> conflicting, yuan stripped, raw kept', () => {
  const rows = parseBoardChanges({
    data: { tc: 3, allbk: [
      { c: 'BK0001', n: '甲', u: '1.0', zjl: 20000, ct: 1 },
      { c: 'BK0002', n: '乙', u: '-1.0', zjl: -30000, ct: 1 },
      { c: 'BK0003', n: '丙', u: '0.5', zjl: 40000, ct: 1 },
    ] },
  }).rows;
  const refs = rows.map((r) => ({ code: r.boardCode, mainNetYuan: r.mainNetRaw * 1000, pct: r.pct }));
  const rec = reconcileBoardZjlUnit(rows, refs);
  assert.equal(rec.status, 'conflicting');
  assert.equal(rec.medianRatio, 1000);
  const applied = applyBoardZjlReconciliation(rows, rec);
  assert.equal(applied[0].mainNetYuan, null);
  assert.equal(applied[0].mainNetRaw, 20000);
  assert.equal(applied[0].unitStatus, 'conflicting-with-reference');
  assert.equal(rows[0].mainNetYuan, 20000 * 10000);
});

test('zjl reconcile guard: insufficient matches and pct mismatch do not judge unit', () => {
  const rows = [1, 2, 3].map((i) => ({
    boardCode: `BK000${i}`, mainNetRaw: 20000, pct: 1.0,
    mainNetYuan: 2e8, unitStatus: 'reconciled-2026-12-19',
  }));
  const refs = [
    { code: 'BK0001', mainNetYuan: 2e8, pct: 1.0 },
    { code: 'BK0002', mainNetYuan: 2e8, pct: 3.5 },
    { code: 'BK0003', mainNetYuan: null, pct: 1.0 },
  ];
  const rec = reconcileBoardZjlUnit(rows, refs);
  assert.equal(rec.status, 'insufficient-matches');
  assert.equal(rec.matched, 1);
  assert.deepEqual(rec.rejected.map((x) => x.reason), ['pct-mismatch', 'missing-value']);
  const applied = applyBoardZjlReconciliation(rows, rec);
  assert.equal(applied[0].mainNetYuan, 2e8);
  assert.match(applied[0].unitStatus, /batch-insufficient-matches/);
});

test('client boardChanges with referenceRows: conflict strips yuan, attaches evidence', async () => {
  const body = { data: { dt: 20261218150000, tc: 3, allbk: [
    { c: 'BK0001', n: '甲', u: '1.0', zjl: 20000, ct: 1 },
    { c: 'BK0002', n: '乙', u: '-1.0', zjl: -30000, ct: 1 },
    { c: 'BK0003', n: '丙', u: '0.5', zjl: 40000, ct: 1 },
  ] } };
  const c = createEastMoneyClient({ fetchImpl: async () => jsonResp(body), minIntervalMs: 0 });
  const ok = await c.boardChanges({ pagesize: 3 });
  assert.equal(ok.rows[0].mainNetYuan, 2e8);
  assert.equal(ok.zjlReconciliation, undefined);
  const bad = await c.boardChanges({ pagesize: 3, referenceRows: [
    { code: 'BK0001', mainNetYuan: 2e7, pct: 1.0 },
    { code: 'BK0002', mainNetYuan: -3e7, pct: -1.0 },
    { code: 'BK0003', mainNetYuan: 4e7, pct: 0.5 },
  ] });
  assert.equal(bad.zjlReconciliation.status, 'conflicting');
  assert.equal(bad.rows[0].mainNetYuan, null);
  assert.equal(bad.rows[0].mainNetWanYuan, 20000);
});

test('push2 HTTP 502 -> unavailable + circuit open, second call sends no request', async () => {
  let calls = 0;
  const c = createEastMoneyClient({
    fetchImpl: async () => { calls++; return jsonResp({}, 502); },
    minIntervalMs: 0,
  });
  await assert.rejects(c.speedRank({ pz: 5 }), (e) => {
    assert.ok(e instanceof EastMoneyUnavailableError);
    assert.equal(e.status, 502);
    assert.equal(e.available, false);
    assert.equal(e.failover, 'unavailable');
    return true;
  });
  await assert.rejects(c.volumeRatioRank({ pz: 5 }), /circuit open/);
  assert.equal(calls, 1); // 熔断期内零请求，不重试、不换域名
});

test('data:null -> unavailable envelope with data null (not empty array)', async () => {
  const c = createEastMoneyClient({
    fetchImpl: async () => jsonResp({ rc: 0, data: null }),
    minIntervalMs: 0,
  });
  const err = await c.stockChanges({ pagesize: 5 }).catch((e) => e);
  const env = unavailableResult(err);
  assert.equal(env.ok, false);
  assert.equal(env.available, false);
  assert.equal(env.data, null);
  assert.equal(env.code, 'EASTMONEY_EMPTY_DATA');
});

test('serial throttle: requests spaced by minIntervalMs', async () => {
  let t = 0;
  const starts = [];
  const c = createEastMoneyClient({
    fetchImpl: async () => { starts.push(t); return jsonResp({ data: { total: 0, diff: [] } }); },
    minIntervalMs: 1200,
    now: () => t,
    sleep: async (ms) => { t += ms; },
  });
  await Promise.all([c.clistPage({ pz: 5 }), c.clistPage({ pz: 5 }), c.clistPage({ pz: 5 })]);
  assert.deepEqual(starts, [0, 1200, 2400]);
});

test('clistAll: paginates, dedupes, empty page stops, complete flag honest', async () => {
  const pages = {
    1: [{ f12: '000001', f13: 0 }, { f12: '000002', f13: 0 }],
    2: [{ f12: '000002', f13: 0 }, { f12: '000003', f13: 0 }],
    3: [],
  };
  const c = createEastMoneyClient({
    fetchImpl: async (url) => {
      const pn = Number(new URL(url).searchParams.get('pn'));
      return jsonResp({ data: { total: 10, diff: pages[pn] ?? [] } });
    },
    minIntervalMs: 0,
  });
  const r = await c.clistAll({ pz: 2 });
  assert.equal(r.rows.length, 3);
  assert.equal(r.complete, false); // total=10 未集齐，不冒充全市场
  assert.equal(r.ok, false);
});

test('clistAll: mid-pagination failure throws with partialCount, no partial-as-full', async () => {
  let n = 0;
  const c = createEastMoneyClient({
    fetchImpl: async () => {
      n++;
      if (n === 1) return jsonResp({ data: { total: 100, diff: [{ f12: '000001', f13: 0 }] } });
      return jsonResp({}, 429);
    },
    minIntervalMs: 0,
  });
  await assert.rejects(c.clistAll({ pz: 1 }), (e) => {
    assert.equal(e.status, 429);
    assert.equal(e.partialCount, 1);
    return true;
  });
});

test('pz cap enforced client-side', async () => {
  const c = createEastMoneyClient({ fetchImpl: async () => jsonResp({}), minIntervalMs: 0 });
  await assert.rejects(c.clistPage({ pz: 501 }), RangeError);
  await assert.rejects(c.boardChanges({ pagesize: 501 }), RangeError);
});

test('rank endpoints sort by f22/f11/f10/f5/f6 respectively', async () => {
  const fids = [];
  const c = createEastMoneyClient({
    fetchImpl: async (url) => {
      fids.push(new URL(url).searchParams.get('fid'));
      return jsonResp({ data: { total: 0, diff: [] } });
    },
    minIntervalMs: 0,
  });
  await c.speedRank(); await c.fiveMinRank(); await c.volumeRatioRank();
  await c.volumeRank(); await c.amountRank();
  assert.deepEqual(fids, ['f22', 'f11', 'f10', 'f5', 'f6']);
});

test('boardChanges request carries pageindex/pagesize/ut (missing -> data:null upstream)', async () => {
  let seen;
  const c = createEastMoneyClient({
    fetchImpl: async (url) => { seen = new URL(url); return jsonResp({ data: { tc: 0, allbk: [] } }); },
    minIntervalMs: 0,
  });
  await c.boardChanges({ pagesize: 3 });
  assert.equal(seen.hostname, 'push2ex.eastmoney.com');
  assert.equal(seen.searchParams.get('pageindex'), '0');
  assert.equal(seen.searchParams.get('pagesize'), '3');
  assert.ok(seen.searchParams.get('ut'));
});
