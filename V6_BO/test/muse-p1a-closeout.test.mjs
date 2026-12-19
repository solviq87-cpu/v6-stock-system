import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFN072, extractFN048, extractFN049, extractFN053, extractFN091,
  extractC33, extractFN067, extractREVIEW01, extractEV14, extractC36,
  p1aClassificationSummary, P1A_CLASSIFICATION,
} from '../public/nova/muse-p1a-closeout.mjs';

test('classification covers 116 unique', () => {
  const s = p1aClassificationSummary();
  assert.equal(s.total, 116);
  assert.equal(s.unique, 116);
  assert.equal(s.simple + s.medium + s.complex, 116);
});

test('FN072 pending age and zero conflict', () => {
  const ok = extractFN072({ pendingCount: 2,
    oldestPendingAt: '2026-12-19T10:00:00+08:00',
    nowAt: '2026-12-19T11:00:00+08:00' });
  assert.equal(ok.state, 'ready');
  assert.equal(ok.oldestAgeMs, 3600000);
  const bad = extractFN072({ pendingCount: 0,
    oldestPendingAt: '2026-12-19T10:00:00+08:00',
    nowAt: '2026-12-19T11:00:00+08:00' });
  assert.equal(bad.state, 'conflict');
});

test('FN048 offline excluded and count mismatch flagged', () => {
  const r = extractFN048({ count: 2, devices: [
    { id: 'a', online: true }, { id: 'b', online: false }] });
  assert.equal(r.state, 'conflict');
  assert.equal(r.devices.length, 1);
});

test('FN049 raw phone never output', () => {
  const r = extractFN049({ bound: true, masked: '13812345678',
    findState: 'bound' });
  assert.equal(r.phoneMasked, null);
  assert.equal(JSON.stringify(r).includes('13812345678'), false);
  const ok = extractFN049({ bound: true, masked: '138****5678',
    findState: 'bound' });
  assert.equal(ok.state, 'ready');
});

test('FN053 dedup and mismatch', () => {
  // 重复嵌套 id 被既有信封门拒绝，不静默去重冒充正常。
  assert.equal(extractFN053({ count: 1,
    items: [{ id: 'r1' }, { id: 'r1' }] }).state, 'error');
  const r = extractFN053({ count: 2,
    items: [{ requestId: 'r1' }, { requestId: 'r2' }] });
  assert.equal(r.items.length, 2);
  assert.equal(r.state, 'ready');
});

test('FN091 zero evidence cannot claim low risk', () => {
  const r = extractFN091({ day: '2026-12-18', riskLevel: 'low',
    evidenceCount: 0 });
  assert.equal(r.state, 'conflict');
});

test('C33 unknown version cannot claim updated', () => {
  const r = extractC33({ pageVersion: '1.2', claimedUpdated: true });
  assert.equal(r.state, 'conflict');
  assert.equal(r.updatedClaimAllowed, false);
});

test('FN067 expired session conflict', () => {
  const r = extractFN067({ authenticated: true, role: 'edit',
    expiresAt: '2026-12-19T10:00:00+08:00',
    nowAt: '2026-12-19T11:00:00+08:00' });
  assert.equal(r.state, 'conflict');
  assert.equal(r.expired, true);
});

test('REVIEW01 ratio does not invent counts', () => {
  const r = extractREVIEW01({ day: '2026-12-18',
    dashboard: { mood: { upRatio: 0.6 } } });
  assert.equal(r.upCount, null);
  assert.equal(r.state, 'missing');
  const ok = extractREVIEW01({ day: '2026-12-18',
    dashboard: { mood: { upCount: 3000, downCount: 2000, sampleTotal: 5500 } } });
  assert.equal(ok.state, 'ready');
  assert.equal(ok.flatCount, 500);
  assert.equal(ok.flatDerived, true);
});

test('EV14 five elements and C36 local only', () => {
  assert.equal(extractEV14({ missingItems: ['x'], errorText: 'e',
    cause: 'c', impact: 'i', recheckCondition: 'r' }).state, 'ready');
  assert.equal(extractEV14({ missingItems: [] }).state, 'missing');
  assert.equal(extractC36({ theme: 'dark', density: 'compact',
    cloudSyncClaimed: true }).state, 'conflict');
  assert.equal(extractC36({ theme: 'dark', density: 'compact' }).state, 'ready');
});

test('missing payload stays missing, no zero fill', () => {
  for (const fn of [extractFN072, extractFN048, extractFN053, extractFN091,
    extractFN067, extractREVIEW01]) {
    assert.equal(fn(null).state, 'missing');
  }
  assert.ok(P1A_CLASSIFICATION.simple.includes('FN091'));
});
