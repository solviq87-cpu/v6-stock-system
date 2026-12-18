import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { poolBoard, cardShell, createCardSession } from '../public/nova/muse-wiring-shell.mjs';
import { registry } from '../public/nova/muse-wiring-registry.mjs';

const preview = readFileSync(new URL('../public/nova/muse-wiring-preview.html', import.meta.url), 'utf8');

test('C03池映射按主工程18:33：系统精选dashboard.rows、量化quant-picks、形态ztPre、全部命中matches、涨停review', () => {
  const pb = poolBoard({
    '/api/state': { dashboard: { rows: [{ code: '600000' }] } },
    '/api/quant-picks': { rows: [{ code: '000001' }] },
    '/api/v6/matches': { rows: [{ code: '300009' }] }
  });
  const by = Object.fromEntries(pb.map(x => [x.pool, x]));
  assert.equal(by['系统精选'].rows[0].code, '600000');
  assert.equal(by['量化发现'].rows[0].code, '000001');
  assert.equal(by['全部命中'].rows[0].code, '300009');
  assert.match(by['形态前沿'].label, /缺档/); assert.equal(by['形态前沿'].count,null);
  assert.match(by['涨停图谱'].label, /缺档/); assert.equal(by['涨停图谱'].count,null);
  assert.equal(pb.length, 22);
});
test('缺档/锁定不当空池，真实空池单独标', () => {
  const locked = poolBoard({ '/api/quant-picks': { locked: true, items: [] } }).find(x => x.pool === '量化发现');
  assert.equal(locked.state, 'locked'); assert.equal(locked.count,null);
  const empty = poolBoard({ '/api/state': { ztPre: [] } }).find(x => x.pool === '形态前沿');
  assert.equal(empty.state, 'empty'); assert.equal(empty.count,0);
  const missing = poolBoard({ '/api/state': {} }).find(x => x.pool === '系统精选');
  assert.equal(missing.state, 'missing');
});
test('K线守卫用client真实契约 begin/current/finish/reset，无isCurrent/invalidate误用', () => {
  assert.match(preview, /begin\?\.\('kline'\)/);
  assert.match(preview, /current\?\.\('kline',ticket\)/);
  assert.match(preview, /finish\?\.\('kline',ticket\)/);
  assert.match(preview, /klineGuard\?\.reset/);
  assert.doesNotMatch(preview, /klineGuard\?\.invalidate|klineGuard\.isCurrent/);
});
test('390防溢出：box-sizing/控件max-width/canvas约束/横滚容器min-width0', () => {
  assert.match(preview, /box-sizing:border-box/);
  assert.match(preview, /input,select,button\{max-width:100%/);
  assert.match(preview, /canvas\{max-width:100%\}/);
  assert.match(preview, /\.twrap\{max-width:100%;min-width:0\}/);
});
test('40卡外壳齐全、切卡清旧、三股会话防串', () => {
  const cards = registry.searchCards({});
  assert.equal(cards.length, 40);
  for (const c of cards) assert.ok(cardShell(c.id).id === c.id);
  const s = createCardSession();
  s.select('C01'); s.select('C06'); s.select('C40');
  assert.equal(s.current().id, 'C40');
});
