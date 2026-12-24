// P1-A43 子集·模块09 提取回归（2026-12-19）：新补 8 条
// C22/C31/C37/C39/REVIEW09/REVIEW11/REVIEW12/REVIEW13。
// 口径：正样本 ready 只代表离线字段齐备；空载荷未判定不填零；
// 分母/胜率/计划不由行数/池成员反推；真实回包未验、不计签收。
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  M09_P1A_IDS,
  M09X_IDS,
  extractM09x,
  extractM09Reused,
  m09Coverage,
  summarizeM09x,
} from '../public/nova/muse-p1a-m09x.mjs';

const READY = {
  C22: { taskId: 'bt-1', resultTaskId: 'bt-1', cancelQueried: true, claimedStopped: false },
  C31: { scanState: 'done', cacheState: 'hit', persisted: true, writeConfirmed: true, readbackOk: true, priorStateKept: true },
  C37: { decisionId: 'd1', batchId: 'b1', version: 'v6', denominator: 100, selected: 10, rejected: 80, pending: 10, arrived: 8 },
  C39: { mode: 'preview', historyAvailable: true, historyShownEmpty: false, deliveredClaimed: false },
  REVIEW09: { day: '2026-12-18', denominator: 100, selected: 10, hitCount: 6 },
  REVIEW11: { day: '2026-12-18', strategyId: 's1', sampleSize: 50, winCount: 30, claimedWinRate: 60 },
  REVIEW12: { day: '2026-12-18', planDay: '2026-12-19', watchCodes: ['600000', '000001'] },
  REVIEW13: { day: '2026-12-18', archiveDay: '2026-12-17', source: 'workspace-archive' },
};

test('编号对账：模块09 共22条 = 复用已有11 + 新补8 + 等真实回包3', () => {
  assert.equal(M09_P1A_IDS.length, 22);
  assert.equal(new Set(M09_P1A_IDS).size, 22);
  assert.deepEqual([...M09X_IDS],
    ['C22', 'C31', 'C37', 'C39', 'REVIEW09', 'REVIEW11', 'REVIEW12', 'REVIEW13']);
  const cov = m09Coverage();
  assert.equal(cov.total, 22);
  assert.equal(cov.accounted, 22);
  assert.equal(cov.specModule09All, true);
  assert.deepEqual(cov.reusedExtractor,
    ['C24', 'C30', 'C32', 'EV06', 'FN076', 'FN092', 'FN094', 'FN100',
     'FN102', 'REVIEW01', 'REVIEW10']);
  assert.deepEqual(cov.newExtractor, [...M09X_IDS]);
  assert.deepEqual(cov.awaitingRealPayload, ['C21', 'C23', 'FN098']);
  assert.equal(cov.realPayloadVerified, 0);
  assert.equal(cov.formallyAcceptedNew, 0);
});

test('8条正样本 ready，acceptance 恒未正式验收、真实回包未验', () => {
  for (const id of M09X_IDS) {
    const r = extractM09x(id, READY[id]);
    assert.equal(r.state, 'ready', `${id} 应 ready，实际 ${JSON.stringify(r)}`);
    assert.equal(r.verdictLabel, '已提取（待真实回包）');
    assert.deepEqual(r.missing, []);
    assert.deepEqual(r.conflicts, []);
    assert.equal(r.acceptance, 'not-formally-accepted');
    assert.equal(r.realPayloadVerified, false);
    assert.ok(r.title?.includes(id), `${id} title 应来自 SPECS_423`);
  }
  // 派生率标注 derived 且复算正确
  const c37 = extractM09x('C37', READY.C37);
  assert.equal(c37.selectedRatePct, 10);
  assert.equal(c37.selectedRateDerived, true);
  assert.equal(extractM09x('REVIEW09', READY.REVIEW09).hitRatePct, 60);
  assert.equal(extractM09x('REVIEW11', READY.REVIEW11).recalculatedWinRate, 60);
  assert.equal(extractM09x('REVIEW12', READY.REVIEW12).watchCount, 2);
});

test('空载荷/异常输入：8条全未判定，值保持 null 不填零', () => {
  for (const id of M09X_IDS) {
    for (const payload of [{}, null, 'x', 42]) {
      const r = extractM09x(id, payload);
      assert.equal(r.state, 'unjudged', `${id} 空载荷应未判定`);
      assert.equal(r.verdictLabel, '未判定');
      assert.ok(r.missing.length > 0, `${id} 应报缺失字段`);
    }
  }
  const r09 = extractM09x('REVIEW09', {});
  assert.equal(r09.denominator, null);
  assert.equal(r09.hitRatePct, null);
  const sum = summarizeM09x({});
  assert.deepEqual(sum.unjudged, [...M09X_IDS]);
  assert.deepEqual(sum.ready, []);
  assert.equal(sum.formallyAcceptedNew, 0);
});

test('不反推：分母缺失时行数/三部分之和/池成员均不补分母与计划', () => {
  // REVIEW09 只有行与命中、无分母：未判定，分母保持 null
  const r09 = extractM09x('REVIEW09', {
    day: '2026-12-18', selected: 3, hitCount: 2,
    rows: [{ code: '600000' }, { code: '000001' }, { code: '000002' }],
  });
  assert.equal(r09.state, 'unjudged');
  assert.equal(r09.denominator, null);
  assert.ok(r09.missing.includes('denominator'));
  // C37 三部分齐但分母缺：不以和代分母
  const c37 = extractM09x('C37', {
    decisionId: 'd1', batchId: 'b1', version: 'v6',
    selected: 10, rejected: 80, pending: 10, arrived: 8,
  });
  assert.equal(c37.state, 'unjudged');
  assert.equal(c37.denominator, null);
  assert.equal(c37.selectedRatePct, null);
  // REVIEW11 无样本量：不由胜场反推胜率分母
  const r11 = extractM09x('REVIEW11', {
    day: '2026-12-18', strategyId: 's1', winCount: 30, claimedWinRate: 60,
  });
  assert.equal(r11.state, 'unjudged');
  assert.equal(r11.recalculatedWinRate, null);
  // REVIEW12 无 watchCodes：池候选字段不冒充明日计划
  const r12 = extractM09x('REVIEW12', {
    day: '2026-12-18', planDay: '2026-12-19',
    poolCandidates: ['600000'],
  });
  assert.equal(r12.state, 'unjudged');
  assert.equal(r12.watchCodes, null);
});

test('逐条反例标 conflict，不冒充 ready', () => {
  const cases = [
    // C22 结果归属不一致 / 查询取消冒充已停止
    ['C22', { ...READY.C22, resultTaskId: 'bt-2' }],
    ['C22', { ...READY.C22, claimedStopped: true }],
    ['C22', { taskId: 'bt-1', resultTaskId: 'bt-1', cancelQueried: false, claimedStopped: true }],
    // C31 未回读冒充持久化 / 回读失败未保留原状态 / 扫描失败冒充持久化
    ['C31', { ...READY.C31, readbackOk: false }],
    ['C31', { scanState: 'done', cacheState: 'miss', persisted: false, writeConfirmed: true, readbackOk: false, priorStateKept: false }],
    ['C31', { ...READY.C31, scanState: 'failed' }],
    ['C31', { ...READY.C31, scanState: 'weird' }],
    // C37 三部分和≠分母 / 到账超过入选
    ['C37', { ...READY.C37, pending: 9 }],
    ['C37', { ...READY.C37, arrived: 11 }],
    // C39 历史不可用冒充空历史/送达、预览冒充保存/送达、分页变化
    ['C39', { mode: 'config', historyAvailable: false, historyShownEmpty: true, deliveredClaimed: false }],
    ['C39', { mode: 'config', historyAvailable: false, historyShownEmpty: false, deliveredClaimed: true }],
    ['C39', { ...READY.C39, configSaved: true }],
    ['C39', { ...READY.C39, deliveredClaimed: true }],
    ['C39', { mode: 'config', historyAvailable: true, historyShownEmpty: true, deliveredClaimed: false, paginationChanged: true }],
    // REVIEW09 分母零 / 入选超分母 / 命中超入选 / 串日
    ['REVIEW09', { ...READY.REVIEW09, denominator: 0, selected: 0, hitCount: 0 }],
    ['REVIEW09', { ...READY.REVIEW09, selected: 101 }],
    ['REVIEW09', { ...READY.REVIEW09, hitCount: 11 }],
    // REVIEW11 胜率复算不符 / 胜场超样本 / 样本零
    ['REVIEW11', { ...READY.REVIEW11, claimedWinRate: 61 }],
    ['REVIEW11', { ...READY.REVIEW11, winCount: 51 }],
    ['REVIEW11', { ...READY.REVIEW11, sampleSize: 0, winCount: 0, claimedWinRate: 0 }],
    // REVIEW12 计划日不晚于当日 / 代码重复 / 非六位（数字丢前导零）
    ['REVIEW12', { ...READY.REVIEW12, planDay: '2026-12-18' }],
    ['REVIEW12', { ...READY.REVIEW12, watchCodes: ['600000', '600000'] }],
    ['REVIEW12', { ...READY.REVIEW12, watchCodes: [1] }],
    // REVIEW13 档案日晚于当日 / 快照冒充档案
    ['REVIEW13', { ...READY.REVIEW13, archiveDay: '2026-12-19' }],
    ['REVIEW13', { day: '2026-12-18', archiveDay: '2026-12-18', source: 'x', snapshot: true }],
  ];
  for (const [id, payload] of cases) {
    const r = extractM09x(id, payload);
    assert.equal(r.state, 'conflict',
      `${id} 反例应 conflict，实际 ${JSON.stringify(r)}`);
    assert.ok(r.conflicts.length > 0);
  }
  // 串日（opts.day）冲突
  assert.equal(
    extractM09x('REVIEW09', READY.REVIEW09, { day: '2026-12-17' }).state,
    'conflict');
  assert.equal(
    extractM09x('REVIEW13', READY.REVIEW13, { day: '2026-12-17' }).state,
    'conflict');
});

test('边界正例不误杀：后台停止有证据、失败保留原状态、入选零命中率未判定', () => {
  assert.equal(extractM09x('C22', {
    taskId: 'bt-1', resultTaskId: 'bt-1', cancelQueried: true,
    claimedStopped: true, backendStopped: true,
  }).state, 'ready');
  // scanState=failed 是业务状态，不被信封门误杀（豁免后严校验）
  assert.equal(extractM09x('C31', {
    scanState: 'failed', cacheState: 'miss', persisted: false,
    writeConfirmed: false, readbackOk: false, priorStateKept: true,
  }).state, 'ready');
  const zero = extractM09x('REVIEW09', {
    day: '2026-12-18', denominator: 100, selected: 0, hitCount: 0,
  });
  assert.equal(zero.state, 'ready');
  assert.equal(zero.hitRatePct, null); // 分母为零不填 0% 命中率
});

test('拒绝载荷不提取；非子集编号不冒充覆盖；复用入口走 closeout', () => {
  for (const id of M09X_IDS) {
    const r = extractM09x(id, { error: 'boom', ...READY[id] });
    assert.equal(r.state, 'error', `${id} 错误信封应拒绝`);
  }
  assert.equal(extractM09x('C24', {}), null);
  assert.equal(extractM09x('NOPE', {}), null);
  assert.equal(extractM09x(null, {}), null);
  // 已有提取器复用 closeout 派发（FN102 容量），本文件不复制逻辑
  const fn102 = extractM09Reused('FN102',
    { route: '/api/research/capabilities', capacity: 10, used: 3, unit: 'GB' });
  assert.equal(fn102.state, 'ready');
  assert.equal(fn102.extractor, true);
  // D组规格提取器已接：空载荷逐字段missing，不冒充ready
  const c21 = extractM09Reused('C21', {});
  assert.equal(c21.state, 'missing');
  assert.equal(c21.extractor, true);
  assert.equal(extractM09Reused('C22', READY.C22), null);
});

test('批量汇总按编号分列 ready/未判定/冲突', () => {
  const sum = summarizeM09x({
    C22: READY.C22,
    C31: { ...READY.C31, readbackOk: false },
    // 其余缺载荷 → 未判定
  });
  assert.equal(sum.total, 8);
  assert.deepEqual(sum.ready, ['C22']);
  assert.deepEqual(sum.conflict, ['C31']);
  assert.deepEqual(sum.unjudged,
    ['C37', 'C39', 'REVIEW09', 'REVIEW11', 'REVIEW12', 'REVIEW13']);
  assert.deepEqual(sum.error, []);
});
