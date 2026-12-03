'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFixture } = require('../../../V6_BO/tests/helpers/v6-studio-fixture');
const { dailyReview, freezeBoard } = require('../../../V6_BO/src/core/daily-pick-review');
const { appendEvent } = require('../../../V6_BO/src/core/research-workspace-store');

async function run() {
  const input = path.resolve(__dirname, '../fayo-strategy-comparison-20261128/history.json');
  const bytes = fs.readFileSync(input);
  const archive = JSON.parse(bytes);
  const stock = archive.stocks.find(item => item.symbol === '600000');
  const day = '2026-11-20';
  const at = Date.parse(day + 'T10:10:00+08:00');
  const received = archive.retrievedAt;
  const now = received + 1000;
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-maturity-'));
  const file = path.join(scratch, 'clock');
  fs.writeFileSync(file, String(now));
  let server;
  try {
    server = await createFixture({ count: 0, clockFile: file });
    const config = {
      root: path.join(server.tmp, 'data', 'daily-pick-research'),
      workspaceRoot: path.join(server.tmp, 'data', 'research-workspace'),
      day, authorize: () => true
    };
    // Only the selection is a fixture. Never attribute it to a historical FAYO alert.
    const code = stock.symbol;
    const decisionId = crypto.createHash('sha256').update('isolated-maturity-test-' + code + day).digest('hex');
    const freeze = freezeBoard(config.root, {
      authority: 'fayo-decision-center', schemaVersion: 1, day, calculatedAt: at,
      sessionOpen: true, ruleVersion: 'isolated-readback-fixture',
      scan: { status: 'finished', validQuotes: 1, examined: 1 },
      weather: { status: 'green', canConsider: true }, reasons: [],
      cards: [{ code, name: '隔离回放选入样本', authority: 'fayo-decision-center', day,
        decisionId, priceBasis: 'unadjusted', reason: '隔离验证复盘消费者',
        quoteBasis: { code, price: 10, source: stock.provider, quoteAt: at - 500, receivedAt: at - 100 },
        plan: { decisionId, buyLow: 9.8, buyHigh: 10, target: 12, stop: 9 } }]
    }, { now: at, authorize: config.authorize });
    const first = dailyReview({ ...config, now: at, save: true });
    assert.deepEqual(first.rows[0].windows.map(x => x.status), Array(3).fill('pending-close'));
    const crossing = dailyReview({ ...config, now: Date.parse('2026-11-23T16:00:00+08:00') });
    assert.equal(crossing.rows[0].windows[0].status, 'awaiting-review');
    assert.equal(crossing.reviewHash, null);
    appendEvent(config.workspaceRoot, 'analysis', {
      symbol: code, asOf: received, provider: stock.provider, priceBasis: stock.priceBasis,
      observationHash: archive.rawHash, bars: stock.bars
    }, { requestId: 'stage3_e06_p03_sina_archive', now: received });
    const due = dailyReview({ ...config, now: received - 1, save: true });
    assert.deepEqual(due.rows[0].windows.map(w => w.ohlc), [null, null, null]);
    const saved = dailyReview({ ...config, now, save: true });
    const url = '/api/decision-center/pick-review?day=' + day;
    const editor = await server.request(url);
    assert.equal(editor.status, 200);
    assert.equal(editor.body.result.reviewHash, saved.reviewHash);
    const rows = editor.body.result.rows;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].freezeHash, freeze.hash);
    assert.deepEqual(rows[0].windows.map(w => w.target), ['2026-11-23', '2026-11-25', '2026-11-27']);
    for (const window of rows[0].windows) {
      const bar = stock.bars.find(row => row.date === window.target);
      assert.deepEqual(window.ohlc, { open: bar.open, high: bar.high, low: bar.low, close: bar.close });
      assert.equal(window.receivedAt, received);
      assert.equal(window.observationHash, archive.rawHash);
      assert.equal(window.status, 'corporate-action-unknown');
      assert.equal(window.changePct, null);
      assert.equal(window.netReturn, null);
    }
    const viewer = await server.request(url, 'GET', null, server.viewerToken);
    assert.equal(viewer.body.locked, true);
    assert.equal(viewer.body.result, undefined);
    const result = {
      selection: 'isolated frozen fixture; original live selection and delivery unverified',
      priceSource: stock.provider, priceBasis: stock.priceBasis,
      file: path.relative(path.resolve(__dirname, '../../..'), input),
      inputSha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      providerResponseSha256: archive.rawHash, historicalReceivedAt: received,
      day, code, freezeHash: freeze.hash, reviewHash: saved.reviewHash,
      beforeFirstClose: first.rows[0].windows.map(w => w.status),
      firstCloseBeforeWorker: { status: crossing.rows[0].windows[0].status, reviewHash: crossing.reviewHash },
      beforeHistoricalReceipt: due.rows[0].windows.map(w => w.status),
      windows: rows[0].windows.map(({ days, target, status, ohlc, receivedAt, changePct, netReturn }) =>
        ({ days, target, status, ohlc, receivedAt, changePct, netReturn })),
      endpoint: url, authorizedStatus: editor.status, viewerLocked: viewer.body.locked,
      independentExecutedOrForwardSamples: 0
    };
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } finally {
    if (server) await server.close();
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
