// P1-B 后台集成/入口 10 隔离接线专项（合成数据，只验隔离逻辑；
// 原反例复跑：串股/另取一份、事件身份不一致、进度虚报/重复入队、
// 私密泄漏/自报身份、重复逻辑/样本不一致、五策略冒充六/unknown
// 计命中、单命中共振/串 run、自然日复盘/重复执行、失败报全过/
// 空套件、模块缺失/自报 verdict）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { P1B_BACKEND10_IDS, P1B_BACKEND10_ROUTES,
  P1B_BACKEND10_OWNER_NULL_GAP, P1B_BACKEND10_SUPPLY_CONTRACT,
  p1bBackend10Contract, createP1bBackend10,
  dispatchBackend10Supply }
  from '../public/nova/muse-p1b-backend10-isolation.mjs';
import { dispatchTruthFor }
  from '../public/nova/muse-dispatch-truth.mjs';
import { dispatchIntegrated, dispatchP1bBackend10Isolated }
  from '../public/nova/muse-integration-hub.mjs';
import { C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';
import { P1B82_IDS } from '../public/nova/muse-p1b82-isolation.mjs';

const OWNER = { accountId: 'acct-owner', role: 'edit' };
const OTHER = { accountId: 'acct-other', role: 'edit' };
const VIEW = { accountId: 'acct-view', role: 'view' };
let clock = 1_700_000_000_000;
const now = () => clock;
const sixStrategies = hits => hits.map((hit, i) => ({
  id: `strat-${i + 1}`,
  evaluator: () => ({ hit, evidence: { i } }) }));
function make(over = {}) {
  return createP1bBackend10({ now,
    tradingDays: ['2026-12-18', '2026-12-21', '2026-12-22'],
    strategies: sixStrategies([true, true, false, false, true, false]),
    radarBackend: { endpoint: '/api/opportunity-radar',
      handler: req => ({ sampleId: 'sample-1', echo: req.q }) },
    suites: { core: () => ({ total: 10, passed: 10, failed: 0 }),
      radar: () => ({ total: 5, passed: 4, failed: 0, skipped: 1 }) },
    ...over });
}

test('注册表恰 10、唯一、在 C329 真源内、与 p1b82 互斥、路由齐', () => {
  assert.deepEqual([...P1B_BACKEND10_IDS],
    ['R01', 'R02', 'R03', 'R10', 'R11', 'R13', 'R16', 'R19', 'R23',
     'SYS50']);
  const titles = new Set(C329_BINDINGS.map(b => b.id));
  for (const id of P1B_BACKEND10_IDS) {
    assert.ok(titles.has(id), id);
    assert.ok(P1B_BACKEND10_ROUTES[id], id);
    assert.equal(p1bBackend10Contract(id).countsAsReal, false);
    assert.ok(!P1B82_IDS.includes(id), `${id} 与 p1b82 重叠`);
  }
  assert.equal(p1bBackend10Contract('R21'), null);
  const be = make();
  assert.equal(be.dispatch('R21', {}, OWNER).state, 'out-of-scope');
  assert.equal(be.dispatch('R01', { itemId: 'R02' }, OWNER).ok, false);
  assert.equal(be.dispatch('R01', {}, OWNER,
    'GET /wrong').ok, false);
  assert.equal(be.dispatch('R01', {}, {}).ok, false, '无 ctx 拒绝');
  assert.equal(be.dispatch('R01',
    { accountId: 'acct-other' }, OWNER).ok, false, '自报身份拒绝');
});

test('R01 原行情中心复用：同份指纹、另取/旧值/串股拒绝、缺失不填零', () => {
  const be = make();
  const seed = be.dispatch('R01', { action: 'seed-origin',
    code: '600000', day: '2026-12-18', price: 10.5, pct: 1.2,
    quoteAt: clock }, OWNER);
  assert.equal(seed.ok, true);
  const payload = { code: '600000', day: '2026-12-18' };
  assert.equal(be.dispatch('R01', payload, VIEW).ok, false);
  const read = be.dispatch('R01', payload, OWNER);
  assert.equal(read.ok, true);
  assert.equal(read.computed.fingerprint, seed.computed.fingerprint);
  assert.equal(read.computed.reused, true);
  assert.equal(read.countsAsReal, false);
  assert.equal(read.formallyAcceptedNew, 0);
  // 原反例：雷达另取一份（价格不同）/旧时点/串股
  for (const radar of [
    { code: '600000', price: 10.6, pct: 1.2, quoteAt: clock },
    { code: '600000', price: 10.5, pct: 1.2, quoteAt: clock - 1000 },
    { code: '000001', price: 10.5, pct: 1.2, quoteAt: clock }])
    assert.equal(be.dispatch('R01',
      { code: '600000', day: '2026-12-18', radar }, OWNER).ok, false);
  const same = be.dispatch('R01', { code: '600000', day: '2026-12-18',
    radar: { code: '600000', price: 10.5, pct: 1.2, quoteAt: clock } },
    OWNER);
  assert.equal(same.ok, true);
  const missing = be.dispatch('R01',
    { code: '000001', day: '2026-12-18' }, OWNER);
  assert.equal(missing.state, 'missing');
  assert.equal(missing.computed.price, undefined, '缺失不填零');
  // 旧报价回写拒绝；查看角色不可写原中心
  assert.equal(be.dispatch('R01', { action: 'seed-origin',
    code: '600000', day: '2026-12-18', price: 9, pct: 0,
    quoteAt: clock - 5000 }, OWNER).ok, false);
  assert.equal(be.dispatch('R01', { action: 'seed-origin',
    code: '600001', day: '2026-12-18', price: 9, pct: 0,
    quoteAt: clock }, VIEW).ok, false);
});

test('R02 原机会雷达复用：身份一致、冲突隔离、去重时效', () => {
  const be = make();
  const ev = { id: 'ev1', code: '600000', type: 'breakout', at: clock };
  assert.equal(be.dispatch('R02',
    { action: 'seed-origin', event: ev }, OWNER).ok, true);
  assert.equal(be.dispatch('R02',
    { action: 'seed-origin', event: { ...ev, at: clock + 1 } },
    OWNER).ok, false, '同 id 异内容冲突不覆盖');
  assert.equal(be.dispatch('R02', { radarEvent: ev }, VIEW).ok, false);
  const read = be.dispatch('R02', { radarEvent: ev }, OWNER);
  assert.equal(read.ok, true);
  assert.equal(read.computed.originCount, 1);
  assert.equal(read.computed.events[0].code, '600000');
  for (const radarEvent of [{ ...ev, code: '000001' },
    { ...ev, type: 'other' }, { ...ev, at: clock - 1 },
    { ...ev, id: 'nope' }])
    assert.equal(be.dispatch('R02', { radarEvent }, OWNER).ok, false);
});

test('R03 真实扫描队列：去重入队、状态机、进度复算、心跳门', () => {
  const be = make();
  const roster = ['600000', '600001', '600002', '600003'];
  const enq = be.dispatch('R03', { action: 'enqueue',
    day: '2026-12-18', roster,
    codes: ['600000', '600001', '600000'] }, OWNER);
  assert.equal(enq.ok, true);
  assert.equal(enq.computed.added, 2);
  assert.equal(enq.computed.duplicates, 1);
  assert.equal(be.dispatch('R03', { action: 'enqueue',
    day: '2026-12-18', roster, codes: ['000001'] }, OWNER).ok,
    false, '名册外入队拒绝');
  assert.equal(be.dispatch('R03',
    { action: 'finish', code: '600000' }, OWNER).ok, false,
    '未运行冒充完成拒绝');
  assert.equal(be.dispatch('R03',
    { action: 'start', code: '600000' }, OWNER).ok, true);
  const fin = be.dispatch('R03',
    { action: 'finish', code: '600000' }, OWNER);
  assert.equal(fin.computed.done, 1);
  assert.equal(fin.computed.progressPct, 25);
  // 原反例：进度虚报
  assert.equal(be.dispatch('R03',
    { claimedProgressPct: 100 }, OWNER).ok, false);
  assert.equal(be.dispatch('R03',
    { claimedProgressPct: 25, claimedRunning: false }, OWNER).ok, true);
  assert.equal(be.dispatch('R03',
    { claimedRunning: true }, OWNER).ok, false, '无 running 不报运行中');
  // 心跳过期：推进时钟后 claimedRunning 拒绝
  be.dispatch('R03', { action: 'start', code: '600001' }, OWNER);
  clock += 120_000;
  assert.equal(be.dispatch('R03',
    { claimedRunning: true }, OWNER).ok, false, '心跳过期不报运行中');
  clock -= 120_000;
});

test('R10 私密证据隔离：错账号/查看共享/公开泄漏/敏感键全拒', () => {
  const be = make();
  assert.equal(be.dispatch('R10', { action: 'put', evidenceId: 'e1',
    visibility: 'private', sharedWith: ['view'],
    data: { note: 'x' } }, OWNER).ok, false, '共享给查看角色拒绝');
  assert.equal(be.dispatch('R10', { action: 'put', evidenceId: 'e1',
    visibility: 'private', data: { note: 'x', apiKey: 'shh' } },
    OWNER).ok, true);
  const own = be.dispatch('R10',
    { action: 'read', evidenceId: 'e1' }, OWNER);
  assert.equal(own.ok, true);
  assert.equal(JSON.stringify(own).includes('shh'), false,
    '敏感值不进回包');
  assert.equal(be.dispatch('R10',
    { action: 'read', evidenceId: 'e1' }, OTHER).ok, false);
  assert.equal(be.dispatch('R10',
    { action: 'read', evidenceId: 'e1',
      accountId: 'acct-owner' }, OTHER).ok, false, '自报 owner 拒绝');
  assert.equal(be.dispatch('R10', { action: 'put', evidenceId: 'e1',
    visibility: 'public', data: {} }, OTHER).ok, false,
    '他人覆盖拒绝');
  be.dispatch('R10', { action: 'put', evidenceId: 'e2',
    visibility: 'public', data: { title: 'ok', token: 'shh2' } }, OWNER);
  for (const ctx of [VIEW, OTHER, { ...OWNER, sessionRole: 'view' }]) {
    for (const payload of [{ action: 'public-list' },
      { action: 'read', evidenceId: 'e2' },
      { action: 'put', evidenceId: 'e3', visibility: 'public', data: {} }]) {
      const denied = be.dispatch('R10', payload, ctx);
      assert.equal(denied.ok, false);
      assert.equal(denied.computed, null);
    }
  }
  for (const visibility of ['private', 'public'])
    assert.equal(be.dispatch('R10', { action: 'put', evidenceId: 'shared',
      visibility, data: {}, sharedWith: [OTHER.accountId] }, OWNER).ok, false);
  const pub = be.dispatch('R10', { action: 'public-list' }, OWNER);
  assert.equal(pub.ok, true);
  assert.deepEqual(pub.computed.public.map(x => x.evidenceId), ['e2']);
  assert.equal(pub.computed.sealedCount, 1);
  assert.equal(JSON.stringify(pub).includes('shh'), false);
  assert.equal(JSON.stringify(be.auditLog()).includes('shh'), false,
    '审计不记敏感值');
});

test('R11 原雷达后台集成：实际调用回读、重复逻辑/自报样本拒绝', () => {
  const be = make();
  assert.equal(be.dispatch('R11', { action: 'register',
    endpoint: '/api/opportunity-radar' }, OWNER).ok, true);
  assert.equal(be.dispatch('R11', { action: 'register',
    endpoint: '/api/opportunity-radar', duplicateLogic: true },
    OWNER).ok, false);
  const inv = be.dispatch('R11', { endpoint: '/api/opportunity-radar',
    request: { q: 1 }, claimedSampleId: 'sample-1' }, OWNER);
  assert.equal(inv.ok, true);
  assert.equal(inv.computed.sampleId, 'sample-1');
  assert.equal(be.dispatch('R11',
    { endpoint: '/api/opportunity-radar', request: {},
      claimedSampleId: 'fake' }, OWNER).ok, false);
  const noBackend = make({ radarBackend: undefined });
  assert.equal(noBackend.dispatch('R11',
    { endpoint: '/api/opportunity-radar', request: {} },
    OWNER).state, 'missing', '未注册如实缺失不自写替代');
});

test('R13 六大策略识别：实际调用、unknown 不计命中、注册表门', () => {
  const be = make();
  const run = be.dispatch('R13', { code: '600000',
    day: '2026-12-18', input: {} }, OWNER);
  assert.equal(run.ok, true);
  assert.equal(run.computed.recognized, 6);
  assert.equal(run.computed.hitCount, 3);
  assert.equal(be.dispatch('R13', { code: '600000',
    day: '2026-12-18', input: {}, claimedRecognizedCount: 5 },
    OWNER).ok, false, '声称识别数对账');
  // 五条注册表冒充六大拒绝；缺 evaluator 记 unknown 且 partial
  const five = make({ strategies: sixStrategies(
    [true, true, true, true, true]) });
  assert.equal(five.dispatch('R13', { code: '600000',
    day: '2026-12-18', input: {} }, OWNER).state, 'missing');
  const partial = make({ strategies: [
    ...sixStrategies([true, false, false, false, false]),
    { id: 'strat-6' }] });
  const pr = partial.dispatch('R13', { code: '600000',
    day: '2026-12-18', input: {} }, OWNER);
  assert.equal(pr.state, 'partial');
  assert.equal(pr.computed.unknownCount, 1);
  assert.equal(pr.computed.hitCount, 1, 'unknown 不计命中');
  const throwing = make({ strategies: [
    ...sixStrategies([true, false, false, false, false]),
    { id: 'strat-6', evaluator: () => { throw new Error('x'); } }] });
  assert.equal(throwing.dispatch('R13', { code: '600000',
    day: '2026-12-18', input: {} }, OWNER).computed.unknownCount, 1);
});

test('R16 多策略共振：同 run 判定、账本复算增强、串 run 拒绝', () => {
  const be = make();
  const run = be.dispatch('R13', { code: '600000',
    day: '2026-12-18', input: {} }, OWNER);
  const runId = run.computed.runId;
  // 账本不足：增强量如实缺失
  assert.equal(be.dispatch('R16', { runId }, OWNER).state, 'missing');
  for (const row of [
    { code: '600001', day: '2026-12-17', hitCount: 1, outcomePct: 1 },
    { code: '600002', day: '2026-12-17', hitCount: 1, outcomePct: 3 },
    { code: '600003', day: '2026-12-17', hitCount: 2, outcomePct: 4 },
    { code: '600004', day: '2026-12-17', hitCount: 3, outcomePct: 6 }])
    assert.equal(be.dispatch('R16',
      { action: 'ingest-outcome', ...row }, OWNER).ok, true);
  const r = be.dispatch('R16',
    { runId, claimedResonance: true, claimedEnhancementPct: 3 }, OWNER);
  assert.equal(r.ok, true);
  assert.equal(r.computed.resonance, true);
  assert.equal(r.computed.enhancementPct, 3); // 5 - 2
  assert.equal(be.dispatch('R16',
    { runId, claimedEnhancementPct: 9 }, OWNER).ok, false);
  assert.equal(be.dispatch('R16',
    { runId: 'run-fake' }, OWNER).ok, false, '串 run 拒绝');
  assert.equal(be.dispatch('R16',
    { runId, code: '000001' }, OWNER).ok, false, '串股拒绝');
  // 单命中不共振
  const single = make({ strategies: sixStrategies(
    [true, false, false, false, false, false]) });
  const sRun = single.dispatch('R13', { code: '600000',
    day: '2026-12-18', input: {} }, OWNER);
  assert.equal(single.dispatch('R16',
    { runId: sRun.computed.runId, claimedResonance: true },
    OWNER).ok, false, '单命中共振声称拒绝');
});

test('R19 次日自动复盘：次一交易日排期、干跑幂等、迟到不倒填', () => {
  const be = make();
  // 2026-12-18 周五 → 次一交易日 12-21（跳周末，自然日 12-19 拒绝）
  assert.equal(be.dispatch('R19', { action: 'schedule',
    signalDay: '2026-12-18', claimedReviewDay: '2026-12-19' },
    OWNER).ok, false);
  const sch = be.dispatch('R19', { action: 'schedule',
    signalDay: '2026-12-18' }, OWNER);
  assert.equal(sch.ok, true);
  assert.equal(sch.computed.reviewDay, '2026-12-21');
  const dup = be.dispatch('R19', { action: 'schedule',
    signalDay: '2026-12-18' }, OWNER);
  assert.equal(dup.computed.duplicate, true);
  const early = be.dispatch('R19',
    { action: 'tick', today: '2026-12-18' }, OWNER);
  assert.equal(early.computed.executed.length, 0);
  const tick = be.dispatch('R19',
    { action: 'tick', today: '2026-12-22' }, OWNER);
  assert.equal(tick.computed.executed.length, 1);
  assert.equal(tick.computed.executed[0].late, true, '迟到标 late');
  assert.equal(tick.computed.naturalTrigger, false, '干跑不冒充自然触发');
  const again = be.dispatch('R19',
    { action: 'tick', today: '2026-12-22' }, OWNER);
  assert.equal(again.computed.executed.length, 0, '重复 tick 幂等');
  assert.equal(make({ tradingDays: [] }).dispatch('R19',
    { action: 'schedule', signalDay: '2026-12-18' },
    OWNER).state, 'missing', '无日历如实缺失');
});

test('R23 全系统回归：实际执行、失败/空套件/抛错不得全通过', () => {
  const be = make();
  const r = be.dispatch('R23',
    { claimedTotal: 15, claimedPassed: 14, claimedAllPassed: true },
    OWNER);
  assert.equal(r.ok, true);
  assert.equal(r.computed.total, 15);
  assert.equal(be.dispatch('R23', { claimedTotal: 99 }, OWNER).ok,
    false, '汇总声称对账');
  const failing = make({ suites: {
    a: () => ({ total: 3, passed: 2, failed: 1 }) } });
  const fr = failing.dispatch('R23',
    { claimedAllPassed: true }, OWNER);
  assert.equal(fr.ok, false, '有失败报全过拒绝');
  assert.equal(failing.dispatch('R23', {}, OWNER).ok, false);
  assert.equal(make({ suites: {} }).dispatch('R23', {}, OWNER).state,
    'missing', '空套件不报全通过');
  const throwing = make({ suites: {
    a: () => { throw new Error('boom'); } } });
  assert.equal(throwing.dispatch('R23', {}, OWNER).computed.failed, 1);
  const emptySuite = make({ suites: {
    a: () => ({ total: 0, passed: 0, failed: 0 }) } });
  assert.equal(emptySuite.dispatch('R23', {}, OWNER).ok, false,
    '空套件计数拒绝');
});

test('SYS50 逐模块核对：verdict 证据导出、覆盖缺失 partial', () => {
  const be = make();
  const full = Array.from({ length: 12 }, (_, i) => ({
    module: String(i + 1).padStart(2, '0'), history: 'h',
    originImpl: 'o', callPath: 'c',
    tests: { total: 5, failed: 0 } }));
  const r = be.dispatch('SYS50', { modules: full }, OWNER);
  assert.equal(r.ok, true);
  assert.equal(r.computed.byVerdict.reuse, 12);
  // 自报 verdict 与证据导出不符拒绝（无调用路径声称 reuse）
  const lying = full.map(x => ({ ...x }));
  lying[0] = { ...lying[0], callPath: '', claimedVerdict: 'reuse' };
  assert.equal(be.dispatch('SYS50', { modules: lying }, OWNER).ok,
    false);
  const derived = full.map(x => ({ ...x }));
  derived[0] = { ...derived[0], callPath: '' };            // wiring
  derived[1] = { ...derived[1], tests: { total: 5, failed: 2 } }; // defect
  derived[2] = { ...derived[2], duplicateImpl: true };    // duplicate
  derived[3] = { ...derived[3], history: '' };             // missing
  const dr = be.dispatch('SYS50', { modules: derived }, OWNER);
  assert.equal(dr.ok, true);
  assert.deepEqual(
    [dr.computed.byVerdict.wiring, dr.computed.byVerdict.defect,
     dr.computed.byVerdict.duplicate, dr.computed.byVerdict.missing,
     dr.computed.byVerdict.reuse], [1, 1, 1, 1, 8]);
  const partial = be.dispatch('SYS50',
    { modules: full.slice(0, 10) }, OWNER);
  assert.equal(partial.state, 'partial');
  assert.deepEqual(partial.computed.missingMods, ['11', '12']);
  assert.equal(be.dispatch('SYS50',
    { modules: [full[0], full[0]] }, OWNER).ok, false, '重复核对拒绝');
});

test('审计留痕与三计数：动作可查、签收新增恒 0', () => {
  const be = make();
  be.dispatch('R01', { action: 'seed-origin', code: '600000',
    day: '2026-12-18', price: 1, pct: 0, quoteAt: clock }, OWNER);
  be.dispatch('R10', { action: 'read', evidenceId: 'nope' }, OTHER);
  const log = be.auditLog();
  assert.ok(log.length >= 2);
  assert.ok(log.every(e => e.id && e.action && e.result));
  const s = be.summary();
  assert.equal(s.ids.length, 10);
  assert.equal(s.formallyAcceptedNew, 0);
  assert.equal(s.countsAsReal, false);
  assert.equal(s.acceptance, 'not-formally-accepted');
});

// 中央集成路2：P1-B92 内部 + 9 已接 = 101 逐编号实测分布（漂移
// 断言：中央接线改变分布时须同步更新本断言与缺口登记）。
// 中央共享接线后 owner: integrated81(71+backend10) /
// batch72-only20 / null0；hub wired81 / undecided20(batch72-only)。
// 模块内登记已同步更新为 integrated owner（根因 A 批），
// 与 dispatch-truth/hub 现行口径一致。
// wired81 深度不一：recon-health-readback30 真判定(空载荷
// incomplete-denominator)、p1b82 后端38 仅 classified 贴标不执行、
// 12.a p1b82 研究 ingest、MD17/MD18 batch82 时效(route 字段缺失)。
const P1B_92_PLUS_9 = [
  // 研究复算 38
  '09.a', '09.o', '09.p', '09.r', '41.c', '41.d', '42.b', '44.a',
  '45.a', '45.b', '48.c', '48.e', '49.b', '49.e', '49.g', '51.a',
  '51.b', '51.c', '51.d', '53.e', '16.a', '16.b', '20.a', '21.a',
  '21.b', '22.b', '25.a', '17.a', '27.a', '28.a', '31.a', '31.b',
  '32.j', 'STR05', 'MD17', 'MD18', '14.b', '12.a',
  // 后台集成 10
  'R01', 'R02', 'R03', 'R10', 'R11', 'R13', 'R16', 'R19', 'R23',
  'SYS50',
  // research handler 16
  'FN095', 'FN096', 'FN099', 'FN103', 'FN104', 'FN106', 'FN109',
  'FN111', 'FN113', 'FN116', 'FN117', 'FN090', 'FN115', 'FN110',
  'FN114', 'FN107',
  // 账本/路由 28
  'FN022', 'FN023', 'FN024', 'FN025', 'FN026', 'FN027', 'FN028',
  'FN029', 'FN030', 'FN031', 'FN032', 'FN035', 'FN036', 'FN037',
  'FN038', 'FN039', 'FN040', 'FN042', 'FN043', 'FN044', 'FN045',
  'FN046', 'FN097', 'RT041', 'RT042', 'RT011', 'RT065', 'RT071',
  // 已接 9
  '11.a', '11.b', '13.a', '30.d', '30.f', '30.g', '40.a', 'STR04',
  'STR09',
];
test('P1-B92+9 接线分布：backend10已登记owner，batch72-only20不变', () => {
  assert.equal(P1B_92_PLUS_9.length, 101);
  assert.equal(new Set(P1B_92_PLUS_9).size, 101);
  const rows = P1B_92_PLUS_9.map(id => {
    const truth = dispatchTruthFor(id);
    const hub = dispatchIntegrated(id, {});
    return { id, owner: truth.owner, ownerRoute: truth.ownerRoute,
      wired: hub.wired, route: hub.route ?? null,
      state: hub.state ?? hub.status ?? null };
  });
  const idsWhere = fn => rows.filter(fn).map(r => r.id);
  assert.equal(idsWhere(r => r.owner === 'integrated').length, 81);
  assert.deepEqual(idsWhere(r => r.owner === 'batch72'), [
    '16.a', '16.b', '20.a', '21.a', '21.b', '22.b', '25.a', '17.a',
    '27.a', '28.a', '31.a', '31.b', '32.j', '14.b', 'FN090', 'FN115',
    'FN110', 'FN038', 'FN043', 'FN046']);
  assert.deepEqual(idsWhere(r => r.owner === null), []);
  assert.deepEqual(idsWhere(r =>
    r.ownerRoute === 'p1b-backend10-isolation'),
    [...P1B_BACKEND10_IDS]);
  assert.equal(idsWhere(r => r.wired).length, 81);
  assert.equal(idsWhere(r => !r.wired).length, 20);
  assert.ok(rows.filter(r => !r.wired)
    .every(r => r.state === 'undecided'));
  // wired 深度分层，贴标不冒充执行
  assert.equal(idsWhere(r =>
    r.route === 'p1b-recon-health-readback').length, 30);
  assert.equal(idsWhere(r =>
    r.state === 'classified-isolated-contract').length, 48);
  assert.deepEqual(idsWhere(r => r.id === '12.a' && r.wired), ['12.a']);
  assert.deepEqual(idsWhere(r =>
    ['MD17', 'MD18'].includes(r.id) && r.wired && r.route === null),
    ['MD17', 'MD18']);
  // 中央接线登记与实测一致：owner=integrated、hub 已接。
  const gap = P1B_BACKEND10_OWNER_NULL_GAP;
  assert.deepEqual([...gap.ids], [...P1B_BACKEND10_IDS]);
  assert.equal(gap.owner, 'integrated');
  assert.equal(gap.countsAsReal, false);
  assert.equal(gap.signoffDelta, 0);
  assert.equal(gap.acceptance, 'not-formally-accepted');
  assert.deepEqual(gap.entries.map(e => e.id), [...P1B_BACKEND10_IDS]);
  for (const e of gap.entries) {
    assert.equal(e.route, P1B_BACKEND10_ROUTES[e.id]);
    assert.equal(e.owner, 'integrated');
    assert.equal(e.hubWired, true);
    assert.equal(e.countsAsReal, false);
  }
  assert.ok(gap.remainingSupply.length >= 3);
});

test('身份层级：session-role 非私密可走、R10 恒须 account、pct 缺失不填零', () => {
  const be = make();
  const sessView = { sessionRole: 'view', role: 'view' };
  const sessEdit = { sessionRole: 'edit', role: 'edit' };
  // 无 pct seed（真实 quote observation 形状）→ pct=null 如实
  const seed = be.dispatch('R01', { action: 'seed-origin',
    code: '600000', day: '2026-12-18', price: 10.5, quoteAt: clock },
    sessEdit);
  assert.equal(seed.ok, true);
  assert.equal(seed.computed.pct, null);
  assert.equal(seed.identityTier, 'session-role');
  const input = { code: '600000', day: '2026-12-18' };
  assert.equal(be.dispatch('R01', input, sessView).ok, false);
  const read = be.dispatch('R01', input, sessEdit);
  assert.equal(read.ok, true);
  assert.equal(read.identityTier, 'session-role');
  // 原中心缺 pct 时声称 pct 无法核同份，拒绝
  assert.equal(be.dispatch('R01', { code: '600000',
    day: '2026-12-18',
    radar: { code: '600000', price: 10.5, pct: 1.2, quoteAt: clock } },
    sessEdit).ok, false);
  // view session-role 写动作拒绝
  assert.equal(be.dispatch('R03', { action: 'enqueue',
    day: '2026-12-18', roster: ['600000'], codes: ['600000'] },
    sessView).ok, false);
  // R10 session-role 全拒（put/read/public-list），不合并账号证据
  for (const p of [{ action: 'put', evidenceId: 'e9',
      visibility: 'private', data: {} },
    { action: 'read', evidenceId: 'e9' },
    { action: 'public-list' }])
    assert.equal(be.dispatch('R10', p, sessEdit).ok, false);
  // role 与 sessionRole 不符拒绝（防宿主拼凑提权）
  assert.equal(be.dispatch('R01',
    { code: '600000', day: '2026-12-18' },
    { sessionRole: 'view', role: 'edit' }).ok, false);
});

// ── 326 路11/C2b：执行供数翻译逐条 ok/如实拒绝 + 缺陷回归 ──
test('缺陷回归：空注册表/空队列不假绿、被拒入队不污染状态', () => {
  const be = make();
  // handler 状态查询契约不变；空供数降 missing 在供数层（下测）
  assert.equal(dispatchBackend10Supply(be, 'R02', {}, OWNER, {})
    .state, 'missing', '空雷达注册表供数不报复用正常');
  assert.equal(dispatchBackend10Supply(be, 'R03', {}, OWNER, {})
    .state, 'missing', '从未入队供数不报扫描正常');
  be.dispatch('R03', { action: 'enqueue', day: '2026-12-18',
    roster: ['600000', '600001'], codes: ['600000'] }, OWNER);
  assert.equal(be.dispatch('R03', { action: 'enqueue',
    day: '2026-12-21', roster: ['000001'], codes: ['999999'] },
    OWNER).ok, false);
  const after = be.dispatch('R03', {}, OWNER);
  assert.equal(after.ok, true);
  assert.equal(after.computed.day, '2026-12-18', '被拒入队不清队');
  assert.equal(after.computed.rosterCount, 2, '被拒入队不换分母');
  assert.equal(be.dispatch('R03', { action: 'enqueue',
    day: '2026-12-18', roster: ['600000', '600002'],
    codes: ['600002'] }, OWNER).ok, false, '同日换名册分母拒绝');
  // 参数域：负价/未来报价/未来或模拟事件/数字证据 id
  assert.equal(be.dispatch('R01', { action: 'seed-origin',
    code: '600000', day: '2026-12-18', price: -5, quoteAt: clock },
    OWNER).ok, false);
  assert.equal(be.dispatch('R01', { action: 'seed-origin',
    code: '600000', day: '2026-12-18', price: 5,
    quoteAt: clock + 3_600_000 }, OWNER).ok, false, '未来报价拒绝');
  assert.equal(be.dispatch('R02', { action: 'seed-origin', event: {
    id: 'ev-future', code: '600000', type: 'x',
    at: clock + 3_600_000 } }, OWNER).ok, false);
  assert.equal(be.dispatch('R02', { action: 'seed-origin', event: {
    id: 'ev-sim', code: '600000', type: 'x', at: clock,
    simulated: true } }, OWNER).ok, false, '模拟事件不入原雷达');
  assert.equal(be.dispatch('R10', { action: 'put', evidenceId: 123,
    visibility: 'private', data: {} }, OWNER).ok, false);
  // R11 拒绝信封带 sampleId 不算集成
  const rej = make({ radarBackend: { endpoint: '/x',
    handler: () => ({ ok: false, error: 'down', sampleId: 's1' }) } });
  assert.equal(rej.dispatch('R11',
    { endpoint: '/x', request: {} }, OWNER).ok, false);
  // SYS50 tests 计数不守恒（passed=0/total=5）判 defect 不判 reuse
  const mods = Array.from({ length: 12 }, (_, i) => ({
    module: String(i + 1).padStart(2, '0'), history: 'h',
    originImpl: 'o', callPath: 'c',
    tests: { total: 5, passed: 0, failed: 0 } }));
  assert.equal(be.dispatch('SYS50', { modules: mods }, OWNER)
    .computed.byVerdict.defect, 12);
});

test('缺陷回归：R16 账本去重/冲突、unknown 共振未定', () => {
  const be = make({ strategies: [
    ...sixStrategies([true, false, false, false, false]),
    { id: 'strat-6' }] });
  const run = be.dispatch('R13', { code: '600000',
    day: '2026-12-18', input: {} }, OWNER);
  assert.equal(run.state, 'partial');
  const row = { action: 'ingest-outcome', code: '600001',
    day: '2026-12-17', hitCount: 1, outcomePct: 1 };
  assert.equal(be.dispatch('R16', row, OWNER).ok, true);
  const dup = be.dispatch('R16', row, OWNER);
  assert.equal(dup.computed.duplicate, true, '同行重复不双计');
  assert.equal(dup.computed.ledgerRows, 1);
  assert.equal(be.dispatch('R16',
    { ...row, outcomePct: 9 }, OWNER).ok, false, '同股同日冲突拒绝');
  be.dispatch('R16', { action: 'ingest-outcome', code: '600002',
    day: '2026-12-17', hitCount: 2, outcomePct: 4 }, OWNER);
  const und = be.dispatch('R16',
    { runId: run.computed.runId, claimedResonance: false }, OWNER);
  assert.equal(und.state, 'partial', 'unknown 可翻转共振时未定');
  assert.equal(und.computed.resonance, null);
});

test('供数翻译 10/10：全供给逐条执行 ok（合成，隔离不计真实）', () => {
  const be = make({ radarBackend: {
    endpoint: '/api/opportunity-radar/receiver',
    handler: req => ({ sampleId: 'orig-1', echo: req.q }) } });
  const table = {
    '/api/state': { marketClock: { day: '2026-12-18' },
      opportunityRadar: { items: [
        { id: 'ev1', code: '600000', type: 'breakout', at: clock },
        { code: '600001', type: 'x', at: clock }] } },
    '/api/quant-picks': { items: [{ code: '600000',
      currentCardObservation: { quote: { price: 10.5, at: clock,
        tradeDay: '2026-12-18' } } }] },
    '/api/v6/matches': { totalStocks: 2, totalScanned: 2,
      items: [{ code: '600000' }] },
    '/api/kline': { code: '600000',
      rows: [{ day: '2026-12-18', close: 10.5 }] },
  };
  const opts = { roster: ['600000', '600001'],
    targetCode: '600000', targetDay: '2026-12-18',
    request: { q: 1 }, claimedSampleId: 'orig-1',
    outcomeRows: [
      { code: '600001', day: '2026-12-17', hitCount: 1, outcomePct: 1 },
      { code: '600002', day: '2026-12-17', hitCount: 3, outcomePct: 4 }],
    modules: Array.from({ length: 12 }, (_, i) => ({
      module: String(i + 1).padStart(2, '0'), history: 'h',
      originImpl: 'o', callPath: 'c',
      tests: { total: 5, passed: 5, failed: 0 } })) };
  // R10 证据由宿主 account 供数（路由表不供私密证据）
  assert.equal(be.dispatch('R10', { action: 'put', evidenceId: 'e1',
    visibility: 'private', data: { note: 'x' } }, OWNER).ok, true);
  const got = {};
  for (const id of P1B_BACKEND10_IDS) {
    if (id === 'R16') continue; // 须先 R13 得 runId
    got[id] = dispatchBackend10Supply(be, id, table, OWNER, opts);
  }
  got.R16 = dispatchBackend10Supply(be, 'R16', table, OWNER,
    { ...opts, runId: got.R13.computed.runId });
  for (const id of P1B_BACKEND10_IDS) {
    assert.equal(got[id].ok, true, `${id}: ${got[id].reason ?? ''}`);
    assert.equal(got[id].executed, true, id);
    assert.equal(got[id].countsAsReal, false, id);
    assert.equal(got[id].formallyAcceptedNew, 0, id);
    assert.ok(P1B_BACKEND10_SUPPLY_CONTRACT[id], id);
  }
  assert.equal(got.R01.supply.seeded, 1);
  assert.equal(got.R02.supply.seeded, 1);
  assert.equal(got.R02.supply.skipped, 1, '无 id 事件跳过计数');
  assert.equal(got.R16.computed.resonance, true);
  assert.equal(got.R16.supply.ingested, 2);
  assert.equal(got.SYS50.computed.byVerdict.reuse, 12);
  assert.equal(got.R10.computed.sealedCount, 1,
    '私密证据封存、公开投影不泄漏才算隔离执行');
});

test('供数翻译如实拒绝：空表/manual/拒绝信封/串股/角色逐条', () => {
  // 空路由表+空 config：10 条无一假绿
  const bare = createP1bBackend10({ now });
  for (const id of P1B_BACKEND10_IDS) {
    const r = dispatchBackend10Supply(bare, id, {}, OWNER, {});
    assert.equal(r.ok, false, `${id} 空供数不得 ok`);
    assert.ok(['missing', 'rejected', 'partial'].includes(r.state),
      `${id} ${r.state}`);
  }
  // manual 粘贴不 seed：R01/R02/R03 全 missing 且 seeded=0
  const be = make();
  const table = {
    '/api/state': { marketClock: { day: '2026-12-18' },
      opportunityRadar: { items: [
        { id: 'ev1', code: '600000', type: 'x', at: clock }] } },
    '/api/quant-picks': { items: [{ code: '600000',
      currentCardObservation: { quote: { price: 10.5, at: clock,
        tradeDay: '2026-12-18' } } }] },
    '/api/v6/matches': { items: [{ code: '600000' }] },
  };
  for (const id of ['R01', 'R02', 'R03']) {
    const r = dispatchBackend10Supply(be, id, table, OWNER,
      { supplySource: 'manual', roster: ['600000'] });
    assert.equal(r.ok, false, id);
    assert.equal(r.supply.seeded, 0, id);
  }
  // 拒绝信封整路零供数
  const rejTable = { '/api/state': { ok: false, error: 'down',
    opportunityRadar: { items: [
      { id: 'ev1', code: '600000', type: 'x', at: clock }] } } };
  const rr = dispatchBackend10Supply(make(), 'R02', rejTable, OWNER, {});
  assert.equal(rr.ok, false);
  assert.deepEqual(rr.supply.rejectedRoutes, ['/api/state']);
  assert.equal(rr.supply.seeded, 0);
  // kline 串股整组拒绝
  const kr = dispatchBackend10Supply(make(), 'R13',
    { '/api/kline': { code: '000001', rows: [{ close: 1 }] } },
    OWNER, { targetCode: '600000', targetDay: '2026-12-18' });
  assert.equal(kr.ok, false);
  assert.match(kr.supply.note, /串股/);
  // session-role 走 R10 拒绝；view 供 R16 账本被拒不入账
  const sr = dispatchBackend10Supply(make(), 'R10', {},
    { sessionRole: 'edit', role: 'edit' }, {});
  assert.equal(sr.ok, false, 'R10 恒须 account');
  const vb = make();
  const run = vb.dispatch('R13', { code: '600000',
    day: '2026-12-18', input: {} }, OWNER);
  const vr = dispatchBackend10Supply(vb, 'R16', {}, VIEW,
    { runId: run.computed.runId, outcomeRows: [
      { code: '600001', day: '2026-12-17', hitCount: 1, outcomePct: 1 },
      { code: '600002', day: '2026-12-17', hitCount: 3, outcomePct: 4 }] });
  assert.equal(vr.ok, false);
  assert.equal(vr.supply.ingested, 0, 'view 不入账');
  // 非路由表/无实例/范围外零执行
  assert.equal(dispatchBackend10Supply(be, 'R01',
    { code: '600000' }, OWNER, {}).executed, false);
  assert.equal(dispatchBackend10Supply(null, 'R01', {}, OWNER, {})
    .executed, false);
  assert.equal(dispatchBackend10Supply(be, 'R21', {}, OWNER, {})
    .state, 'out-of-scope');
});

test('十个隔离入口在读取供数或调用宿主前核验同一所有者身份', () => {
  let calls = 0;
  const backend10 = { dispatch() { calls++; } };
  const table = { get '/api/state'() { calls++; return {}; } };
  const instance = make();
  for (const id of P1B_BACKEND10_IDS) {
    for (const ctx of [VIEW, { sessionRole: 'view' }, null, {},
      { ...OWNER, sessionRole: 'view' },
      { ...VIEW, sessionRole: 'edit' },
      { sessionRole: 'edit', accountId: '' },
      Object.create(OWNER), { get role() { calls++; return 'edit'; }, accountId: OWNER.accountId }]) {
      const raw = instance.dispatch(id, {}, ctx);
      assert.equal(raw.ok, false, id);
      assert.equal(raw.computed, null);
      const supplied = dispatchBackend10Supply(backend10, id, table, ctx);
      assert.equal(supplied.executed, false);
      assert.equal(supplied.supply.seeded, 0);
      assert.equal(dispatchP1bBackend10Isolated(id, table, { backend10, ctx }).executed, false);
    }
    assert.equal(instance.dispatch(id, { sessionRole: 'view' }, OWNER).ok, false);
  }
  assert.equal(calls, 0);
});
