'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const news = require('../src/core/news-evidence-journal');
const history = require('../src/core/intelligence-history');
const day = '2026-11-23';
const time = Date.parse(day + 'T16:10:00+08:00');

function directory(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acquisition-history-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  return root;
}
const story = {code: 'story', title: '披露更正', summary: '更正摘要', showTime: time - 3000,
  revisedAt: time - 1000, url: 'https://example.test/disclosure', stockList: ['1.600000']};
function receipt(receivedAt, close = '10') {
  const rawText = JSON.stringify({rc: 0, data: {code: '600000', klines: [[day, '10', close, '11', '10', '1', '1000'].join(',')]}});
  return {schemaVersion: 1, mode: history.MODE, source: 'eastmoney-public-history', startedAt: receivedAt - 100,
    receivedAt, rawText, rawHash: crypto.createHash('sha256').update(rawText).digest('hex'),
    timeMeaning: 'collector-received-at', canTrade: false,
    request: {symbols: ['600000'], start: day, end: day, endpoint: history.ENDPOINT, secid: '1.600000', klt: '101', fqt: '2'}};
}

test('a first local capture retains the supplier revision clock and repeated identical retrieval adds no edition', t => {
  const root = directory(t);
  assert.equal(news.captureProviderBatch(root, [story], {now: time}).captured, 1);
  const repeated = news.captureProviderBatch(root, [story], {now: time + 2000});
  const current = news.queryAt(root, {now: time + 2000, asOf: time + 2000});
  assert.equal(repeated.captured, 0);
  assert.equal(current.total, 1);
  assert.equal(current.rows[0].evidence.firstObservedEditionRevisedAt, story.revisedAt);
  assert.equal(current.rows[0].evidence.revisedAt, null);
  assert.equal(current.rows[0].supportStatus, 'unknown');
  assert.equal(news.queryAt(root, {now: time + 2000, asOf: time - 1}).total, 0);
});
test('contradictory revision clocks within a first capture fail independently of batch order', t => {
  const root = directory(t);
  const different = {...story, revisedAt: story.revisedAt - 1};
  for (const input of [[story, different], [different, story]]) {
    const result = news.captureProviderBatch(root, input, {now: time});
    assert.equal(result.rejected, 2);
    assert.equal(result.captured, 0);
    assert.equal(news.query(root, {now: time}).total, 0);
  }
});
test('provider cannot roll an existing source clock back behind the first observed edition', t => {
  const root = directory(t);
  news.captureProviderBatch(root, [story], {now: time});
  const result = news.captureProviderBatch(root, [{...story, summary: '延迟旧版', revisedAt: story.revisedAt - 1}], {now: time + 100});
  assert.equal(result.rejected, 1);
  assert.equal(news.query(root, {now: time + 100}).total, 1);
});
test('a late archival import is visible only at commit time and points to the exact receipt', t => {
  const root = directory(t), r = receipt(time);
  const saved = history.recordHistoryReceipt(root, r, {now: time + 1000});
  assert.equal(history.readCenterHistory(root, {day, now: time}).bars.length, 0);
  const row = history.readCenterHistory(root, {day, now: time + 1000}).bars[0];
  assert.equal(row.knownAt, time + 1000);
  assert.equal(row.receivedAt, time);
  assert.equal(row.lineage.archiveEventHash, saved.receiptId);
  assert.equal(row.sourceTimestamp, null);
});
test('conflicting same-source values expose both archive references and keep earlier cutoffs reproducible', t => {
  const root = directory(t);
  const a = history.recordHistoryReceipt(root, receipt(time), {now: time});
  const b = history.recordHistoryReceipt(root, receipt(time + 2000, '11'), {now: time + 3000});
  assert.equal(history.readCenterHistory(root, {day, now: time + 2500}).bars[0].close, 10);
  const current = history.readCenterHistory(root, {day, now: time + 3000});
  assert.equal(current.bars.length, 0);
  const issue = current.summary.issues.find(item => item.reason === 'same-source-historical-revision-conflict');
  assert.deepEqual(issue.first.archiveEventHash, a.receiptId);
  assert.deepEqual(issue.conflicting.archiveEventHash, b.receiptId);
  assert.equal(issue.conflicting.recordedAt, time + 3000);
});
test('an intraday daily candle does not become a completed observation through later import', t => {
  const root = directory(t), intraday = Date.parse(day + 'T11:00:00+08:00');
  history.recordHistoryReceipt(root, receipt(intraday), {now: time});
  const view = history.readCenterHistory(root, {day, now: time});
  assert.equal(view.bars.length, 0);
  assert.equal(view.summary.unclosedRows, 1);
  assert.equal(view.summary.canTrade, false);
});
test('visually empty material cannot contribute to eligible news coverage or the research signal', t => {
  const root = directory(t);
  const {createReader} = require('../src/core/news-signal-evidence');
  for (const field of ['body', 'title']) {
    news.appendBatch(root, [{schemaVersion: 1, source: 'fixture', eventId: field, sourceRevisionId: 'v1', kind: 'original',
      supersedes: null, title: '说明', body: '内容', [field]: '\u200b\u200d \t', url: 'https://example.test/filing',
      securities: ['600000'], receivedAt: time, publishedAt: time - 1000, revisedAt: null}], {now: time});
  }
  const view = news.queryAt(root, {symbol: '600000', now: time, asOf: time});
  assert.equal(view.contentCoverage.eligibleStatements, 0);
  assert.equal(view.summary.unknownEvents, 2);
  assert.equal(createReader()(root, {code: '600000', triggerAt: time, now: time}).originalEvidence, null);
});
test('a legacy first edition can acquire a newly observed source revision clock without backdating', t => {
  const root = directory(t);
  const legacy = {...story};
  delete legacy.revisedAt;
  news.captureProviderBatch(root, [legacy], {now: time});
  const original = fs.readFileSync(path.join(root, '000001.json'));
  assert.equal(news.captureProviderBatch(root, [story], {now: time + 500}).captured, 1);
  assert.equal(news.captureProviderBatch(root, [story], {now: time + 900}).captured, 0);
  const early = news.queryAt(root, {now: time + 1000, asOf: time}).rows[0].evidence;
  assert.equal(early.firstObservedEditionRevisedAt, undefined);
  assert.equal(early.revisedAt, null);
  assert.equal(news.query(root, {now: time + 1000}).rows[0].evidence.revisedAt, story.revisedAt);
  assert.deepEqual(fs.readFileSync(path.join(root, '000001.json')), original);
});
test('an untimed correction cannot reset the ordering of subsequent publisher clocks', t => {
  const root = directory(t);
  for (const [i, revisedAt] of [null, time - 400, null].entries()) {
    const capture = news.captureProviderBatch(root, [{...story, summary: 'edition-' + i, revisedAt}], {now: time + i});
    assert.equal(capture.captured, 1);
  }
  const late = news.captureProviderBatch(root, [{...story, summary: 'late arrival', revisedAt: time - 500}], {now: time + 3});
  assert.equal(late.rejected, 1);
  assert.equal(news.query(root, {now: time + 3}).rows[0].evidence.body, 'edition-2');
});
