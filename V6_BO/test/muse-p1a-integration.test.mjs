import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dispatchP1a, p1aRemaining, p1aCoreChain, P1A_CLASSIFICATION,
  P1A_CLOSEOUT_IDS, P1A_EXTRACTOR_IDS,
} from '../public/nova/muse-p1a-closeout.mjs';
import {
  dispatchIntegrated, dispatchP1a43, INTEGRATION_WIRED,
} from '../public/nova/muse-integration-hub.mjs';
import { P1A43_COMPLEX22_IDS } from '../public/nova/muse-p1a43-extract.mjs';
import { M09X_IDS, extractM09x, m09Coverage }
  from '../public/nova/muse-p1a-m09x.mjs';

const ALL = Object.values(P1A_CLASSIFICATION).flat();

test('P1-A 116 all wired via integration hub, none fake-ready', () => {
  assert.equal(ALL.length, 116);
  assert.equal(INTEGRATION_WIRED.p1a, 116);
  for (const id of ALL) {
    const r = dispatchIntegrated(id, {});
    assert.equal(r.wired, true, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.ok(r.tier, id);
    if (!P1A_EXTRACTOR_IDS.includes(id))
      assert.notEqual(r.state, 'ready', id);
  }
});

test('remaining counts: 94 code-complete / 53 extractors / 22 external', () => {
  assert.deepEqual(p1aRemaining(), {
    total: 116, wired: 116, extractorWired: 53,
    codeCompleteAwaitingIntegration: 94, extractionRemaining: 0,
    blockedBackendOrExternal: 22, complexExtractionWired: 22,
    sourceOrExternalBlocked: 22, realPayloadUnverified: 116,
    formallyAcceptedNew: 0,
  });
  assert.equal(INTEGRATION_WIRED.p1aCodeComplete, 94);
  assert.equal(INTEGRATION_WIRED.p1aExtractionRemaining, 0);
  assert.equal(INTEGRATION_WIRED.p1aBlocked, 22);
  assert.equal(INTEGRATION_WIRED.p1aExtractor, 53);
  assert.equal(INTEGRATION_WIRED.p1a43, 43);
  assert.equal(INTEGRATION_WIRED.p1aComplexExtractionWired, 22);
  assert.equal(INTEGRATION_WIRED.p1aSourceOrExternalBlocked, 22);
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

test('medium/complex extraction wired, external not upgraded; unknown null', () => {
  assert.equal(dispatchP1a('EV08', {}).state, 'missing'); // 21条已补提取
  // 中央集成2：complex22 空载荷走提取器报 missing（不填零），
  // 分档仍 complex、externalRemaining 保留，不冒充已解除阻断。
  const c03 = dispatchP1a('C03', {});
  assert.equal(c03.state, 'missing');
  assert.equal(c03.tier, 'complex');
  assert.equal(c03.extractor, true);
  assert.ok(c03.externalRemaining);
  assert.equal(c03.remaining, c03.externalRemaining);
  assert.equal(dispatchP1a('POOL01', {}).state, 'awaiting-real-payload');
  assert.equal(dispatchP1a('NOPE99', {}), null);
  assert.equal(dispatchIntegrated('NOPE99', {}).wired, false);
});

test('central2: complex22+m09x8 single source via dispatchP1a/hub', () => {
  assert.equal(P1A43_COMPLEX22_IDS.length, 22);
  assert.equal(P1A_EXTRACTOR_IDS.length, 53);
  assert.equal(new Set(P1A_EXTRACTOR_IDS).size, 53);
  for (const id of P1A43_COMPLEX22_IDS) {
    const viaHub = dispatchIntegrated(id, {});
    const viaP1a = dispatchP1a(id, {});
    const via43 = dispatchP1a43(id, {});
    assert.equal(viaHub.extractor, true, id);
    assert.equal(viaHub.tier, 'complex', id);
    assert.equal(viaHub.p1a43, 'complex22-new', id);
    // wave20：hub 另挂 producer 描述符（证据层，不改判定），
    // 剥离后与 p1a 单源逐字段一致；描述符本身须如实标注 stillNeeds。
    const { producer, ...hubCore } = viaHub;
    if (producer) assert.ok(producer.stillNeeds, id);
    assert.deepEqual(hubCore, viaP1a, id);
    assert.deepEqual(via43, viaP1a, id);
    assert.notEqual(viaHub.state, 'ready', id); // 空载荷不假 ready
    assert.ok(viaHub.externalRemaining, id);
  }
  // m09x 8条与 hub 同源：正样本 ready、反例 conflict 两路一致，
  // 仅状态词形状差（missing↔unjudged）。
  const ready = {
    C22: { taskId: 't1', resultTaskId: 't1', cancelQueried: true, claimedStopped: false },
    C31: { scanState: 'done', cacheState: 'hit', persisted: true, writeConfirmed: true, readbackOk: true, priorStateKept: true },
    C37: { decisionId: 'd1', batchId: 'b1', version: 'v2', denominator: 100, selected: 60, rejected: 30, pending: 10, arrived: 55 },
    C39: { mode: 'preview', historyAvailable: true, historyShownEmpty: false, deliveredClaimed: false },
    REVIEW09: { day: '2026-12-18', denominator: 100, selected: 60, hitCount: 30 },
    REVIEW11: { day: '2026-12-18', strategyId: 's1', sampleSize: 100, winCount: 55, claimedWinRate: 55 },
    REVIEW12: { day: '2026-12-18', planDay: '2026-12-21', watchCodes: ['600000', '000001'] },
    REVIEW13: { day: '2026-12-18', archiveDay: '2026-12-17', source: 'archive' },
  };
  for (const id of M09X_IDS) {
    assert.equal(dispatchIntegrated(id, ready[id]).state, 'ready', id);
    assert.equal(extractM09x(id, ready[id]).state, 'ready', id);
    assert.equal(dispatchIntegrated(id, {}).state, 'missing', id);
    assert.equal(extractM09x(id, {}).state, 'unjudged', id);
  }
  const bad = { ...ready.C37, pending: 9 };
  assert.equal(dispatchIntegrated('C37', bad).state, 'conflict');
  assert.equal(extractM09x('C37', bad).state, 'conflict');
  const cov = m09Coverage();
  assert.equal(cov.extractorWired, 19);
  assert.equal(cov.dispatchRoute, 'dispatchP1a');
  assert.equal(cov.formallyAcceptedNew, 0);
});

test('core chain consumes REVIEW01 from state payload, missing not zero', () => {
  const ok = p1aCoreChain(
    { dashboard: { mood: { day: '2026-12-19', upCount: 10, downCount: 5, sampleTotal: 20 } } },
    { day: '2026-12-19' });
  assert.equal(ok.review01.state, 'ready');
  assert.match(ok.line, /剩余提取未补 0/);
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
  assert.match(html, /liveEntry\.dispatchLive\(rawId/); // 唯一真源定版，ctx 经 getCtx 注入
  assert.match(html, /P1-A分档/);
});
