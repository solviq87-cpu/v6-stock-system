// 40卡组 C10/C27 双账逐指标证据专项（隔离夹具，不冒充真实回包）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paperDualEvidence, formatPaperDualEvidence,
  PAPER_DUAL_INDICATORS, PAPER_CARD_GAPS }
  from '../public/nova/muse-card-paper-dual-evidence.mjs';

const fp = 'a'.repeat(64);
const mk = (id, over = {}) => {
  const ce = { status: 'reconciled', accountId: id, day: '2026-12-18',
    checkedAt: 1766000000000, revision: 3, fingerprint: fp,
    canTrade: false };
  return { name: id, accountId: id, equity: 100, marketValue: 95,
    initial: 100, totalPnl: 0, totalPct: 0, pxBasis: 'close',
    trades: [{ id: 't1', code: '600000', shares: 100, amount: 950 }],
    accounting: { status: 'reconciled', availableCash: 5, reservedCash: 0,
      cash: 5, positions: [{ code: '600000', shares: 100, cost: 9.5,
        available: 100 }], cashEvidence: ce }, ...over };
};
const both = () => ({ paper: { pool: mk('pool'), pre: mk('pre') } });
const row = (m, key, field) =>
  m.accounts.find(a => a.key === key).rows.find(r => r.field === field);

test('双账ready: 对账指标evidenced, 单侧/部分口径不升级, 不计签收', () => {
  const m = paperDualEvidence(both(), both(), { role: 'edit' });
  assert.equal(m.verdict, 'dual-ledger-ready-pending-real-payload');
  assert.equal(m.responseVerified, false);
  assert.equal(m.countsAsReal, false);
  assert.equal(m.signoffDelta, 0);
  for (const f of ['accountId', 'day', 'cash', 'equity', 'positions'])
    assert.equal(row(m, 'pool', f).state, 'evidenced', f);
  assert.equal(row(m, 'pool', 'trades').state, 'partial-basis');
  for (const f of ['totalPnl', 'totalPct', 'pxBasis'])
    assert.equal(row(m, 'pool', f).state, 'single-side', f);
  assert.equal(m.summary.total, 2 * PAPER_DUAL_INDICATORS.length);
  assert.match(formatPaperDualEvidence(m), /responseVerified=false/);
});

test('缺账本partial: 金额withheld不展示不补零', () => {
  const m = paperDualEvidence(both(), null, { role: 'edit' });
  assert.equal(m.verdict, 'not-ready');
  assert.equal(row(m, 'pool', 'equity').state, 'withheld');
  assert.equal(row(m, 'pool', 'equity').value, null);
});

test('双账冲突: 冲突字段标conflict, 其余withheld', () => {
  const led = both(); led.paper.pool = mk('pool', { equity: 101 });
  const m = paperDualEvidence(both(), led, { role: 'edit' });
  assert.equal(m.accounts[0].state, 'conflict');
  assert.equal(row(m, 'pool', 'equity').state, 'conflict');
  assert.equal(row(m, 'pool', 'equity').value, null);
});

test('拒绝/模拟回包整卡rejected不展示账目; 空回包missing', () => {
  const m = paperDualEvidence({ ok: false, error: 'x' }, both());
  assert.equal(m.accounts[0].state, 'rejected');
  assert.ok(m.accounts[0].rows.every(r => r.value === null));
  const empty = paperDualEvidence(null, null);
  assert.equal(empty.accounts[0].state, 'missing');
  assert.equal(row(empty, 'pre', 'cash').state, 'missing');
});

test('原始需求缺口与契约现状如实: 委托/拒绝/防串显缺失, 两路由无契约', () => {
  const m = paperDualEvidence(null, null);
  assert.deepEqual(PAPER_CARD_GAPS.map(g => g.field),
    ['orders', 'rejections', 'displayedAccountId', 'sim',
     '/api/paper/execution-score', '/api/paper/execution-report']);
  assert.equal(m.contract.c10.contractFields, 0);
  assert.equal(m.contract.c10.routesWithoutFields.length, 4);
  assert.equal(m.contract.c27.contractFields, 0);
  assert.ok(m.external.some(s => s.includes('/api/paper')));
});
