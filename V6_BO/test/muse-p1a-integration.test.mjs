import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dispatchP1a, p1aRemaining, p1aCoreChain, P1A_CLASSIFICATION,
  P1A_CLOSEOUT_IDS,
} from '../public/nova/muse-p1a-closeout.mjs';
import {
  dispatchIntegrated, INTEGRATION_WIRED,
} from '../public/nova/muse-integration-hub.mjs';

const ALL = Object.values(P1A_CLASSIFICATION).flat();

test('P1-A 116 all wired via integration hub, none fake-ready', () => {
  assert.equal(ALL.length, 116);
  assert.equal(INTEGRATION_WIRED.p1a, 116);
  for (const id of ALL) {
    const r = dispatchIntegrated(id, {});
    assert.equal(r.wired, true, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.ok(r.tier, id);
    if (!P1A_CLOSEOUT_IDS.includes(id))
      assert.notEqual(r.state, 'ready', id);
  }
});

test('remaining counts: 73 code-complete / 21 extraction / 22 blocked', () => {
  assert.deepEqual(p1aRemaining(), {
    total: 116, wired: 116, extractorWired: 10,
    codeCompleteAwaitingIntegration: 73, extractionRemaining: 21,
    blockedBackendOrExternal: 22, realPayloadUnverified: 116,
    formallyAcceptedNew: 0,
  });
  assert.equal(INTEGRATION_WIRED.p1aCodeComplete, 73);
  assert.equal(INTEGRATION_WIRED.p1aExtractionRemaining, 21);
  assert.equal(INTEGRATION_WIRED.p1aBlocked, 22);
});

test('closeout 10 run real extractors through hub', () => {
  const fn091 = dispatchIntegrated('FN091',
    { day: '2026-12-19', riskLevel: 'high', evidenceCount: 0 });
  assert.equal(fn091.extractor, true);
  assert.equal(fn091.state, 'conflict'); // 无证据不得定级
  const fn049 = dispatchIntegrated('FN049',
    { bound: true, masked: '13812345678', findState: 'bound' });
  assert.equal(fn049.phoneMasked, null);
  assert.equal(JSON.stringify(fn049).includes('13812345678'), false);
  const review = dispatchIntegrated('REVIEW01',
    { day: '2026-12-19', upCount: 3000, downCount: 2000, sampleTotal: 5582 });
  assert.equal(review.state, 'ready');
  assert.equal(review.flatCount, 582);
  assert.equal(review.flatDerived, true);
});

test('medium/complex honestly not upgraded; unknown id null', () => {
  assert.equal(dispatchP1a('EV08', {}).state, 'extraction-unimplemented');
  assert.equal(dispatchP1a('C03', {}).state, 'blocked-backend-or-external');
  assert.equal(dispatchP1a('POOL01', {}).state, 'awaiting-real-payload');
  assert.equal(dispatchP1a('NOPE99', {}), null);
  assert.equal(dispatchIntegrated('NOPE99', {}).wired, false);
});

test('core chain consumes REVIEW01 from state payload, missing not zero', () => {
  const ok = p1aCoreChain(
    { dashboard: { mood: { day: '2026-12-19', upCount: 10, downCount: 5, sampleTotal: 20 } } },
    { day: '2026-12-19' });
  assert.equal(ok.review01.state, 'ready');
  assert.match(ok.line, /剩余提取未补 21/);
  assert.match(ok.line, /正式签收新增 0/);
  const miss = p1aCoreChain(null, { day: '2026-12-19' });
  assert.equal(miss.review01.state, 'missing');
  assert.equal(miss.review01.upCount, null);
  const wrongDay = p1aCoreChain(
    { day: '2026-12-18', upCount: 1, downCount: 1, sampleTotal: 2 },
    { day: '2026-12-19' });
  assert.equal(wrongDay.review01.state, 'conflict');
});

test('candidate page actually calls p1a core chain + hub', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  assert.match(html, /p1aCoreChain\(freshState \?\? statePayload/);
  assert.match(html, /dispatchIntegrated\(id,payload\)/);
  assert.match(html, /P1-A分档/);
});
