// 326主任务20路之19：63提取器逐条供数（路由回包/池分母）。
// 63与326交集0（P1-A116内），partial≠转完整/签收；样本只验
// 供数翻译与判定形状，不冒充后端回包/池成员资格。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchP1a, P1A_SPEC_EXTRACTOR_IDS, P1A_SPEC63_SUPPLY }
  from '../public/nova/muse-p1a-closeout.mjs';

const D = { tradeDay: '2026-12-18', role: 'edit' };
const row = { code: '600000', day: '2026-12-18' };

test('W19-1 63逐条供数清单：池22/路由16/直供25，required齐', () => {
  assert.equal(P1A_SPEC_EXTRACTOR_IDS.length, 63);
  assert.equal(Object.keys(P1A_SPEC63_SUPPLY).length, 63);
  const by = {};
  for (const id of P1A_SPEC_EXTRACTOR_IDS) {
    const s = P1A_SPEC63_SUPPLY[id];
    assert.ok(s.required.length > 0, id);
    by[s.supply] = (by[s.supply] ?? 0) + 1;
    const r = dispatchP1a(id, {});
    assert.equal(r.supply.supply, s.supply, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.equal(r.ok, false, id);
  }
  assert.deepEqual(by, { 'poolBoard+denominator': 22,
    'route-table': 16, 'direct-view': 25 });
  // 路由条目串路由如实missing列明本条路由，不借别条回包
  for (const id of P1A_SPEC_EXTRACTOR_IDS) {
    const s = P1A_SPEC63_SUPPLY[id];
    if (s.supply !== 'route-table') continue;
    const r = dispatchP1a(id, { '/api/state': {} }, D);
    assert.equal(r.state, 'missing', id);
    assert.deepEqual(r.missing, [`route:${s.route}`], id);
  }
});

test('W19-2 池分母供数：meta/state源对象/宿主同日供，标注来源', () => {
  // 路由池 totalScanned 在 poolBoard meta（此前恒缺分母）
  const meta = dispatchP1a('POOL02', { '/api/quant-picks':
    { day: '2026-12-18', totalScanned: 5582, items: [row] } }, D);
  assert.equal(meta.state, 'partial');
  assert.equal(meta.denominatorSupply.value, 5582);
  assert.ok(meta.derivedFields
    .includes('denominator<=poolBoardRow.meta.totalScanned'));
  // state 池对象自带分母
  const st = dispatchP1a('POOL14', { '/api/state': {
    snapshotDay: '2026-12-18', marketClock: { day: '2026-12-18' },
    trendScan: { totalScanned: 5582, rows: [row] } } }, D);
  assert.equal(st.state, 'partial');
  assert.equal(st.denominatorSupply.source,
    '/api/state.trendScan.totalScanned');
  // 宿主逐池分母（名册全集数）补供收盘档案池
  const host = dispatchP1a('POOL01', { '/api/state': {
    snapshotDay: '2026-12-18', marketClock: { day: '2026-12-18' },
    closeSession: { tradeDate: '2026-12-18', cards: {
      ranked: { tradeDate: '2026-12-18', rows: [row] } } } } },
    { ...D, poolDenominators: { POOL01:
      { denominator: 5582, day: '2026-12-18', source: 'roster' } } });
  assert.equal(host.state, 'partial');
  assert.ok(host.derivedFields.some(f => f.startsWith(
    'denominator<=opts.poolDenominators')));
});

test('W19-3 分母不造假：totalSignals不算/串日拒绝/多源不一致不取其一', () => {
  const sig = dispatchP1a('POOL11', { '/api/v6/matches':
    { day: '2026-12-18', totalSignals: 99, items: [row] } }, D);
  assert.equal(sig.state, 'missing');
  assert.deepEqual(sig.missing, ['denominator']);
  const stale = dispatchP1a('POOL02', { '/api/quant-picks':
    { day: '2026-12-18', items: [row] } },
    { ...D, poolDenominators: { POOL02:
      { denominator: 5582, day: '2026-12-17' } } });
  assert.equal(stale.state, 'missing');
  assert.ok(stale.conflicts.some(c => c.includes('串日')));
  const clash = dispatchP1a('POOL02', { '/api/quant-picks':
    { day: '2026-12-18', totalScanned: 5582, items: [row] } },
    { ...D, poolDenominators: { POOL02: 5000 } });
  assert.notEqual(clash.state, 'partial');
  assert.ok(clash.conflicts.some(c => c.includes('多源不一致')));
  assert.ok(clash.missing.includes('denominator'));
  // 非法分母（负/小数）不供
  const bad = dispatchP1a('POOL02', { '/api/quant-picks':
    { day: '2026-12-18', totalScanned: -1, items: [row] } }, D);
  assert.equal(bad.state, 'missing');
  assert.ok(bad.conflicts.some(c => c.includes('非法')));
});

test('W19-4 路由回包形状翻译：信封/行容器/别名逐项标注', () => {
  const env = dispatchP1a('FN003', { '/api/quant-picks':
    { result: { day: '2026-12-18', list: [row] } } }, D);
  assert.equal(env.state, 'partial');
  assert.ok(env.derivedFields.includes('unwrap:result'));
  assert.ok(env.derivedFields.includes('items<=list'));
  const dev = dispatchP1a('FN047', { '/api/lock/devices':
    { items: [{ id: 'd1', trusted: true }] } }, D);
  assert.equal(dev.state, 'partial');
  assert.ok(dev.derivedFields.includes('devices<=items'));
  const log = dispatchP1a('FN050', { '/api/push-log':
    { logs: [{ state: 'accepted' }] } }, D);
  assert.equal(log.state, 'partial');
  assert.ok(log.derivedFields.includes('items<=logs'));
  const learn = dispatchP1a('FN098', { '/api/learn-status':
    { state: 'idle', updatedAt: '2026-12-18T15:00:00+08:00',
      samples: 10 } }, D);
  assert.equal(learn.state, 'partial');
  assert.ok(learn.derivedFields.includes('learnState<=state'));
  // 信封内外同字段不一致标conflict降rejected，不取其一
  const clash = dispatchP1a('FN003', { '/api/quant-picks':
    { day: '2026-12-17', result: { day: '2026-12-18',
      items: [row] } } }, D);
  assert.equal(clash.state, 'rejected');
  assert.ok(clash.conflicts.some(c => c.includes('信封')));
  // reportedCount与行数不一致如实拒绝，不以行数派生掩盖
  const rep = dispatchP1a('FN003', { '/api/quant-picks':
    { day: '2026-12-18', reportedCount: 5, items: [row] } }, D);
  assert.equal(rep.state, 'rejected');
  assert.ok(rep.derivedFields.includes('count<=reportedCount'));
});

test('W19-5 身份锚点与逐条直供：宿主补供标注，串账户拒绝', () => {
  const ok = dispatchP1a('FN021', { '/api/holdings':
    { rows: [{ code: '600000' }] } }, { ...D, accountId: 'a1' });
  assert.equal(ok.state, 'partial');
  assert.ok(ok.derivedFields
    .includes('accountId<=opts.accountId(host)'));
  const cross = dispatchP1a('FN021', { '/api/holdings':
    { accountId: 'a2', rows: [{ code: '600000' }] } },
    { ...D, accountId: 'a1' });
  assert.equal(cross.state, 'rejected');
  // 无路由直供条目经 supplyById 逐条供数（路由表无从解包时兜底）
  const c01 = dispatchP1a('C01', { '/api/state': {} },
    { supplyById: { C01: { tradingDay: '2026-12-18',
      quoteAt: Date.parse('2026-12-18T15:00:00+08:00'),
      receivedAt: Date.parse('2026-12-18T15:00:01+08:00'),
      returnedFromBackground: false } } });
  assert.equal(c01.state, 'partial');
  assert.equal(c01.payloadSource, 'opts.supplyById');
  // 已取回包不被 supplyById 覆盖
  const kept = dispatchP1a('FN010', { '/api/reference-indexes':
    { day: '2026-12-18', indices: [
      { code: '000001', value: 3619.74, day: '2026-12-18' }] } },
    { ...D, supplyById: { FN010: { day: '2026-12-17',
      indices: [] } } });
  assert.equal(kept.state, 'partial');
  assert.equal(kept.payloadSource, 'route-table');
});
