import test from 'node:test';
import assert from 'node:assert/strict';
import { WAVE11_SOURCES, wave11Primary, wave11UsableAsPrimary,
         labelEvidence, shortPositionState, coalCaliberGuard,
         disasterEventGuard, accessGuard }
  from '../public/nova/muse-source-wave11.mjs';

test('only verified are primary; pending/excluded never', () => {
  assert.equal(wave11Primary('hkd-liquidity-hibor')?.id, 'hkma-open-api');
  assert.equal(wave11Primary('oil-gas-spot-inventory'), null);
  assert.equal(wave11UsableAsPrimary('freight-indices-licensed'), false);
  assert.equal(wave11UsableAsPrimary('hkex-short-turnover-page'), false);
  assert.ok(WAVE11_SOURCES.length >= 50);
  assert.ok(WAVE11_SOURCES.every(s => s.id && s.field && s.status));
  assert.equal(new Set(WAVE11_SOURCES.map(s=>s.id)).size, WAVE11_SOURCES.length);
});

test('evidence needs period+publishDate, missing is not zero', () => {
  const r = labelEvidence('cn-customs-monthly',
    { period:'2026-11', publishDate:'2026-12-09', value: 1 });
  assert.equal(r.usable, true); assert.equal(r.asRealtime, false);
  assert.equal(r.evidenceOnly, true);
  assert.equal(labelEvidence('cn-customs-monthly', { value:1 }).usable, false);
  assert.equal(labelEvidence('cn-customs-monthly',
    { period:'2026-11', publishDate:'2026-12-09', value:null }).reason, 'missing-not-zero');
  assert.equal(labelEvidence('eia-api-v2',
    { period:'2026-12', publishDate:'2026-12-17', value:1 }).usable, false);
});

test('SFC unlisted short position is below-threshold, never zero', () => {
  const r = shortPositionState({ code:'00700', listed:false });
  assert.equal(r.state, 'below_threshold_or_none'); assert.equal(r.shares, null);
  assert.equal(shortPositionState({ code:'00700', listed:true, shares: 123 }).shares, 123);
  assert.equal(shortPositionState({ code:'00700', listed:true, shares:-1 }).usable, false);
});

test('coal calibers do not mix (BSPI composite != spot)', () => {
  assert.equal(coalCaliberGuard('coal_spot_5500','cctd-spot').usable, true);
  assert.equal(coalCaliberGuard('coal_spot_5500','bspi-composite').usable, false);
  assert.equal(coalCaliberGuard('coal_bspi_composite','bspi-composite').usable, true);
});

test('disaster events require data_kind and provenance', () => {
  const ok = disasterEventGuard({ dataKind:'observation', source:'usgs',
    sourceEventId:'e1', fetchedAt:'2026-12-19T00:00:00Z' });
  assert.equal(ok.usable, true); assert.equal(ok.asRealtime, false);
  assert.equal(disasterEventGuard({ source:'usgs', sourceEventId:'e1', fetchedAt:'x' }).usable, false);
  assert.equal(disasterEventGuard({ dataKind:'forecast', source:'ecmwf',
    sourceEventId:'f1', fetchedAt:'x' }).reason, 'forecast-validity-required');
});

test('access guards: OECD VPN, Open-Meteo commercial, IMF pending', () => {
  assert.equal(accessGuard('oecd-china-cli', { viaVpn:true }).usable, false);
  assert.equal(accessGuard('oecd-china-cli', {}).usable, true);
  assert.equal(accessGuard('open-meteo-free', { commercial:true }).usable, false);
  assert.equal(accessGuard('imf-sdmx-weo-bop', {}).usable, false);
});
