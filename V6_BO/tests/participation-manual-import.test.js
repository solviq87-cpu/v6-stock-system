'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const M=require('../src/core/manual-decision-loop'),P=require('../src/core/participation-plan');
const {importManualDecisionLoop}=require('../src/research/shortline-manual-import');
const at=s=>Date.parse(s+'+08:00');
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-participation-import-')),root=path.join(dir,'manual');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const input=require('./helpers/participation-plan-fixture').fixture();
  let now=input.now,sequence=0;
  const view=()=>M.view(root,{asOf:now});
  const run=(action,body={})=>M.execute(root,{action,requestId:'participation_import_'+(++sequence),expectedRevision:view().revision,...body},{now});
  const freeze=(label='one')=>run('freeze-participation',{participationPlan:P.createParticipationPlan({...input,
    signal:{...input.signal,signalId:'synthetic-import-'+label,strategyId:'structure-'+label}})}).recordId;
  const state={trades:[],explanations:[],candidates:[],versions:[]};
  return {root,state,view,run,freeze,time:s=>{now=at(s);},sync:()=>importManualDecisionLoop(state,{root,now})};
}
const buy={reference:'participation-buy',side:'buy',quantity:100,price:'10.22',fee:'5.00',executedAt:'2026-11-02T10:01:00+08:00'};
const sell={reference:'participation-sell',side:'sell',quantity:100,price:'11.00',fee:'6.00',executedAt:'2026-11-03T10:01:00+08:00'};
function record(x,id){x.time('2026-11-02T10:02:00');x.run('fill',{planId:id,fill:buy});x.time('2026-11-03T10:02:00');return x.run('fill',{planId:id,fill:sell});}
function match(x,id,rows=[buy,sell]){x.run('reconcile',{planId:id,statement:{sourceLabel:'合成本人完整交割核对',rows}});}

test('a current but mismatched statement cannot authorize a review or become a research sample',t=>{
  const x=setup(t),id=x.freeze();record(x,id);match(x,id,[buy,{...sell,fee:'7.00'}]);
  const plan=x.view().plans[0];
  assert.equal(plan.reconciliationCurrent,true);assert.equal(plan.reconciliation.matched,false);
  assert.equal(plan.status,'needs-reconciliation');
  assert.throws(()=>x.run('review',{planId:id,note:'不一致记录不得复盘'}),/逐字段对账一致/);
  const report=x.sync();
  assert.equal(report.imported,0);assert.equal(x.state.trades.length,0);
  assert.match(x.state.manualLoopLinks[0].missing[0],/交割记录与成交不一致/);
});

test('original manual importer receives a verified participation snapshot and actual reconciled fills without claiming strategy effectiveness',t=>{
  const x=setup(t),id=x.freeze();record(x,id);x.sync();assert.equal(x.state.trades.length,0);
  match(x,id);x.run('review',{planId:id,note:'按实际成交与费用复盘'});
  const report=x.sync(),row=x.state.trades[0],plan=x.view().plans[0];
  assert.equal(report.imported,1);assert.equal(row.pnlAmount,67);assert.equal(row.costBasis,1027);assert.equal(row.cost,11);
  assert.equal(row.manualDecision.runId,null);assert.equal(row.manualDecision.participation.planId,plan.participationPlan.planId);
  assert.equal(row.manualDecision.participation.fillPlanReferences.length,2);assert.equal(row.manualDecision.participation.performanceValidated,false);
  assert.equal(row.manualDecision.participation.attributionCertified,false);assert.equal(row.brokerVerified,false);
  assert.equal(row.disciplineFacts.find(f=>f.rule==='数量上限').status,'资料不足');assert.ok(!row.violations.includes('数量上限'));
  assert.equal(row.strategy,'未判定');assert.deepEqual(row.factors,[]);assert.equal(x.sync().changed,false);
});
test('corrected participation execution retracts the prior sample until a new exact statement matches',t=>{
  const x=setup(t),id=x.freeze(),execution=record(x,id);match(x,id);x.sync();const prior=x.state.trades[0];
  x.time('2026-11-03T10:03:00');const fixed={...sell,fee:'7.50'};
  x.run('correct-fill',{planId:id,fillId:execution.recordId,fill:fixed,reason:'按本人交割单更正费用'});
  const withdrawn=x.sync();assert.equal(withdrawn.retracted,1);assert.equal(x.state.trades.length,0);
  match(x,id,[buy,fixed]);assert.equal(x.sync().imported,1);
  const next=x.state.trades[0];assert.equal(next.id,prior.id);assert.equal(next.pnlAmount,65.5);
  assert.notEqual(next.sourceFingerprint,prior.sourceFingerprint);assert.equal(next.manualDecision.fills.at(-1).recordedAt,at('2026-11-03T10:03:00'));
});
test('multi-plan stock lots remain real position evidence but do not become duplicate single-strategy performance samples',t=>{
  const x=setup(t),a=x.freeze('a'),b=x.freeze('b');x.time('2026-11-02T10:03:00');
  const one={...buy,reference:'cross-a',quantity:50},two={...buy,reference:'cross-b',quantity:50,executedAt:'2026-11-02T10:02:00+08:00'};
  x.run('fill',{planId:a,fill:one});x.run('fill',{planId:b,fill:two});x.time('2026-11-03T10:02:00');x.run('fill',{planId:a,fill:sell});
  match(x,a,[one,sell]);match(x,b,[two,sell]);x.sync();
  assert.equal(x.view().positions.length,1);assert.equal(x.view().positions[0].quantity,0);assert.equal(x.state.trades.length,0);
  assert.equal(x.state.manualLoopLinks.length,2);assert.ok(x.state.manualLoopLinks.every(l=>l.missing.some(s=>/多计划/.test(s))));
});
test('corporate-action economics remain in the actual journal and are not passed off as ordinary buy-sell samples',t=>{
  const x=setup(t),id=x.freeze();x.time('2026-11-02T10:02:00');x.run('fill',{planId:id,fill:buy});
  const position=x.view().activePositions[0];x.time('2026-11-03T09:31:00');
  x.run('corporate-action',{planId:id,adjustment:{reference:'explicit-action',positionId:position.positionId,
    effectiveAt:'2026-11-03T09:30:00+08:00',priceFactor:'0.5',quantityFactor:'2',cashAmount:'0.00',
    basisFrom:'raw-before',basisTo:'raw-after',evidence:'合成真实录入接口的换算证据'}});
  x.time('2026-11-03T10:02:00');const exit={...sell,quantity:200,price:'5.50'};x.run('fill',{planId:id,fill:exit});match(x,id,[buy,exit]);x.sync();
  assert.equal(x.view().positions[0].realizedPnlCents,6700);assert.equal(x.state.trades.length,0);
  assert.match(x.state.manualLoopLinks[0].missing[0],/公司行为/);
});
test('multiple actual round trips retain separate periods instead of combining them into one holding duration',t=>{
  const x=setup(t),id=x.freeze();record(x,id);match(x,id);x.sync();assert.equal(x.state.trades.length,1);
  x.time('2026-11-03T10:04:00');const rebuy={...buy,reference:'round2-buy',executedAt:'2026-11-03T10:03:00+08:00'};x.run('fill',{planId:id,fill:rebuy});
  x.time('2026-11-04T10:02:00');const exit={...sell,reference:'round2-sell',executedAt:'2026-11-04T10:01:00+08:00'};x.run('fill',{planId:id,fill:exit});match(x,id,[buy,sell,rebuy,exit]);
  const report=x.sync();assert.equal(report.retracted,1);assert.equal(x.view().positions.length,2);assert.equal(x.state.trades.length,0);
  assert.match(x.state.manualLoopLinks[0].missing[0],/多个持仓期/);
});

test('frozen-list return uses the original reconciled manual settlement and retracts a corrected fee',t=>{
  const x=setup(t),input=require('./helpers/participation-plan-fixture').fixture();
  const day='2026-11-02',signalId='c'.repeat(64);
  const p=P.createParticipationPlan({...input,signal:{...input.signal,signalId}});
  const id=x.run('freeze-participation',{participationPlan:p}).recordId;
  const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
  const dir=path.dirname(x.root),root=path.join(dir,'picks'),calendarFile=path.join(dir,'fixture-calendar.json');
  const dates=[day,'2026-11-03','2026-11-04'];
  fs.writeFileSync(calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'isolated-test-calendar',
   firstObservedAt:'2026-11-01T01:00:00Z',from:day,to:dates.at(-1),sessions:dates.map(date=>({date,open:true}))}),{mode:0o600});
  const card={authority:'fayo-decision-center',day,code:p.code,decisionId:signalId,reason:'隔离条件',
   quoteBasis:{code:p.code,price:10.22,source:'tencent',quoteAt:input.now-100,receivedAt:input.now},
   plan:{decisionId:signalId,buyLow:10,buyHigh:10.22,stop:9,target:11}};
  const frozen=freezeBoard(root,{authority:card.authority,day,calculatedAt:input.now,schemaVersion:1,ruleVersion:'fixture',
   sessionOpen:true,cards:[card],scan:{status:'finished'},weather:{status:'green'}},{calendarFile,now:input.now,authorize:()=>true});
  const read=()=>{
   const cfg={root,day,manualRoot:x.root,workspaceRoot:path.join(dir,'research'),calendarFile,
    now:at('2026-11-03T10:06:00'),authorize:()=>true};
   const saved=dailyReview({...cfg,save:true}),reopened=dailyReview(cfg);
   assert.equal(saved.reviewHash,reopened.reviewHash);assert.equal(reopened.rows[0].freezeHash,frozen.hash);
   const execution=reopened.rows[0].execution;
   assert.equal(execution.observationExecution.discovery.price,10.22);
   assert.equal(execution.observationExecution.submission,null);
   assert.equal(execution.observationExecution.paperLedgerNetReturnPct,null);
   if(execution.settledReturn.status==='reconciled-manual-outcome'){
    assert.equal(execution.observationExecution.manualSettlement.netPnlCny,execution.settledReturn.netPnlCny);
    assert.equal(execution.observationExecution.manualSettlement.feesCny,execution.settledReturn.feesCny);
    assert.equal(execution.observationExecution.manualFills.length,2);
   }else assert.equal(execution.observationExecution.manualSettlement,null);
   return execution.settledReturn;
  };
  const sold=record(x,id);assert.equal(read().netReturnPct,null);
  match(x,id);const closed=read();assert.equal(closed.status,'reconciled-manual-outcome');
  assert.equal(closed.netPnlCny,67);assert.equal(closed.costBasisCny,1027);assert.equal(closed.feesCny,11);
  assert.ok(Math.abs(closed.netReturnPct-67/1027*100)<1e-12);assert.equal(closed.brokerVerified,false);
  x.time('2026-11-03T10:03:00');x.run('correct-fill',{planId:id,fillId:sold.recordId,fill:{...sell,fee:'7.50'},reason:'测试更正费用'});
  assert.equal(read().netReturnPct,null);
});
