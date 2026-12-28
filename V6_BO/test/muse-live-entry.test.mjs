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
const mount = (role = 'edit', ctx = {}) => createLiveEntryMount({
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
  // 326 D 组要求保留影子拒绝证据，仍必须零计数。
  assert.equal(rt002.supplementary.filter(row => row.counts !== false).length, 0);
  assert.equal(rt002.supplementary.length, 1);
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
  // FD064 已取消。由仍有效的 FD058 核验原有会话来源与防提权条件。
  const retired = mount('edit').dispatchLive('FD064', {manualText:'{}'});
  assert.equal(retired.ownerResult.ok,false);
  assert.equal(retired.ownerResult.calls,0);
  assert.equal(retired.ownerResult.applyCount,0);
  assert.equal(retired.ownerResult.state,'retired');
  const view = mount('view');
  assert.equal(view.dispatchLive('FD058',
    { manualText: '{"role":"edit"}' }).countingVerdict, 'rejected');
  assert.equal(mount('edit').dispatchLive('FD058',
    { manualText: '{}' }).countingVerdict, 'classified');
  assert.equal(mount(null).dispatchLive('FD058',
    { manualText: '{"role":"edit"}' }).countingVerdict, 'rejected');
  // 纯路由表不注入 role：FD160 经注入回包+roster 正常判 invalid
  const owner = mount('edit');
  owner.injectRealPayloads(structuredClone(wrongName),
    { source: 'host', tradeDay: TODAY });
  assert.equal(owner.dispatchLive('FD160', {}).countingVerdict, 'invalid');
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
    globalThis.location = { origin: 'https://fayo.test', hash: '',
      pathname: '/nova/muse-candidate.html', search: '' };
    globalThis.history = { replaceState() {} };
    const stateOk = { sessionRole: 'edit', authenticated:true,
      marketClock: { day: TODAY, trading: true }, snapshotDay: null,
      dashboard: { indices: [], mood: {},
        rows: [{ code: '600000', name: '浦发银行', price: 10 }] },
      opportunityRadar: { items: [] } };
    // 身份与业务数据须经同源客户端核验。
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
    const script = /<script type="module">([\s\S]*?)<\/script>/
      .exec(html)[1]
      .replaceAll("from './", `from '${pathToFileURL(novaDir).href}/`)
      .replaceAll("import('./", `import('${pathToFileURL(novaDir).href}/`);
    const file = join(mkdtempSync(join(tmpdir(), 'live-entry-')),
      'candidate.mjs');
    writeFileSync(file, script);
    await import(pathToFileURL(file).href);
    for (let i = 0; i < 200; i++) {
      if (/^22 池：|^市场未取到/.test(el('metaPools').textContent)) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.deepEqual(fetchCalls.slice(0,2),['/api/lock/status','/api/state']);
    assert.match(el('metaPools').textContent, /^22 池：/);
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

// 根因 A 批：backend10 经 dispatchLive→dispatchByTruth→hub 真
// 执行（合成回包/config 只证调用链，countsAsReal 恒 false）。
test('backend10 全链：候选供数 R01/R02/R03 执行、缺供数如实、手动不 seed', () => {
  const now = Date.now();
  let role = 'edit';
  const m = createLiveEntryMount({
    getSessionRole: () => role,
    getCtx: () => ({ now, tradeDay: '2026-12-18',
      roster: { '600000': 'a', '600001': 'b' } }),
    backend10Config: {},
    getBackend10Ctx: () => ({ sessionRole: role, role }),
  });
  const fetched = {
    '/api/state': { sessionRole: 'edit',
      marketClock: { day: '2026-12-18' },
      opportunityRadar: { items: [
        { id: 'ev1', code: '600000', type: 'breakout', at: now },
        { code: '600001', type: 'x', at: now }] } },
    '/api/quant-picks': { items: [{ code: '600000',
      currentCardObservation: { quote: { price: 10.5, at: now,
        tradeDay: '2026-12-18', priceType: 'latest' } } }] },
    '/api/v6/matches': { totalStocks: 5582, totalScanned: 100,
      items: [{ code: '600000' }] },
  };
  for (const id of ['R01', 'R02', 'R03']) {
    const r = m.dispatchLive(id, { fetchedByRoute: fetched });
    assert.equal(r.owner, 'integrated', id);
    assert.equal(r.ownerRoute, 'p1b-backend10-isolation', id);
    assert.equal(r.countingVerdict, 'isolated-ok', id);
    assert.equal(r.ok, false, `${id} 隔离执行不假绿`);
    assert.equal(r.ownerResult.executed, true, id);
    assert.equal(r.ownerResult.identityTier, 'session-role', id);
    assert.equal(r.ownerResult.supply.seeded, 1, id);
    assert.equal(r.ownerResult.countsAsReal, false, id);
  }
  // 无 config 供数：真执行到 handler 后如实 missing/rejected
  const expect = { R10: 'rejected', R11: 'missing', R13: 'missing',
    R16: 'missing', R19: 'missing', R23: 'missing', SYS50: 'missing' };
  for (const [id, state] of Object.entries(expect)) {
    const r = m.dispatchLive(id, { fetchedByRoute: fetched });
    assert.equal(r.countingVerdict, state, id);
    assert.equal(r.ok, false, id);
  }
  assert.equal(m.backend10Summary().supplied, true);
  // 身份清除重置自建实例：手动粘贴不 seed（防自贴自证）
  assert.equal(m.clearRealPayloads('test').backend10Reset, true);
  const man = m.dispatchLive('R01',
    { manualText: JSON.stringify(fetched) });
  assert.equal(man.ownerResult.supply.seeded, 0);
  assert.equal(man.countingVerdict, 'missing');
  // 2ff2f892e 旧版的 view 可供数。7acb19e56 起，旧响应中残留 edit 也不能让失权会话读写。
  for (role of ['view', null, '']) {
    for (const id of ['R01', 'R02', 'R03', ...Object.keys(expect)]) {
      const denied = m.dispatchLive(id, { fetchedByRoute: fetched });
      assert.equal(denied.countingVerdict, 'rejected', id);
      assert.equal(denied.ok, false, id);
      assert.equal(denied.ownerResult.executed, false, id);
      assert.equal(Object.hasOwn(denied.ownerResult, 'computed'), false, id);
      assert.equal(Object.hasOwn(denied.ownerResult, 'supply'), false, id);
      assert.equal(denied.ownerResult.realPost, false, id);
      assert.equal(denied.ownerResult.countsAsReal, false, id);
      assert.equal(denied.ownerResult.signoffDelta, 0, id);
      assert.match(denied.ownerResult.reason, id === 'R10' ? /R10 私密证据不认.*零执行/ : /零执行不认载荷自报身份/, id);
    }
  }
  role = 'edit';
  const restored = m.dispatchLive('R01', { fetchedByRoute: fetched });
  assert.equal(restored.countingVerdict, 'isolated-ok');
  assert.equal(restored.ownerResult.supply.seeded, 1);
  assert.equal(restored.ownerResult.countsAsReal, false);
  // 无 mount 供给：hub 只贴契约明示 supplyMissing，不冒充执行
  const bare = mount('edit').dispatchLive('R01',
    { fetchedByRoute: fetched });
  assert.equal(bare.countingVerdict, 'classified-isolated-contract');
  assert.equal(bare.ownerResult.executed, false);
  assert.ok(bare.ownerResult.supplyMissing.length >= 2);
});

test('backend10 全供给链：config+account 时 10 条执行闭环（合成）', () => {
  const now = Date.now();
  const m = createLiveEntryMount({
    getSessionRole: () => 'edit',
    getCtx: () => ({ now, tradeDay: '2026-12-18',
      roster: { '600000': 'a' } }),
    backend10Config: {
      tradingDays: ['2026-12-18', '2026-12-21'],
      strategies: [1, 1, 0, 0, 1, 0].map((h, i) => ({
        id: `s${i}`, evaluator: () => ({ hit: !!h, evidence: { i } }) })),
      radarBackend: { endpoint: '/api/opportunity-radar/receiver',
        handler: (q) => ({ sampleId: 'orig-1', echo: q }) },
      suites: { core: () => ({ total: 3, passed: 3, failed: 0 }) },
    },
    getBackend10Ctx: () => ({ accountId: 'acct-1', role: 'edit' }),
  });
  const fetched = {
    '/api/state': { marketClock: { day: '2026-12-18' },
      opportunityRadar: { items: [
        { id: 'ev1', code: '600000', type: 'breakout', at: now }] } },
    '/api/quant-picks': { items: [{ code: '600000',
      currentCardObservation: { quote: { price: 10.5, at: now,
        tradeDay: '2026-12-18' } } }] },
    '/api/v6/matches': { totalStocks: 1, totalScanned: 1,
      items: [{ code: '600000' }] },
  };
  const run = (id, manual) => m.dispatchLive(id, manual
    ? { manualText: JSON.stringify(manual) }
    : { fetchedByRoute: fetched });
  for (const id of ['R01', 'R02', 'R03', 'R19', 'R23'])
    assert.equal(run(id).countingVerdict, 'isolated-ok', id);
  assert.equal(run('R10', { action: 'put', evidenceId: 'e1',
    visibility: 'private', data: { note: 'x' } })
    .countingVerdict, 'isolated-ok');
  assert.equal(run('R11', {
    endpoint: '/api/opportunity-radar/receiver', request: { q: 1 } })
    .ownerResult.computed.sampleId, 'orig-1');
  const r13 = run('R13',
    { code: '600000', day: '2026-12-18', input: {} });
  assert.equal(r13.countingVerdict, 'isolated-ok');
  run('R16', { action: 'ingest-outcome', code: '600001',
    day: '2026-12-17', hitCount: 1, outcomePct: 1 });
  run('R16', { action: 'ingest-outcome', code: '600002',
    day: '2026-12-17', hitCount: 3, outcomePct: 4 });
  const r16 = run('R16', { runId: r13.ownerResult.computed.runId });
  assert.equal(r16.ownerResult.computed.resonance, true);
  const sys = run('SYS50', { modules: Array.from({ length: 12 },
    (_, i) => ({ module: String(i + 1).padStart(2, '0'),
      history: 'h', originImpl: 'o', callPath: 'c',
      tests: { total: 1, failed: 0 } })) });
  assert.equal(sys.countingVerdict, 'isolated-ok');
  assert.equal(sys.signoffDelta, 0);
});
