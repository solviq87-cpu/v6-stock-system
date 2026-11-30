'use strict';
// Cross-component checks use the real manual journal/projection and monitor.
// All quotes and fills are isolated synthetic evidence, never live receipts.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const manual=require('../src/core/manual-decision-loop'),plans=require('../src/core/participation-plan');
const {evaluatePosition}=require('../src/core/participation-monitor');
const {createTradingCalendar}=require('../src/core/trading-calendar');
const calendar=createTradingCalendar(require('../config/research-calendar-2026.json'));
const at=s=>Date.parse(s+'+08:00');
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-ledger-monitor-')),root=path.join(dir,'original-manual');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const input=require('./helpers/participation-plan-fixture').fixture(),plan=plans.createParticipationPlan(input);
  let now=input.now,seq=0;
  const view=()=>manual.view(root,{asOf:now});
  const run=(action,body)=>manual.execute(root,{action,requestId:'ledger_monitor_'+(++seq),expectedRevision:view().revision,...body},{now});
  const id=run('freeze-participation',{participationPlan:plan}).recordId;
  now=at('2026-11-02T10:01:01');
  const fill={reference:'synthetic-confirmed-entry',side:'buy',quantity:100,price:'10.22',fee:'5',executedAt:'2026-11-02T10:01:00+08:00'};
  const fillId=run('fill',{planId:id,fill}).recordId;
  const observe=(price,previous=null,patch={})=>{
    const v=view(),position=v.activePositions[0];
    const quote={code:position.symbol,price,quoteAt:now,receivedAt:now,quoteSource:'eastmoney',canTrade:true,canNotify:true,
      volume:100000,amount:1000000,...patch};
    return evaluatePosition(position,v.plans,previous,{quote,now,calendar,continuous:true});
  };
  return {root,id,fill,fillId,input,plan,view,run,observe,time:s=>{now=at(s);},now:()=>now};
}

test('the real confirmed-fill basis gives exact current floating profit and never changes shares when a stop is observed',t=>{
  const x=setup(t),before=x.view(),price=11;
  const observed=x.observe(price);assert.equal(observed.quoteStatus,'current');assert.equal(observed.unrealizedPnlCents,7300);
  x.time('2026-11-02T10:02:00');const stopped=x.observe(x.plan.risk.initialStop-.5,observed);
  assert.ok(stopped.alerts.some(a=>a.kind==='stop'));assert.equal(x.view().activePositions[0].availableToSell,0);
  assert.ok(stopped.restrictions.some(s=>/当日买入.+不能.+当日卖出/.test(s)));
  assert.equal(x.view().activePositions[0].quantity,100);assert.equal(x.view().revision,before.revision);
  assert.equal(x.view().positions[0].closedAt,null);
});
test('a newly started monitor restores the actual fill-bound old plan risk when the latest version is observation-only',t=>{
  const x=setup(t),priorStop=x.plan.risk.initialStop;
  x.time('2026-11-02T10:02:00');
  const next=plans.createParticipationPlan({...x.input,market:{},previousPlan:x.plan,revisionReason:'市场证据缺失暂时降级观察',now:x.now()});
  assert.equal(next.risk,null);x.run('revise-plan',{planId:x.id,participationPlan:next,reason:'原市场证据不可用，仅保留观察'});
  const v=x.view();assert.equal(v.plans[0].participationPlan.risk,null);assert.equal(v.activePositions[0].planRefs[0].planVersion,1);
  const monitored=x.observe(10.22);assert.equal(monitored.initialRiskLine,priorStop);
});
test('a timely explicit split converts the retained actual-period high and protection line exactly once',t=>{
  const x=setup(t),high=x.plan.targets.at(-1).high+2,first=x.observe(high),position=x.view().activePositions[0];
  assert.ok(first.protectionLine>0);x.time('2026-11-03T09:30:01');
  x.run('corporate-action',{planId:x.id,adjustment:{reference:'timely-split',positionId:position.positionId,effectiveAt:'2026-11-03T09:30:00+08:00',
    priceFactor:'0.5',quantityFactor:'2',cashAmount:'0',basisFrom:'before-split',basisTo:'after-split',evidence:'合成确认转换记录'}});
  const second=x.observe(high/2,first);assert.equal(second.quoteStatus,'current');
  assert.equal(second.highWater,first.highWater/2);assert.equal(second.protectionLine,first.protectionLine/2);
  x.time('2026-11-03T09:30:02');const again=x.observe(high/2,second);
  assert.equal(again.highWater,second.highWater);assert.equal(again.protectionLine,second.protectionLine);
  assert.equal(again.priceAdjustmentRevision,1);
});
test('late corporate action declarations degrade monitoring without rewriting a mixed-basis high or relaxing protection',t=>{
  const x=setup(t),high=x.plan.targets.at(-1).high+2,first=x.observe(high),position=x.view().activePositions[0];
  x.time('2026-11-03T09:31:00');const mixed=x.observe(high/2,first);
  x.time('2026-11-03T09:32:00');x.run('corporate-action',{planId:x.id,adjustment:{reference:'late-split',positionId:position.positionId,
    effectiveAt:'2026-11-03T09:30:00+08:00',priceFactor:'0.5',quantityFactor:'2',cashAmount:'0',basisFrom:'before',basisTo:'after',evidence:'迟到合成换算记录'}});
  const later=x.observe(high/2,mixed);assert.equal(later.quoteStatus,'degraded');assert.equal(later.unrealizedPnlCents,null);
  assert.equal(later.protectionLine,mixed.protectionLine);assert.equal(later.highWater,mixed.highWater);
  assert.ok(later.restrictions.some(s=>/价格基准/.test(s)));
});
test('a quote with conflicting security aliases cannot update actual-position profit or peak',t=>{
  const x=setup(t),first=x.observe(11);x.time('2026-11-02T10:02:00');
  const bad=x.observe(100,first,{code:'600000',symbol:'000001'});
  assert.equal(bad.quoteStatus,'degraded');assert.equal(bad.unrealizedPnlCents,null);assert.equal(bad.highWater,first.highWater);
});
test('a correction moving actual entry after a previously observed high invalidates that high basis without loosening protection',t=>{
  const x=setup(t),high=x.plan.targets.at(-1).high+2;x.time('2026-11-02T10:02:00');const first=x.observe(high);
  x.time('2026-11-02T10:04:00');x.run('correct-fill',{planId:x.id,fillId:x.fillId,reason:'成交单核对后修正真实成交时点',
    fill:{...x.fill,executedAt:'2026-11-02T10:03:00+08:00'}});
  const corrected=x.view().activePositions[0];assert.equal(corrected.positionId,first.positionId);assert.ok(corrected.openedAt>first.lastQuoteAt);
  const later=x.observe(10.22,first);assert.equal(later.quoteStatus,'degraded');assert.equal(later.unrealizedPnlCents,null);
  assert.equal(later.protectionLine,first.protectionLine);assert.ok(later.restrictions.some(s=>/建仓|成交|持仓/.test(s)));
});
