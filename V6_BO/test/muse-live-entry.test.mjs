// 正式入口隔离接线：muse-live 候选挂载三派发唯一真源定版 +
// 真实回包注入接口回归（合成回包非真实回包，不签收）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';

const TODAY = new Intl.DateTimeFormat('en-CA',
  { timeZone: 'Asia/Shanghai' }).format(new Date());
const mount = (role = 'view', ctx = {}) => createLiveEntryMount({
  getSessionRole: () => role,
  getCtx: () => ({ now: Date.now(), tradeDay: TODAY,
    roster: { '600000': '浦发银行' }, ...ctx }),
});
const wrongName = { '/api/fast-stock-moves/watch': { items: [
  { code: '600000', name: '平安银行' }] } };

test('唯一真源定版：owner 唯一计数，影子补充不计数不升级', () => {
  const m = mount();
  // EV08 三路重叠：owner=integrated，batch72+423 补充 counts=false
  const ev08 = m.dispatchLive('EV08', { manualText: '{}' });
  assert.equal(ev08.owner, 'integrated');
  assert.deepEqual([...ev08.shadowed], ['batch72', 'dispatch423']);
  assert.equal(ev08.supplementary.length, 2);
  assert.ok(ev08.supplementary.every((s) => s.counts === false));
  assert.match(ev08.displayState, /补充证据未通过，降级/);
  assert.equal(ev08.signoffDelta, 0);
  // batch72 独占：只跑 owner，无补充
  const fn110 = m.dispatchLive('FN110', { manualText: '{}' });
  assert.equal(fn110.owner, 'batch72');
  assert.equal(fn110.supplementary.length, 0);
  // P2-B 权威守卫：423 影子不并列假通过（dualRunRecommended=false）
  const rt002 = m.dispatchLive('RT002',
    { manualText: '{"role":"edit","executed":true}' });
  assert.equal(rt002.owner, 'integrated');
  assert.equal(rt002.dualRunRecommended, false);
  assert.equal(rt002.supplementary.length, 0);
  assert.equal(rt002.countingVerdict, 'rejected');
  // hub-only 编号不被门禁挡（15.A 归一、别名归一）
  assert.equal(m.dispatchLive('15.A', { manualText: '{}' }).canonicalId,
    '15.a');
  const alias = m.dispatchLive('paper.repairPositions',
    { manualText: '{}' });
  assert.equal(alias.canonicalId, 'FN038');
  assert.equal(alias.normalizedFrom, 'paper.repairPositions');
  // 未知编号零派发 fail-closed
  const unknown = m.dispatchLive('NOPE999', { manualText: '{}' });
  assert.equal(unknown.owner, null);
  assert.equal(unknown.state, 'undecided');
  assert.equal(unknown.ownerResult, undefined);
});

test('真实回包注入：校验/克隆冻结/快照不回显/stale 降级/清除', () => {
  const m = mount();
  assert.equal(m.injectRealPayloads(null).accepted, false);
  assert.equal(m.injectRealPayloads({}).accepted, false);
  assert.equal(m.injectRealPayloads({ '/api/x': [1] }).accepted, false);
  const table = { ...structuredClone(wrongName),
    'not-a-route': {}, '/api/bad': 'x',
    '/api/state': { token: 'SECRET-CANARY-123' } };
  const injected = m.injectRealPayloads(table,
    { source: 'host', tradeDay: '2020-01-01' });
  assert.equal(injected.accepted, true);
  assert.deepEqual([...injected.routes],
    ['/api/fast-stock-moves/watch', '/api/state']);
  assert.deepEqual([...injected.rejectedRoutes].sort(),
    ['/api/bad', 'not-a-route']);
  // 快照/来源标注不回显回包值
  assert.doesNotMatch(JSON.stringify(m.realPayloadSnapshot()),
    /SECRET-CANARY/);
  // TOCTOU：注入后宿主改原对象不影响已注入判定（错名仍 invalid）
  table['/api/fast-stock-moves/watch'].items[0].name = '浦发银行';
  const r = m.dispatchLive('FD160', {});
  assert.equal(r.payloadSource.sourceKind, 'injected');
  assert.equal(r.countingVerdict, 'invalid');
  assert.equal(r.payloadSource.stale, true); // 交易日不一致
  assert.match(r.displayState, /stale 降级/);
  assert.doesNotMatch(r.payloadSource.sourceLabel, /SECRET-CANARY/);
  // 清除后落回空载荷，不借旧注入
  assert.equal(m.clearRealPayloads('test').cleared, true);
  assert.equal(m.realPayloadSnapshot().hasPayloads, false);
  assert.equal(m.dispatchLive('FD160', {}).payloadSource.sourceKind,
    'empty');
});

test('载荷优先级：手动>注入>页面已取>空，手动非法不静默落回', () => {
  const m = mount();
  m.injectRealPayloads(structuredClone(wrongName),
    { source: 'host', tradeDay: TODAY });
  const fetched = { '/api/state': { sessionRole: 'view' } };
  assert.equal(m.dispatchLive('FD160', { fetchedByRoute: fetched })
    .payloadSource.sourceKind, 'injected');
  const manual = m.dispatchLive('FD160',
    { manualText: '{}', fetchedByRoute: fetched });
  assert.equal(manual.payloadSource.sourceKind, 'manual');
  assert.match(manual.payloadSource.sourceLabel, /非真实回包/);
  const bad = m.dispatchLive('FD160', { manualText: '{oops' });
  assert.equal(bad.state, 'invalid-input');
  assert.equal(bad.owner, null);
  m.clearRealPayloads('test');
  assert.equal(m.dispatchLive('FD160', { fetchedByRoute: fetched })
    .payloadSource.sourceKind, 'fetched');
  // 当日注入不标 stale
  m.injectRealPayloads(structuredClone(wrongName),
    { source: 'host', tradeDay: TODAY });
  assert.equal(m.dispatchLive('FD160', {}).payloadSource.stale, false);
});

test('role 只认会话：载荷/注入自报 edit 不提权，路由表不注入 role', () => {
  const view = mount('view');
  assert.equal(view.dispatchLive('FD064',
    { manualText: '{"role":"edit"}' }).countingVerdict, 'rejected');
  assert.equal(mount('edit').dispatchLive('FD064',
    { manualText: '{}' }).countingVerdict, 'classified');
  assert.equal(mount(null).dispatchLive('FD064',
    { manualText: '{"role":"edit"}' }).countingVerdict, 'rejected');
  // 纯路由表不注入 role：FD160 经注入回包+roster 正常判 invalid
  view.injectRealPayloads(structuredClone(wrongName),
    { source: 'host', tradeDay: TODAY });
  assert.equal(view.dispatchLive('FD160', {}).countingVerdict, 'invalid');
});

// ---- 候选页挂载 e2e（假 DOM + fetch 桩，合成回包不计签收）----
const novaDir = join(dirname(fileURLToPath(import.meta.url)),
  '../public/nova');
const html = readFileSync(join(novaDir, 'muse-candidate.html'), 'utf8');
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
  click() { return this.onclick?.(); }
}

test('候选页挂载：注入接口暴露、留空走注入、刷新清注入、三派发不直调',
  async () => {
    // 静态：候选页不再三路直调，只经 liveEntry 唯一入口
    assert.doesNotMatch(html, /render423|dispatchBatch72\(|dispatchIntegrated\(/);
    assert.match(html, /window\.__FAYO_LIVE_ENTRY__ = liveEntry/);
    assert.match(html, /liveEntry\.dispatchLive\(rawId/);
    assert.match(html, /clearRealPayloads\('refresh'\)/);
    assert.match(html, /clearRealPayloads\('identity-clear:'/);

    const els = new Map();
    const el = (id) => {
      if (!els.has(id)) els.set(id, new FakeEl());
      return els.get(id);
    };
    globalThis.document = { getElementById: el,
      querySelectorAll: () => [],
      documentElement: { outerHTML: html },
      visibilityState: 'visible', addEventListener() {} };
    globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
    globalThis.location = { hash: '',
      pathname: '/nova/muse-candidate.html', search: '' };
    globalThis.history = { replaceState() {} };
    const stateOk = { sessionRole: 'view',
      marketClock: { day: TODAY, trading: true }, snapshotDay: null,
      dashboard: { indices: [], mood: {},
        rows: [{ code: '600000', name: '浦发银行', price: 10 }] },
      opportunityRadar: { items: [] } };
    globalThis.fetch = async (route) => route === '/api/state'
      ? { status: 200, ok: true, json: async () => stateOk }
      : { status: 500, ok: false, json: async () => ({ error: 'x' }) };
    const script = /<script type="module">([\s\S]*?)<\/script>/
      .exec(html)[1]
      .replaceAll("from './", `from '${pathToFileURL(novaDir).href}/`)
      .replaceAll("import('./", `import('${pathToFileURL(novaDir).href}/`);
    const file = join(mkdtempSync(join(tmpdir(), 'live-entry-')),
      'candidate.mjs');
    writeFileSync(file, script);
    await import(pathToFileURL(file).href);
    for (let i = 0; i < 200; i++) {
      if (/22 池|市场未取到/.test(el('metaPools').textContent)) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    const live = globalThis.window.__FAYO_LIVE_ENTRY__;
    assert.ok(live, '注入接口须暴露');
    assert.equal(live.verifyDispatchTruth().ok, true);
    // 宿主注入真实回包（合成）→ 留空校验走注入，错名 invalid
    const inj = live.injectRealPayloads(structuredClone(wrongName),
      { source: 'test-host', tradeDay: TODAY });
    assert.equal(inj.accepted, true);
    assert.match(el('out423').innerHTML, /真实回包已注入/);
    el('in423Id').value = 'FD160';
    el('in423Payload').value = '';
    el('btn423').click();
    assert.match(el('out423').innerHTML, /唯一真源 FD160/);
    assert.match(el('out423').innerHTML, /owner=integrated/);
    assert.match(el('out423').innerHTML, /状态 invalid/);
    assert.match(el('out423').innerHTML, /宿主注入真实回包/);
    // 刷新清注入：刷新后留空不再走注入（落页面已取/空）
    await el('btnRefresh').click();
    assert.equal(live.realPayloadSnapshot().hasPayloads, false);
    el('in423Id').value = 'FD160';
    el('in423Payload').value = '';
    el('btn423').click();
    assert.doesNotMatch(el('out423').innerHTML, /宿主注入真实回包/);
  });
