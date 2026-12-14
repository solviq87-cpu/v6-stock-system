'use strict';
const { chromium } = require('playwright'),
  assert = require('node:assert/strict');
const { createFixture } = require(process.cwd() + '/tests/helpers/v6-studio-fixture.js');
const { buildEvolutionReport } = require(process.cwd() + '/src/core/intelligence-evolution.js');
const { digest } = require(process.cwd() + '/src/core/research-workspace-store');
const { SYSTEMS } = require(process.cwd() + '/src/core/independent-strategy-attribution');
const { dates, at } = require(process.cwd() + '/tests/helpers/research-workspace-fixtures');
// Relative luminance of opaque computed sRGB evidence text.
function luminance(rgb) {
  assert.match(rgb, /^rgb\(\d+, \d+, \d+\)$/);
  const [r, g, b] = rgb.match(/\d+/g).map((channel) => {
    const s = Number(channel) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const scope = { asOf: at(50), horizon: 5 };
function rows(index = 0, regime = 'index-up') {
  const quality = {
    schemaVersion: 1,
    status: 'observed-unverified',
    basis: 'same-day-shanghai-index-change-direction',
    regime,
    indexCode: '000001',
    shanghaiChangePct: regime === 'index-up' ? 1 : -1,
    tradeDate: dates[index],
    marketTradeDate: dates[index],
    source: 'eastmoney',
    knownAt: at(index),
    frozenAt: at(index),
    bundleHash: 'a'.repeat(64),
    observationHash: 'b'.repeat(64),
    reason: null,
    environmentCertified: false,
    longTermAdvantageClaim: false,
    meaning: '同日上证涨跌方向分组，不是市场环境认证、行情因果或生产市场择时',
  };
  return SYSTEMS.map((system, j) => ({
    system,
    symbol: '600000',
    provider: 'tencent',
    priceBasis: 'unadjusted',
    version: 'native-v1',
    horizon: 5,
    status: 'paper-estimate',
    verdict: j === 0 ? 'pass' : 'fail',
    priceReturnPct: -2,
    netReturnPct: -2.5,
    signalDate: dates[index],
    entryDate: dates[index + 1],
    exitDate: dates[index + 6],
    signalAt: at(index),
    recordedAt: at(index) + 1,
    outcomeKnownAt: at(index + 6),
    regime,
    regimeEvidence: { ...quality, evidenceHash: digest(quality) },
    costFingerprint: digest('cost'),
    scopeFingerprint: digest('scope'),
  }));
}
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  let f;
  try {
    f = await createFixture({ count: 1 });
    const origin = 'http://127.0.0.1:' + f.port;
    const report = await buildEvolutionReport({
      archive: {},
      code: '600000',
      asOf: scope.asOf,
      options: {
        rows: [
          ...rows(),
          ...rows(10, 'index-down'),
          ...rows(20, 'index-flat').map(({ regimeEvidence, ...row }) => row),
        ],
      },
    });
    const errors = [],
      external = [];
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({
        viewport: { width: 390, height: 900 },
        colorScheme: theme,
        serviceWorkers: 'block',
        reducedMotion: 'reduce',
        hasTouch: true,
      });
      await c.addInitScript(
        ({ token, theme }) => {
          localStorage.setItem('qd_device', token);
          localStorage.setItem('qd_role', 'edit');
          localStorage.setItem('fayo-ui-theme-v2', theme);
        },
        { token: f.token, theme },
      );
      const p = await c.newPage();
      p.setDefaultTimeout(7500);
      p.on('pageerror', (e) => {
        errors.push(e.message);
        console.log('error', e.message);
      });
      await p.route('**/*', async (route) => {
        const req = route.request(),
          u = new URL(req.url());
        if (u.origin !== origin) {
          external.push(u.origin);
          return route.abort();
        }
        if (req.method() === 'GET' && u.pathname === '/api/research/evolution') {
          const r = await route.fetch();
          const result = await r.json();
          if (!result.ok) throw Error('failed isolated fixture');
          result.result.statistics.competition = {
            ...report.statistics.competition,
            asOf: result.result.asOf,
          };
          return route.fulfill({ response: r, json: result });
        }
        return route.continue();
      });
      await p.goto(origin + '/#/lab/evolution');
      const root = p.locator('.fy-evolution'),
        panel = root.locator('details[data-section=research]'),
        card = root.locator('[data-competition-scope]');
      await panel.evaluate((e) => (e.open = true));
      await card.waitFor();
      const group = card.getByLabel('环境分组'),
        system = card.getByLabel('原体系', { exact: true });
      for (const width of [390, 320, 360, 375, 414, 768, 1024, 1366, 1440]) {
        await p.setViewportSize({ width, height: 1000 });
        await card.scrollIntoViewIfNeeded();
        await group.selectOption('2');
        assert.match(await group.locator('option:checked').innerText(), /环境未核实/);
        assert.match(await card.innerText(), /环境未知或原始证据不全/);
        assert.match(await card.innerText(), /个股行情 · 腾讯行情/);
        await group.selectOption('0');
        await system.selectOption('fourteen');
        await system.focus();
        await p.keyboard.press('ArrowDown');
        await p.keyboard.press('Enter');
        assert.match(await card.innerText(), /通过 0 \/ 1（0.00%）/);
        await group.selectOption('1');
        await system.selectOption('python');
        assert.match(await card.innerText(), /仅限同日上证下跌/);
        await p.evaluate(async () => {
          await document.fonts.ready;
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        });
        const size = await card.evaluate((el) => {
          const metric = (n) => ({ width: n.clientWidth, scroll: n.scrollWidth });
          const nodes = [el, ...el.querySelectorAll('select,h3,dl,dt,dd')],
            overflow = nodes
              .filter((n) => n.scrollWidth > n.clientWidth + 1)
              .map((n) => [n.tagName, metric(n)]);
          const css = (selector) => getComputedStyle(el.querySelector(selector)).color;
          return {
            doc: metric(document.documentElement),
            card: metric(el),
            overflow,
            dt: css('dt'),
            dd: css('dd'),
            label: css('span'),
            h3: css('h3'),
            selectH: el.querySelector('select').getBoundingClientRect().height,
            bg: getComputedStyle(el.closest('section.fy-panel')).backgroundColor,
          };
        });
        assert.equal(size.doc.scroll, size.doc.width);
        assert.equal(size.card.scroll, size.card.width);
        assert.deepEqual(size.overflow, []);
        assert.ok(size.selectH >= 44);
        const bg = luminance(size.bg);
        const contrast = ['dt', 'dd', 'label', 'h3'].map((k) => {
          const fg = luminance(size[k]);
          return (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
        });
        assert.ok(Math.min(...contrast) >= 4.5);
        console.log(
          JSON.stringify({
            theme,
            width,
            minContrast: Number(Math.min(...contrast).toFixed(3)),
            selectHeight: size.selectH,
            overflow: false,
          }),
        );
      }
      await c.close();
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
  } finally {
    await f?.close();
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
