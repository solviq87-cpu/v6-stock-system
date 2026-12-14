'use strict';
// Isolated synthetic contract test. Nothing leaves the temporary archive.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('node:path'),
  os = require('node:os'),
  fs = require('node:fs'),
  load = (name) => require(path.resolve(__dirname, '..', name));
const { at, fixture } = load('tests/helpers/research-workspace-fixtures');
const D = load('src/core/research-workspace-decision'),
  store = load('src/core/research-workspace-store');
const { evolutionHttp } = load('src/server/evolution-http'),
  { runWorkspaceJob } = load('src/server/research-workspace-job');
function originalContract(index) {
  const input = fixture({ index }),
    d = input.stock.bars.at(-1).date;
  input.linkage = {
    sameMarketTradeDate: true,
    tradeDate: d,
    marketTradeDate: d,
    indices: { shanghaiChangePct: 0 },
  };
  input.evidenceBundle.marketContext = { indices: { source: 'eastmoney', retrievedAt: input.asOf - 500 } };
  const source = D.buildWorkspaceDecision(input);
  const {
    schemaVersion,
    researchOnly,
    canTrade,
    canNotify,
    productionWeightsChanged,
    asOf,
    symbol,
    provider,
    tradeDate,
    priceBasis,
    observationHash,
    regime,
    regimeEvidence,
    bars,
    tradeDates,
  } = source;
  return {
    schemaVersion,
    researchOnly,
    canTrade,
    canNotify,
    productionWeightsChanged,
    asOf,
    symbol,
    provider,
    tradeDate,
    priceBasis,
    observationHash,
    regime,
    regimeEvidence,
    bars,
    tradeDates,
    name: '隔离合同',
    systems: ['fourteen', 'bazi', 'gpt', 'python'].map((id, i) => ({
      id,
      version: 'isolated-v1',
      verdict: i % 2 ? 'fail' : 'pass',
    })),
  };
}
test('synthetic journal receives real GET worker response and four fields on a flat index', async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'a-27b-integrated-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = path.join(base, 'archive'),
    workspaceRoot = path.join(base, 'workspace');
  for (const index of [70, 140])
    store.appendEvent(workspaceRoot, 'analysis', originalContract(index), {
      requestId: 'isolated_case_' + index,
      now: at(index),
    });
  const before = store.readEvents(workspaceRoot);
  const scope = { horizon: 5, asOf: at(140) };
  const req = {
    method: 'GET',
    headers: { host: 'fayo.test', authorization: 'Bearer fixture-token' },
    socket: {},
  };
  let status, body;
  await evolutionHttp(
    req,
    { writeHead: (s) => (status = s), end: (b) => (body = JSON.parse(b)) },
    {
      url: new URL('http://fayo.test/api/research/evolution?symbol=600001&horizon=5&asOf=' + scope.asOf),
      root,
      workspaceRoot,
      authenticate: () => 'edit',
      isReplica: () => false,
      clock: () => at(140),
      job: runWorkspaceJob,
    },
  );
  assert.equal(status, 200, body.error);
  assert.equal(body.result.code, '600001');
  const c = body.result.statistics.competition;
  assert.equal(c.commonSamples, 1, JSON.stringify(c.exclusions));
  assert.equal(c.groups.length, 1);
  assert.equal(c.groups[0].regime, 'index-flat');
  assert.equal(c.groups[0].regimeEvidence.status, 'frozen');
  assert.ok(
    c.groups[0].systems.every(
      (s) =>
        s.rank === null &&
        s.applicability.status === 'single-environment-observed' &&
        s.invalidation.certified === false &&
        s.statisticalUncertainty.commonSamples === 1,
    ),
  );
  class Node {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.attributes = {};
      this.listeners = {};
    }
    setAttribute(key, value) {
      this.attributes[key] = value;
    }
    addEventListener(key, cb) {
      this.listeners[key] = cb;
    }
    get textContent() {
      return this.children.map((x) => x.textContent).join('');
    }
    append(...xs) {
      this.children.push(...xs);
    }
    replaceChildren(...xs) {
      this.children = xs;
    }
  }
  const { Node: prevNode, document: prevDocument } = globalThis;
  t.after(() => {
    if (prevNode === undefined) delete globalThis.Node;
    else globalThis.Node = prevNode;
    if (prevDocument === undefined) delete globalThis.document;
    else globalThis.document = prevDocument;
  });
  globalThis.Node = Node;
  globalThis.document = {
    createElement: (tag) => new Node(tag),
    createTextNode: (textContent) => ({ textContent, children: [] }),
  };
  const { competitionPanel } = await import('../public/nova/evolution-view.js');
  const all = (n) => [n, ...n.children.flatMap(all)],
    view = competitionPanel(c, scope);
  const select = all(view).find((n) => n.attributes?.['aria-label'] === '原体系');
  const read = () => all(view).find((n) => n.attributes?.['aria-live'] === 'polite').textContent;
  for (const [i, s] of c.groups[0].systems.entries()) {
    select.value = s.system;
    select.listeners.change();
    assert.match(read(), /仅限同日上证平盘/);
    assert.match(read(), /统计不确定性/);
    assert.match(read(), /策略本身何时失效尚未确认/);
    assert.ok(read().includes(i % 2 ? '通过 0 / 1（0.00%）' : '通过 1 / 1（100.00%）'));
    assert.equal(s.riskExposure.exposurePct, i % 2 ? 0 : 100);
  }
  assert.deepEqual(store.readEvents(workspaceRoot), before);
});
for (const mode of ['after-signal', 'before-Beijing-day', 'same-Beijing-day', 'legacy-null'])
  test('worker evidence timing ' + mode, async (t) => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'a-27b-clock-'));
    t.after(() => fs.rmSync(base, { recursive: true, force: true }));
    const root = path.join(base, 'archive'),
      workspaceRoot = path.join(base, 'workspace');
    const signal = originalContract(70),
      later = originalContract(140);
    const { evidenceHash, ...body } = signal.regimeEvidence;
    if (mode === 'after-signal') body.frozenAt = body.knownAt = signal.asOf + 1;
    if (mode === 'before-Beijing-day') body.knownAt = Date.parse(signal.tradeDate + 'T00:00:00+08:00') - 1;
    if (mode === 'same-Beijing-day') body.knownAt = Date.parse(signal.tradeDate + 'T14:59:59+08:00');
    signal.regimeEvidence = { ...body, evidenceHash: store.digest(body) };
    if (mode === 'legacy-null') delete signal.regimeEvidence;
    for (const [i, data] of [signal, later].entries())
      store.appendEvent(workspaceRoot, 'analysis', data, {
        requestId: 'clock_case_' + i,
        now: data.asOf + 100,
      });
    const asOf = later.asOf + 200;
    const w = await runWorkspaceJob({
      action: 'evolution',
      root,
      workspaceRoot,
      paths: {},
      query: { code: signal.symbol, asOf, horizon: 5 },
      replica: false,
      now: asOf,
    });
    assert.equal(w.ok, true, JSON.stringify(w.error));
    const c = w.result.statistics.competition;
    assert.equal(c.denominator.reconciled, true);
    const ok = mode === 'same-Beijing-day' || mode === 'legacy-null';
    assert.equal(c.commonSamples, ok ? 1 : 0);
    if (!ok) assert.equal(c.exclusions['regime-evidence-identity-conflict'], 1);
    if (ok) assert.equal(c.groups[0].regimeEvidence.status, mode === 'legacy-null' ? 'unknown' : 'frozen');
  });
