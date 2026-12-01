'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {chromium} = require('playwright');
const repo = process.cwd();
const {createFixture} = require(path.join(repo, 'V6_BO/tests/helpers/v6-studio-fixture'));
const endpoints = ['/api/research/evolution', '/api/research/shortline'];
const sources = ['V6_BO/public/nova/evolution-view.js', 'V6_BO/src/server/evolution-http.js',
  'V6_BO/src/server/shortline-http.js', 'V6_BO/src/server/research-workspace-job.js'];
const digest = file => createHash('sha256').update(fs.readFileSync(path.join(repo, file))).digest('hex');

async function capture(width) {
  const server = await createFixture({count: 0});
  const origin = 'http://127.0.0.1:' + server.port;
  let browser;
  try {
    browser = await chromium.launch({executablePath: '/usr/bin/chromium', args: ['--no-sandbox','--disable-dev-shm-usage']});
    const context = await browser.newContext({viewport: {width, height: width === 390 ? 844 : 1000}, serviceWorkers: 'block'});
    await context.addInitScript(token => {
      localStorage.setItem('qd_device', token);
      localStorage.setItem('qd_role', 'edit');
    }, server.token);
    const page = await context.newPage();
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const requests = new Map(), bodies = [];
    let phase = 'initial';
    page.on('request', req => {
      const pathname = new URL(req.url()).pathname;
      if (endpoints.includes(pathname)) requests.set(req, {phase, pathname, method: req.method(), startMs: Date.now(),
        view: req.headers()['x-v6-research-view'] || null, book: req.headers()['x-v6-research-book'] || null});
    });
    page.on('response', response => {
      const row = requests.get(response.request());
      if (!row) return;
      row.status = response.status();
      bodies.push(response.json().then(value => {
        row.body = value.ok ? {ok: true, resultKeys: Object.keys(value.result || {}).sort()} :
          {ok: false, code: value.code || null, error: value.error || null};
      }).catch(() => {row.bodyUnavailable = true;}));
    });
    for (const event of ['requestfailed','requestfinished']) page.on(event, req => {
      const row = requests.get(req);
      if (row) {row.elapsedMs = Date.now() - row.startMs; row.event = event;}
    });
    const base = origin + (width === 390 ? '/m' : '/');
    await page.goto(base);
    await page.locator('.fy-product-title h1').waitFor();
    phase = 'remount';
    await page.goto(base + '#/pulse/overview', {waitUntil: 'domcontentloaded'});
    await page.locator('.fy-product-title h1').waitFor();
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline && !endpoints.every(name => [...requests.values()].some(row =>
      row.pathname === name && row.phase === phase && row.event === 'requestfinished'))) {
      await page.waitForTimeout(50);
    }
    await Promise.allSettled(bodies);
    // Wait for the replaced route's original workers to release their slots.
    await page.waitForTimeout(1200);
    const direct = [];
    for (const [name, view] of [[endpoints[0], 'home'],[endpoints[1], 'notices']]) {
      const response = await fetch(origin + name, {headers: {Authorization: 'Bearer ' + server.token, 'X-V6-Research-View': view}});
      const value = await response.json();
      direct.push({pathname: name, view, status: response.status, ok: value.ok, code: value.code || null});
    }
    return {width, role:'edit', rows:[...requests.values()].map(({startMs,...fields}) => fields), direct};
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}
(async () => {
  const result = {gitHead: execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
    sources: Object.fromEntries(sources.map(file => [file, digest(file)])), startedAt: new Date().toISOString(),
    scope:'empty native fixture; loopback only; no private archive, external transport or physical device', runs:[]};
  for (const width of [1440, 390]) result.runs.push(await capture(width));
  result.finishedAt = new Date().toISOString();
  console.log(JSON.stringify(result, null, 2));
})().catch(error => {console.error(error); process.exitCode = 1;});
