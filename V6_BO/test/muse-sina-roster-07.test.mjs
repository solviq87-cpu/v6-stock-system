// 07闭环:新浪hs_a补科创/北交合并名册+FD173分母证据回归。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchSinaHsARoster, mergeFullMarketRoster,
  fd173CoverageEvidence, parseSinaRosterCount,
  ROSTER_AUTHORIZATION } from '../public/nova/muse-sina-roster.mjs';
import { createScanCoreBridge }
  from '../public/nova/muse-scan-core-bridge.mjs';

const noSleep = async () => {};
const sinaFetch = pages => async url => {
  if (url.includes('getHQNodeStockCount'))
    return { ok: true, json: async () => '5' };
  const page = new URL(url).searchParams.get('page');
  return { ok: true, json: async () => pages[page] ?? [] };
};
const row = symbol => ({ symbol, code: symbol.slice(2), name: 'N' + symbol });

test('新浪hs_a分页:count定分母/去重/号段/授权标注', async () => {
  const r = await fetchSinaHsARoster({ pageSize: 3, gapMs: 0,
    sleepFn: noSleep, fetchImpl: sinaFetch({
      1: [row('bj920000'), row('sh600519'), row('sh688981')],
      2: [row('sh688981'), row('sz000001'), row('sz300750')],
    }) });
  assert.equal(r.coverage.expectedTotal, 5);
  assert.equal(r.coverage.unique, 5);
  assert.equal(r.coverage.coveragePct, 100);
  assert.equal(r.rosterComplete, true);
  assert.deepEqual(r.coverage.segmentCounts,
    { 'bse-920': 1, 'sh-main': 1, 'star-688': 1,
      'sz-main': 1, chinext: 1 });
  assert.equal(r.authorization.authorized, false);
  assert.match(r.note, /零鉴权不等于授权/);
  assert.equal(r.fullMarketVerified, false);
  assert.equal(parseSinaRosterCount('5582'), 5582);
  assert.equal(parseSinaRosterCount({ ok: false }), null);
});

test('合并:腾讯缺段由新浪逐只补齐标源,分母=hs_a count', async () => {
  const sina = await fetchSinaHsARoster({ pageSize: 10, gapMs: 0,
    sleepFn: noSleep, fetchImpl: sinaFetch({
      1: [row('bj920000'), row('sh600519'), row('sh688981'),
        row('sz000001'), row('sz300750')] }) });
  const tencent = { entries: [
      { market: 'sh', code: '600519', fullCode: 'sh600519', name: '茅台' },
      { market: 'sz', code: '000001', fullCode: 'sz000001', name: '平安' },
      { market: 'sz', code: '300750', fullCode: 'sz300750', name: '宁德' }],
    coverage: { unique: 3, missingReasons: [
      { reason: 'vs-reference-5582', count: 1, detail: ['x'] }] },
    fetchedAt: 1 };
  const m = mergeFullMarketRoster(tencent, sina);
  assert.equal(m.coverage.expectedTotal, 5);
  assert.equal(m.coverage.unique, 5);
  assert.equal(m.coverage.scanReady, 5);
  assert.deepEqual(m.coverage.supplementCounts,
    { 'bse-920': 1, 'star-688': 1 });
  assert.equal(m.supplement.count, 2);
  assert.equal(m.rosterComplete, true);
  assert.equal(m.authoritativeScope, 'merged-hs_a-full-roster');
  assert.equal(m.entries.find(e => e.fullCode === 'sh688981').source,
    'sina-hs_a');
  assert.equal(m.coverage.missingReasons.length, 0); // 差额原因已消
  const fd = fd173CoverageEvidence(m, { scanned: 5, complete: true });
  assert.equal(fd.totalStocks, 5);
  assert.equal(fd.totalScanned, 5);
  assert.equal(fd.coveragePct, 100);
  assert.equal(fd.totalSignals, null); // 后端真值不臆造
  assert.equal(fd.state, 'undetermined-backend-matches');
  assert.equal(fd.countsAsReal, false);
});

test('新浪失败/不完整:合并partial不冒充全册,FD173分母未判定', async () => {
  const sina = await fetchSinaHsARoster({ gapMs: 0, sleepFn: noSleep,
    fetchImpl: async () => { throw new Error('down'); } });
  assert.equal(sina.coverage.expectedTotal, null);
  const m = mergeFullMarketRoster(
    { entries: [], coverage: { unique: 0, missingReasons: [] } }, sina);
  assert.equal(m.rosterComplete, false);
  assert.equal(m.authoritativeScope, 'merged-partial');
  assert.equal(fd173CoverageEvidence(m).totalStocks, null);
});

test('扫描桥:合并名册开轮+FD173证据进snapshot/wiredLine', async () => {
  const DAY = '2026-12-18';
  const AT = Date.parse(`${DAY}T15:00:00+08:00`);
  let t = AT;
  const supply = { quoteBatch: async codes => ({ status: 'ok',
    rows: codes.map(code => ({ code, price: 10, date: DAY,
      time: '15:00:00', at: AT, source: 'tencent' })) }) };
  const merged = mergeFullMarketRoster(
    { entries: [{ market: 'sh', code: '600519',
        fullCode: 'sh600519', name: '茅台' }],
      coverage: { unique: 1, missingReasons: [] }, fetchedAt: AT },
    await fetchSinaHsARoster({ pageSize: 10, gapMs: 0,
      sleepFn: noSleep, fetchImpl: async url =>
        url.includes('Count')
          ? { ok: true, json: async () => '2' }
          : { ok: true, json: async () =>
              [row('sh600519'), row('sh688981')] } }));
  const bridge = createScanCoreBridge({ supply,
    fetchImpl: async () => { throw new Error('unused'); },
    targetDayFn: () => DAY, nowFn: () => t,
    sleepFn: async ms => { t += ms; },
    rosterFetcher: async () => merged });
  assert.equal(bridge.startAuthoritativeRound().started, true);
  await bridge.rosterInFlight;
  const round = await bridge.inFlight;
  assert.equal(round.scanned, 2); // 科创补齐后真入扫描
  const snap = bridge.snapshot({ now: AT });
  assert.equal(snap.lastRound.roster.authoritative, true);
  assert.match(snap.lastRound.rosterLabel, /新浪补科创1\+北交0/);
  assert.equal(snap.fd173Coverage.totalStocks, 2);
  assert.equal(snap.fd173Coverage.totalScanned, 2);
  assert.equal(snap.roster.authorization.authorized, false);
  assert.match(bridge.wiredLine({ now: AT }), /FD173分母=2 实扫=2/);
  const live = readFileSync(new URL('../public/nova/muse-live.html',
    import.meta.url), 'utf8');
  assert.match(live, /新浪 hs_a 补科创板688\/北交所bj920/);
  assert.match(live, /零鉴权不等于授权/);
  assert.equal(ROSTER_AUTHORIZATION.authorized, false);
});
