// 蒸馏模块 hub 注册永久回归(04中央接线准备,2026-12-19):
// core/13/14/15/16 经 hub 命名空间可达;注册不认领编号、不进
// INTEGRATION_WIRED 计数、countsAsReal 恒 false、签收新增 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import {DISTILL_MODULES,DISTILL_WIRING,INTEGRATION_WIRED}
  from '../public/nova/muse-integration-hub.mjs';

test('distill hub 注册:九模块命名空间齐备且可调用',()=>{
  assert.deepEqual(Object.keys(DISTILL_MODULES).sort(),
    ['backtest15','core','feishuCards14','feishuNotify14',
     'feishuReconcile14','screening13','storage16',
     'strategy14','supplyScan13']);
  assert.equal(typeof DISTILL_MODULES.core.validateSnapshot,'function');
  assert.equal(typeof DISTILL_MODULES.screening13.runScreeningFunnel,'function');
  assert.equal(typeof DISTILL_MODULES.strategy14.evaluateFactors,'function');
  assert.equal(typeof DISTILL_MODULES.backtest15.preTradeRiskCheck,'function');
  assert.equal(typeof DISTILL_MODULES.storage16.createSnapshot,'function');
  assert.equal(typeof DISTILL_MODULES.supplyScan13.runSupplyScan,'function');
  assert.equal(typeof DISTILL_MODULES.supplyScan13.buildSupplySnapshot,'function');
  assert.equal(typeof DISTILL_MODULES.feishuCards14.buildFeishuCard,'function');
  assert.equal(typeof DISTILL_MODULES.feishuNotify14.createFeishuNotifyChain,'function');
  assert.equal(typeof DISTILL_MODULES.feishuReconcile14.reconcileFeishuCards1218,'function');
  // 04再下一波补注册两件经 hub 真跑:未知场景未判定不产信号;
  // 未知卡型拒绝且恒 not_sent,不冒充已实发
  const scan=DISTILL_MODULES.supplyScan13.runSupplyScan(
    {batch:{rows:[]},scenario:'bogus'});
  assert.equal(scan.ok,false);assert.equal(scan.signal,false);
  const card=DISTILL_MODULES.feishuCards14.buildFeishuCard(
    {cardType:'bogus'});
  assert.equal(card.ok,false);
  assert.equal(card.delivery.state,'not_sent');
  assert.equal(card.countsAsReal,false);
  // 经 hub 调用真跑一例(拒绝信封不放行),非仅存在性断言
  const v=DISTILL_MODULES.core.validateSnapshot(
    {ok:false,source:'tencent',asOfMs:1000},{nowMs:2000});
  assert.equal(v.ok,false);
  const snap=DISTILL_MODULES.storage16.createSnapshot(
    {dataset:'d',source:'s',asOf:'2026-12-18',schema:['code'],
     rows:[{code:'600000'}]});
  assert.equal(snap.status,'ok');
});

test('distill hub 注册:口径不冒充接线完成/签收',()=>{
  assert.equal(DISTILL_WIRING.hubRegistered,true);
  assert.equal(DISTILL_WIRING.formalEntryWired,false);
  assert.equal(DISTILL_WIRING.dispatchIntegratedClaim,false);
  assert.equal(DISTILL_WIRING.countsAsReal,false);
  assert.equal(DISTILL_WIRING.signoffDelta,0);
  assert.equal(DISTILL_WIRING.acceptance,'not-formally-accepted');
  assert.equal(DISTILL_WIRING.modules.length,9);
  // 不进 INTEGRATION_WIRED,防不可加总计数污染 326/1229 台账
  assert.ok(!Object.keys(INTEGRATION_WIRED)
    .some(k=>/distill/i.test(k)));
});
