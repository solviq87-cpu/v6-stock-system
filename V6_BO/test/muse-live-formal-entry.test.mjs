// 任务H 正式入口 muse-live.html：与候选页同一单链挂载（不重设计
// UI）+ 注入回包喂 423 逐项/单卡/40卡总览逐卡证据回归。
// 本地合成回包只证接线真达，responseVerified 恒 0/40、不签收；
// 主工程静态服务/真实登录/真实回包/真机未验（见凭据 H）。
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
const scriptOf = (h) => /<script type="module">([\s\S]*?)<\/script>/
  .exec(h)[1];
const styleOf = (h) => /<style>([\s\S]*?)<\/style>/.exec(h)[1];
const idsOf = (h) => [...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);

test('正式入口存在且与候选页同一单链：脚本/样式/元素 id 逐项一致',
  () => {
    assert.match(liveHtml, /<title>绯曜 FAYO · 正式入口 muse-live（未签收）<\/title>/);
    assert.match(liveHtml, /<h1>绯曜 FAYO · 正式入口<\/h1>/);
    assert.doesNotMatch(liveHtml, /候选正式入口|候选版/);
    // 同一单链 parity 守卫：候选页脚本改动未同步正式入口即红，
    // 防双份漂移冒充同一链（仅标题/入口标识/文件头注释可不同）。
    assert.equal(scriptOf(liveHtml), scriptOf(candHtml),
      'muse-live 与 muse-candidate 脚本不一致：同步单链后再测');
    assert.equal(styleOf(liveHtml), styleOf(candHtml));
    assert.deepEqual(idsOf(liveHtml), idsOf(candHtml));
    // 唯一派发真源 + 注入面 + 逐卡喂数调用点都在正式入口脚本内
    assert.match(liveHtml, /from '\.\/muse-live-entry\.mjs'/);
    assert.match(liveHtml, /window\.__FAYO_LIVE_ENTRY__ = liveEntry/);
    assert.match(liveHtml, /liveEntry\.dispatchLive\(rawId/);
    assert.match(liveHtml, /liveEntry\.resolvePayload\(\{/);
    assert.match(liveHtml, /p2a52CardFeedView\(id, \{ resolved: resolved\.live \}/);
    assert.match(liveHtml, /p2a52CardsFeedView\(\{ resolved: resolved\.live \}/);
    assert.match(liveHtml, /cardGapCentral\(/);
    assert.doesNotMatch(liveHtml,
      /render423|dispatchBatch72\(|dispatchIntegrated\(/);
    assert.match(liveHtml, /clearRealPayloads\('refresh'\)/);
    assert.match(liveHtml, /clearRealPayloads\('identity-clear:'/);
    assert.match(liveHtml, /name="viewport"/); // 双端复用候选 UI
  });

// ---- 正式入口 e2e（假 DOM + fetch 桩，合成回包不计签收）----
const TODAY = new Intl.DateTimeFormat('en-CA',
  { timeZone: 'Asia/Shanghai' }).format(new Date());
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
  replaceChildren() {}
  getContext() {
    return new Proxy({}, { get: () => () => {}, set: () => true });
  }
  scrollIntoView() {}
  click() { return this.onclick?.(); }
}

test('正式入口注入喂数：423/单卡/40卡总览同源，stale/拒绝/手动/刷新/role 守卫',
  async () => {
    const els = new Map();
    const el = (id) => {
      if (!els.has(id)) els.set(id, new FakeEl());
      return els.get(id);
    };
    globalThis.document = { getElementById: el,
      querySelectorAll: () => [],
      documentElement: { outerHTML: liveHtml },
      visibilityState: 'visible', addEventListener() {} };
    globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
    globalThis.location = { origin: 'https://fayo.test', hash: '',
      pathname: '/nova/muse-live.html', search: '' };
    globalThis.history = { replaceState() {} };
    const stateOk = { sessionRole: 'edit', authenticated:true,
      marketClock: { day: TODAY, trading: true }, snapshotDay: null,
      dashboard: { indices: [], mood: {},
        rows: [{ code: '600000', name: '浦发银行', price: 10 }] },
      opportunityRadar: { items: [] } };
    // 身份与数据均由主工程同源会话读取，独立页不发匿名业务请求。
    const fetchCalls = [];
    globalThis.fetch = async (route) => {
      const url = new URL(route, location.origin);
      assert.equal(url.origin, location.origin);
      const key = url.pathname + url.search;
      fetchCalls.push(key);
      if(key==='/api/lock/status')return {status:200,ok:true,json:async()=>({role:'edit',hasPassword:true,local:false})};
      return key === '/api/state'
        ? { status: 200, ok: true, json: async () => stateOk }
        : { status: 500, ok: false, json: async () => ({ error: 'x' }) };
    };
    const script = scriptOf(liveHtml)
      .replaceAll("from './", `from '${pathToFileURL(novaDir).href}/`)
      .replaceAll("import('./", `import('${pathToFileURL(novaDir).href}/`);
    const file = join(mkdtempSync(join(tmpdir(), 'live-formal-')),
      'live.mjs');
    writeFileSync(file, script);
    await import(pathToFileURL(file).href);
    for (let i = 0; i < 200; i++) {
      if (/^22 池：|^市场未取到/.test(el('metaPools').textContent)) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.deepEqual(fetchCalls.slice(0,2),['/api/lock/status','/api/state']);
    assert.match(el('metaPools').textContent, /^22 池：/);
    // 主链在正式入口真跑：市场已取（所有者会话）+ 22 池派生
    assert.match(el('pillRole').textContent, /所有者（服务端会话）/);
    assert.match(el('metaPools').textContent, /22 池/);
    const live = globalThis.window.__FAYO_LIVE_ENTRY__;
    assert.ok(live, '正式入口须暴露注入面');
    assert.equal(live.verifyDispatchTruth().ok, true);
    assert.equal(live.realPayloadSnapshot().hasPayloads, false);

    // 宿主注入合成回包表（非真实回包）：错名行 + matches 总数 +
    // diag/state，证明注入整表真达逐项与逐卡而非只到 423。
    const table = {
      '/api/state': stateOk,
      '/api/diag': { ok: true, at: Date.now() },
      '/api/fast-stock-moves/watch': { items: [
        { code: '600000', name: '平安银行' }] },
      '/api/v6/matches': { totalStocks: 5582, totalScanned: 5582,
        items: [{ code: '600000', hit: [{ id: 'h1', text: 'x' }] }] },
      '/api/quant-picks': { items: [{ code: '600000',
        name: '浦发银行' }], count: 1 },
    };
    const inj = live.injectRealPayloads(structuredClone(table),
      { source: 'test-host-synthetic', tradeDay: TODAY });
    assert.equal(inj.accepted, true);
    assert.equal(inj.acceptance, 'not-formally-accepted');
    assert.match(el('out423').innerHTML, /真实回包已注入/);
    assert.match(el('outCard').innerHTML, /真实回包已注入/);

    // 423 逐项留空走注入：错名 invalid，来源如实标注入
    el('in423Id').value = 'FD160';
    el('in423Payload').value = '';
    el('btn423').click();
    assert.match(el('out423').innerHTML, /唯一真源 FD160/);
    assert.match(el('out423').innerHTML, /状态 invalid/);
    assert.match(el('out423').innerHTML, /宿主注入真实回包/);

    // 身份只认服务端会话，前端自报旧角色不能成为授权证明。
    el('in423Id').value = 'FD064';
    el('in423Payload').value = '{"role":"view"}';
    el('btn423').click();
    assert.match(el('out423').innerHTML, /身份声明与所有者会话不一致，已拒绝/);
    assert.match(el('out423').innerHTML, /非真实回包/);

    // 单卡留空走注入：P2-A52 本卡 + card-gap 同源证据
    el('inCardId').value = 'C01';
    el('inCardPayload').value = '';
    await el('btnCard').click();
    assert.match(el('outCard').innerHTML, /P2-A52本卡结论/);
    assert.match(el('outCard').innerHTML, /喂数来源 injected/);
    assert.match(el('outCard').innerHTML, /card-gap /);
    assert.match(el('outCard').innerHTML, /宿主注入真实回包/);
    assert.match(el('outCard').innerHTML,
      /success=false\/responseVerified=false/);

    // 40 卡总览留空走注入：40 行逐卡 + 已喂字段数 >0 + 缺口列
    el('inCardPayload').value = '';
    await el('btnCardAll').click();
    const all = el('outCard').innerHTML;
    assert.match(all, /40卡总览/);
    assert.match(all, /喂数来源 injected/);
    const fed = /已喂复杂字段 (\d+)\/52/.exec(all);
    assert.ok(fed && Number(fed[1]) > 0, `已喂字段须>0: ${all.slice(0, 200)}`);
    assert.equal([...all.matchAll(/<tr><td>(C\d\d) <a data-original-card="\1" href="\/nova\/index\.html#\/[^"]+">打开工作区<\/a><\/td>/g)].length, 40);
    for (const c of ['C01', 'C20', 'C40'])
      assert.match(all, new RegExp(`<td>${c} <a data-original-card="${c}"`));
    assert.match(all, /card-gap判定\/归属\/下一步/);
    assert.match(all, /success=false\/responseVerified=false，不计签收/);

    // 手动粘贴覆盖注入且标注非真实（不混表借注入补齐）
    el('inCardId').value = 'C01';
    el('inCardPayload').value = '{"/api/diag":{"ok":true}}';
    await el('btnCard').click();
    assert.match(el('outCard').innerHTML, /喂数来源 manual/);
    assert.match(el('outCard').innerHTML, /非真实回包/);
    assert.doesNotMatch(el('outCard').innerHTML, /宿主注入真实回包/);

    // stale 注入：交易日不一致封顶，423 与总览都降级不冒充当日
    live.injectRealPayloads(structuredClone(table),
      { source: 'test-host-synthetic', tradeDay: '2020-01-01' });
    el('in423Id').value = 'FD160';
    el('in423Payload').value = '';
    el('btn423').click();
    assert.match(el('out423').innerHTML, /stale 降级/);
    el('inCardPayload').value = '';
    await el('btnCardAll').click();
    assert.match(el('outCard').innerHTML, /stale 封顶未判定/);

    // 拒绝信封路由登记降级，不因其余路由正常而报正常
    const rej = live.injectRealPayloads({
      '/api/state': { ok: false, error: 'denied' },
      '/api/v6/matches': table['/api/v6/matches'],
    }, { source: 'test-host-synthetic', tradeDay: TODAY });
    assert.deepEqual([...rej.envelopeRejectedRoutes], ['/api/state']);
    el('inCardPayload').value = '';
    await el('btnCardAll').click();
    assert.match(el('outCard').innerHTML, /拒绝信封路由 \/api\/state/);

    // 刷新清注入：刷新后留空不再走注入（落页面已取）
    await el('btnRefresh').click();
    assert.equal(live.realPayloadSnapshot().hasPayloads, false);
    el('inCardPayload').value = '';
    await el('btnCardAll').click();
    assert.doesNotMatch(el('outCard').innerHTML, /宿主注入真实回包/);
    assert.match(el('outCard').innerHTML, /喂数来源 fetched/);
  });
