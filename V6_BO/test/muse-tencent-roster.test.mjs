// 07下一波：腾讯权威名册分页取数 + 扫描桥覆盖率/缺失原因回归。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchTencentRoster, parseTencentRosterPage,
  classifyRosterSegment, TENCENT_ASTOCK_EXCLUDED_SEGMENTS }
  from '../public/nova/muse-tencent-roster.mjs';
import { createScanCoreBridge }
  from '../public/nova/muse-scan-core-bridge.mjs';

const page = (total, codes) => ({ ok: true, status: 200,
  json: async () => ({ code: 0, msg: 'ok', data: { total,
    rank_list: codes.map(c => ({ code: c, name: 'N' + c })) } }) });
const noSleep = async () => {};

test('名册分页:去重漂移/撞键剔除/覆盖率与5582差额如实', async () => {
  const pages = {
    0: page(5, ['sh600000', 'sz000001', 'sh000001']),
    3: page(5, ['sh600000', 'sz300750', 'bad-code']),
  };
  const r = await fetchTencentRoster({ pageSize: 3, gapMs: 0,
    sleepFn: noSleep,
    fetchImpl: async url =>
      pages[new URL(url).searchParams.get('offset')] });
  assert.equal(r.coverage.expectedTotal, 5);
  assert.equal(r.coverage.unique, 4); // 600000/000001x2/300750
  assert.equal(r.coverage.coveragePct, 80);
  assert.equal(r.coverage.missingCount, 1);
  assert.equal(r.coverage.duplicateRows, 1);
  assert.deepEqual(r.coverage.collisionCodes, ['000001']);
  assert.deepEqual(r.codes, ['300750', '600000']); // 撞键不入扫描
  const reasons = r.coverage.missingReasons.map(x => x.reason);
  assert.ok(reasons.includes('duplicate-drift'));
  assert.ok(reasons.includes('code-collision'));
  assert.ok(reasons.includes('invalid-rows'));
  assert.ok(reasons.includes('vs-reference-5582'));
  assert.equal(r.authoritativeScope, 'tencent-board-partial');
  assert.equal(r.fullMarketVerified, false);
});

test('名册分页:整页失败重试后登记page-failed继续,首页失败不定界', async () => {
  let calls = 0;
  const r = await fetchTencentRoster({ pageSize: 2, gapMs: 0,
    sleepFn: noSleep,
    fetchImpl: async url => {
      calls++;
      const off = new URL(url).searchParams.get('offset');
      if (off === '2') throw new Error('timeout');
      return page(4, ['sh600000', 'sh600001']);
    } });
  assert.equal(r.coverage.pagesFailed, 1);
  assert.equal(r.coverage.unique, 2);
  assert.equal(r.coverage.coveragePct, 50);
  assert.ok(r.coverage.missingReasons
    .some(x => x.reason === 'page-failed' && /timeout/.test(x.detail[0])));
  assert.ok(calls >= 3); // 失败页重试一次
  const dead = await fetchTencentRoster({ gapMs: 0, sleepFn: noSleep,
    fetchImpl: async () => { throw new Error('down'); } });
  assert.equal(dead.codes.length, 0);
  assert.equal(dead.coverage.expectedTotal, null);
  assert.equal(dead.coverage.coveragePct, null); // 未判定不报100%
  assert.equal(parseTencentRosterPage(
    { code: 1619377101, msg: 'x' }).ok, false); // 拒绝信封不过真源
  const bjs = await fetchTencentRoster({ boards: ['bjs'], gapMs: 0,
    sleepFn: noSleep, fetchImpl: async () => page(0, []) });
  assert.ok(bjs.coverage.missingReasons
    .some(x => x.reason === 'board-empty')); // 北交所覆盖未证实
});

test('扫描桥:腾讯名册开轮带覆盖率,失败回退页面名册标注非权威', async () => {
  const DAY = '2026-12-18';
  const AT = Date.parse(`${DAY}T15:00:00+08:00`);
  let t = AT;
  const supply = { quoteBatch: async codes => ({ status: 'ok',
    rows: codes.map(code => ({ code, price: 10, date: DAY,
      time: '15:00:00', at: AT, source: 'tencent' })) }) };
  const roster = { source: 'tencent-getBoardRankList',
    authoritativeScope: 'tencent-board-partial',
    fullMarketVerified: false, fetchedAt: AT,
    codes: ['600000', '000001'],
    coverage: { expectedTotal: 4605, unique: 4600, coveragePct: 99.9,
      referenceTotal: 5582,
      missingReasons: [{ reason: 'page-failed', count: 1 }] } };
  const bridge = createScanCoreBridge({ supply,
    fetchImpl: async () => { throw new Error('unused'); },
    targetDayFn: () => DAY, nowFn: () => t,
    sleepFn: async ms => { t += ms; },
    rosterFetcher: async () => roster });
  assert.equal(bridge.startAuthoritativeRound(
    { fallbackCodes: ['600519'] }).started, true);
  assert.equal(bridge.startAuthoritativeRound().started, false); // 在途防重
  await bridge.rosterInFlight;
  const round = await bridge.inFlight;
  assert.equal(round.scanned, 2);
  const snap = bridge.snapshot({ now: AT });
  assert.match(snap.lastRound.rosterLabel, /腾讯名册.*覆盖99\.9%/);
  assert.equal(snap.lastRound.roster.authoritative, false); // partial不冒充
  assert.equal(snap.roster.coverage.expectedTotal, 4605);
  assert.match(bridge.wiredLine({ now: AT }),
    /扫描覆盖100%.*名册缺失原因=page-failedx1/);

  const fb = createScanCoreBridge({ supply,
    fetchImpl: async () => { throw new Error('unused'); },
    targetDayFn: () => DAY, nowFn: () => t,
    sleepFn: async ms => { t += ms; },
    rosterFetcher: async () => { throw new Error('roster-down'); } });
  fb.startAuthoritativeRound({ fallbackCodes: ['600519'] });
  await fb.rosterInFlight;
  await fb.inFlight;
  const fsnap = fb.snapshot({ now: AT });
  assert.match(fsnap.lastRound.rosterLabel, /非权威全名册.*roster-down/);
  assert.equal(fsnap.roster.authoritativeScope, 'non-authoritative');
});

test('正式入口:核心链与按钮走权威名册开轮+页面回退', () => {
  const live = readFileSync(new URL('../public/nova/muse-live.html',
    import.meta.url), 'utf8');
  assert.equal((live.match(/startAuthoritativeRound\(/g) ?? []).length, 2);
  assert.match(live, /fallbackCodes: Object\.keys\(rosterFromFetched/);
  assert.match(live, /不冒充沪深北全市场/);
});

test('差977构成:号段分类与整段缺失登记不冒充全市场', async () => {
  // 2026-12-19 逐码对账:5582(新浪hs_a)-4605(腾讯aStock)
  // =科创板688x617+北交所bj920x360=977,腾讯独有0。
  assert.equal(classifyRosterSegment('sh688981'), 'star-688');
  assert.equal(classifyRosterSegment('bj920000'), 'bse-920');
  assert.equal(classifyRosterSegment('sh689009'), 'cdr-689');
  assert.equal(classifyRosterSegment('sh900901'), 'b-share');
  assert.equal(classifyRosterSegment('sz200002'), 'b-share');
  assert.equal(classifyRosterSegment('sz300750'), 'chinext');
  assert.equal(classifyRosterSegment('sh600519'), 'sh-main');
  assert.equal(classifyRosterSegment('sz002594'), 'sz-main');
  assert.equal(classifyRosterSegment('xx123'), 'invalid');
  assert.equal(TENCENT_ASTOCK_EXCLUDED_SEGMENTS
    .reduce((a, x) => a + x.verifiedCount20261219, 0), 977);
  const r = await fetchTencentRoster({ pageSize: 3, gapMs: 0,
    sleepFn: noSleep,
    fetchImpl: async () => page(3,
      ['sh600519', 'sz300750', 'sz002594']) });
  assert.deepEqual(r.coverage.segmentCounts,
    { 'sh-main': 1, chinext: 1, 'sz-main': 1 });
  assert.equal(r.coverage.segmentCounts['star-688'], undefined);
  assert.equal(r.coverage.segmentCounts['bse-920'], undefined);
  assert.ok(r.coverage.missingReasons.some(x =>
    x.reason === 'vs-reference-5582' &&
    /科创板688\+北交所bj920/.test(x.detail[0])));
  assert.equal(r.fullMarketVerified, false);
});
