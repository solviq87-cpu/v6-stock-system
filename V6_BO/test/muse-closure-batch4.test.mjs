import test from 'node:test';import assert from 'node:assert/strict';
import {batch4Coverage,validateBoundCard,parseSinaQuote,fetchSinaQuotes} from '../public/nova/muse-closure-batch4.mjs';
test('17卡11绑6留0',()=>{const c=batch4Coverage();assert.equal(c.nowBound,11);assert.equal(c.stillZero,6);assert.equal(c.fieldCount,29);});
test('无证据卡不判定',()=>assert.equal(validateBoundCard('C20',{x:1}).status,'no-contract'));
test('绑定校验missing不假成功',()=>{assert.equal(validateBoundCard('C04',null).status,'missing');
  const r=validateBoundCard('C04',{code:'600000',date:'2026-12-18',signal:{type:'hit'},outcome:{result:'pending'}});
  assert.equal(r.status,'partial');assert.equal(r.present,3);}); // outcome pending 非证据不算present（第十一批红方）
test('嵌套字段paper.pool',()=>{const r=validateBoundCard('C10',{sim:null,paper:{pool:{id:'p'},pre:{id:'pre'}}});assert.equal(r.present,2);}); // sim:null 算 missing
test('新浪解析真实形状+旧日stale',()=>{
  const s='var hq_str_sh600000="浦发,10.5,10.51,10.41,10.57,10.36,10.4,10.41,49476486,516867852,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-18,15:34:58,00";';
  const q=parseSinaQuote(s,'2026-12-18').sh600000;
  assert.equal(q.status,'ok');assert.equal(q.price,10.41);assert.equal(q.kind,'native');
  assert.equal(parseSinaQuote(s,'2026-12-19').sh600000.status,'stale');});
test('未注入fetch不假执行',async()=>assert.equal((await fetchSinaQuotes(['sh600000'])).status,'missing'));
