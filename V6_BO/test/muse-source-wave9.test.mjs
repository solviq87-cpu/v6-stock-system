import test from 'node:test';
import assert from 'node:assert/strict';
import { WAVE9_SOURCES, wave9Primary, wave9UsableAsPrimary,
         parseAshareapiChangedist, wave9FreeQuotaGuard }
  from '../public/nova/muse-source-wave9.mjs';

test('only verified breadth is primary; pending/paid/dead never', () => {
  assert.equal(wave9Primary('market-breadth')?.id, 'ashareapi-changedist');
  assert.equal(wave9Primary('mainflow-l2'), null);
  assert.equal(wave9Primary('batch-mainflow'), null);
  assert.equal(wave9UsableAsPrimary('baidu-pae-fundflow'), false);
  assert.ok(WAVE9_SOURCES.every(s => s.id && s.field && s.status));
});

test('changedist live sample 2026-12-18 parses, not realtime', () => {
  const r = parseAshareapiChangedist({ ok:true, structured:[
    { '上涨':'1631','下跌':'3726','停牌':'5','平盘':'226','涨停':'57','跌停':'22' }]});
  assert.equal(r.usable, true);
  assert.equal(r.total, 5588);
  assert.equal(r.limitUp, 57);
  assert.equal(r.asRealtime, false);
});

test('changedist rejects bad/inconsistent envelopes', () => {
  assert.equal(parseAshareapiChangedist(null).usable, false);
  assert.equal(parseAshareapiChangedist({ ok:true, structured:[{ '上涨':'1' }]}).usable, false);
  assert.equal(parseAshareapiChangedist({ ok:true, structured:[
    { '上涨':'1','下跌':'2','停牌':'0','平盘':'0','涨停':'9','跌停':'0' }]}).usable, false);
});

test('free quota guard 5/min 2000/day', () => {
  assert.equal(wave9FreeQuotaGuard(0,0).usable, true);
  assert.equal(wave9FreeQuotaGuard(2000,0).usable, false);
  assert.equal(wave9FreeQuotaGuard(0,5).usable, false);
  assert.equal(wave9FreeQuotaGuard(-1,0).usable, false);
});
