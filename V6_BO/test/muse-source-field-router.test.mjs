// 分字段分场景路由测试：单项纳入/重点日级不淘汰/同上游标注/
// 自算calculated/主力口径门禁。全部为注册表逻辑，非真实行情接通证据。
import test from 'node:test'; import assert from 'node:assert/strict';
import {routeField, routeScenario, buildFieldScenarioMatrix,
  validateRegistry, evaluateSourceRetention, mainForceGate,
  FIELD_SOURCE_REGISTRY, EXCLUDED_SOURCES}
  from '../public/nova/muse-source-field-router.mjs';

const ids = xs => xs.map(x => x.sourceId);

test('注册表自检通过,排除源不在注册表', () => {
  const v = validateRegistry();
  assert.deepEqual(v.issues, []); assert.equal(v.ok, true);
  for (const x of EXCLUDED_SOURCES)
    assert.ok(!FIELD_SOURCE_REGISTRY.some(s => s.id === x.id), x.id);
});

test('全市场报价:腾讯主+新浪独立备,东财补充;重点/日级源保留不淘汰', () => {
  const r = routeField('quote', {scenario: 'full-market-10m', symbolCount: 5582});
  assert.equal(r.status, 'ok'); assert.equal(r.primary.sourceId, 'tencent');
  assert.ok(ids(r.independentBackups).includes('sina'));
  assert.ok(ids(r.candidates).includes('eastmoney'));
  const retained = ids(r.retainedNotForScenario);
  for (const id of ['futu-opend', 'efunds-indexhub', 'baostock', 'easytick-nokey'])
    assert.ok(retained.includes(id), `${id} 应保留登记而非淘汰`);
  const futu = r.retainedNotForScenario.find(x => x.sourceId === 'futu-opend');
  assert.match(futu.reason, /retained/);
});

test('单项可用纳入:注入仅报价可用源,只进报价路由且被保留', () => {
  const only = {id: 'only-quote', label: '仅报价源', upstreamFamily: 'onlyq',
    channel: 'x', independence: 'independent', readiness: 'ready',
    capabilities: {quote: {role: 'supplement', kind: 'native',
      scenarios: ['full-market-10m'], rank: 9}}};
  const reg = [...FIELD_SOURCE_REGISTRY, only];
  assert.ok(ids(routeField('quote', {registry: reg}).candidates).includes('only-quote'));
  assert.equal(evaluateSourceRetention(only).retained, true);
  assert.deepEqual(evaluateSourceRetention(only).usableFields, ['quote']);
  // 无主力字段不等于淘汰:在主力路由里是保留登记,不是 rejected
  const mf = routeField('mainForce', {registry: reg});
  assert.ok(ids(mf.retainedNotForScenario).includes('only-quote'));
  assert.ok(!ids(mf.rejected).includes('only-quote'));
});

test('重点股不淘汰:富途/易方达/AllTick在重点场景参与,超容量只降保留', () => {
  const r = routeField('focus', {scenario: 'focus-5-10s', symbolCount: 5});
  for (const id of ['futu-opend', 'efunds-indexhub', 'alltick-itick-focus',
      'eastmoney-myquant'])
    assert.ok(ids(r.candidates).includes(id), id);
  // 30只时AllTick(上限5)只降保留登记,不淘汰
  const r30 = routeField('focus', {scenario: 'focus-5-10s', symbolCount: 30});
  assert.ok(ids(r30.retainedNotForScenario).includes('alltick-itick-focus'));
  assert.equal(r.primary.sourceId, 'tencent'); // ready优先,pending不冒充主源
  const big = routeField('quote', {scenario: 'focus-5-10s', symbolCount: 500});
  assert.ok(!ids(big.candidates).includes('alltick-itick-focus'));
  const cap = big.retainedNotForScenario
    .find(x => x.sourceId === 'alltick-itick-focus');
  assert.equal(cap.reason, 'capacity-exceeded-retained-for-smaller-scope');
});

test('日级不淘汰:BaoStock/官方披露日级主源,盘中场景保留登记', () => {
  const daily = routeField('daily', {scenario: 'daily-postclose'});
  assert.ok(ids(daily.candidates).includes('baostock'));
  assert.ok(ids(daily.candidates).includes('official-daily-disclosure'));
  const intra = routeField('daily', {scenario: 'decision-15s'});
  assert.ok(ids(intra.retainedNotForScenario).includes('baostock'));
  const bao = FIELD_SOURCE_REGISTRY.find(s => s.id === 'baostock');
  assert.equal(evaluateSourceRetention(bao).dailyOnly, true);
  assert.equal(evaluateSourceRetention(bao).retained, true);
});

test('同上游通道备份标注:MyQuant/妙想/封装与东财同族不算独立备', () => {
  const r = routeField('focus', {scenario: 'focus-5-10s', symbolCount: 30,
    healthySourceIds: ['eastmoney']});
  // 健康集只有东财时主源为东财,MyQuant须标同上游通道
  assert.equal(r.primary.sourceId, 'eastmoney');
  const myq = r.candidates.find(x => x.sourceId === 'eastmoney-myquant');
  assert.equal(myq.backupType, 'same-upstream-channel');
  assert.equal(myq.sameUpstreamAsPrimary, true);
  assert.equal(myq.countsAsIndependentBackup, false);
  assert.ok(ids(r.sameUpstreamBackups).includes('eastmoney-myquant'));
  const mf = routeField('mainForce', {scenario: 'crosscheck'});
  const wrap = mf.candidates.find(x => x.sourceId === 'akshare-eastmoney-wrapper');
  assert.equal(wrap.backupType, 'same-upstream-channel');
  assert.equal(wrap.countsAsIndependentBackup, false);
  // 通达信两通道同族(注入ready克隆验标注;真实状态为pending不冒充主源)
  const tdxReady = FIELD_SOURCE_REGISTRY
    .filter(x => x.upstreamFamily === 'tdx')
    .map(x => ({...x, readiness: 'ready'}));
  const q = routeField('quote', {scenario: 'crosscheck', registry: tdxReady});
  assert.equal(q.primary.sourceId, 'tdx-tqcenter');
  assert.equal(q.candidates.find(x => x.sourceId === 'tdx-aidata').backupType,
    'same-upstream-channel');
  assert.equal(q.candidates.find(x => x.sourceId === 'tdx-aidata')
    .countsAsIndependentBackup, false);
  // 上游未披露不算独立备
  const ob = routeField('quote', {scenario: 'full-market-10m'})
    .candidates.find(x => x.sourceId === 'openbox-mcp');
  assert.equal(ob.backupType, 'unproven-upstream-backup');
  assert.equal(ob.countsAsIndependentBackup, false);
});

test('自算涨速异动标注calculated+窗口,厂商未标定窗口警告', () => {
  const sp = routeField('riseSpeed', {scenario: 'decision-15s'});
  assert.equal(sp.primary.kind, 'calculated');
  assert.equal(sp.primary.calculated, true);
  assert.match(sp.primary.kindLabel, /calculated/);
  assert.ok(sp.primary.window); assert.equal(sp.primary.requiresWindowLabel, true);
  for (const x of sp.candidates.filter(x => x.kind === 'calculated'))
    assert.ok(x.window, `${x.sourceId} 自算涨速必须带窗口`);
  const fm = routeField('riseSpeed', {scenario: 'full-market-10m'});
  const em = fm.candidates.find(x => x.sourceId === 'eastmoney');
  assert.equal(em.kind, 'vendor-calculated');
  assert.equal(em.windowCalibrated, false);
  assert.ok(fm.warnings.includes('vendor-speed-window-uncalibrated-label-required'));
  const an = routeField('stockAnomaly', {scenario: 'focus-5-10s'});
  assert.equal(an.primary.sourceId, 'eastmoney'); // 厂商异动主,自算补充
  assert.equal(an.candidates.find(x => x.sourceId === 'self-calc-engine').kind,
    'calculated');
  const board = routeField('boardAnomaly', {scenario: 'sector-watch'});
  assert.equal(board.candidates.find(x => x.sourceId === 'fuyao-ths').kind,
    'calculated'); // 扶摇无板块异动专用接口,快照自算
});

test('主力只接受口径明确源:东财主/富途重点/新浪日级,proxy与未公开口径拒绝', () => {
  const r = routeField('mainForce', {scenario: 'full-market-10m'});
  assert.equal(r.primary.sourceId, 'eastmoney');
  assert.equal(r.primary.kind, 'vendor-calculated');
  assert.ok(r.primary.definition.includes('超大+大'));
  assert.equal(r.primary.unit, 'yuan'); assert.ok(r.primary.granularity);
  const rejected = Object.fromEntries(r.rejected.map(x => [x.sourceId, x.reason]));
  assert.equal(rejected['tencent'], 'proxy-not-main-force'); // 外盘/委差/s_pk
  assert.equal(rejected['tdx-tqcenter'], 'main-force-caliber-not-explicit');
  assert.equal(rejected['fuyao-ths'], 'main-force-locked-or-paid');
  assert.equal(rejected['etf-index-calculated'], 'proxy-not-main-force');
  assert.equal(rejected['official-daily-disclosure'], 'proxy-not-main-force');
  assert.equal(rejected['altdata-evidence'], 'proxy-not-main-force');
  // 新浪仅日级:盘中保留,日级可用
  assert.ok(ids(r.retainedNotForScenario).includes('sina'));
  assert.ok(ids(routeField('mainForce', {scenario: 'daily-postclose'})
    .candidates).includes('sina'));
  // 富途重点股口径明确(定义+单位+粒度),阈值未公开在定义中明示
  const fo = routeField('mainForce', {scenario: 'focus-5-10s', symbolCount: 30});
  const futu = fo.candidates.find(x => x.sourceId === 'futu-opend');
  assert.ok(futu); assert.match(futu.definition, /阈值未公开/);
  assert.ok(fo.warnings.some(w => w.includes('not-interchangeable')));
  // 注入伪主力源:无定义/单位/粒度一律拒绝
  assert.equal(mainForceGate({role: 'primary', kind: 'vendor-calculated',
    caliberExplicit: true}).accepted, false);
  assert.equal(mainForceGate({role: 'primary', kind: 'proxy'}).reason,
    'proxy-not-main-force');
});

test('pending不冒充已接通:无ready源时primary=null只给pendingPrimary', () => {
  const r = routeField('quote', {scenario: 'focus-5-10s', symbolCount: 5,
    healthySourceIds: []});
  assert.equal(r.primary, null); assert.equal(r.status, 'pending-only');
  assert.ok(r.pendingPrimary);
  assert.ok(r.warnings.includes('no-ready-source-pending-verification-only'));
  const noPending = routeField('stockAnomaly', {scenario: 'full-market-10m',
    includePending: false});
  assert.ok(!ids(noPending.candidates).includes('fuyao-ths'));
  assert.ok(ids(noPending.retainedNotForScenario).includes('fuyao-ths'));
});

test('五档/板块/批量分场景路由', () => {
  const ob = routeField('orderBook5', {scenario: 'focus-5-10s', symbolCount: 30});
  assert.equal(ob.primary.sourceId, 'tencent');
  assert.ok(ids(ob.candidates).includes('sina'));
  assert.ok(ids(ob.candidates).includes('futu-opend'));
  assert.ok(ids(ob.rejected).includes('fuyao-ths')); // 快照无五档
  const sec = routeField('sector', {scenario: 'sector-watch'});
  assert.ok(ids(sec.candidates).includes('eastmoney'));
  assert.ok(ids(sec.candidates).includes('sina'));
  assert.match(sec.candidates.find(x => x.sourceId === 'sina').note, /无日期/);
  const batch = routeField('batch', {scenario: 'full-market-10m'});
  assert.equal(batch.primary.sourceId, 'tencent');
  assert.ok(ids(batch.retainedNotForScenario).includes('baostock')); // 日级批量保留
});

test('场景全字段与矩阵:每格有状态,主力全市场有独立备或警告', () => {
  const all = routeScenario('full-market-10m', {symbolCount: 5582});
  assert.deepEqual(Object.keys(all).sort(),
    ['batch', 'boardAnomaly', 'daily', 'focus', 'mainForce', 'orderBook5',
     'quote', 'riseSpeed', 'sector', 'stockAnomaly']);
  const m = buildFieldScenarioMatrix({symbolCount: 5582});
  assert.equal(m.quote['full-market-10m'].primary, 'tencent');
  assert.equal(m.riseSpeed['decision-15s'].primaryKind, 'calculated');
  assert.equal(m.mainForce['full-market-10m'].primary, 'eastmoney');
  assert.ok(m.quote['full-market-10m'].independentBackups.includes('sina'));
  for (const f of Object.values(m))
    for (const cell of Object.values(f))
      assert.ok(['ok', 'pending-only', 'missing'].includes(cell.status));
});

test('未知字段/场景抛错,不猜', () => {
  assert.throws(() => routeField('nope'), /unknown-field/);
  assert.throws(() => routeField('quote', {scenario: 'nope'}), /unknown-scenario/);
});

test('sector-watch报价有可分发源:腾讯主+新浪独立备,不再零分发', () => {
  const q = routeField('quote', {scenario: 'sector-watch'});
  assert.equal(q.status, 'ok');
  assert.equal(q.primary.sourceId, 'tencent');
  assert.ok(q.independentBackups.some(x => x.sourceId === 'sina'));
});
