// 05再下一波：共享模块缺省 role=view 逐调用方核查统一 unknown。
// 原缺陷：evidenceBoard/boards/candidateEntryPlan/createCandidateChain
// 缺省或 null 角色冒充 view——无身份可读 view 路由行、生成请求计划、
// 真跑候选链 fetcher。修复后缺省/空/非法统一 unknown 默认拒绝，
// 显式 view/edit 行为不变；preview 调用方 sessionRole 空传 unknown，
// live/candidate 已传 unknown，模拟链显式 view（simulated）保留。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evidenceBoard } from '../public/nova/muse-wiring-shell.mjs';
import { boardFromRoutes, reviewBoard, sectorBoard, learningBoard }
  from '../public/nova/muse-wiring-boards.mjs';
import { candidateEntryPlan } from '../public/nova/muse-closure-batch3.mjs';
import { createCandidateChain } from '../public/nova/muse-closure-batch5.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const payload = {
  '/api/v6/matches': { rows: [{ code: '000001', pattern: 'N字反转' }] },
  '/api/auction-log': { rows: [{ code: '600000' }] },
  '/api/decision-sector-context': { rows: [{ code: '600000' }] },
  '/api/learn-status': { rows: [{ x: 1 }] },
};
const BAD_ROLES = [undefined, null, '', 'admin', {}, { role: null }];

test('evidenceBoard 缺省/空/非法角色 forbidden 不透行，显式 view/edit 不变', () => {
  for (const role of BAD_ROLES) {
    const ev = role === undefined ? evidenceBoard(payload)
      : evidenceBoard(payload, role);
    assert.equal(ev.patterns[0].state, 'forbidden', String(role));
    assert.equal(ev.patterns[0].rows.length, 0);
    assert.equal(ev.conditions.state, 'forbidden');
    assert.equal(ev.rules.state, 'forbidden');
  }
  const view = evidenceBoard(payload, 'view');
  assert.equal(view.patterns[0].rows.length, 1);
  assert.equal(view.conditions.state, 'missing'); // analyze view 可读无回包
  assert.equal(view.rules.state, 'forbidden'); // strategy36 edit-only
  assert.equal(evidenceBoard(payload, 'edit').rules.state, 'missing');
});

test('boards 缺省/空角色全 forbidden 不透行，显式 view 不变', () => {
  for (const role of [undefined, null, 'admin']) {
    const review = role === undefined ? reviewBoard(payload)
      : reviewBoard(payload, role);
    assert.ok(review.every(b => b.state === 'forbidden' &&
      b.rows.length === 0), String(role));
    const sector = role === undefined ? sectorBoard(payload)
      : sectorBoard(payload, role);
    assert.ok(sector.boards.every(b => b.state === 'forbidden' &&
      b.rows.length === 0));
    assert.equal(Object.values(sector.roleGroups)
      .reduce((n, rows) => n + rows.length, 0), 0);
    const learning = role === undefined ? learningBoard(payload)
      : learningBoard(payload, role);
    assert.ok(learning.every(b => b.state === 'forbidden' &&
      b.rows.length === 0));
    const generic = role === undefined
      ? boardFromRoutes([{ key: 'a', route: '/api/auction-log' }], payload)
      : boardFromRoutes([{ key: 'a', route: '/api/auction-log' }],
          payload, role);
    assert.equal(generic[0].state, 'forbidden');
    assert.equal(generic[0].rows.length, 0);
  }
  assert.equal(reviewBoard(payload, 'view')[0].rows.length, 1);
  assert.equal(sectorBoard(payload, 'view').boards[0].state, 'ok');
  assert.equal(boardFromRoutes(
    [{ key: 'a', route: '/api/auction-log' }], payload, 'view')[0].state,
    'ok');
});

test('candidateEntryPlan 缺省/空/非法统一 unknown 零请求，显式 view/edit 不变', () => {
  for (const role of [undefined, null, '', 'admin']) {
    const plan = role === undefined ? candidateEntryPlan()
      : candidateEntryPlan(role);
    assert.equal(plan.role, 'unknown', String(role));
    assert.ok(plan.steps.every(s => s.requests.length === 0 &&
      s.skipped.length > 0));
    assert.equal(plan.productionSwitch, false);
  }
  const view = candidateEntryPlan('view');
  assert.equal(view.role, 'view');
  assert.ok(view.steps.some(s => s.requests.length > 0));
  assert.equal(candidateEntryPlan('edit').role, 'edit');
});

test('createCandidateChain 缺省/空角色 permission-denied 且 fetcher 零调用', async () => {
  let called = 0;
  const fetchers = { market: async () => { called++; return {}; },
    pool: async () => ({}), stock: async () => ({}),
    evidence: async () => ({}) };
  for (const input of [{ fetchers }, { fetchers, role: null },
      { fetchers, role: 'admin' }, null]) {
    const r = await createCandidateChain(input)
      .run({ poolId: 'p', code: '600000' });
    assert.equal(r.status, 'permission-denied');
    assert.equal(r.at, 'market');
  }
  assert.equal(called, 0, 'unknown 不得真跑 fetcher');
  // 显式 view 模拟链仍可跑（fetcher 注入、countsAsReal 恒 false）
  const ok = await createCandidateChain({ role: 'view', fetchers })
    .run({ poolId: 'p', code: '600000' });
  assert.notEqual(ok.status, 'permission-denied');
  assert.equal(called, 1);
  assert.equal(ok.countsAsReal, false);
});

test('逐调用方：preview 四板空角色传 unknown，live/candidate 已 unknown', () => {
  const read = f => readFileSync(join(here, '../public/nova', f), 'utf8');
  const preview = read('muse-wiring-preview.html');
  for (const fn of ['evidenceBoard', 'reviewBoard', 'sectorBoard',
      'learningBoard'])
    assert.match(preview,
      new RegExp(`${fn}\\(payload,sessionRole\\?\\?'unknown'\\)`), fn);
  assert.doesNotMatch(preview,
    /(evidenceBoard|reviewBoard|sectorBoard|learningBoard)\(payload,sessionRole\?\?'view'\)/);
  for (const f of ['muse-live.html', 'muse-candidate.html']) {
    const html = read(f);
    assert.match(html, /evidenceBoard\([^)]*sessionRole \?\? 'unknown'\)/, f);
    // 模拟链显式 view 为标注模拟数据，不冒充会话身份，保留
    assert.match(html, /createCandidateChain\(\{ role: 'view',/, f);
  }
});
