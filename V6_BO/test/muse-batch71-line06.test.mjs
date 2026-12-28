// batch71 线6 回归：C23五期限/FN098/C21 已取字段提取（离线构造样本，
// 只验提取逻辑，不冒充真实回包接通、不计签收）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractC23, extractFN098, extractC21, extractBatch71Line06,
  C23_HORIZONS } from '../public/nova/muse-batch71-line06-extract.mjs';

const pr = windows => ({ result: { day: '2026-12-17', status: 'ok',
  asOf: '2026-12-18T15:00:00+08:00',
  rows: [{ code: '600000', freezeHash: 'h1', price: 10, windows }] } });

test('C23 五期限逐窗分列：pending/unvaluable/observed/零变化单列', () => {
  const v = extractC23(pr([
    { days: 1, change: 1.2 }, { days: 3, change: 0 },
    { days: 5, status: 'unvaluable' }, { days: 10, status: 'notDue' },
    { days: 20, due: false }]), { code: '600000' });
  assert.equal(v.originDay, '2026-12-17');
  assert.deepEqual(v.rows[0].windows.map(w => w.days), [...C23_HORIZONS]);
  assert.deepEqual(v.rows[0].windows.map(w => w.state),
    ['observed', 'observed', 'unvaluable', 'pending', 'pending']);
  assert.equal(v.rows[0].windows[1].zeroChange, true);
  assert.equal(v.rows[0].counts.zeroChange, 1);
  assert.equal(v.rows[0].complete5, true);
});

test('C23 缺期限不补零：缺20为missing/change=null，complete5=false', () => {
  const v = extractC23(pr([{ days: 1, change: 1 }, { days: 3, change: 2 },
    { days: 5, change: 3 }, { days: 10, change: 4 }]));
  const w20 = v.rows[0].windows[4];
  assert.equal(w20.state, 'missing'); assert.equal(w20.change, null);
  assert.equal(v.rows[0].complete5, false);
});

test('C23 同days冲突标conflict不取其一；未知期限单列extra不丢', () => {
  const v = extractC23(pr([{ days: 5, change: 1 }, { days: 'T+5', change: 2 },
    { days: 7, change: 9 }, { days: 'x', change: 1 }]));
  assert.equal(v.rows[0].windows[2].state, 'conflict');
  assert.equal(v.rows[0].windows[2].change, null);
  assert.deepEqual(v.rows[0].conflicts, [5]);
  assert.equal(v.rows[0].extraWindows.length, 2);
});

test('C23 observed无change降unvaluable；day不符整组清空', () => {
  const v = extractC23(pr([{ days: 1, status: 'observed' }]));
  assert.equal(v.rows[0].windows[0].state, 'unvaluable');
  const m = extractC23(pr([{ days: 1, change: 1 }]), { day: '2026-12-18' });
  assert.equal(m.state, 'dayMismatch'); assert.equal(m.rows.length, 0);
  assert.equal(extractC23(null).state, 'missing');
});

test('FN098 三字段提取：learnState/updatedAt/sampleCount', () => {
  const v = extractFN098({ status: 'done', success: true,
    updatedAt: '2026-12-18T10:00:00+08:00', sampleCount: 42, rows: [{}] });
  assert.equal(v.learnState, 'done'); assert.equal(v.learnStatePath, 'status');
  assert.equal(v.updatedAt, '2026-12-18T02:00:00.000Z');
  assert.equal(v.sampleCount, 42); assert.equal(v.state, 'ready');
});

test('FN098 缺失不填零、不由rows.length推导；非法值记invalid', () => {
  const v = extractFN098({ status: 'done', rows: [{}, {}, {}] });
  assert.equal(v.sampleCount, null); assert.equal(v.updatedAt, null);
  assert.deepEqual(v.missing.sort(), ['sampleCount', 'updatedAt']);
  const bad = extractFN098({ learnState: 'x', updatedAt: 'not-a-date',
    sampleCount: '42' });
  assert.equal(bad.updatedAt, null); assert.equal(bad.sampleCount, null);
  assert.deepEqual(bad.invalid.sort(), ['sampleCount', 'updatedAt']);
  assert.equal(extractFN098({ sampleCount: -1 }).sampleCount, null);
});

test('C21 三类分列+modelVersion显式来源；缺失不伪造', () => {
  const learn = { rows: [
    { feature: 'f1', enabled: false },
    { feature: 'f2', missingFactors: ['m1', 'm2'] },
    { feature: 'f3', outOfSample: true },
    { enabled: false }] };
  const v = extractC21(learn, { agentStatus: { model: { version: 'v9' } } });
  assert.equal(v.modelVersion, 'v9');
  assert.equal(v.modelVersionSource, 'agent-status:model.version');
  assert.deepEqual(v.disabledFeatures, ['f1']);
  assert.equal(v.disabledCount, 2); assert.equal(v.unlabeledDisabled, 1);
  assert.deepEqual(v.missingFactors, ['m1', 'm2']);
  assert.deepEqual(v.outOfSample, ['f3']); assert.equal(v.outOfSampleCount, 1);
  const none = extractC21(learn);
  assert.equal(none.modelVersion, null);
  assert.ok(none.missing.includes('modelVersion'));
});

test('C21 missing∩disabled重叠如实报overlap不静默去重', () => {
  const v = extractC21({ modelVersion: 'v1', rows: [
    { feature: 'm1', enabled: false, missingFactors: ['m1'] }] });
  assert.deepEqual(v.overlap, ['m1']);
});

test('汇总gaps逐编号报缺，readyForSemantics不冒充签收', () => {
  const g = extractBatch71Line06({ code: '600000',
    pickReviewPayload: pr([{ days: 1, change: 1 }]),
    learnPayload: { status: 'done', rows: [] } });
  assert.equal(g.gaps.C23.readyForSemantics, false);
  assert.ok(g.gaps.C23.missing.includes('days20:missing'));
  assert.deepEqual(g.gaps.FN098.missing.sort(), ['sampleCount', 'updatedAt']);
  assert.ok(g.gaps.C21.missing.includes('modelVersion'));
});
