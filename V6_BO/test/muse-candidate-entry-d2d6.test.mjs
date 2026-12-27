// 入口 D2-D6 整改复跑：候选页真实 onclick 模拟（假 DOM + fetch 桩，
// 合成回包非真实回包，不计签收）。覆盖：roster 传入与绑定未核降级、
// tradeDay 为空 fail-closed、逐卡默认已取回包/40卡总览、改输入清
// 旧结果、consumed 逐条列名与全域分列、忙碌态。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const novaDir = join(dirname(fileURLToPath(import.meta.url)),
  '../public/nova');
const html = readFileSync(join(novaDir, 'muse-candidate.html'), 'utf8');
const shDay = (ms) => new Intl.DateTimeFormat('en-CA',
  { timeZone: 'Asia/Shanghai' }).format(new Date(ms));
const TODAY = shDay(Date.now());
const YEST = shDay(Date.now() - 86400000);
const pool = (price = 10, day = TODAY) => ({ items: [{ code: '600000',
    name: '浦发银行', currentCardObservation: { quote: { code: '600000',
      price, priceType: 'latest', at: Date.now() - 1000,
      source: 'tencent', tradeDay: day } } }],
  count: 1, boardFallback: false, marketFrozen: false,
  freezeUnavailable: false, snapshotRetained: false, snapshotDay: null });
const poolRoutes = (price, day) => ({
  '/api/quant-picks': pool(price, day),
  '/api/auction-resonance': pool(price, day),
  '/api/intraday-strong': pool(price, day) });

class FakeEl {
  constructor() {
    this.value = ''; this.innerHTML = ''; this.textContent = '';
    this.className = ''; this.disabled = false; this.dataset = {};
    this.style = {}; this.clientWidth = 1000; this.clientHeight = 280;
    this.listeners = {};
    this.classList = { toggle() {}, add() {}, remove() {},
      contains: () => false };
  }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  dispatch(type) { for (const fn of this.listeners[type] || []) fn({}); }
  append(...nodes) {
    for (const node of nodes) if (typeof node === 'object') node.isConnected = true;
    (this.children ??= []).push(...nodes);
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
    this.innerHTML = ''; this.textContent = '';
    if (nodes.length === 0) this.value = '';
  }
  querySelectorAll() { return []; }
  getContext() {
    return new Proxy({}, { get: () => () => {}, set: () => true });
  }
  scrollIntoView() {}
  click() { return this.onclick?.(); }
}

let seq = 0;
async function loadPage(routes) {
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
  globalThis.location = { origin: 'https://fayo.test', hash: '', pathname: '/nova/muse-candidate.html',
    search: '' };
  globalThis.history = { replaceState() {} };
  const fetchCalls = [];
  globalThis.fetch = async (route) => {
    const url = new URL(route, location.origin);
    assert.equal(url.origin, location.origin);
    const key = url.pathname + url.search;
    fetchCalls.push(key);
    const body = routes[key];
    if (body === undefined) return { status: 500, ok: false,
      json: async () => ({ error: 'stub-500' }) };
    return { status: 200, ok: true, json: async () => body };
  };
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)[1]
    .replaceAll("from './", `from '${pathToFileURL(novaDir).href}/`)
    .replaceAll("import('./", `import('${pathToFileURL(novaDir).href}/`);
  const file = join(mkdtempSync(join(tmpdir(), 'cand-d2d6-')),
    `candidate-${seq++}.mjs`);
  writeFileSync(file, script);
  await import(pathToFileURL(file).href);
  // 等初始化 refreshAll 落定（市场+池）
  for (let i = 0; i < 200; i++) {
    if (/22 池|市场未取到/.test(el('metaPools').textContent)) break;
    await new Promise((r) => setTimeout(r, 10));
  }
  return { el, fetchCalls };
}

const stateOk = { sessionRole: 'view',
  marketClock: { day: TODAY, trading: true }, snapshotDay: null,
  dashboard: { indices: [], mood: {},
    rows: [{ code: '600000', name: '浦发银行', price: 10 }] },
  opportunityRadar: { items: [] } };

test('D2/D3/D4/D5/D6 状态成功：roster传入、已取回包、清旧结果、总览', async () => {
  const { el, fetchCalls } = await loadPage({
    '/api/state': stateOk, ...poolRoutes(10, TODAY),
    '/api/v6/matches': { items: [{ code: '600000', name: '浦发银行' }],
      totalSignals: 1 } });
  const callsAfterInit = fetchCalls.length;

  // D2：错名 FD160 经已取回包 roster 判 invalid（此前 consumed）
  el('in423Id').value = 'FD160';
  el('in423Payload').value = JSON.stringify(
    { '/api/fast-stock-moves/watch': { items: [
      { code: '600000', name: '平安银行' }] } });
  el('btn423').click();
  assert.match(el('out423').innerHTML, /状态 invalid/);
  assert.match(el('out423').innerHTML, /roster已传/);
  assert.doesNotMatch(el('out423').innerHTML, /入口降级/);

  // D2：昨日 quote 三池不 consumed
  el('in423Id').value = 'FD182';
  el('in423Payload').value = JSON.stringify(poolRoutes(10, YEST));
  el('btn423').click();
  assert.match(el('out423').innerHTML, /状态 (stale|invalid)/);
  assert.doesNotMatch(el('out423').innerHTML, /状态 consumed/);

  // D4：改 423 输入清旧结果
  el('in423Id').dispatch('input');
  assert.match(el('out423').innerHTML, /旧校验结果已清空/);
  assert.doesNotMatch(el('out423').innerHTML, /FD182/);

  // D3+D5：逐卡留空默认已取回包，consumed 逐条列名，来源标注
  el('inCardId').value = 'C03';
  el('inCardPayload').value = '';
  const pending = el('btnCard').click();
  assert.match(el('outCard').innerHTML, /计算中/); // D5 忙碌态
  assert.equal(el('btnCard').disabled, true);
  await pending;
  assert.equal(el('btnCard').disabled, false);
  const cardHtml = el('outCard').innerHTML;
  assert.match(cardHtml, /回包来源：页面已取回包/);
  assert.match(cardHtml, /\/api\/state/);
  assert.match(cardHtml, /P2-A52本卡结论/);
  assert.match(cardHtml, /consumed \d+:FD\d{3}/); // 逐条列名
  assert.match(cardHtml, /roster已传/);
  assert.equal(fetchCalls.length, callsAfterInit); // 校验零新增请求

  // D4：改卡号清旧逐卡结果
  el('inCardId').dispatch('input');
  assert.match(el('outCard').innerHTML, /旧逐卡结果已清空/);
  assert.doesNotMatch(el('outCard').innerHTML, /P2-A52本卡结论/);

  // D6：三池价差本卡 invalid 且明说源于 quote、全域非本卡
  el('inCardId').value = 'C03';
  el('inCardPayload').value = JSON.stringify({
    '/api/quant-picks': pool(10, TODAY),
    '/api/auction-resonance': pool(10.5, TODAY),
    '/api/intraday-strong': pool(10, TODAY) });
  await el('btnCard').click();
  assert.match(el('outCard').innerHTML, /P2-A52本卡结论 invalid/);
  assert.match(el('outCard').innerHTML, /invalid源于quote价差分歧/);
  assert.match(el('outCard').innerHTML, /候选证据全域（非本卡结论/);
  assert.match(el('outCard').innerHTML, /手动粘贴载荷/);

  // D5：无复杂字段卡不重复展开全域清单
  el('inCardId').value = 'C04';
  el('inCardPayload').value = '{}';
  await el('btnCard').click();
  assert.match(el('outCard').innerHTML, /不重复展开/);
  assert.doesNotMatch(el('outCard').innerHTML, /未判定:FD140/);

  // D3：40卡总览逐卡行 + 全域只出现一次
  el('inCardPayload').value = '';
  await el('btnCardAll').click();
  const all = el('outCard').innerHTML;
  assert.equal((all.match(/<tr><td>C\d{2}<\/td>/g) || []).length, 40);
  assert.equal((all.match(/候选证据全域/g) || []).length, 1);
  assert.match(all, /回包来源：页面已取回包/);
});

test('D2 状态失败：tradeDay为空fail-closed、roster未提供绑定未核降级', async () => {
  const { el } = await loadPage({}); // /api/state 500，池不派生

  // 错名 FD160 无 roster：hub 判 consumed，入口层降级未判定
  el('in423Id').value = 'FD160';
  el('in423Payload').value = JSON.stringify(
    { '/api/fast-stock-moves/watch': { items: [
      { code: '600000', name: '平安银行' }] } });
  el('btn423').click();
  assert.match(el('out423').innerHTML, /roster未提供/);
  assert.match(el('out423').innerHTML, /code-name绑定未核/);
  assert.match(el('out423').innerHTML, /入口降级.*未判定/);
  assert.match(el('out423').innerHTML, /交易日未取到/);

  // 昨日 quote + tradeDay=null：不 consumed
  el('in423Id').value = 'FD182';
  el('in423Payload').value = JSON.stringify(poolRoutes(10, YEST));
  el('btn423').click();
  assert.doesNotMatch(el('out423').innerHTML, /状态 consumed/);
  assert.match(el('out423').innerHTML, /fail-closed/);

  // 逐卡留空且无已取回包：空回包未判定 + roster未提供可见
  el('inCardId').value = 'C03';
  el('inCardPayload').value = '';
  await el('btnCard').click();
  assert.match(el('outCard').innerHTML, /无注入\/已取回包/);
  assert.match(el('outCard').innerHTML, /roster未提供/);
  assert.doesNotMatch(el('outCard').innerHTML, /本卡结论 consumed-offline/);
});

test('D3/D5 静态：多行载荷框、导航入口、文案同步P2-A52', () => {
  assert.match(html, /<textarea id="inCardPayload" rows="3"/);
  assert.match(html, /<textarea id="in423Payload" rows="3"/);
  assert.match(html, /data-go="secClosure">逐卡校验/);
  assert.match(html, /id="btnCardAll"/);
  const sec = html.slice(html.indexOf('id="secClosure"'),
    html.indexOf('id="outCard"'));
  assert.match(sec, /P2-A52/);
  assert.match(sec, /留空依次用宿主注入真实回包、页面已取回包/);
  assert.doesNotMatch(sec, /复杂卡恒 blocked-no-contract、/);
});

test('P2-A45 D2-D6收口：严格日期、非对象载荷、gate/undated可见、423防重入', async () => {
  const { el } = await loadPage({
    '/api/state': stateOk, ...poolRoutes(10, TODAY),
    '/api/v6/matches': { items: [{ code: '600000', name: '浦发银行',
        hit: [{ id: 'h', text: 'x' }] }],
      totalScanned: 5582, totalStocks: 5582, totalSignals: 1,
      hasMore: false, nextCursor: null, completeForScope: true,
      liveCertified: false } });
  // D6：全域 gate 可用性可见
  el('inCardId').value = 'C03';
  el('inCardPayload').value = '';
  await el('btnCard').click();
  assert.match(el('outCard').innerHTML, /gate可用=(是|否)/);
  // D3：非对象 JSON 载荷拒绝，不冒充路由表校验
  el('inCardPayload').value = '[1,2]';
  await el('btnCard').click();
  assert.match(el('outCard').innerHTML, /须为 JSON 对象/);
  el('inCardPayload').value = '"x"';
  await el('btnCardAll').click();
  assert.match(el('outCard').innerHTML, /须为 JSON 对象/);
  // D5：423 校验后按钮恢复可用（防重入守卫不卡死）
  el('in423Id').value = 'FD173';
  el('in423Payload').value = JSON.stringify(
    { '/api/v6/matches': { items: [{ code: '600000', name: '浦发银行',
        hit: [{ id: 'h', text: 'x' }] }], totalSignals: 1 } });
  el('btn423').click();
  assert.equal(el('btn423').disabled, false);
  // coverage 缺失的 FD173 不得 consumed
  assert.doesNotMatch(el('out423').innerHTML, /状态 consumed/);
  // 静态：严格日历日 + 取数日绑定可信 tradeDay
  assert.match(html, /P2-A45 日期契约/);
  assert.match(html, /loadedDayShanghai === todayShanghai\(\)/);
  assert.match(html, /busy423/);
});

test('C06 selected stock reuses fetched day bars without making a second request or crossing identities',async()=>{
  const routes={'/api/state':stateOk,...poolRoutes(10,TODAY),
    '/api/kline?code=600000':{ok:true,code:'600000',rows:[{date:TODAY,open:10,close:10,
      high:11,low:9,volume:494764.86,volumeUnit:'lots',volumeShares:49476486,volumeStatus:'reported',
      amount:516867852,amountYuan:516867852,amountMethod:'reported',amountStatus:'reported',amountUnit:'CNY'}]}};
  const {el,fetchCalls}=await loadPage(routes);
  el('inCode').value='600000'; el('selPeriod').value='day';
  await el('btnStock').click();
  const count=fetchCalls.length;
  el('inCardId').value='C06';
  await el('btnCard').click();
  assert.ok(fetchCalls.includes('/api/kline?code=600000'));
  assert.match(el('outCard').innerHTML,/consumed 2:FD024,FD025/,el('metaKline').textContent);
  assert.equal(fetchCalls.length,count);
  el('inCode').value='000001'; el('inCode').dispatch('input');
  await el('btnCard').click();
  assert.match(el('outCard').innerHTML,/consumed 0\/未判定 2:FD024,FD025/);
  routes['/api/kline?code=000001']=routes['/api/kline?code=600000'];
  await el('btnStock').click();
  await el('btnCard').click();
  assert.match(el('outCard').innerHTML,/consumed 0\/未判定 2:FD024,FD025/);
});
