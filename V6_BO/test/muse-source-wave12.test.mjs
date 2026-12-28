import test from 'node:test';
import assert from 'node:assert/strict';
import { WAVE12_SOURCES, wave12Primary, wave12UsableAsPrimary,
         labelEvidence12, bankruptcyStageGuard, procurementAwardGuard,
         permitLimitGuard, shortDisclosureState, cfetsParityGuard,
         fxFrequencyGuard, rightsTierGuard }
  from '../public/nova/muse-source-wave12.mjs';

test('only verified are primary; pending/excluded/manual never', () => {
  assert.equal(wave12Primary('tw-monthly-revenue-institutional-margin')?.id, 'twse-tpex-openapi');
  assert.equal(wave12Primary('kr-disclosure-financials'), null);
  assert.equal(wave12UsableAsPrimary('hkexnews-disclosure'), false);
  assert.equal(wave12UsableAsPrimary('creditchina-gsxt-zxgk'), false);
  assert.ok(WAVE12_SOURCES.length >= 50);
  assert.ok(WAVE12_SOURCES.every(s => s.id && s.field && s.status));
  assert.equal(new Set(WAVE12_SOURCES.map(s=>s.id)).size, WAVE12_SOURCES.length);
});

test('evidence needs period+publishDate; delayed never realtime', () => {
  const r = labelEvidence12('lse-delayed-dmd',
    { period:'2026-12-18', publishDate:'2026-12-18', value: 1 });
  assert.equal(r.usable, true); assert.equal(r.delayed15, true);
  assert.equal(r.asRealtime, false);
  assert.equal(labelEvidence12('lse-delayed-dmd',
    { period:'2026-12-18', publishDate:'2026-12-18', value:1, asRealtime:true }).usable, false);
  assert.equal(labelEvidence12('boc-valet-api', { value:1 }).usable, false);
  assert.equal(labelEvidence12('boc-valet-api',
    { period:'2026-12-18', publishDate:'2026-12-19', value:null }).reason, 'missing-not-zero');
});

test('bankruptcy stages stay distinct', () => {
  assert.equal(bankruptcyStageGuard('application_review').declaredBankrupt, false);
  assert.equal(bankruptcyStageGuard('pre_restructuring').declaredBankrupt, false);
  assert.equal(bankruptcyStageGuard('liquidation').declaredBankrupt, true);
  assert.equal(bankruptcyStageGuard('bankrupt').usable, false);
});

test('procurement award is order clue, never revenue; undisclosed not zero', () => {
  assert.equal(procurementAwardGuard({ amount:null }).state, 'undisclosed-not-zero');
  assert.equal(procurementAwardGuard({ amount:100, asRevenue:true }).usable, false);
  const r = procurementAwardGuard({ amount:100 });
  assert.equal(r.orderClueOnly, true); assert.equal(r.consortiumSplitKnown, false);
});

test('permit limit is cap, not actual emission', () => {
  assert.equal(permitLimitGuard({ asActualEmission:true }).usable, false);
  assert.equal(permitLimitGuard({ status:'valid' }).capOnly, true);
});

test('short disclosure unlisted is below-threshold, never zero', () => {
  const r = shortDisclosureState({ code:'ABC', listed:false });
  assert.equal(r.state, 'below_threshold_or_none'); assert.equal(r.pct, null);
  assert.equal(shortDisclosureState({ code:'ABC', listed:true, pct:0.6 }).pct, 0.6);
});

test('CFETS parity direction and JPY unit guards', () => {
  assert.equal(cfetsParityGuard({ currency:'JPY', direction:'foreign_to_cny', unit:100, rateDate:'2026-12-18' }).usable, true);
  assert.equal(cfetsParityGuard({ currency:'JPY', direction:'foreign_to_cny', unit:1, rateDate:'2026-12-18' }).usable, false);
  assert.equal(cfetsParityGuard({ currency:'USD', rateDate:'2026-12-18' }).usable, false);
  assert.equal(cfetsParityGuard({ currency:'KRW', direction:'cny_to_foreign', rateDate:'2026-12-18' }).usable, true);
});

test('monthly FX never overnight; rights tier C metadata only', () => {
  assert.equal(fxFrequencyGuard('snb-devkum-monthly-fx','overnight-change').usable, false);
  assert.equal(fxFrequencyGuard('boc-valet-api','overnight-change').usable, true);
  assert.equal(rightsTierGuard({ rightsTier:'C_metadata_only', fullText:'x' }).usable, false);
  assert.equal(rightsTierGuard({ rightsTier:'B_official_document', fullText:'x' }).usable, true);
  assert.equal(rightsTierGuard({}).usable, false);
});
