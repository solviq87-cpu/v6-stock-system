import test from 'node:test';import assert from 'node:assert';
import * as m from '../muse-takeover/batch4-sim-acceptance.mjs';
test('双账冲突停对账',()=>{const fp='a'.repeat(64);const led=(over={})=>({account:'A',date:'2026-12-18',revision:1,fingerprint:fp,status:'reconciled',cash:100,availableCash:80,reservedCash:20,equity:1000,marketValue:900,positions:[{code:'600000',shares:100,cost:9}],...over});
assert.equal(m.reconcileLedgers(led(),led({revision:2})).ok,false);
assert.equal(m.reconcileLedgers(led(),led()).ok,true);
assert.equal(m.reconcileLedgers({account:'A',date:'2026-12-18',revision:1,fingerprint:fp,cash:100},{account:'A',date:'2026-12-18',revision:1,fingerprint:fp,cash:100}).ok,false);});
test('缺价不显零',()=>{assert.equal(m.positionPnL({qty:100,cost:10}).value,null);assert.equal(m.positionPnL({qty:100,cost:10,price:11}).pnl,100);});
test('集中度与回撤',()=>{assert.ok(m.concentration([{code:'600000',qty:100,price:10}],10000).maxSingle.pct===10);
assert.equal(m.drawdown(100,90,8).stop,true);});
test('T+1与涨停拒单',()=>{assert.equal(m.sellableQty({qty:100,todayBuy:40,date:'2026-12-18'},'2026-12-18'),60);
assert.equal(m.limitFill('buy',11,11,9,0).fillable,false);});
test('费用分项',()=>{const c=m.tradeCost(10000,'sell');assert.ok(c.stamp>0&&c.value>c.commission);});
test('验收四态与签收门禁',()=>{const s=m.acceptanceStats([{status:'passed'},{status:'failed'}]);
assert.equal(m.signoffGate(s,{caseId:'case-1',log:'log-evidence-123',revision:'abc1234',fingerprint:'a'.repeat(64)}).allowed,false);
assert.equal(m.signoffGate(m.acceptanceStats([{id:'A1',status:'passed'}]),{caseId:'case-1',log:'log-evidence-123',revision:'abc1234',fingerprint:'a'.repeat(64),total:1,passed:1,fingerprintOf:['caseId','revision','total','passed']},1).allowed,true);}); // batch70: 编号去重+evidence绑定
test('防重复签收与回归',()=>{const r=m.signOnce(null,'D1','r1');assert.equal(m.signOnce(r.record,'D1','r1').signed,false);
assert.equal(m.regressionVerdict({passed:10,failed:0},{passed:10,failed:0}).pass,true);
assert.equal(m.regressionVerdict({passed:9,failed:1}).pass,false);});
test('未核验不可交易',()=>{assert.equal(m.canTradeView({}).canTrade,false);assert.equal(m.canTradeView({verified:true}).canTrade,true);});
