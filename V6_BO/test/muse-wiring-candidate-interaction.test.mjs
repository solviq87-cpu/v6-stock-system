import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';

const root = new URL('../public/nova/', import.meta.url);
const html = readFileSync(new URL('muse-candidate.html', root), 'utf8');
const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)[1]
  .replaceAll("from './", `from '${root.href}`)
  .replaceAll("import('./", `import('${root.href}`);
const date = (offset = 0) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
}).format(new Date(Date.now() + offset * 86400000));
const state = () => ({ sessionRole: 'view', marketClock: { day: date() } });
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

class Element {
  value = '';
  textContent = '';
  innerHTML = '';
  disabled = false;
  listeners = {};
  addEventListener(event, fn) { this.listeners[event] = fn; }
  input(value) { this.value = value; this.listeners.input?.(); }
  getContext() { return new Proxy({}, { get: () => () => {}, set: () => true }); }
  querySelectorAll() { return []; }
}

let pageId = 0;
async function page({ hash = '', reply }) {
  const elements = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  el('selPeriod').value = 'day';
  const calls = [];
  globalThis.document = {
    getElementById: el, querySelectorAll: () => [],
    documentElement: { outerHTML: html }, addEventListener() {},
  };
  globalThis.window = { addEventListener() {} };
  globalThis.location = { hash, pathname: '/nova/muse-candidate.html', search: '' };
  globalThis.history = { replaceState(_state, _title, url) {
    location.hash = url.startsWith('#') ? url : '';
  } };
  globalThis.fetch = async (route) => {
    calls.push(route);
    const body = await reply(route);
    return { ok: body !== 401, status: body === 401 ? 401 : 200, json: async () => body };
  };
  const module = Buffer.from(`${script}\n// ${pageId++}`).toString('base64');
  await import(`data:text/javascript;base64,${module}`);
  return { el, calls };
}

async function until(predicate) {
  for (let i = 0; i < 200; i++) {
    if (predicate()) return;
    await wait(5);
  }
  assert.fail('候选页未进入预期状态');
}

test('启动链接遇到 401 后不恢复证券或发起个股请求', async () => {
  const { el, calls } = await page({ hash: '#code=600000', reply: () => 401 });
  await until(() => /身份失效/.test(el('globalMeta').textContent));
  await until(() => !el('btnRefresh').disabled);
  assert.equal(el('inCode').value, '');
  assert.equal(location.hash, '');
  assert.deepEqual(calls, ['/api/state']);
});

test('启动刷新等待期间的新股选择优先于初始链接', async () => {
  const market = deferred();
  const { el, calls } = await page({ hash: '#code=600000',
    reply(route) {
      if (route === '/api/state') return market.promise;
      if (route.startsWith('/api/analyze?')) return { code: '000001', price: 10 };
      if (route.startsWith('/api/kline?')) return { code: '000001', rows: [] };
      return {};
    },
  });
  await until(() => calls.includes('/api/state'));
  el('inCode').input('000001');
  await el('btnStock').onclick();
  market.resolve(state());
  await until(() => !el('btnRefresh').disabled);
  assert.equal(el('inCode').value, '000001');
  assert.equal(location.hash, '#code=000001');
  assert.ok(!calls.some((route) => route.includes('600000')));
});

test('搜索关键词改动后旧的在途请求不能恢复旧结果', async () => {
  const search = deferred();
  const { el, calls } = await page({ reply(route) {
    if (route === '/api/state') return state();
    if (route.startsWith('/api/search?')) return search.promise;
    return {};
  } });
  await until(() => !el('btnRefresh').disabled && calls.includes('/api/v6/matches'));
  el('inSearch').input('600000');
  const pending = el('btnSearch').onclick();
  el('inSearch').input('000001');
  search.resolve({ items: [{ code: '600000', name: '旧结果' }] });
  await pending;
  assert.equal(el('outSearch').innerHTML, '');
  assert.match(el('metaSearch').textContent, /关键词已变化/);
});

test('K线只按有效末根判断时效，空或全无效不能完成步骤', async () => {
  let rows = [
    { date: date(-1), open: 10, high: 12, low: 9, close: 11, volume: 100 },
    { date: date(), open: 10, high: 2, low: 9, close: 11, volume: 100 },
  ];
  const { el, calls } = await page({ reply(route) {
    if (route === '/api/state') return state();
    if (route.startsWith('/api/analyze?')) return { code: '600000', price: -1 };
    if (route.startsWith('/api/kline?')) return { code: '600000', rows };
    return {};
  } });
  await until(() => !el('btnRefresh').disabled && calls.includes('/api/v6/matches'));
  el('selPeriod').value = 'month';
  el('inCode').input('600000');
  await el('btnStock').onclick();
  assert.ok(el('metaKline').textContent.includes(`末根=${date(-1)}`));
  assert.match(el('metaKline').textContent, /新鲜度=stale/);
  assert.match(el('metaStock').textContent, /报价不可用/);
  assert.doesNotMatch(el('step3').className, /done/);
  rows = [];
  await el('btnStock').onclick();
  assert.match(el('metaKline').textContent, /无有效K线/);
  assert.doesNotMatch(el('step4').className, /done/);
});

test('候选页公开宿主接口只提供注入与元数据，缺名册按未判定展示', async () => {
  const { el, calls } = await page({ reply(route) {
    if (route === '/api/state') return state();
    return {};
  } });
  await until(() => !el('btnRefresh').disabled && calls.includes('/api/v6/matches'));
  const live = window.__FAYO_LIVE_ENTRY__;
  assert.equal(live.resolvePayload, undefined);
  assert.equal(live.dispatchLive, undefined);
  const injected = live.injectRealPayloads({ '/api/fast-stock-moves/watch': {
    items: [{ code: '600000', name: '测试项' }],
  } }, { at: Number.MAX_VALUE, tradeDay: '2026-02-30' });
  assert.equal(injected.tradeDay, null);
  assert.ok(Number.isFinite(new Date(injected.injectedAt).valueOf()));
  el('in423Id').value = 'FD160';
  el('btn423').onclick();
  assert.match(el('out423').innerHTML, /计数判定 undetermined/);
  assert.match(el('out423').innerHTML, /尚未验证/);
  assert.doesNotMatch(el('out423').innerHTML, /状态 consumed/);
});
