// batch-d 离线回归：合成夹具只验名册汇总/coverage 富集/证据包
// 口径，不冒充真实供数；真实结果见 fayo-11-closeout-consumed16。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRosterPage, summarizeRoster, enrichCoverageD,
  buildEvidencePackages, BOUND_IDS } from '../public/nova/muse-real-batch-d.mjs';

const page = [
  { symbol: 'bj920000', code: '920000', name: '北交样本', trade: '9.61', changepercent: -0.4 },
  { symbol: 'sh688001', code: '688001', name: '科创样本', trade: '34.31', changepercent: -3.1 },
  { symbol: 'sh600000', code: '600000', name: '浦发银行', trade: '10.41', changepercent: -0.95 },
  { symbol: 'sz300750', code: '300750', name: '宁德时代', trade: '205.3', changepercent: 1.2 }];

test('parseRosterPage 形状/拒绝信封整页不收', () => {
  assert.equal(parseRosterPage(page).length, 4);
  assert.equal(parseRosterPage({ ok: false }), null);
  assert.equal(parseRosterPage([{ symbol: 'xx600000', code: '600000',
    name: 'x', trade: '1', changepercent: 0 }]), null);
  assert.equal(parseRosterPage(null), null);
});

test('summarizeRoster 去重对账+科创北交分段，缺段不 complete', () => {
  const rows = parseRosterPage(page);
  const s = summarizeRoster([...rows, rows[0]], 4);
  assert.equal(s.complete, true);
  assert.deepEqual(s.segments, { main: 1, cyb: 1, star: 1, bse: 1 });
  assert.equal(summarizeRoster(rows.slice(1), 3).complete, false);
  assert.equal(summarizeRoster(rows, 5).complete, false);
});

test('enrichCoverageD 名册完整且池行在内才供全市场 coverage', () => {
  const roster = summarizeRoster(parseRosterPage(page), 4);
  const table = { '/api/v6/matches': {
    items: [{ code: '688001' }], totalSignals: 1,
    completeForScope: false } };
  const out = enrichCoverageD(table, { roster, poolCodes: ['688001'] });
  assert.equal(out['/api/v6/matches'].totalScanned, 4);
  assert.equal(out['/api/v6/matches'].totalStocks, 4);
  assert.equal(out['/api/v6/matches'].completeForScope, true);
  assert.equal(out['/api/v6/matches'].liveCertified, false);
  assert.equal(out['/api/v6/matches'].coverageSegments.star, 1);
  // 池行在名册外/名册不完整：保持原口径不虚升；不改入参
  const outside = enrichCoverageD(table,
    { roster, poolCodes: ['999999'] });
  assert.equal(outside['/api/v6/matches'].completeForScope, false);
  const bad = enrichCoverageD(table, {
    roster: summarizeRoster(roster.rows.slice(0, 2), 4),
    poolCodes: [] });
  assert.equal(bad['/api/v6/matches'].completeForScope, false);
  assert.equal(table['/api/v6/matches'].totalScanned, undefined);
});

test('buildEvidencePackages consumed+反例齐才 ready，不自报转完整', () => {
  const results = BOUND_IDS.map((id) => ({ id, ok: false,
    verdict: id === 'FD173' ? 'undetermined' : 'consumed',
    issues: [] }));
  const counter = BOUND_IDS.map((id) => ({ id, verdict: 'missing' }));
  const pkgs = buildEvidencePackages({ results, counter,
    source: 'test', tradeDay: '2026-12-18' });
  assert.equal(pkgs.length, 16);
  assert.equal(pkgs.filter((p) => p.adjudication
    === 'ready-for-central-adjudication').length, 15);
  const fd173 = pkgs.find((p) => p.id === 'FD173');
  assert.equal(fd173.adjudication, 'not-ready');
  assert.match(fd173.lastStep, /undetermined/);
  assert.ok(pkgs.every((p) => p.spec && p.boundary
    && p.counterExample.holds));
});
