// 116攻坚：内部账本策略22正式入口宿主接线专项。
// 合成宿主直供只证明供给→组装→记录→派发回读/审计合并
// 闭环自洽，不冒充真实内部账本回包；fetched 口径在测试
// 中仅验双条件裁决分支。候选完整≠正式签收，剩余不在此改。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { INTERNAL22_IDS }
  from '../public/nova/muse-p1a-internal22-assembly.mjs';

const DAY = '2026-12-18';
const AT = Date.parse('2026-12-19T10:00:00Z');
const hostFetched = () => ({
  sourceKind: 'fetched', tradeDay: DAY,
  hostSupplyById: {
    EV06: { conclusionDay: DAY, chartValues: [1.5],
      rawValues: [1.5] },
    REVIEW10: { day: DAY, cohortSize: 10, stillValid: 7 },
    R18: { day: DAY, signalCount: 10, hitCount: 6,
      claimedHitRate: 55 },
  } });
const mount = (role, extra = {}) => createLiveEntryMount({
  getSessionRole: () => role,
  getCtx: () => ({ now: AT, tradeDay: DAY }),
  ...extra });

test('宿主未供：22条全外部阻断逐条解除，供给零记录', () => {
  const m = mount('edit');
  const s = m.internal22Summary();
  assert.deepEqual([...s.externalBlockedIds],
    [...INTERNAL22_IDS]);
  assert.equal(s.hostSource, 'none');
  assert.ok(s.items.every(i => i.lacking.includes('解除：')));
  const r = m.supplyInternal22();
  assert.deepEqual([...r.recordedIds], []);
  assert.equal(r.signoffDelta, 0);
  assert.deepEqual([...m.internal22Supply().suppliedIds], []);
});

test('view/未知供给拒绝零记录，fetched自报降级不候选', () => {
  for (const role of ['view', 'unknown']) {
    const m = mount(role, { getInternal22: hostFetched });
    const r = m.supplyInternal22();
    assert.equal(r.ok, false, role);
    assert.match(r.reason, /edit-session/);
    assert.deepEqual([...m.internal22Supply().suppliedIds], []);
    const s = m.internal22Summary();
    assert.equal(s.sourceKind,
      'host-declared-fetched-unverified', role);
    assert.deepEqual([...s.candidateCompleteIds], [], role);
  }
});

test('edit宿主fetched供给：组装记录+派发回读+冲突不入', () => {
  const m = mount('edit', { getInternal22: hostFetched });
  const r = m.supplyInternal22();
  assert.equal(r.ok, true);
  assert.equal(r.hostSource, 'host-provider');
  assert.equal(r.sourceKind, 'fetched');
  // R18 已报55与复算60冲突：不记录；EV06/REVIEW10 记录
  assert.deepEqual([...r.recordedIds], ['EV06', 'REVIEW10']);
  assert.ok(r.conflictIds.includes('R18'));
  assert.ok(r.candidateCompleteIds.includes('EV06'));
  const s = m.internal22Summary();
  assert.deepEqual([...s.recordedIds], ['EV06', 'REVIEW10']);
  // 汇总不回显直供值
  assert.equal(JSON.stringify(s).includes('chartValues'), false);
  // 派发回读：EV06 经 supplyById 判定 ready
  const live = m.dispatchLive('EV06', { manualText: '{}' });
  assert.equal(live.ownerVerdict, 'ready');
  // 审计合并视图含派生字段标注值
  const sup = m.internal22Supply();
  assert.equal(sup.supplyById.REVIEW10.claimedRate, 70);
  assert.equal(sup.sourceKind, 'fetched');
  assert.equal(sup.formallyAcceptedNew, 0);
});

test('身份清除清初始直供与记录，provider宿主所有标注', () => {
  const m = mount('edit', { internal22: hostFetched() });
  assert.deepEqual([...m.supplyInternal22().recordedIds],
    ['EV06', 'REVIEW10']);
  const c = m.clearRealPayloads('identity-change');
  assert.equal(c.internal22InitialCleared, true);
  assert.equal(c.internal22ProviderHostOwned, false);
  assert.deepEqual([...m.internal22Supply().suppliedIds], []);
  assert.equal(m.internal22Summary().hostSource, 'none');
  const m2 = mount('edit', { getInternal22: hostFetched });
  m2.supplyInternal22();
  const c2 = m2.clearRealPayloads('identity-change');
  assert.equal(c2.internal22ProviderHostOwned, true);
  assert.deepEqual([...m2.internal22Supply().suppliedIds], []);
});

test('正式页接线：provider+状态面+审计合并在位', () => {
  const html = fs.readFileSync(new URL(
    '../public/nova/muse-live.html', import.meta.url), 'utf8');
  assert.match(html, /getInternal22: \(\) =>/);
  assert.match(html, /__FAYO_INTERNAL22__/);
  assert.match(html, /__FAYO_INTERNAL22_STATUS__/);
  assert.match(html, /liveEntry\.supplyInternal22\(\)/);
  assert.match(html, /internal22Supplied\?\.supplyById/);
});
