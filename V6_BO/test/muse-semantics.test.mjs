import test from 'node:test';
import assert from 'node:assert/strict';
import { C329_BINDINGS, dispatchBinding, bindingCoverage, bindingDispatchSummary } from '../public/nova/muse-wiring-runtime.mjs';
import {
  HIGH_RISK_MODULES, semanticSpecFor, semanticHandlerFor, semanticDistribution329,
  audit1229, probeIndistinguishable, D24_ITEMS,
} from '../public/nova/muse-wiring-semantics.mjs';
import {
  fieldSemantic, validateFieldValue, validateFieldSet, semanticFieldView, fieldSemanticSummary,
} from '../public/nova/muse-wiring-field-semantics.mjs';
import { fieldView, getPath, MODULE03_FIELDS, MODULE01_FIELDS, MODULE05_FIELDS, MODULE02_FIELDS } from '../public/nova/muse-wiring-batch13.mjs';
import { MODULE06_FIELDS, MODULE09_FIELDS } from '../public/nova/muse-wiring-batch14.mjs';
import { MODULE11_FIELDS, MODULE07_FIELDS } from '../public/nova/muse-wiring-batch15.mjs';
import { MODULE08_FIELDS, FOUR_STATE_ITEMS } from '../public/nova/muse-wiring-batch16.mjs';

const ALL_FD = [...MODULE01_FIELDS, ...MODULE02_FIELDS, ...MODULE03_FIELDS, ...MODULE05_FIELDS,
  ...MODULE06_FIELDS, ...MODULE07_FIELDS, ...MODULE08_FIELDS, ...MODULE09_FIELDS, ...MODULE11_FIELDS];
const NOW = 1797600000000;
const strip = r => JSON.stringify({ state: r.state, ok: r.ok, output: r.output, reason: r.reason });

// ---------- 红方：整改前贴编号证据（通用 handler 同载荷不可区分）----------
test('红方:共享handler兄弟编号同载荷输出不可区分(整改前口径)', () => {
  const rows = probeIndistinguishable(C329_BINDINGS, dispatchBinding, { role: 'edit', action: 'read' });
  const role = rows.find(r => r.handler === 'takeover-06/rolePermission');
  assert.equal(role.count, 103);
  // 整改后高风险兄弟已被逐条 handler 区分：同一 read 载荷不再大批 executed
  assert.ok(role.executed < 53, `executed=${role.executed}`); // 整改前53；剩余为非高风险generic条走旧路由判定，已标generic
  const rec = probeIndistinguishable(C329_BINDINGS, dispatchBinding,
    { a: { account: 'A' }, b: { account: 'A' } }).find(r => r.handler === 'takeover-04/reconcileLedgers');
  assert.equal(rec.executed, 0); // 无 action 标识的双账载荷不再假成功
});

// ---------- 蓝方：171 条高风险逐条 handler ----------
test('171条高风险逐条有独立语义handler且无unclassified', () => {
  const hr = C329_BINDINGS.filter(b => HIGH_RISK_MODULES.includes(b.module));
  assert.equal(hr.length, 171);
  const handlers = new Set();
  for (const b of hr) {
    const spec = semanticSpecFor(b);
    assert.ok(spec, b.id);
    assert.notEqual(spec.kind, 'unclassified', `${b.id} ${b.title}`);
    assert.ok(['full', 'partial'].includes(spec.level), `${b.id} level=${spec.level}`);
    const h = semanticHandlerFor(b);
    assert.equal(typeof h, 'function');
    handlers.add(h);
    // 空载荷不假成功
    const r = dispatchBinding(b.id, {});
    assert.equal(r.ok, false, b.id);
    assert.notEqual(r.state, 'executed', b.id);
    if (['RT032','RT033','FN056','FN060'].includes(b.id)) {
      assert.equal(r.state,'retired'); assert.equal(r.executed,false);
      assert.equal(r.signoffDelta,0);
    } else assert.equal(r.semanticLevel, spec.level, b.id);
    assert.equal(r.acceptance, 'not-formally-accepted', b.id);
  }
  assert.equal(handlers.size, 171); // 每条独立闭包，非同一函数贴编号
});

test('动作串项拒绝:FN022载荷喂FN023/FN035不通过', () => {
  const payload = { role: 'edit', action: 'holdings.add', code: '600000', qty: 100, cost: 10 };
  assert.equal(dispatchBinding('FN022', payload).state, 'partial'); // 计划校验过，未执行不冒充
  assert.equal(dispatchBinding('FN023', payload).state, 'rejected');
  assert.equal(dispatchBinding('FN035', payload).state, 'rejected');
  assert.equal(dispatchBinding('FN022', { role: 'edit', code: '600000', qty: 100, cost: 10 }).state, 'missing');
  assert.equal(dispatchBinding('FN022', { ...payload, role: 'view' }).state, 'rejected');
  assert.equal(dispatchBinding('FN022', { ...payload, code: '60000' }).state, 'rejected');
  assert.equal(dispatchBinding('FN022', { ...payload, qty: -5 }).state, 'rejected');
  // 回读一致才 executed
  assert.equal(dispatchBinding('FN022', { ...payload, readback: { code: '600000', qty: 100 } }).state, 'executed');
  assert.equal(dispatchBinding('FN022', { ...payload, readback: { code: '000001', qty: 100 } }).state, 'rejected');
  // 编号串项
  assert.equal(dispatchBinding('FN022', { ...payload, itemId: 'FN023' }).state, 'rejected');
});

test('研究类:样本分母/未来函数/率复核/策略类别串项', () => {
  const sample = { denominator: 200, numerator: 50, source: 'hist', firstKnownAt: NOW - 1000, decisionAt: NOW, tradeDay: '2026-12-17', rosterCount: 5500 };
  assert.equal(dispatchBinding('04.a', { sample }).state, 'partial');
  assert.equal(dispatchBinding('04.a', { sample: { ...sample, claimedRatePct: 99 } }).state, 'rejected');
  assert.equal(dispatchBinding('04.a', { sample: { ...sample, firstKnownAt: NOW + 1 } }).state, 'rejected');
  assert.equal(dispatchBinding('04.a', { sample: { ...sample, numerator: 201 } }).state, 'rejected');
  assert.equal(dispatchBinding('04.a', {}).state, 'missing');
  const formal = { denominator: 100, numerator: 40, source: 'hist', firstKnownAt: 1, decisionAt: 2, strategies: ['s1'], strategyKind: 'formal' };
  assert.equal(dispatchBinding('31.a', { sample: formal }).state, 'partial');
  assert.equal(dispatchBinding('31.b', { sample: formal }).state, 'rejected'); // 正式样本喂研究条=串项
});

test('行情01计算复核:MD04/MD05/MD07/MD08/MD13', () => {
  assert.equal(dispatchBinding('MD04', { t0: 0, t1: 10, t2: 30, t3: 50 }).state, 'executed');
  assert.equal(dispatchBinding('MD04', { t0: 0, t1: 10, t2: 30, t3: 50, claimedTotalMs: 999 }).state, 'rejected');
  assert.equal(dispatchBinding('MD04', { t0: 50, t1: 10, t2: 30, t3: 50 }).state, 'rejected');
  assert.equal(dispatchBinding('MD05', { rows: [{ stale: true }, { stale: false }] }).output.staleRate, 0.5);
  assert.equal(dispatchBinding('MD05', { rows: [{}, {}] }).state, 'missing'); // 无判据不显0
  const q = { code: '600000', price: 10, quoteAt: NOW - 1000 };
  assert.equal(dispatchBinding('MD07', { primary: q, backup: { ...q, code: '000001' }, now: NOW }).state, 'rejected');
  assert.equal(dispatchBinding('MD08', { quotes: [
    { code: '600000', price: 10, at: NOW, source: 'a', upstream: 'x' },
    { code: '600000', price: 10.01, at: NOW, source: 'b', upstream: 'x' }], now: NOW }).state, 'rejected'); // 同上游
  assert.equal(dispatchBinding('MD13', { lastAt: NOW - 700000, now: NOW, rosterCount: 5500, coveredCount: 5500 }).output.coveragePct, 100);
  assert.equal(dispatchBinding('MD13', { lastAt: NOW, now: NOW, rosterCount: 100, coveredCount: 101 }).state, 'rejected');
});

test('规则04:STR01复算/EV01形态条件分离', () => {
  const items = [{ id: 'c1', value: 5, threshold: 3, op: '>=', expected: 'hit' },
    { id: 'c2', value: 1, threshold: 3, op: '>=', expected: 'miss' }];
  assert.equal(dispatchBinding('STR01', { items }).state, 'executed');
  assert.equal(dispatchBinding('STR01', { items: [{ ...items[0], expected: 'miss' }] }).state, 'rejected');
  const patterns = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], conditions = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'];
  assert.equal(dispatchBinding('EV01', { patterns, conditions }).state, 'executed');
  assert.equal(dispatchBinding('EV01', { patterns, conditions: patterns }).state, 'rejected');
});

test('模拟07:资金守恒/回撤复核/账本隔离', () => {
  assert.equal(dispatchBinding('SYS29', { cash: 100, marketValue: 900, equity: 1000, positionPct: 90, maxPositionPct: 95 }).state, 'executed');
  assert.equal(dispatchBinding('SYS29', { cash: 100, marketValue: 900, equity: 999, positionPct: 90, maxPositionPct: 95 }).state, 'rejected');
  const dd = dispatchBinding('STR03', { nav: [100, 120, 90, 110] });
  assert.equal(dd.state, 'executed');
  assert.ok(Math.abs(dd.output.maxDrawdownPct - -25) < 1e-9);
  assert.equal(dispatchBinding('STR03', { nav: [100, 120, 90], claimedMaxDrawdownPct: -10 }).state, 'rejected');
  assert.equal(dispatchBinding('C27', { ledgers: [{ kind: 'paper', account:'A', date:'2026-12-18', revision:1, fingerprint:'a'.repeat(64) }, { kind: 'declared', account:'A', date:'2026-12-18', revision:1, fingerprint:'a'.repeat(64) }] }).state, 'executed');
  assert.equal(dispatchBinding('C27', { ledgers: [{ kind: 'paper' }, { kind: 'paper' }] }).state, 'rejected');
  assert.equal(dispatchBinding('C09', { muted: true, evidenceComplete: false, claimSafe: true }).state, 'rejected');
});

test('稳定11:权限矩阵/敏感字段/设备审批/备份', () => {
  // RT102 readiness 期望 E 但前端 view 可达 = 泄漏，必须被抓出
  assert.equal(dispatchBinding('RT102', { role: 'view', method: 'GET' }).state, 'rejected');
  // RT017 holdings GET E：edit 可达、view 拒绝
  assert.equal(dispatchBinding('RT017', { role: 'edit', method: 'GET' }).state, 'partial'); // batch70:仅矩阵审计,不产executed
  assert.equal(dispatchBinding('RT017', { role: 'view', method: 'GET' }).state, 'rejected');
  assert.equal(dispatchBinding('RT017', { role: 'edit', method: 'DELETE' }).state, 'rejected');
  // 敏感字段不回显
  const fd = dispatchBinding('FD057', { value: 'secret-token-value' });
  assert.equal(fd.state, 'partial');
  assert.ok(!JSON.stringify(fd).includes('secret-token-value'));
  assert.equal(dispatchBinding('FD087', { value: '12345' }).state, 'rejected');
  assert.equal(dispatchBinding('C15', { action: 'revoke', confirm: true, targetId: 'ab', affectedCount: 1 }).state, 'rejected');
  for (const action of ['approve','deny']) assert.equal(dispatchBinding('C15',
    { action, confirm:true, targetId:'a'.repeat(64), affectedCount:1, readback:true }).state,'rejected');
  assert.equal(dispatchBinding('C15', { action:'revoke', confirm:true, targetId:'a'.repeat(64), affectedCount:1, readback:true }).state,'executed');
  assert.equal(dispatchBinding('SYS18', { manifest: { files: [], version: '1', createdAt: NOW } }).state, 'rejected');
  assert.equal(dispatchBinding('C35', { requests: [], enqueued: true }).state, 'rejected');
});

test('329语义层级分布:full37/partial292/generic0', () => {
  const d = semanticDistribution329(C329_BINDINGS);
  assert.equal(d.total, 329);
  assert.deepEqual(d.dist, { full: 37, partial: 292, generic: 0, missing: 0 });
  assert.equal(bindingCoverage().semantic.dist.generic, 0);
  assert.deepEqual(bindingDispatchSummary({}).distribution, {missing:325,retired:4});
  // 原 generic 条现逐项语义：同载荷不再通用通过
  const g = C329_BINDINGS.find(b => b.module === '09' && b.handler === 'strategyHealth');
  assert.notEqual(dispatchBinding(g.id, { returns: Array(40).fill(1) }).state, 'executed');
});

// ---------- 306/FD235 字段语义 ----------
test('FD235字段元数据全覆盖:来源/含义/类型/单位/时效', () => {
  assert.equal(ALL_FD.length, 235);
  assert.equal(new Set(ALL_FD.map(f => f.id)).size, 235);
  const s = fieldSemanticSummary(ALL_FD);
  assert.equal(s.registryTyped, 235);
  assert.equal(s.meaningKnown, 225);
  assert.equal(s.retired, 10);
  assert.equal(s.meaningKnown+s.retired,s.total);
  for (const f of ALL_FD) {
    const m = fieldSemantic(f);
    assert.ok(m.source.includes(f.route) && m.source.includes(f.path), f.id);
    assert.ok(m.meaning && m.calc && m.unit && m.type && m.freshness.note, f.id);
    assert.equal(m.level, 'partial', f.id);
  }
  const fd235 = fieldSemantic(ALL_FD.find(f => f.id === 'FD235'));
  assert.equal(fd235.type, 'integer');
  assert.equal(fd235.unit, '条');
  assert.equal(fd235.freshness.maxAgeMs, 15000);
});

test('字段渲染校验:类型异常不展示原值/真零保留/缺失显—', () => {
  const specs = MODULE03_FIELDS.filter(f => ['FD234', 'FD235', 'FD239', 'FD242'].includes(f.id));
  const rows = fieldView({ count: 'abc', items: [{ code: '600000' }], marketFrozen: 'yes', snapshotDay: '20261340' }, specs);
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.equal(byId.FD235.state, 'invalid');
  assert.ok(!byId.FD235.text.includes('abc'));
  assert.equal(byId.FD239.state, 'invalid');
  assert.equal(byId.FD242.state, 'invalid');
  assert.equal(byId.FD234.state, 'ok');
  const zero = fieldView({ count: 0, items: [] }, specs.filter(f => f.id === 'FD235'));
  assert.equal(zero[0].state, 'ok');
  assert.equal(zero[0].text, '0');
  const miss = fieldView({}, specs.filter(f => f.id === 'FD235'));
  assert.equal(miss[0].state, 'missing');
  assert.equal(miss[0].text, '—');
  // 恒定契约:liveCertified=true 异常
  const lc = MODULE03_FIELDS.find(f => f.id === 'FD177');
  assert.equal(validateFieldValue(lc, true).state, 'invalid');
  assert.equal(validateFieldValue(lc, false).state, 'ok');
  // 代码前导零/类型
  const codeSpec = MODULE03_FIELDS.find(f => f.id === 'FD218');
  assert.equal(validateFieldValue(codeSpec, '000001').state, 'ok');
  assert.equal(validateFieldValue(codeSpec, 1).state, 'invalid');
  // 单位不一致
  const vol = MODULE05_FIELDS.find(f => f.id === 'FD024');
  assert.equal(validateFieldValue(vol, [100], { unit: '万元' }).state, 'invalid');
});

test('字段时效与跨字段复核', () => {
  const gen = MODULE03_FIELDS.find(f => f.id === 'FD117'); // generatedAt
  assert.equal(validateFieldValue(gen, NOW - 700000, { now: NOW }).state, 'stale');
  assert.equal(validateFieldValue(gen, NOW + 1000, { now: NOW }).state, 'future');
  assert.equal(validateFieldValue(gen, NOW - 1000, { now: NOW }).state, 'ok');
  const snap = MODULE03_FIELDS.find(f => f.id === 'FD233');
  assert.equal(validateFieldValue(snap, '20261217', { tradeDay: '2026-12-18' }).state, 'stale');
  // count 与 items 行数不一致
  const specs = MODULE03_FIELDS.filter(f => f.route === '/api/intraday-strong' && f.method === 'POST');
  const bad = validateFieldSet({ count: 999, items: [{ code: '600000' }] }, specs);
  assert.equal(bad.ok, false);
  assert.ok(bad.issues.some(i => i.rule === 'count=items.length'));
  const rows = semanticFieldView({ count: 999, items: [{ code: '600000' }] }, specs, {}, getPath);
  assert.ok(rows[0].setIssues.length > 0);
  // preRate 复核 / totalBalance 复核 / positionPct 复核
  assert.equal(validateFieldSet({ sealedN: 60, preN: 30, preRate: 99 }, []).ok, false);
  assert.equal(validateFieldSet({ sealedN: 60, preN: 30, preRate: 50 }, []).ok, true);
  assert.equal(validateFieldSet({ external: { items: { margin: { rzBalance: 100, rqBalance: 20, totalBalance: 999 } } } }, []).ok, false);
  assert.equal(validateFieldSet({ summary: { capital: 1000, market: 900, positionPct: 10 } }, []).ok, false);
  assert.equal(validateFieldSet({ hasMore: false, nextCursor: 'x' }, []).ok, false);
});

// ---------- 1229 全量口径 ----------
test('1229全量语义分布:423+329+D24+453', () => {
  assert.equal(FOUR_STATE_ITEMS.length, 423);
  assert.equal(D24_ITEMS.length, 24);
  const a = audit1229({ fourStateItems: FOUR_STATE_ITEMS, bindings329: C329_BINDINGS });
  assert.equal(a.total, 1229);
  assert.deepEqual(a.byLedger['423'], { full: 0, partial: 423, generic: 0, missing: 0, total: 423 });
  assert.deepEqual(a.byLedger['329'], { full: 37, partial: 292, generic: 0, missing: 0, total: 329 });
  assert.deepEqual(a.byLedger.D24, { full: 0, partial: 0, generic: 0, missing: 24, total: 24 });
  assert.deepEqual(a.byLedger.signed453, { full: 0, partial: 0, generic: 0, missing: 453, total: 453 });
  assert.deepEqual(a.dist, { full: 37, partial: 715, generic: 0, missing: 477 });
  // generic/missing 不计入完成：可声称语义覆盖的只有 full+partial
  assert.equal(a.dist.full + a.dist.partial, 752);
  assert.ok(a.items.every(i => i.reason));
});

test('旧调用只保留未核汇总，不制造逐项签收编号', () => {
  const audit = audit1229({ fourStateItems: FOUR_STATE_ITEMS, bindings329: C329_BINDINGS });
  assert.equal(audit.total, 1229);
  assert.equal(audit.unresolvedSignedCount, 453);
  assert.equal(audit.identifiedCount, 776);
  assert.equal(audit.items.length, 776);
  assert.equal(audit.identityStatus, 'unverified-no-original-rows');
  assert.ok(audit.items.every(row => !row.id.startsWith('SIGNED-')));
});

test('逐原编号及验收对象对账并拒绝缺号、重号、错号与分组冲突', () => {
  const row = (id, status) => ({
    编号: id, 独立验收对象: '隔离测试判据 ' + id, 核对状态: status
  });
  const signedRow = row('01.a', '正式验收');
  const unsignedRows = D24_ITEMS.map(d => row(d.id, '等待外部'));
  const originalRows = [...unsignedRows, signedRow];
  const run = (rows, extra = {}) => audit1229({ originalRows: rows, signedCount: 1, ...extra });
  const audit = run(originalRows);
  assert.equal(audit.identityStatus, 'matched-supplied-rows');
  assert.equal(audit.unresolvedSignedCount, 0);
  assert.equal(audit.identifiedCount, originalRows.length);
  assert.deepEqual(new Set(audit.items.map(r => r.id)), new Set(originalRows.map(r => r.编号)));
  const first = audit.items.find(it => it.id === signedRow.编号);
  assert.equal(first.criterion, signedRow.独立验收对象);
  assert.equal(first.sourceStatus, '正式验收');
  assert.equal(first.level, 'missing'); // 本次没有逐项重验
  assert.throws(() => run([signedRow, ...originalRows]), /重复/);
  assert.throws(() => run(originalRows.slice(1)), /原表以外/);
  assert.throws(() => run([row('FD999', '处理中'), ...originalRows.slice(1)]), /未列入/);
  assert.throws(() => run([row(unsignedRows[0].编号, '正式验收'), ...originalRows.slice(1)]), /冲突/);
  assert.throws(() => run(unsignedRows), /已签数/);
  assert.throws(() => run([...unsignedRows, row('FD9999','正式验收')]), /不在原表/);
  assert.throws(() => run([...unsignedRows, { ...signedRow, 独立验收对象: '' }]), /验收对象/);
  assert.throws(() => run(originalRows, { fourStateItems: [{ id: D24_ITEMS[0].id }] }), /重复/);
  assert.throws(() => run(originalRows, { signedCount: -1 }), /非负/);
});
test('原接口以去重在池数为分母，发现数为零可得到零占比',()=>{
 const valid=(sealedN,preN,preRate)=>validateFieldSet({sealedN,preN,preRate},[]).ok;
 assert.equal(valid(11,5,45.5),true);
 assert.equal(valid(11,0,0),true);
 assert.equal(valid(0,0,null),true);
 assert.equal(valid(0,0,0),false);
 assert.equal(valid(5,11,45.5),false);
 assert.equal(valid(11,5,45.4),false);
});
