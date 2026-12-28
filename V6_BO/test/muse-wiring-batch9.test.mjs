import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { poolBoard } from '../public/nova/muse-wiring-shell.mjs';
import { planCardQuery, bindableCards, READ_ONLY_ROUTES } from '../public/nova/muse-wiring-cards.mjs';
const preview = readFileSync(new URL('../public/nova/muse-wiring-preview.html', import.meta.url), 'utf8');

test('C03 18:49整改：ztReviewPool48行可显、freezeUnavailable不计0、查看者不查编辑池', () => {
  const rows = Array.from({length:48},(_,i)=>({code:String(i).padStart(6,'0')}));
  const pb = poolBoard({ '/api/state':{sessionRole:'view',ztReviewPool:rows,ztReviewPoolMeta:{tradeDate:'2026-12-17'}},
    '/api/quant-picks':{freezeUnavailable:true,items:[]} });
  const by=Object.fromEntries(pb.map(x=>[x.pool,x]));
  assert.equal(by['涨停图谱'].count,48);
  assert.equal(by['量化发现'].count,null);
  assert.equal(by['洗盘观察'].state,'forbidden');
  assert.equal(by['封板前哨'].state,'forbidden');
  assert.equal(by['短线信号'].state,'forbidden');
});
test('C40传码与改词清旧、池按钮不并发七池', () => {
  assert.match(preview,/qcode\.value=ctx\.code/);
  assert.match(preview,/gq\.oninput=\(\)=>\{qcode\.value=''/);
  assert.doesNotMatch(preview,/routes=\['\/api\/state','\/api\/quant-picks'/);
  assert.match(preview,/archiveOnly=1/);
});
test('剩余卡 GET 接线扩至35卡、原查看身份零请求', () => {
  assert.equal(bindableCards().length,35);
  const view=planCardQuery('C10',{},'view');
  assert.equal(view.requests.length,0); assert.equal(view.skipped.length,4); assert.ok(view.skipped.every(s=>/unknown-role/.test(s.reason)));
  const edit=planCardQuery('C10',{},'edit');
  assert.equal(edit.requests.length,4);
  assert.equal(READ_ONLY_ROUTES.has('/api/test-push'),false);
});
