// 15再下一波永久回归(2026-12-19):muse-live 模拟区(secCoreChain)
// 隔离回放页面接线。只经 liveEntry.paperReplay(hub 唯一消费口),
// 假设账非真实标注恒显,真实声明/畸形 JSON 零回放,改输入清旧。
// 行情唯一来源同 replay 专项:batch71 双源真实日K样本,不抄价;
// 初始现金为隔离模拟假设,非真实账户。假 DOM 真点击,不计签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const novaDir = join(dirname(fileURLToPath(import.meta.url)),
  '../public/nova');
const liveHtml = readFileSync(join(novaDir, 'muse-live.html'), 'utf8');
const sample = JSON.parse(readFileSync(new URL(
  '../../docs/validation/batch71-line08-sample-20261219.json',
  import.meta.url), 'utf8'));
const k = sample.kline_600000_FD024_FD025;
const bars = k.tencentDaily.map(
  ([day, open, close, high, low, volumeHands], i) => ({
    code: '600000', day, open, close, high, low, volumeHands,
    volumeShares: k.sinaDailyVolumeShares[i] }));
const input = () => ({ code: '600000', bars, initialCash: 100000,
  barsSource: 'batch71双源样本(腾讯日K+新浪量)',
  intents: [
    { confirmedDay: bars[0].day, side: 'buy', qty: 1000, limitPrice: 10.60 },
    { confirmedDay: bars[1].day, side: 'sell', qty: 1000, limitPrice: 10.00 },
  ] });

class FakeEl {
  constructor() {
    this.value = ''; this.innerHTML = ''; this.textContent = '';
    this.className = ''; this.disabled = false; this.dataset = {};
    this.clientWidth = 1000; this.clientHeight = 280; this.listeners = {};
    this.classList = { toggle() {}, add() {}, remove() {},
      contains: () => false };
  }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  querySelectorAll() { return []; }
  getContext() {
    return new Proxy({}, { get: () => () => {}, set: () => true });
  }
  scrollIntoView() {}
  focus() {}
  dispatchEvent() { return true; }
  click() { return this.onclick?.(); }
}

test('模拟区回放真点击:逐笔展示+假设账标注,拒绝/畸形/清旧', async () => {
  // 静态面:模拟区三件套在 secCoreChain 内,标注恒显,只经入口消费
  const sec = liveHtml.slice(liveHtml.indexOf('id="secCoreChain"'),
    liveHtml.indexOf('id="secRadar"'));
  for (const id of ['inPaperReplay', 'btnPaperReplay', 'outPaperReplay'])
    assert.ok(sec.includes(`id="${id}"`), `模拟区缺 ${id}`);
  assert.match(sec, /模拟盘隔离回放（假设账，非真实账户）/);
  assert.match(liveHtml, /liveEntry\.paperReplay\(input\)/);
  assert.doesNotMatch(liveHtml, /replayPaperHistory\(|runPaperReplayIsolated\(/);

  const els = new Map();
  const el = (id) => {
    if (!els.has(id)) els.set(id, new FakeEl());
    return els.get(id);
  };
  const TODAY = new Intl.DateTimeFormat('en-CA',
    { timeZone: 'Asia/Shanghai' }).format(new Date());
  globalThis.document = { getElementById: el, body: el('__body'),
    querySelectorAll: () => [],
    documentElement: { outerHTML: liveHtml },
    visibilityState: 'visible', addEventListener() {} };
  globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
  globalThis.location = { origin: 'https://fayo.test', hash: '',
    pathname: '/nova/muse-live.html', search: '' };
  globalThis.history = { replaceState() {} };
  const stateOk = { sessionRole: 'view',
    marketClock: { day: TODAY, trading: true }, snapshotDay: null,
    dashboard: { indices: [], mood: {}, rows: [] },
    opportunityRadar: { items: [] } };
  globalThis.fetch = async (route) =>
    new URL(route, location.origin).href ===
      location.origin + '/api/state'
      ? { status: 200, ok: true, json: async () => stateOk }
      : { status: 500, ok: false, json: async () => ({ error: 'x' }) };
  const script = /<script type="module">([\s\S]*?)<\/script>/
    .exec(liveHtml)[1]
    .replaceAll("from './", `from '${pathToFileURL(novaDir).href}/`)
    .replaceAll("import('./", `import('${pathToFileURL(novaDir).href}/`);
  const file = join(mkdtempSync(join(tmpdir(), 'live-replay-')),
    'live.mjs');
  writeFileSync(file, script);
  await import(pathToFileURL(file).href);
  for (let i = 0; i < 200; i++) {
    if (/22 池|市场未取到/.test(el('metaPools').textContent)) break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(
    globalThis.window.__FAYO_LIVE_ENTRY__.paperReplaySummary().pageUiWired,
    true);

  // 真实样本回放真达页面:次根开盘成交价/现金后/对账/期末投影
  el('inPaperReplay').value = JSON.stringify(input());
  el('btnPaperReplay').click();
  const html = el('outPaperReplay').innerHTML;
  assert.match(html, /隔离模拟回放（假设账，非真实账户，未落账）/);
  assert.match(html, /verdict=replayed/);
  assert.ok(html.includes(String(bars[1].open)), '买入成交价=次根开盘');
  assert.ok(html.includes(String(bars[2].open)), '卖出成交价=次根开盘');
  assert.match(html, /现金后\(假设账\)/);
  assert.match(html, /成交价=次根开盘:是/);
  assert.match(html, /期末投影（假设账，非真实账户，未落账）/);
  assert.match(html, /countsAsReal=false、persisted=false、realAccount=false/);
  assert.match(html, /bars 来源申报=batch71双源样本/);

  // 改输入即清旧结果,不留无标签残留
  for (const fn of el('inPaperReplay').listeners.input ?? []) fn();
  assert.match(el('outPaperReplay').innerHTML, /旧结果已清空/);
  assert.doesNotMatch(el('outPaperReplay').innerHTML, /verdict=replayed/);

  // 真实账户声明整单拒绝零回放,身份值不回显
  el('inPaperReplay').value = JSON.stringify(
    { ...input(), accountId: 'REAL-ACC-9' });
  el('btnPaperReplay').click();
  assert.match(el('outPaperReplay').innerHTML, /verdict=rejected/);
  assert.match(el('outPaperReplay').innerHTML,
    /replay-real-claim-not-allowed:accountId/);
  assert.match(el('outPaperReplay').innerHTML, /无成交投影条目/);
  assert.ok(!el('outPaperReplay').innerHTML.includes('REAL-ACC-9'));

  // 畸形 JSON / 非对象未判定零回放,假设账标注仍在
  for (const bad of ['{oops', '[1,2]', '']) {
    el('inPaperReplay').value = bad;
    el('btnPaperReplay').click();
    assert.match(el('outPaperReplay').innerHTML, /未判定，零回放/);
    assert.match(el('outPaperReplay').innerHTML, /假设账，非真实账户/);
  }

  // barsSource 注入标记经 esc 转义,不进 DOM 原始 HTML
  el('inPaperReplay').value = JSON.stringify(
    { ...input(), barsSource: '<img src=x onerror=alert(1)>' });
  el('btnPaperReplay').click();
  assert.ok(!el('outPaperReplay').innerHTML.includes('<img'));
  assert.match(el('outPaperReplay').innerHTML, /&lt;img/);
});
