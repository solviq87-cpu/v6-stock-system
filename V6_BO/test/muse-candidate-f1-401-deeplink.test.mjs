// F1 独立审查整改复跑:候选页 401 深链/初始化复活/角色失效。
// 假 DOM + fetch 桩,合成回包非真实回包,不计签收。
import { installOwnerPageFixture } from './muse-candidate-owner-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const novaDir = join(dirname(fileURLToPath(import.meta.url)), '../public/nova');
const html = readFileSync(join(novaDir, 'muse-candidate.html'), 'utf8');
const TODAY = new Intl.DateTimeFormat('en-CA',
  { timeZone: 'Asia/Shanghai' }).format(new Date());

class FakeEl {
  constructor() {
    this.value = ''; this.innerHTML = ''; this.textContent = '';
    this.className = ''; this.disabled = false; this.dataset = {};
    this.style = {}; this.clientWidth = 1000; this.clientHeight = 280;
    this.listeners = {};
    this.classList = { toggle() {}, add() {}, remove() {},
      contains: () => false };
  }
  addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); }
  querySelectorAll() { return []; }
  getContext() {
    return new Proxy({}, { get: () => () => {}, set: () => true });
  }
  scrollIntoView() {}
  click() { return this.onclick?.(); }
}

let seq = 0;
async function loadPage(routes, hash) {
  const els = new Map();
  const el = (id) => {
    if (!els.has(id)) els.set(id, new FakeEl());
    return els.get(id);
  };
  globalThis.document = {
    getElementById: el, querySelectorAll: () => [],
    documentElement: { outerHTML: html },
    visibilityState: 'visible', addEventListener() {} };
  globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
  globalThis.location = { origin: 'https://fayo.test', hash,
    pathname: '/nova/muse-candidate.html', search: '' };
  globalThis.history = { replaceState() {} };
  const fetchCalls = [];
  installOwnerPageFixture(FakeEl, routes, fetchCalls, { fallbackPath: true });
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)[1]
    .replaceAll("from './", `from '${pathToFileURL(novaDir).href}/`)
    .replaceAll("import('./", `import('${pathToFileURL(novaDir).href}/`);
  const file = join(mkdtempSync(join(tmpdir(), 'cand-f1-')),
    `candidate-${seq++}.mjs`);
  writeFileSync(file, script);
  await import(pathToFileURL(file).href);
  for (let i = 0; i < 300; i++) {
    if (/22 池|市场未取到|未登录或授权失效/.test(el('metaPools').textContent) &&
        el('btnRefresh').disabled === false) break;
    await new Promise((r) => setTimeout(r, 10));
  }
  await new Promise((r) => setTimeout(r, 50));
  return { el, fetchCalls };
}

test('F1:带证券 hash 打开且市场 401,只发一次 state,代码不复活', async () => {
  const { el, fetchCalls } = await loadPage(
    { '/api/state': 401 }, '#code=600000');
  assert.deepEqual(fetchCalls, ['/api/lock/status', '/api/state']);
  assert.equal(el('inCode').value, '');
  assert.match(el('metaMarket').textContent, /401/);
  assert.match(el('globalMeta').textContent, /身份失效/);
  assert.equal(el('chartFocus').hidden, true);
  assert.deepEqual(el('chartFocusDate').children, []);
});

test('F1:深链成功时刷新后按记录选择取个股,不在初始化末尾另发', async () => {
  const pool = { items: [], count: 0 };
  const { el, fetchCalls } = await loadPage({
    '/api/state': { authenticated: true, sessionRole: 'edit',
      marketClock: { day: TODAY, trading: true }, snapshotDay: null,
      dashboard: { indices: [], mood: {}, rows: [] },
      opportunityRadar: { items: [] } },
    '/api/quant-picks': pool, '/api/auction-resonance': pool,
    '/api/intraday-strong': pool,
    '/api/v6/matches': { items: [], totalSignals: 0 },
    '/api/analyze': { code: '600000', asOf: TODAY },
    '/api/kline': { code: '600000', rows: [] },
  }, '#code=600000');
  assert.equal(el('inCode').value, '600000');
  assert.equal(fetchCalls.filter(x => x === '/api/devices').length, 1);
  assert.ok(!fetchCalls.some(x => x.startsWith('/api/lock/pending-status')));
  assert.ok(fetchCalls.some(x => x.startsWith('/api/v6/matches')));
  assert.ok(fetchCalls.indexOf('/api/devices') > fetchCalls.findIndex(x => x.startsWith('/api/v6/matches')));
  assert.equal(fetchCalls.filter((r) => r.startsWith('/api/analyze')).length, 1);
  assert.equal(fetchCalls.filter((r) => r.startsWith('/api/kline')).length, 1);
  assert.ok(fetchCalls.indexOf('/api/state') <
    fetchCalls.findIndex((r) => r.startsWith('/api/analyze')));
});

test('F1: 已撤销的查看身份不能请求快照或深链个股', async () => {
  const { el, fetchCalls } = await loadPage({
    '/api/lock/status': { role: 'view', local: false, hasPassword: true },
  }, '#code=600000');
  assert.deepEqual(fetchCalls, ['/api/lock/status']);
  assert.equal(el('inCode').value, '');
  assert.equal(location.pathname, '/nova/index.html');
});
