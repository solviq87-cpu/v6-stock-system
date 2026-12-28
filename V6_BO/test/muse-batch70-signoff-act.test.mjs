// batch70回归：line07（ACT/UI 极性与过宽）+ line08
// （signoffGate 自签/acceptanceStats 注水/REPORT13 空假通过/STATE 自报
// executed/未达标 partial）原反例复跑。离线 partial 不计完成、签收新增 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptanceStats, signoffGate} from '../public/nova/takeover-04.mjs';
import { mod0912Check} from '../public/nova/muse-semantics-mod0912.mjs';
import { dispatch423, SPECS_423} from '../public/nova/muse-semantics-423.mjs';

const H = 'a'.repeat(64);
const ev = (over = {}) => ({ caseId: 'case-1', log: 'log-evidence-123', revision: 'abc1234',
fingerprint: H, total: 21, passed: 21,
fingerprintOf: ['caseId', 'revision', 'total', 'passed'],...over});
const stats21 = { total: 21, passed: 21, failed: 0, blocked: 0, untested: 0, unknown: 0};

// ---- acceptanceStats 编号去重/未知/缺项 ----
test('acceptanceStats 同编号重复不注水：1229 份同一编号只计 1 通过', () => {
const s = acceptanceStats(Array.from({ length: 1229}, () => ({ id: 'REPORT01', status: 'passed'})));
assert.equal(s.passed, 1);
assert.equal(s.total, 1);
assert.equal(s.duplicates, 1228);
assert.deepEqual(s.duplicateIds, ['REPORT01']);
assert.equal(s.rawTotal, 1229);
assert.equal(s.uniqueIdCount, 1);
assert.equal(s.passRate, 100);
});

test('acceptanceStats 缺 id 计 unknown 不计 passed，未知状态计 unknown，passRate 按去重后', () => {
const s = acceptanceStats([
{ id: 'A', status: 'passed'}, { id: 'A', status: 'passed'},
{ id: 'B', status: 'failed'}, { status: 'passed'},
{ id: ' ', status: 'passed'}, { id: 42, status: 'passed'},
{ id: 'C', status: 'weird'}, null,
]);
assert.equal(s.passed, 1); // 重复 A 与缺 id 的 passed 均不计
assert.equal(s.failed, 1);
assert.equal(s.duplicates, 1);
assert.equal(s.missingId, 4);
assert.equal(s.unknown, 5); // 4 缺 id + 1 未知状态
assert.equal(s.total, 7); // 去重后：A/B/C + 4 缺 id
assert.equal(s.rawTotal, 8);
assert.ok(Math.abs(s.passRate - 100 / 7) < 1e-9);
// 向后兼容字段齐全且合计=total
assert.equal(s.passed + s.failed + s.blocked + s.untested + s.unknown, s.total);
const empty = acceptanceStats([]);
assert.equal(empty.total, 0);
assert.equal(empty.passRate, null);
assert.equal(acceptanceStats('nope').total, 0);
});

// ---- signoffGate 防自选 baseline 冒充 ----
test('signoffGate baseline 必须与 stats.total 相等：21 冒充 1229 与反之均拒', () => {
assert.equal(signoffGate(stats21, ev(), 21).allowed, true);
assert.equal(signoffGate(stats21, ev(), 1229).allowed, false); // 自选大基线
const stats1229 = {...stats21, total: 1229, passed: 1229};
assert.equal(signoffGate(stats1229, ev({ total: 1229, passed: 1229}), 21).allowed, false); // 反之
assert.equal(signoffGate(stats1229, ev({ total: 1229, passed: 1229}), 1229).allowed, true);
assert.equal(signoffGate(stats21, ev()).allowed, false); // 无 baseline
});

test('signoffGate evidence.total/passed 必填一致、fingerprintOf 绑定、duplicates 拒绝', () => {
assert.equal(signoffGate(stats21, ev({ total: undefined}), 21).allowed, false);
assert.equal(signoffGate(stats21, ev({ passed: undefined}), 21).allowed, false);
assert.equal(signoffGate(stats21, ev({ total: 1229}), 21).allowed, false);
assert.equal(signoffGate(stats21, ev({ passed: 20}), 21).allowed, false);
assert.equal(signoffGate(stats21, ev({ fingerprintOf: undefined}), 21).allowed, false);
assert.equal(signoffGate(stats21, ev({ fingerprintOf: ['caseId']}), 21).allowed, false);
assert.equal(signoffGate(stats21, ev({ fingerprintOf: 'caseId+revision+total+passed'}), 21).allowed, true);
assert.equal(signoffGate({...stats21, duplicates: 1}, ev(), 21).allowed, false);
assert.equal(signoffGate({...stats21, missingId: 1}, ev(), 21).allowed, false);
assert.equal(signoffGate({...stats21, duplicates: 'x'}, ev(), 21).allowed, false);
// acceptanceStats 注水产物进 gate：重复编号 total=1 与 baseline 1229 不等被拒
const inflated = acceptanceStats(Array.from({ length: 1229}, () => ({ id: 'REPORT01', status: 'passed'})));
assert.equal(signoffGate(inflated, ev({ total: 1, passed: 1}), 1229).allowed, false);
assert.equal(signoffGate(inflated, ev({ total: 1, passed: 1}), 1).allowed, false); // duplicates>0
});

// ---- REPORT13 fail-closed ----
test('REPORT13 items=[] fail-closed rejected，不报 openItems=0 partial', () => {
const r = mod0912Check('REPORT13', { items: []});
assert.equal(r.state, 'rejected');
assert.equal(r.ok, false);
assert.notEqual(r.computed.openItems, 0);
const ok = mod0912Check('REPORT13', { items: [{ id: 'x1', status: 'blocked', plan: 'p', nextWindow: '2026-12-20'}]});
assert.equal(ok.state, 'partial');
assert.equal(ok.computed.openItems, 1);
});

// ---- STATE01-08 trace 全阶段 + 自报降 partial ----
const STATE_VALID = {
STATE01: { injectedState: 'normal', trace: [{ stage: 'quote', state: 'normal'}, { stage: 'signal', state: 'normal'}]},
STATE02: { injectedState: 'missing', displayedValue: null, trace: [{ stage: 'quote', state: 'missing'}, { stage: 'signal', state: 'isolated'}]},
STATE03: { injectedState: 'stale', ageMs: 20000, ttlMs: 15000, labeledRealtime: false, trace: [{ stage: 'quote', state: 'stale'}, { stage: 'signal', state: 'stale'}]},
STATE04: { injectedState: 'conflict', sourceValues: [10, 12], displayedValue: null, trace: [{ stage: 'quote', state: 'conflict'}, { stage: 'signal', state: 'isolated'}]},
STATE05: { injectedState: 'offline', retryBackoffMs: 5000, queuePreserved: true, freshClaimed: false, trace: [{ stage: 'quote', state: 'offline'}, { stage: 'signal', state: 'stale'}]},
STATE06: { injectedState: 'interface-error', httpStatus: 503, fallbackLabeled: true, trace: [{ stage: 'quote', state: 'interface-error'}, { stage: 'signal', state: 'isolated'}]},
STATE07: { injectedState: 'permission-denied', role: 'view', route: '/api/learn-status', method: 'GET', denied: true, leakedFields: [], trace: [{ stage: 'route', state: 'permission-denied'}, { stage: 'display', state: 'isolated'}]},
STATE08: { injectedState: 'recovery', beforeState: 'offline', afterState: 'normal', failureAt: 1000, recoveryAt: 61000, backlogBefore: 10, backlogAfter: 0, trace: [{ stage: 'quote', state: 'offline'}, { stage: 'signal', state: 'normal'}]},
};
test('STATE01-08 正例上限 partial 标注自报，不得 executed', () => {
for (const [id, p] of Object.entries(STATE_VALID)) {
const r = mod0912Check(id, structuredClone(p));
assert.equal(r.state, 'partial', `${id} ${r.reason}`);
assert.equal(r.ok, false, id);
assert.equal(r.computed.selfReported, true, id);
assert.equal(r.computed.injectionVerified, false, id);
assert.equal(r.acceptance, 'not-formally-accepted', id);
}
});
test('STATE01-08 trace=[]/单阶段/阶段重复/首阶段不传播一律拒绝', () => {
for (const [id, p] of Object.entries(STATE_VALID)) {
assert.equal(mod0912Check(id, {...structuredClone(p), trace: []}).state, 'rejected', `${id} trace=[]`);
const one = structuredClone(p); one.trace = [one.trace[0]];
assert.equal(mod0912Check(id, one).state, 'rejected', `${id} 单阶段`);
const dup = structuredClone(p); dup.trace = [dup.trace[0], {...dup.trace[1], stage: dup.trace[0].stage}];
assert.equal(mod0912Check(id, dup).state, 'rejected', `${id} 阶段重复`);
}
// 首阶段未注入/未传播（旧 slice(1) 不核首阶段）
const s3 = structuredClone(STATE_VALID.STATE03);
s3.trace = [{ stage: 'quote', state: 'normal'}, { stage: 'signal', state: 'stale'}];
assert.equal(mod0912Check('STATE03', s3).state, 'rejected');
const s8 = structuredClone(STATE_VALID.STATE08);
s8.trace = [{ stage: 'quote', state: 'normal'}, { stage: 'signal', state: 'normal'}];
assert.equal(mod0912Check('STATE08', s8).state, 'rejected');
});

// ---- 未达标不得 partial 达标 ----
test('REPORT14 全失败 rejected、有失败 partial 明示未达标、全过 partial', () => {
const base = { version: 'v6', commit: 'abc1234def',
evidence: { caseId: 'case-1', log: 'test log line ok', revision: 'abc1234', fingerprint: H}};
const allFail = mod0912Check('REPORT14', {...base, testStats: { total: 10, passed: 0, failed: 10, skipped: 0}});
assert.equal(allFail.state, 'rejected');
assert.match(allFail.reason, /未达标/);
const someFail = mod0912Check('REPORT14', {...base, testStats: { total: 10, passed: 9, failed: 1, skipped: 0}});
assert.equal(someFail.state, 'partial');
assert.equal(someFail.ok, false);
assert.match(someFail.reason, /未达标/);
assert.equal(someFail.computed.unmet, true);
assert.equal(mod0912Check('REPORT14', {...base, testStats: { total: 10, passed: 10, failed: 0, skipped: 0}}).state, 'partial');
});
test('OUT04 result=failed rejected、REPORT01 issues>0 rejected', () => {
const out = mod0912Check('OUT04', { batches: [{ id: 'b1', result: 'failed', dependsOn: [], nextWindow: '2026-12-20'}]});
assert.equal(out.state, 'rejected');
assert.match(out.reason, /未达标/);
assert.equal(mod0912Check('OUT04', { batches: [{ id: 'b1', result: 'passed', dependsOn: [], nextWindow: '2026-12-20'}]}).state, 'partial');
const rep = mod0912Check('REPORT01', { modules: [{ name: 'market', checked: true, issues: 99}]});
assert.equal(rep.state, 'rejected');
assert.match(rep.reason, /未达标/);
assert.equal(mod0912Check('REPORT01', { modules: [{ name: 'market', checked: true, issues: 0}]}).state, 'partial');
});

// ---- 423 ACT/UI 极性豁免与过宽 ----
test('ACT16 failed=true 不被 gate 误拒，failed=false/无重试入口拒绝', () => {
const ok = { width: 375, failed: true, retryVisible: true, retryCount: 1, succeededAfterRetry: true};
assert.equal(dispatch423('ACT16', ok).state, 'partial');
assert.equal(dispatch423('ACT16', {...ok, failed: false}).state, 'rejected');
assert.equal(dispatch423('ACT16', {...ok, retryVisible: false}).state, 'rejected');
assert.equal(dispatch423('ACT16', {...ok, failed: 'yes'}).state, 'rejected'); // 豁免不放行垃圾值
assert.equal(dispatch423('ACT16', {...ok, simulated: true}).state, 'rejected'); // 其余 gate 照常
});
test('UI09 configRejected=true / UI10 replayRejected=true 不被 gate 误拒', () => {
const ui09 = { archiveDay: '2026-12-18', receiverId: 'r1', configRejected: true, rejectReason: 'bad-config'};
assert.equal(dispatch423('UI09', ui09).state, 'partial');
assert.equal(dispatch423('UI09', {...ui09, configRejected: false}).state, 'rejected');
assert.equal(dispatch423('UI09', {...ui09, rejectReason: ''}).state, 'missing');
const ui10 = { templateId: 't1', version: 'v1', readbackVersion: 'v1', deleted: true, replayed: true, replayRejected: true};
assert.equal(dispatch423('UI10', ui10).state, 'partial');
assert.equal(dispatch423('UI10', {...ui10, replayRejected: false}).state, 'rejected');
assert.equal(dispatch423('UI10', {...ui10, readbackVersion: 'v2'}).state, 'rejected');
});
test('ACT17 日期字符串 value 合法，数值/无效日期/显示不一致拒绝', () => {
const ok = { inputType: 'date', value: '2026-12-18', displayedDay: '2026-12-18'};
assert.equal(dispatch423('ACT17', ok).state, 'partial');
assert.equal(dispatch423('ACT17', {...ok, value: 20261218}).state, 'rejected');
assert.equal(dispatch423('ACT17', {...ok, value: '2026-02-30', displayedDay: '2026-02-30'}).state, 'rejected');
assert.equal(dispatch423('ACT17', {...ok, displayedDay: '2026-12-19'}).state, 'rejected');
});
test('UI08 taskId 任意非空字符串可用，claimedStopped=true 不通过', () => {
const ok = { receiptId: 'rc1', taskId: 'task-20261219-001', cancelState: 'cancel-requested', claimedStopped: false};
assert.equal(dispatch423('UI08', ok).state, 'partial');
assert.equal(dispatch423('UI08', {...ok, claimedStopped: true}).state, 'rejected');
assert.equal(dispatch423('UI08', {...ok, cancelState: 'queried', claimedStopped: true}).state, 'rejected');
assert.equal(dispatch423('UI08', {...ok, taskId: ''}).state, 'missing');
assert.equal(dispatch423('UI08', {...ok, taskId: 123}).state, 'rejected');
// 身份串项仍拒：id 与编号不一致不因 taskId 豁免而放行
assert.equal(dispatch423('UI08', {...ok, id: 'ZZZ99'}).state, 'rejected');
});
test('ACT05/UI11 required 含 count，按必填表构造可过，缺 count missing', () => {
for (const id of ['ACT05', 'UI11'])
assert.ok(SPECS_423.find(s => s.id === id).required.includes('count'), id);
const act05 = { page: 1, pageSize: 2, total: 3, items: [{ code: '600000'}, { code: '000001'}], count: 2, hasMore: true};
assert.equal(dispatch423('ACT05', act05).state, 'partial');
const { count,...noCount} = act05;
assert.equal(dispatch423('ACT05', noCount).state, 'missing');
assert.equal(dispatch423('ACT05', {...act05, count: 3}).state, 'rejected');
const ui11 = { page: 1, pageSize: 2, total: 3, items: [{ code: '600000'}, { code: '000001'}], count: 2,
generation: 2, displayedGeneration: 2, returnedPage: 1};
assert.equal(dispatch423('UI11', ui11).state, 'partial');
const { count: c2,...ui11NoCount} = ui11;
assert.equal(dispatch423('UI11', ui11NoCount).state, 'missing');
});
test('UI03 未比完/不一致>0 拒、UI04 缺项回填拒、REPORT04 证据缺失拒', () => {
assert.equal(dispatch423('UI03', { pagesCompared: 10, pagesTotal: 10, mismatches: 0}).state, 'partial');
assert.equal(dispatch423('UI03', { pagesCompared: 3, pagesTotal: 10, mismatches: 0}).state, 'rejected');
assert.equal(dispatch423('UI03', { pagesCompared: 10, pagesTotal: 10, mismatches: 3}).state, 'rejected');
assert.equal(dispatch423('UI04', { modules: 12, demoDataRemaining: 0, missingFilled: 0}).state, 'partial');
assert.equal(dispatch423('UI04', { modules: 12, demoDataRemaining: 0, missingFilled: 1}).state, 'rejected');
assert.equal(dispatch423('UI04', { modules: 12, demoDataRemaining: 0, missingFilled: true}).state, 'rejected');
assert.equal(dispatch423('UI04', { modules: 12, demoDataRemaining: 1, missingFilled: 0}).state, 'rejected');
assert.equal(dispatch423('REPORT04', { indicatorsTotal: 10, indicatorsChecked: 10, evidenceMissing: 0}).state, 'partial');
assert.equal(dispatch423('REPORT04', { indicatorsTotal: 10, indicatorsChecked: 10, evidenceMissing: 5}).state, 'rejected');
assert.equal(dispatch423('REPORT04', { indicatorsTotal: 10, indicatorsChecked: 5, evidenceMissing: 0}).state, 'rejected');
});
