import test from 'node:test';
import assert from 'node:assert/strict';
import { cardShell, createCardSession, poolBoard, evidenceBoard, confirmWrite, listView, WRITE_CARDS } from '../public/nova/muse-wiring-shell.mjs';

test('卡外壳：模拟盘只读路由已接线', () => {
  assert.equal(cardShell('C10','edit').canQuery, true);
  assert.equal(cardShell('C10','view').canQuery, false);
  assert.equal(cardShell('C01','view').canQuery, false);
  assert.equal(cardShell('C01','edit').canQuery, true);
  assert.equal(cardShell('C01').canQuery, false);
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

test('22池：state派生/编辑池权限/缺档不计0', () => {
  const pb = poolBoard({ '/api/state': { sessionRole:'view', dashboard: { rows: [{ code: '600000', focused:true }] },
    ztPre:[{code:'000002'}], ztReviewPool:[{code:'000586'}], ztReviewPoolMeta:{tradeDate:'2026-12-17'},
    yierList:[{code:'000003'}] }, '/api/quant-picks': { freezeUnavailable:true, items:[] } });
  assert.equal(pb.length, 22);
  const by=Object.fromEntries(pb.map(x=>[x.pool,x]));
  assert.equal(by['系统精选'].rows[0].code, '600000');
  assert.equal(by['重点跟踪'].count, 1);
  assert.equal(by['形态前沿'].rows[0].code, '000002');
  assert.equal(by['涨停图谱'].count, 1); assert.equal(by['涨停图谱'].tradeDate,'2026-12-17');
  assert.equal(by['量化发现'].count, null); assert.match(by['量化发现'].label,/不计0/);
  assert.equal(by['一进二'].state,'forbidden'); assert.equal(by['洗盘观察'].state,'forbidden');
  assert.equal(by['趋势轨道'].count,null);
  const ed=poolBoard({'/api/state':{sessionRole:'edit',yierList:[{code:'000003'}],lianbanList:[{code:'000004',isSecondBoard:true},{code:'000005'}]}},'edit'); // 架构轮：角色由调用方传入
  const eb=Object.fromEntries(ed.map(x=>[x.pool,x]));
  assert.equal(eb['一进二'].count,1); assert.equal(eb['二进三'].count,1); assert.equal(eb['连板接力'].count,2);
  const close=poolBoard({'/api/state':{sessionRole:'view',closeSession:{tradeDate:'2026-12-17',cards:{limits:[{code:'000586'}]}}}});
  assert.equal(close.find(x=>x.pool==='涨停图谱').count,1);
});

test('形态证据与条件规则缺失如实', () => {
  const eb = evidenceBoard({ '/api/v6/matches': { rows: [{ code: '000001', pattern: 'N字反转' }] } }, 'edit'); // batch21 默认 view 时 strategy36 forbidden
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
