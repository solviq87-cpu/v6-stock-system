import test from 'node:test';
import assert from 'node:assert/strict';
import { cardShell, createCardSession, poolBoard, evidenceBoard, confirmWrite, listView, WRITE_CARDS } from '../public/nova/muse-wiring-shell.mjs';

test('未接线卡外壳：路由原因与不可查询', () => {
  const c10 = cardShell('C10');
  assert.equal(c10.canQuery, false);
  assert.ok(c10.routes.every(r => !r.readOnly && r.reason.includes('不自动调用')));
  assert.equal(cardShell('C01').canQuery, true);
  assert.throws(() => cardShell('C99'));
});

test('写卡只确认不自动调用', () => {
  assert.ok(WRITE_CARDS.has('C08'));
  const c = confirmWrite('C08', '保存持仓');
  assert.equal(c.autoCall, false);
  assert.equal(c.requiresConfirm, true);
});

test('串卡/旧结果残留防护', () => {
  const s = createCardSession();
  const sel = s.select('C01');
  assert.equal(s.setResult('C01', { v: 1, generation: sel.generation }), true);
  s.select('C02');
  assert.equal(s.resultFor('C01'), undefined);
  assert.equal(s.setResult('C01', { v: 2, generation: sel.generation }), false);
});

test('22池：有来源显真实行，无来源待后台', () => {
  const pb = poolBoard({ '/api/state': { dashboard: { rows: [{ code: '600000' }] } }, '/api/quant-picks': { rows: [{ code: '000001' }] } });
  assert.equal(pb.length, 22);
  assert.equal(pb.find(p => p.pool === '系统精选').state, 'ready');
  assert.equal(pb.find(p => p.pool === '量化发现').rows[0].code, '000001');
  assert.equal(pb.filter(p => !p.source).length, 12);
  assert.ok(pb.filter(p => !p.source).every(p => p.label === '待后台确认路由' && p.rows.length === 0));
});

test('形态证据与条件规则缺失如实', () => {
  const eb = evidenceBoard({ '/api/v6/matches': { rows: [{ code: '000001', pattern: 'N字反转' }] } });
  assert.equal(eb.patterns.length, 6);
  assert.equal(eb.patterns[0].rows.length, 1);
  assert.equal(eb.conditions.total, 14);
  assert.equal(eb.rules.total, 36);
  assert.equal(eb.conditions.state, 'missing');
});

test('列表筛选排序分页', () => {
  const v = listView([{ code: '2', name: '乙' }, { code: '1', name: '甲' }], { sortKey: 'code', page: 1, size: 1 });
  assert.equal(v.rows[0].code, '1');
  assert.equal(v.pages, 2);
  assert.equal(listView([{ name: '浦发' }, { name: '平安' }], { query: '浦发' }).total, 1);
});
