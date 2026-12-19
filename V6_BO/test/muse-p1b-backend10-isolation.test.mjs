// P1-B 后台集成/入口 10 隔离接线专项（合成数据，只验隔离逻辑；
// 原反例复跑：串股/另取一份、事件身份不一致、进度虚报/重复入队、
// 私密泄漏/自报身份、重复逻辑/样本不一致、五策略冒充六/unknown
// 计命中、单命中共振/串 run、自然日复盘/重复执行、失败报全过/
// 空套件、模块缺失/自报 verdict）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { P1B_BACKEND10_IDS, P1B_BACKEND10_ROUTES,
  p1bBackend10Contract, createP1bBackend10 }
  from '../public/nova/muse-p1b-backend10-isolation.mjs';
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
  const read = be.dispatch('R01',
    { code: '600000', day: '2026-12-18' }, VIEW);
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
  const read = be.dispatch('R02', { radarEvent: ev }, VIEW);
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
  const pub = be.dispatch('R10', { action: 'public-list' }, VIEW);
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
