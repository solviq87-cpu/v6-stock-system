// 任务13：145闭环候选入口D项/40卡证据缺口展示接线复跑。候选页
// 真实 onclick 模拟（假 DOM + fetch 桩，合成回包非真实回包，不计
// 签收）。D1-D6 此前已收口（d2d6 专项），本专项补 40 卡总览逐卡
// 证据 verdict+缺口列名与汇总计数，并与 evidenceDisplay 真源对账。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { evidenceDisplay } from '../public/nova/muse-card-evidence-display.mjs';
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
  globalThis.location = { hash: '', pathname: '/nova/muse-candidate.html',
    search: '' };
  globalThis.history = { replaceState() {} };
  const fetchCalls = [];
  globalThis.fetch = async (route) => {
    fetchCalls.push(route);
    const body = routes[route];
    if (body === undefined) return { status: 500, ok: false,
      json: async () => ({ error: 'stub-500' }) };
    return { status: 200, ok: true, json: async () => body };
  };
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)[1]
    .replaceAll("from './", `from '${pathToFileURL(novaDir).href}/`)
    .replaceAll("import('./", `import('${pathToFileURL(novaDir).href}/`);
  const file = join(mkdtempSync(join(tmpdir(), 'cand-overview-ev-')),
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


test('40卡总览证据缺口：逐卡verdict/缺口列名/汇总与真源对账', async () => {
  const { el } = await loadPage({}); // state 500，无已取回包
  el('inCardPayload').value = '{}'; // 手动空回包，口径确定
  await el('btnCardAll').click();
  const all = el('outCard').innerHTML;
  assert.equal((all.match(/<tr><td>C\d{2}<\/td>/g) || []).length, 40);
  assert.match(all, /<th>证据verdict<\/th><th>证据缺口/);
  // 真源对账：同载荷同角色逐卡 evidenceDisplay 汇总
  let missingCards = 0, missing = 0, noteAbsent = 0, noFieldCards = 0;
  for (let n = 1; n <= 40; n++) {
    const ev = evidenceDisplay('C' + String(n).padStart(2, '0'), {},
      { role: 'view' });
    if (ev.missingFields.length) missingCards++;
    missing += ev.missingFields.length;
    noteAbsent += ev.noteFieldsAbsent.length;
    if (ev.routesWithoutFields.length) noFieldCards++;
  }
  assert.ok(missing > 0 && noteAbsent > 0);
  // 中央共享接线后表头为 card-gap 合并出口汇总（同一真源计数）
  assert.ok(missingCards > 0 && noFieldCards > 0);
  assert.match(all, new RegExp('缺契约字段实例 ' + missing + '、'));
  assert.match(all, new RegExp('note未见 ' + noteAbsent + '、'));
  assert.match(all, /40卡 gap：contract-full-routes 5/);
  assert.match(all, /<th>card-gap判定\/归属\/下一步<\/th>/);
  // 逐卡缺口列名：C01 缺字段逐项（截断报总数）、C04 note未见、
  // C20 无证据、C36 本地卡；证据verdict 与 P2-A52 本卡结论分列
  const row = (id) => all.split('<tr>').find(r => r.startsWith('<td>' + id));
  assert.match(row('C01'), /missing/);
  assert.match(row('C01'), /缺契约字段\d+项：\/api\//);
  assert.match(row('C01'), /等\d+项/);
  assert.match(row('C04'), /blocked-no-contract/);
  assert.match(row('C04'), /note证据字段未见\d+项/);
  assert.match(row('C20'), /无字段证据/);
  assert.match(row('C36'), /local-only/);
  assert.match(row('C36'), /本地卡无后台路由/);
  assert.match(all, /responseVerified=false/);
  assert.doesNotMatch(all, /wiring-complete-offline/);
  // D4：改回包输入清总览旧结果
  el('inCardPayload').dispatch('input');
  assert.match(el('outCard').innerHTML, /旧逐卡结果已清空/);
  assert.doesNotMatch(el('outCard').innerHTML, /40卡 gap/);
});
