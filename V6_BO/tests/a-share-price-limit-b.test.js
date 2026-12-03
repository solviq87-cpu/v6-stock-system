'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {exactLimitPrices,roundToTickCents,boardOf,isLimitUp,isLimitDown}=require('../src/core/a-share-price-limit');
test('B02 浮点近似反例：整数分口径给出十进制四舍五入正确答案',()=>{
 // 扫描证实的分歧样本：浮点 Math.round(pre*(1-rate)*100)/100 给出错误一分钱
 for(const [pre,upExact] of [[1.15,127],[17.15,1887],[33.05,3636],[2.65,292]]){
  const r=exactLimitPrices({code:'600000',preClose:pre,asOf:'2026-12-03'});
  assert.equal(r.status,'ok');
  assert.equal(r.limitUpCents,upExact,`preClose=${pre} up-limit exact cents`);
 }
 for(const [pre,downExact] of [[1.15,104],[2.65,239],[10.45,941],[17.15,1544]]){
  const r=exactLimitPrices({code:'600000',preClose:pre,asOf:'2026-12-03'});
  assert.equal(r.limitDownCents,downExact,`preClose=${pre} down-limit exact cents`);
 }
 // 与浮点公式对照：至少这些样本必须不同（证明修复非空转）
 assert.notEqual(Math.round(2.65*0.9*100)/100*100,239);
});
test('B02 板块与制度日期版本：创业板改革日、北交所开市日边界',()=>{
 assert.equal(boardOf('688981'),'star');
 assert.equal(boardOf('300750'),'chinext');
 assert.equal(boardOf('830799'),'bse');
 assert.equal(boardOf('920001'),'bse');
 assert.equal(boardOf('600000'),'sh-main');
 assert.equal(boardOf('000001'),'sz-main');
 assert.equal(boardOf('123456'),null,'未知板块不猜测');
 const before=exactLimitPrices({code:'300750',preClose:100,asOf:'2020-08-21'});
 assert.equal(before.rateBp,1000,'创业板改革前 10%');
 const after=exactLimitPrices({code:'300750',preClose:100,asOf:'2020-08-24'});
 assert.equal(after.rateBp,2000);assert.equal(after.limitUpCents,12000);
 const bse=exactLimitPrices({code:'830799',preClose:10,asOf:'2021-11-15'});
 assert.equal(bse.rateBp,3000);assert.equal(bse.limitUpCents,1300);
 assert.equal(exactLimitPrices({code:'830799',preClose:10,asOf:'2021-11-12'}).reason,'bse-not-listed-before-2021-11-15');
 const st=exactLimitPrices({code:'600000',preClose:10,st:true,asOf:'2026-12-03'});
 assert.equal(st.rateBp,1000);assert.equal(st.limitUpCents,1100);
 const oldSt=exactLimitPrices({code:'600000',preClose:10,st:true,asOf:'2026-07-03'});
 assert.equal(oldSt.rateBp,500);assert.equal(oldSt.limitUpCents,1050);
});
test('B02 边界恰好相等视为触及；证据状态不冒充2026认证；非法输入拒绝',()=>{
 const r=exactLimitPrices({code:'600000',preClose:10,asOf:'2026-12-03'});
 assert.equal(r.limitUpCents,1100);assert.equal(r.limitDownCents,900);
 assert.ok(isLimitUp(1100,r.limitUpCents),'exactly at limit counts');
 assert.ok(isLimitDown(900,r.limitDownCents));
 assert.ok(!isLimitUp(1099,r.limitUpCents));
 assert.equal(r.evidenceStatus,'baseline-table-pending-2026-audit');
 assert.equal(exactLimitPrices({code:'600000',preClose:10.005,asOf:'2026-12-03'}).reason,'preclose-not-tick-aligned');
 assert.equal(exactLimitPrices({code:'600000',preClose:-1,asOf:'2026-12-03'}).reason,'invalid-preclose');
 assert.equal(exactLimitPrices({code:'600000',preClose:10,asOf:'2026-13-01'}).reason,'invalid-as-of');
 const nl=exactLimitPrices({code:'688981',preClose:50,asOf:'2026-12-03',noLimit:true});
 assert.equal(nl.noLimit,true);assert.equal(nl.limitUpCents,null);
});
test('B02 2026 minimum tick delta, minimum one-cent price and safe integer arithmetic',()=>{
 assert.equal(exactLimitPrices({code:'600000',preClose:.01,asOf:'2026-12-03'}).limitUpCents,2);
 assert.equal(exactLimitPrices({code:'000001',preClose:.02,asOf:'2026-12-03'}).limitDownCents,1);
 assert.equal(exactLimitPrices({code:'600000',preClose:.01,asOf:'2026-12-03'}).limitDownCents,1);
 const c=1000000000001;assert.equal(roundToTickCents(c,1000,'up'),Number((BigInt(c)*11000n+5000n)/10000n));
 assert.ok(Number.isNaN(roundToTickCents(Number.MAX_SAFE_INTEGER,9999,'up')));
 assert.ok(Number.isNaN(roundToTickCents(10,1000,'invalid')));
});
