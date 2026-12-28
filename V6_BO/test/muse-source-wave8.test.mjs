import test from 'node:test';
import assert from 'node:assert/strict';
import { WAVE8_SOURCES, wave8Primary, wave8UsableAsPrimary,
  wave8QuotaGuard, wave8PersistGuard, wave8EvidenceGuard }
  from '../public/nova/muse-source-wave8.mjs';

test('wave8 registry pending never primary', () => {
  assert.equal(WAVE8_SOURCES.length, 24);
  assert.equal(wave8Primary('batch-quote'), null);
  assert.equal(wave8UsableAsPrimary('easytick-basket'), false);
  assert.equal(wave8UsableAsPrimary('ths-financial-api'), false);
  assert.equal(wave8UsableAsPrimary('nope'), false);
});
test('easytick free basket quota hard stop', () => {
  assert.equal(wave8QuotaGuard('easytick-basket', 0).usable, true);
  assert.equal(wave8QuotaGuard('easytick-basket', 9).remaining, 1);
  assert.equal(wave8QuotaGuard('easytick-basket', 10).usable, false);
  assert.equal(wave8QuotaGuard('easytick-basket', -1).usable, false);
});
test('tiingo free tier never persists', () => {
  const r = wave8PersistGuard('tiingo-daily-check');
  assert.equal(r.persist, false);
  assert.match(r.reason, /forbids-persistence/);
});
test('official daily evidence not signal, northbound not daily', () => {
  const r = wave8EvidenceGuard({ field:'futures-basis-position' });
  assert.equal(r.usable, true); assert.equal(r.asSignal, false);
  assert.equal(wave8EvidenceGuard({ field:'northbound-holding', frequency:'daily' }).usable, false);
});
test('same upstream channel not independent', () => {
  const s = WAVE8_SOURCES.find(x=>x.id==='eastmoney-miaoxiang-mcp');
  assert.equal(s.independent, false);
});
