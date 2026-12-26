import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSnapshot, cascadeScreen, createUniqueParamCache,
  ManifestWatermark, cacheKey, truncationInvariance, rollingOosSplits,
  preTradeCheck, DISTILL_SOURCES } from '../public/nova/muse-distill-core.mjs';

test('快照信封：新鲜放行，stale/未来/缺失阻断不填零', () => {
  assert.equal(validateSnapshot({source:'tencent',asOfMs:1000},{nowMs:5000}).ok,true);
  assert.equal(validateSnapshot({source:'tencent',asOfMs:1000,stale:true},{nowMs:5000}).ok,false); // 真源判拒绝或stale均阻断
  assert.equal(validateSnapshot({source:'tencent',asOfMs:1000},{nowMs:99999}).state,'stale');
  assert.equal(validateSnapshot({source:'tencent',asOfMs:9000},{nowMs:5000}).state,'future');
  assert.equal(validateSnapshot({},{nowMs:5000}).state,'missing');
  assert.equal(validateSnapshot({source:'x',asOfMs:1000,availableAtMs:9000},{nowMs:5000}).state,'future');
});
test('级联筛选：缺失保留未判定，未命中淘汰并记漏斗', () => {
  const r = cascadeScreen([{a:1,b:2},{a:0,b:2},{a:null,b:2}],
    [{id:'cheap',test:r=>r.a==null?null:r.a>0},{id:'exp',test:r=>r.b>1}]);
  assert.equal(r.survivors.length,2);
  assert.equal(r.funnel[0].eliminated,1);
  assert.ok(r.survivors.some(s=>s.verdict==='unknown'));
});
test('级联筛选N6：缺字段朴素谓词返回false也保留未判定，不淘汰', () => {
  // 红队N6原反例：行缺字段、test 返回 false，此前直接 eliminated
  const rows = [{ code:'600000' },                       // 字段不存在
    { code:'000001', turnoverPct:null },                 // null
    { code:'000002', turnoverPct:NaN },                  // NaN
    { code:'000003', turnoverPct:1 },                    // 齐全真未命中
    { code:'000004', turnoverPct:8 }];                   // 齐全命中
  const r = cascadeScreen(rows,
    [{ id:'cheap', test:r => r.turnoverPct >= 5 }]);
  assert.deepEqual(r.survivors.map(s => s.row.code),
    ['600000', '000001', '000002', '000004']);
  assert.equal(r.funnel[0].eliminated, 1); // 只淘汰齐全未命中
  for (const s of r.survivors.slice(0, 3)) {
    assert.equal(s.verdict, 'unknown');
    assert.deepEqual(s.missing,
      [{ stage:'cheap', fields:['turnoverPct'] }]);
    assert.ok(s.reasons.includes('cheap:missing:turnoverPct'));
  }
  assert.equal(r.survivors[3].verdict, 'hit');
});

test('级联筛选：声明fields缺失不调用test，optionalFields缺失不算未判定', () => {
  let called = 0;
  const r = cascadeScreen([{ code:'600000' }, { code:'000001', a:1 }],
    [{ id:'declared', fields:['a'],
       test:r => { called++; return r.a > 0; } }]);
  assert.equal(called, 1); // 缺 a 的行不进 test
  assert.equal(r.survivors[0].verdict, 'unknown');
  assert.equal(r.survivors[1].verdict, 'hit');
  const opt = cascadeScreen([{ code:'600000' }],
    [{ id:'opt', optionalFields:['bonus'],
       test:r => r.bonus == null || r.bonus > 0 }]);
  assert.equal(opt.survivors[0].verdict, 'hit');
  // 0/false 是真实值，不是缺失：齐全未命中照常淘汰
  const zero = cascadeScreen([{ a:0 }, { a:false }],
    [{ id:'z', test:r => r.a > 0 }]);
  assert.equal(zero.survivors.length, 0);
  assert.equal(zero.funnel[0].eliminated, 2);
});

test('级联筛选：嵌套缺字段抛错/非三态返回保留未判定不中断，后续命中不升级', () => {
  const r = cascadeScreen([{ code:'600000' }, { code:'000001', fund:{ net:1 } }],
    [{ id:'nested', test:r => r.fund.net > 0 },
     { id:'later', test:() => true }]);
  assert.equal(r.survivors.length, 2);
  assert.equal(r.survivors[0].verdict, 'unknown'); // 缺 fund，后级 hit 不升级
  assert.deepEqual(r.survivors[0].missing,
    [{ stage:'nested', fields:['fund'] }]);
  assert.equal(r.survivors[1].verdict, 'hit');
  const bad = cascadeScreen([{ a:1 }, { a:2 }],
    [{ id:'bad', test:r => r.a === 1 ? 'yes' : (() => { throw new Error('x'); })() }]);
  assert.equal(bad.survivors.length, 2);
  assert.ok(bad.survivors.every(s => s.verdict === 'unknown'));
  assert.equal(bad.funnel[0].eliminated, 0);
});

test('唯一参数缓存只算一次', () => {
  let n=0; const c=createUniqueParamCache(x=>{n++;return x*2;});
  assert.equal(c.get(['ma',20,'snap1'],3),6);
  assert.equal(c.get(['ma',20,'snap1'],3),6);
  assert.equal(n,1); assert.equal(c.stats().hits,1);
});
test('清单水位幂等，缓存键含复权/池版本', () => {
  const m=new ManifestWatermark();
  assert.equal(m.commit({id:'2026-12',hash:'abc',rows:10,through:'2026-12-18'}).ok,true);
  assert.equal(m.commit({id:'2026-12',hash:'abc',rows:10,through:'2026-12-18'}).idempotent,true);
  assert.equal(m.changed('2026-12','xyz'),true);
  assert.notEqual(cacheKey({snapshotId:'s',poolVersion:1}),cacheKey({snapshotId:'s',poolVersion:2}));
});
test('截断不变性抓未来函数', () => {
  const rows=[1,2,3,4,5];
  const honest=(rs,i)=>rs.slice(0,i+1).reduce((a,b)=>a+b,0);
  const cheat=(rs,i)=>rs.reduce((a,b)=>a+b,0);
  assert.equal(truncationInvariance(honest,rows,2,r=>r*100).ok,true);
  assert.equal(truncationInvariance(cheat,rows,2,r=>r*100).ok,false);
});
test('滚动样本外带purge隔离', () => {
  const dates=Array.from({length:200},(_,i)=>'d'+i);
  const s=rollingOosSplits(dates,{train:100,valid:20,test:20,purge:2,step:50});
  assert.ok(s.length>=1); assert.equal(s[0].purge,2);
});
test('事前风控：T+1/整手/停牌拦截留痕', () => {
  assert.equal(preTradeCheck({side:'sell',qty:200},{dayStartSellable:100}).allowed,false);
  assert.equal(preTradeCheck({side:'buy',qty:150,price:10},{cash:100000}).allowed,false);
  assert.equal(preTradeCheck({side:'buy',qty:100,price:10},{cash:100000}).allowed,true);
  assert.equal(preTradeCheck({side:'buy',qty:100,price:10},{cash:100000,suspended:true}).allowed,false);
});
test('蒸馏来源许可证登记齐全，无许可证只借设计', () => {
  assert.equal(DISTILL_SOURCES.length,13);
  assert.equal(DISTILL_SOURCES.find(s=>s.id==='stock-data-hub').use,'design-only-clean-room');
});
