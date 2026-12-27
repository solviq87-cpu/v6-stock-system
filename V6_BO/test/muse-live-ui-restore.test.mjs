// 任务B 恢复冻结 UI（2026-12-19）：muse-live.html 此前以候选诊断页
// 整体替代冻结页，丢失冻结壳 13 DOM ID、11 类导航、全局搜索、
// 40 卡目录与 K 线全屏/年线。本测试守卫：13 ID 在位、候选供数 id
// 全集保留、导航/目录/搜索/全屏真可点（假 DOM+fetch 桩，合成回包
// 不计签收）、年线聚合数值正确、身份失效关浮层清搜索。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const novaDir = join(dirname(fileURLToPath(import.meta.url)),
  '../public/nova');
const liveHtml = readFileSync(join(novaDir, 'muse-live.html'), 'utf8');
const candHtml = readFileSync(join(novaDir, 'muse-candidate.html'), 'utf8');
const idsOf = (h) => [...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
const FROZEN13 = ['navToggle', 'shell', 'sideNav', 'main', 'mobileAction',
  'bottomNav', 'searchOverlay', 'searchInput', 'searchResults', 'mask',
  'sheet', 'kFull', 'toast'];

test('静态守卫：冻结 13 ID + 导航/搜索/目录/全屏入口 + 供数 id 全集', () => {
  const ids = idsOf(liveHtml);
  for (const id of FROZEN13) assert.ok(ids.includes(id), `缺冻结 id ${id}`);
  for (const id of idsOf(candHtml))
    assert.ok(ids.includes(id), `供数 id 丢失 ${id}`);
  // 底栏冻结口径：指挥/市场/选股/雷达/更多
  const bottom = /id="bottomNav"[\s\S]*?<\/nav>/.exec(liveHtml)[0];
  for (const label of ['指挥', '市场', '选股', '雷达', '更多'])
    assert.match(bottom, new RegExp(`>${label}<`));
  assert.match(liveHtml, /id="secDirectory"/); // 40 卡目录区
  assert.match(liveHtml, /<option value="year">年线<\/option>/);
  assert.match(liveHtml, /id="btnKFull"/); // 图表全屏入口
  assert.match(liveHtml, /id="btnGlobalSearch"/);
  // 冻结顶栏/图表口径：品牌、深浅色、MA 图例、底栏图标
  assert.match(liveHtml, /绯曜 <b>FAYO<\/b>/);
  assert.match(liveHtml, /id="btnTheme"/);
  assert.match(liveHtml, /id="maLegend"/);
  assert.match(liveHtml, /data-page="command"/);
  // 供数接线未被壳替代：注入面/423/逐卡调用点仍在
  assert.match(liveHtml, /window\.__FAYO_LIVE_ENTRY__ = liveEntry/);
  assert.match(liveHtml, /liveEntry\.dispatchLive\(rawId/);
  assert.match(liveHtml, /p2a52CardsFeedView\(/);
});

const TODAY = new Intl.DateTimeFormat('en-CA',
  { timeZone: 'Asia/Shanghai' }).format(new Date());
class FakeEl {
  constructor() {
    this.value = ''; this._html = ''; this.textContent = '';
    this.className = ''; this.disabled = false; this.dataset = {};
    this.clientWidth = 1000; this.clientHeight = 280; this.listeners = {};
    this._btns = new Map();
    const set = new Set();
    this.classList = { add: (c) => set.add(c), remove: (c) => set.delete(c),
      toggle: (c, force) => (force ?? !set.has(c)) ? set.add(c) : set.delete(c),
      contains: (c) => set.has(c) };
  }
  replaceChildren(...nodes) { this.innerHTML = ""; this.textContent = ""; this.children = nodes; }
  set innerHTML(v) { this._html = v; this._btns.clear(); }
  get innerHTML() { return this._html; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  dispatchEvent(e) {
    for (const fn of this.listeners[e.type] ?? []) fn({ target: this });
    return true;
  }
  querySelectorAll(sel) {
    const attr = /data-([a-z]+)/.exec(sel)?.[1];
    if (!attr) return [];
    const key = sel + '|' + this._html.length;
    if (!this._btns.has(key)) {
      const btns = [...this._html.matchAll(
        new RegExp(`data-${attr}="([^"]*)"`, 'g'))].map((m) => {
        const b = new FakeEl();
        b.dataset[attr] = m[1];
        const label = /data-label="([^"]*)"/.exec(
          this._html.slice(m.index, m.index + 160));
        if (label) b.dataset.label = label[1];
        return b;
      });
      this._btns.set(key, btns);
    }
    return this._btns.get(key);
  }
  getContext() {
    return new Proxy({}, { get: () => () => {}, set: () => true });
  }
  scrollIntoView() {}
  focus() {}
  click() { return this.onclick?.(); }
}

test('壳真可点：11 类导航/40 卡目录/全局搜索/全屏年线/401 清浮层',
  async () => {
    const els = new Map();
    const el = (id) => {
      if (!els.has(id)) els.set(id, new FakeEl());
      return els.get(id);
    };
    globalThis.document = { getElementById: el, body: el('__body'),
      querySelectorAll: () => [],
      documentElement: { outerHTML: liveHtml },
      visibilityState: 'visible', addEventListener() {} };
    globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
    globalThis.location = { origin:'https://fayo.test', replace() {}, hash: '',
      pathname: '/nova/muse-live.html', search: '' };
    globalThis.history = { replaceState() {} };
    const stateOk = { sessionRole: 'edit', authenticated:true,
      marketClock: { day: TODAY, trading: true }, snapshotDay: null,
      dashboard: { indices: [], mood: {}, rows: [] },
      opportunityRadar: { items: [] } };
    const kRows = [
      { date: '2024-06-03', open: 10, high: 12, low: 9, close: 11, volume: 100, amount: 1000 },
      { date: '2024-12-31', open: 11, high: 13, low: 10, close: 12, volume: 200, amount: 2000 },
      { date: '2025-01-02', open: 12, high: 14, low: 11, close: 13, volume: 300, amount: 3000 },
    ];
    let unauthorized = false;
    const reads=[];
    globalThis.fetch = async (request) => {
      const url=new URL(request,location.origin);
      assert.equal(url.origin,location.origin);
      const route=url.pathname+url.search;
      reads.push(route);
      if (unauthorized)
        return { status: 401, ok: false, json: async () => ({}) };
      if (route === '/api/lock/status')
        return {status:200,ok:true,json:async()=>({role:'edit',hasPassword:true,local:false})};
      if (route === '/api/state')
        return { status: 200, ok: true, json: async () => stateOk };
      if (route.startsWith('/api/kline'))
        return { status: 200, ok: true,
          json: async () => ({ code: '600000', rows: kRows }) };
      if (route.startsWith('/api/search'))
        return { status: 200, ok: true, json: async () => ({
          items: [{ code: '600000', name: '浦发银行', price: 10, pct: 1 }] }) };
      return { status: 500, ok: false, json: async () => ({ error: 'x' }) };
    };
    const script = /<script type="module">([\s\S]*?)<\/script>/
      .exec(liveHtml)[1]
      .replaceAll("from './", `from '${pathToFileURL(novaDir).href}/`)
      .replaceAll("import('./", `import('${pathToFileURL(novaDir).href}/`);
    const file = join(mkdtempSync(join(tmpdir(), 'live-ui-')), 'live.mjs');
    writeFileSync(file, script);
    await import(pathToFileURL(file).href);
    for (let i = 0; i < 200; i++) {
      if (/22 池|市场未取到/.test(el('metaPools').textContent)) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.deepEqual(reads.slice(0,2),['/api/lock/status','/api/state']);
    const shell = globalThis.window.__FAYO_UI_SHELL__;
    assert.ok(shell, '须暴露壳句柄');
    assert.equal(shell.CARD_CATALOG.length, 40);
    assert.equal(shell.NAV11.length, 11);
    // 侧栏 11 分类 + 二级目录真渲染
    for (const [label] of shell.NAV11)
      assert.match(el('sideNav').innerHTML, new RegExp(label));
    assert.match(el('sideNav').innerHTML, /40卡目录/);
    // 冻结二级目录全集：侧栏与更多抽屉同一清单、全局搜索可达
    assert.deepEqual(shell.SECONDARY_DIRS.map(([l]) => l),
      ['40卡目录','22池目录','复盘13目录','Radar24对应','飞书五类','模拟盘',
       '账户安全','量化研究','高级管理','验收详情','逐卡校验',
       '逐项校验','核心链']);
    for (const [label] of shell.SECONDARY_DIRS)
      assert.match(el('sideNav').innerHTML, new RegExp(label));
    shell.openMore();
    for (const [label] of shell.SECONDARY_DIRS)
      assert.match(el('sheet').innerHTML, new RegExp(label));
    el('moreClose').click();
    // 40 卡目录 40 张、过滤、直达带入卡号
    assert.equal([...el('outCardDir').innerHTML
      .matchAll(/data-card="C\d\d"/g)].length, 40);
    shell.renderCardDir('模拟盘');
    assert.match(el('outCardDir').innerHTML, /C10/);
    assert.doesNotMatch(el('outCardDir').innerHTML, /data-card="C11"/);
    shell.renderCardDir('');
    // 目录含冻结原名/说明（C37 无乱码、C03 七池口径）
    assert.match(el('outCardDir').innerHTML, /C37 · 决策中心与每日选股复盘/);
    assert.match(el('outCardDir').innerHTML, /机会池（七池）/);
    assert.doesNotMatch(el('outCardDir').innerHTML, /�/);
    // 点卡先看说明抽屉（冻结 inspectCard），再带入校验
    el('outCardDir').querySelectorAll('button[data-card]')
      .find((b) => b.dataset.card === 'C10').click();
    assert.match(el('sheet').innerHTML, /模拟盘/);
    assert.match(el('sheet').innerHTML, /查看已接入部分/);
    el('sheetCardGo').click();
    assert.equal(el('inCardId').value, 'C10');
    assert.match(el('toast').textContent, /C10/);
    // 11 中心分组导航（CENTERS/PAGES 原名+图标）
    assert.equal(shell.PAGES11.length, 11);
    assert.match(el('sideNav').innerHTML, /全局指挥中心/);
    assert.match(el('sideNav').innerHTML, /Radar 实时雷达中心/);
    assert.match(el('sideNav').innerHTML, /智能决策/);
    // 11 中心逐个接线：归属卡全集恰一次、接线区 id 真实存在、
    // 每中心如实标注独立页未接通（不造演示页）
    const wiring = shell.CENTER_WIRING;
    assert.deepEqual(Object.keys(wiring).sort(),
      shell.PAGES11.map((p) => p[0]).sort());
    const owned = Object.values(wiring).flatMap((w) => w.cards);
    assert.equal(owned.length, 40);
    assert.equal(new Set(owned).size, 40);
    assert.deepEqual([...owned].sort(),
      shell.CARD_CATALOG.map((c) => c[0]).sort());
    for (const w of Object.values(wiring)) {
      assert.ok(w.sections.length >= 2 && w.cards.length >= 1);
      assert.match(w.gap, /未接通/);
      for (const [, sec] of w.sections)
        assert.match(liveHtml, new RegExp(`id="${sec}"`));
    }
    // 点侧栏中心开该中心抽屉：雷达与持仓此前同落 secCoreChain，
    // 现抽屉内容可区分（归属卡/缺口不同），区按钮直达、卡按钮看说明
    const navBtn = (label) => el('sideNav')
      .querySelectorAll('button[data-go]')
      .find((b) => b.dataset.label === label);
    navBtn('Radar 实时雷达中心').click();
    assert.match(el('sheet').innerHTML, /Radar 实时雷达中心/);
    assert.match(el('sheet').innerHTML, /C38 · 机会雷达/);
    assert.match(el('sheet').innerHTML, /独立 Radar 页.*未接通/);
    assert.doesNotMatch(el('sheet').innerHTML, /data-card="C10"/);
    el('sheet').querySelectorAll('button[data-go]')[0].click();
    assert.match(el('toast').textContent, /已直达本页接线区/);
    // Radar 24 项逐项面接本页：R01–R24 全集恰一次、接线区 id 真实
    // 存在、逐项未判定不造演示、R24 外部项无带入校验、带入逐项
    // 校验真达 sec423、全局搜索可达逐项
    assert.deepEqual(shell.RADAR24.map(([id]) => id),
      Array.from({ length: 24 }, (_, i) =>
        'R' + String(i + 1).padStart(2, '0')));
    for (const [, , sec] of shell.RADAR24)
      assert.match(liveHtml, new RegExp(`id="${sec}"`));
    assert.match(liveHtml, /id="secRadar"/);
    assert.equal([...el('outRadar24').innerHTML
      .matchAll(/data-radar-go=/g)].length, 24);
    assert.equal([...el('outRadar24').innerHTML
      .matchAll(/data-radar-check=/g)].length, 23);
    assert.doesNotMatch(el('outRadar24').innerHTML,
      /data-radar-check="R24"/);
    assert.equal([...el('outRadar24').innerHTML
      .matchAll(/未判定/g)].length >= 24, true);
    assert.match(el('metaRadar').textContent, /opportunityRadar 已取 0 条/);
    assert.match(el('metaRadar').textContent, /不逐项冒充证据通过/);
    shell.goto423('R04');
    assert.equal(el('in423Id').value, 'R04');
    assert.match(el('toast').textContent, /R04 已带入逐项校验/);
    // 复盘 13 项逐项面接本页（同 Radar24 做法）：REVIEW01–13 全集
    // 恰一次、接线区 id 真实存在、逐项未判定不造演示、13 项均可
    // 带入逐项校验且真达、区头证据口径如实、全局搜索可达逐项
    assert.deepEqual(shell.REVIEW13.map(([id]) => id),
      Array.from({ length: 13 }, (_, i) =>
        'REVIEW' + String(i + 1).padStart(2, '0')));
    for (const [, , sec] of shell.REVIEW13)
      assert.match(liveHtml, new RegExp(`id="${sec}"`));
    assert.match(liveHtml, /id="secReview"/);
    assert.equal([...el('outReview13').innerHTML
      .matchAll(/data-reviewgo=/g)].length, 13);
    assert.equal([...el('outReview13').innerHTML
      .matchAll(/data-reviewcheck=/g)].length, 13);
    assert.equal([...el('outReview13').innerHTML
      .matchAll(/未判定/g)].length >= 13, true);
    assert.match(el('outReview13').innerHTML, /REVIEW08 · 集合竞价复盘/);
    assert.match(el('metaReview').textContent, /不逐项冒充证据通过/);
    assert.match(el('metaReview').textContent, /五期限绩效面.*未接通/);
    el('outReview13').querySelectorAll('button[data-reviewcheck]')
      .find((b) => b.dataset.reviewcheck === 'REVIEW08').click();
    assert.equal(el('in423Id').value, 'REVIEW08');
    assert.match(el('toast').textContent, /REVIEW08 已带入逐项校验/);
    shell.openSearch();
    el('searchInput').value = '涨停池';
    await el('searchInput').listeners.input[0]({ target: el('searchInput') });
    await new Promise((r) => setTimeout(r, 20));
    assert.match(el('searchResults').innerHTML, /REVIEW02 · 涨停池/);
    el('searchResults').querySelectorAll('button[data-reviewhit]')
      .find((b) => b.dataset.reviewhit === 'REVIEW02').click();
    assert.equal(el('searchOverlay').classList.contains('show'), false);
    assert.match(el('toast').textContent, /REVIEW02 复盘13/);
    shell.openCenter('position');
    assert.match(el('sheet').innerHTML, /持仓与风险管理中心/);
    assert.match(el('sheet').innerHTML, /data-card="C10"/);
    el('sheet').querySelectorAll('button[data-card]')
      .find((b) => b.dataset.card === 'C10').click();
    assert.match(el('sheet').innerHTML, /模拟盘/);
    el('sheetClose').click();
    // MA 图例渲染 + 深浅色切换
    assert.match(el('maLegend').innerHTML, /MA5/);
    assert.match(el('maLegend').innerHTML, /MA60/);
    el('btnTheme').click();
    assert.equal(el('__body').classList.contains('light'), true);
    el('btnTheme').click();
    // 全局搜索：本地卡索引 + 股票真实检索，点击股票进个股
    el('btnGlobalSearch').click();
    assert.equal(el('searchOverlay').classList.contains('show'), true);
    el('searchInput').value = '复盘13';
    await el('searchInput').listeners.input[0]({ target: el('searchInput') });
    await new Promise((r) => setTimeout(r, 20));
    assert.match(el('searchResults').innerHTML, /复盘13目录/);
    el('searchInput').value = 'C38';
    await el('searchInput').listeners.input[0]({ target: el('searchInput') });
    await new Promise((r) => setTimeout(r, 20));
    assert.match(el('searchResults').innerHTML, /C38 · 机会雷达/);
    el('searchInput').value = '600000';
    await el('searchInput').listeners.input[0]({ target: el('searchInput') });
    await new Promise((r) => setTimeout(r, 300)); // 冻结 240ms 防抖
    assert.match(el('searchResults').innerHTML, /浦发银行/);
    await el('searchResults').querySelectorAll('button[data-stock]')[0].click();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(el('searchOverlay').classList.contains('show'), false);
    assert.match(el('metaKline').textContent, /代码=600000/);
    // 年线聚合数值：2024 首开10/末收12/高13/低9/量300，2025 一根
    const year = shell.aggregatePeriod(kRows, 'year', '600000');
    assert.deepEqual(year.rows.map((r) =>
      [r.date, r.open, r.close, r.high, r.low, r.volume]),
      [['2024-01-01', 10, 12, 13, 9, 300],
       ['2025-01-01', 12, 13, 14, 11, 300]]);
    // 异股行整包拒绝不洗白
    assert.equal(shell.aggregatePeriod(
      [{ ...kRows[0], code: '000001' }], 'year', '600000')
      .identityMismatch, true);
    // 全屏入口：打开含年线切换，切年线重绘且不丢当前股
    el('btnKFull').click();
    assert.equal(el('kFull').classList.contains('show'), true);
    assert.match(el('kFull').innerHTML, /K线全屏 · 600000/);
    assert.match(el('kFull').innerHTML, /data-kzoom/); // 缩放
    assert.match(el('kFull').innerHTML, /横屏/);
    el('kFull').querySelectorAll('button[data-kperiod]')
      .find((b) => b.dataset.kperiod === 'year').click();
    assert.match(el('kFull').innerHTML, /年线/);
    assert.match(el('kFull').innerHTML, /聚合 2 根/);
    el('kFullClose').click();
    assert.equal(el('kFull').classList.contains('show'), false);
    // 401：浮层关闭、全局搜索清空、旧股不残留
    shell.openSearch();
    el('searchInput').value = '600000';
    unauthorized = true;
    await el('btnRefresh').click();
    assert.equal(el('searchOverlay').classList.contains('show'), false);
    assert.equal(el('searchInput').value, '');
    assert.equal(el('searchResults').innerHTML, '');
    assert.match(el('metaMarket').textContent, /401/);
  });
