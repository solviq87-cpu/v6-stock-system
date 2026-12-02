'use strict';

const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {server} = require('./fayo-browser-check');
const {collectTextContrast} = require('./fayo-contrast-audit');

// Exercise CSS env() in the real layout engine. Values model display cutouts;
// the device, its operating-system IME and notification delivery are separate.
async function checkInsets(page, cdp, width, height, insets) {
  await page.setViewportSize({width, height});
  await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets});
  await page.waitForFunction(top => parseFloat(getComputedStyle(document.querySelector('.fy-header')).paddingTop) >= top, insets.top);
  const controls = await page.locator('.fy-header .fy-actions button,.fy-dock button').evaluateAll(nodes =>
    nodes.map(node => {
      const {top, left, right, bottom, width, height} = node.getBoundingClientRect();
      const x = (left + right) / 2, y = (top + bottom) / 2;
      return {label: node.getAttribute('aria-label') || node.textContent.trim(), x, y, top, left, right, bottom,
        width, height, hit: node.contains(document.elementFromPoint(x, y))};
    }).filter(row => row.width && row.height));
  assert.equal(controls.length, 9);
  for (const target of controls) {
    assert.ok(target.hit && target.height >= 44 && target.width >= 44, JSON.stringify(target));
    assert.ok(target.left >= insets.left - 1 && target.right <= width - insets.right + 1 &&
      target.top >= insets.top - 1 && target.bottom <= height - insets.bottom + 1, JSON.stringify(target));
  }
  const search = controls.find(control => control.label === '搜索股票与功能');
  await page.touchscreen.tap(search.x, search.y);
  const dialog = page.getByRole('dialog', {name: '全局搜索'});
  await dialog.waitFor({state: 'visible'});
  const input = dialog.locator('input').first();
  await input.focus();
  await input.press('Escape');
  await dialog.waitFor({state: 'hidden'});
  return {width, height, insets, controls, tappedSearch: true};
}

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({executablePath: process.env.V6_UI_BROWSER || '/usr/bin/chromium',
      args: ['--no-sandbox', '--disable-dev-shm-usage']});
    const origin = 'http://127.0.0.1:' + server.address().port;
    const context = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true,
      hasTouch: true, serviceWorkers: 'block'});
    const external = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      external.push(url.origin);
      return route.abort();
    });
    await context.addInitScript(() => {
      localStorage.setItem('qd_device', 'fayo-synthetic-session');
      localStorage.setItem('qd_role', 'edit');
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.goto(origin + '/m');
    await page.locator('.fy-header .fy-actions button').first().waitFor({state: 'visible'});
    const portrait = await checkInsets(page, cdp, 390, 844, {top: 44, left: 12, right: 8, bottom: 34});
    const landscape = await checkInsets(page, cdp, 844, 390, {top: 8, left: 44, right: 34, bottom: 14});
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets: {}});
    await page.goto(origin + '/m#/pulse/review');
    const movement = page.locator('.fy-close-stocks .fy-button.quiet b.fy-positive').first();
    await movement.waitFor({state: 'visible'});
    const colors = await movement.evaluate(node => ({foreground: getComputedStyle(node).color,
      background: getComputedStyle(node.closest('button')).backgroundColor}));
    const review = await page.evaluate(collectTextContrast);
    assert.equal(review.fail, 0, JSON.stringify(review.failExamples));
    assert.deepEqual(external, []);
    console.log(JSON.stringify({browser: browser.version(), portrait, landscape, closingReview: {
      colors, checked: review.checked, pass: review.pass, fail: review.fail, unresolved: review.unresolved, exempt: review.exempt},
      scope: 'Chromium emulation; local fixture HTTP; physical device unverified'}, null, 2));
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
