'use strict';

// Run from the worktree under test. The full server and all login state live in a temporary fixture.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { createFixture } = require(path.resolve('V6_BO/tests/helpers/v6-studio-fixture'));
const { fixture } = require(path.resolve('V6_BO/tests/helpers/adaptive-fixture'));

async function main() {
  const server = await createFixture({ count: 3 });
  let browser;
  try {
    const origin = 'http://127.0.0.1:' + server.port;
    const sample = Buffer.from(JSON.stringify(fixture(110)));
    const runs = [];
    browser = await chromium.launch({ executablePath: process.env.V6_UI_BROWSER || '/usr/bin/chromium',
      args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      try {
        await context.addInitScript(token => {
          localStorage.setItem('qd_device', token);
          localStorage.setItem('qd_role', 'edit');
        }, server.token);
        const page = await context.newPage(), external = [], errors = [];
        page.setDefaultTimeout(15000);
        page.on('pageerror', error => errors.push(error.name));
        await page.route('**/*', route => {
          if (new URL(route.request().url()).origin === origin) return route.continue();
          external.push(new URL(route.request().url()).origin);
          return route.abort();
        });
        await page.goto(origin + (width === 390 ? '/m' : '/') + '#/lab/strategies');
        const action = page.getByRole('button', {name: '运行自适应研究', exact: true});
        const section = page.locator('section').filter({has: action}).last();
        await section.locator('input[type=file]').setInputFiles({
          name: 'simulated-history.json', mimeType: 'application/json', buffer: sample
        });
        const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/research/adaptive-market'
          && r.request().method() === 'POST', {timeout: 20000});
        await action.click();
        const reply = await response, body = await reply.json();
        assert.equal(reply.status(), 200);
        assert.equal(body.ok, true);
        assert.equal(body.result.canTrade, false);
        const models = Object.values(body.result.indexModels);
        assert.equal(models.length, 4);
        for (const model of models) {
          assert.equal(model.outOfSample.pointComparison.pairedSameOutcomes, true);
          assert.equal(model.outOfSample.returnIntervalReview.coverageGuaranteed, false);
        }
        await section.getByRole('status').filter({hasText: '已读取研究结果'})
          .waitFor({timeout: 5000});
        assert.deepEqual(external, []);
        assert.deepEqual(errors, []);
        runs.push({width, submittedViaNativePage: true, http: reply.status(), models: models.length,
          constrainedResearch: true, guaranteedCoverage: false, externalRequests: external.length, pageErrors: errors.length});
      } finally { await context.close(); }
    }
    console.log(JSON.stringify({source: 'simulated historical fixture', physicalDevices: false, runs}, null, 2));
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
