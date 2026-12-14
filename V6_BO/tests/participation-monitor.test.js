'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createParticipationMonitorStore,evaluatePosition}=require('../src/core/participation-monitor');
const {createParticipationLifecycleRuntime}=require('../src/server/participation-lifecycle-runtime');
const Manual=require('../src/core/manual-decision-loop');
const P=require('../src/core/participation-plan');
const {fixture}=require('./helpers/participation-plan-fixture');
const X=fixture(),BASE=X.now,ID='b'.repeat(64),RECORD='a'.repeat(64);
function quote(price=10,at=BASE){return {code:'600000',price,quoteAt:at,receivedAt:at,quoteSource:'tencent',canNotify:true,canTrade:true,volume:100000,preClose:10};}
function input(){return {positionId:ID,symbol:'600000',name:'隔离持仓',quantity:100,availableToSell:0,
  costPrice:10,costCents:100000,openedAt:BASE-1000,lastFillAt:BASE-1000,entryPrice:10,maxConfirmedPrice:10,
  currentPriceFactor:1,priceAdjustmentRevision:0,adjustments:[],planRefs:[{recordId:RECORD,planId:'plan-one',planVersion:1}],userConfirmed:true};}
function plans(){return [{id:RECORD,participationPlan:{planId:'plan-one',planVersion:1,signalId:'signal-one',createdAt:BASE-2000,
  horizon:{tradingDays:2},risk:{initialStop:9,warningLine:9.5},targets:[{stage:1,low:11,high:11.2},{stage:2,low:12,high:12.2}],
  profitProtection:{activationPrice:11,trailingDistance:.8,breakEvenAfterActivation:true}}}];}
function evaluate(position,previous,price,now=BASE,extra={}){return evaluatePosition(position,plans(),previous,
  {quote:quote(price,now),now,continuous:true,calendar:{isOpen:()=>true},...extra});}
function temp(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-participation-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}

test('a confirmed period starts at its actual fill, never a supplied pre-entry ten-day high',()=>{
  const p=input();p.historicalHigh=100;p.previousPeriodHigh=200;
  const current=evaluate(p,null,10.2);assert.equal(current.highWater,10.2);assert.equal(current.protectionLine,null);
  assert.equal(current.unrealizedPnlCents,2000);assert.ok(!current.alerts.some(a=>a.kind==='profit-protection'));
});
test('price below stop is a fact with T+1 and gap restrictions, never a synthetic sale',()=>{
  const p=input(),old=structuredClone(p),current=evaluate(p,null,7.5,BASE,{quote:{...quote(7.5),lowerLimit:8}});
  assert.equal(current.quantity,100);assert.deepEqual(p,old);assert.equal(current.alerts.find(a=>a.kind==='stop').price,7.5);
  assert.ok(current.restrictions.some(x=>x.includes('可卖数量为0')));assert.ok(current.restrictions.some(x=>x.includes('跌停')));
});
test('profit protection tightens after actual gains and cannot relax after a fall or wash interpretation',()=>{
  const p=input(),up=evaluate(p,null,12),down=evaluate(p,up,11.5,BASE+1000);
  assert.equal(up.highWater,12);assert.equal(up.protectionLine,11.2);assert.equal(down.protectionLine,11.2);
  const breached=evaluate(p,down,10.9,BASE+2000,{riskFacts:[{description:'可能洗盘',invalidates:false}]});
  assert.equal(breached.protectionLine,11.2);assert.ok(breached.alerts.some(a=>a.kind==='profit-protection'));
  const repair=evaluate(p,breached,11.8,BASE+3000);assert.ok(repair.alerts.some(a=>a.kind==='profit-protection'&&a.historicalTrigger));
});
test('stale, wrong-symbol, missing/future/receipt-only and pre-fill quotes do not update holding high or PnL',()=>{
  const p=input(),prior=evaluate(p,null,10.1),now=BASE+20000;
  for(const q of [{...quote(50,BASE),receivedAt:now},{...quote(50,now),code:'000001'},
    {...quote(50,now),quoteAt:null},{...quote(50,now),quoteAt:now+1},{...quote(50,now),quoteSource:null},
    {...quote(50,now),sourceConflict:true},{...quote(50,now),canNotify:false}]){
    const next=evaluate(p,prior,50,now,{quote:q});assert.equal(next.quoteStatus,'degraded');assert.equal(next.highWater,10.1);assert.equal(next.unrealizedPnlCents,null);
  }
  const added={...p,lastFillAt:BASE+1000};assert.equal(evaluate(added,prior,40,BASE+2000,{quote:quote(40,BASE)}).quoteStatus,'degraded');
});
test('15-second boundary remains exact, receipt time cannot renew quote time',()=>{
  const p={...input(),openedAt:BASE-30000,lastFillAt:BASE-30000};
  assert.equal(evaluate(p,null,10,BASE,{quote:quote(10,BASE-15000)}).quoteStatus,'current');
  assert.equal(evaluate(p,null,10,BASE,{quote:quote(10,BASE-15001)}).quoteStatus,'degraded');
});
test('fee-only correction updates actual valuation without discarding valid post-entry price evidence',()=>{
  const p={...input(),fillRefs:[{id:'actual-fill-1',side:'buy',executedAt:BASE-1000,priceUnits:100000,quantity:100,feeCents:0}]};
  const first=evaluate(p,null,12),corrected={...p,costCents:100500,costPrice:10.05,
    fillRefs:[{...p.fillRefs[0],feeCents:500,correctionId:'correction-1'}]};
  const next=evaluate(corrected,first,11.8,BASE+1000);
  assert.equal(next.quoteStatus,'current');assert.equal(next.highWater,12);assert.equal(next.protectionLine,first.protectionLine);
  assert.equal(next.unrealizedPnlCents,17500);
  const correctedPrice={...corrected,fillRefs:[{...corrected.fillRefs[0],priceUnits:90000}]};
  const disputed=evaluate(correctedPrice,next,11.8,BASE+2000);
  assert.equal(disputed.quoteStatus,'degraded');assert.equal(disputed.protectionLine,next.protectionLine);
});
test('old fill-bound plan risk survives a revision with no new price terms and a cold monitor',()=>{
  const p=input(),original=plans()[0],latest={...original,participationPlan:{...original.participationPlan,planVersion:2,risk:null},
    planVersions:[{plan:original.participationPlan}]};
  const value=evaluatePosition(p,[latest],null,{quote:quote(8),now:BASE,continuous:true,calendar:{isOpen:()=>true}});
  assert.equal(value.initialRiskLine,9);assert.ok(value.alerts.some(x=>x.kind==='stop'));
});
test('explicit timely corporate action converts baseline once; late ambiguous changes degrade',()=>{
  const p=input(),old=evaluate(p,null,12),adjusted={...p,quantity:200,costPrice:5,currentPriceFactor:.5,priceAdjustmentRevision:1,
    maxConfirmedPrice:5,adjustments:[{priceFactor:.5,quantityFactor:2,effectiveAt:BASE+1000,recordedAt:BASE+1000}]};
  const next=evaluate(adjusted,old,6,BASE+2000);assert.equal(next.highWater,6);assert.equal(next.protectionLine,5.6);
  const again=evaluate(adjusted,next,5.9,BASE+3000);assert.equal(again.protectionLine,5.6);
  const late={...adjusted,adjustments:[{...adjusted.adjustments[0],effectiveAt:BASE-1}]};
  const unknown=evaluate(late,old,6,BASE+2000);assert.equal(unknown.quoteStatus,'degraded');assert.equal(unknown.protectionLine,11.2);
});
test('signal withdrawal and holding expiry remain independent of a positive repair observation',()=>{
  const p=input(),now=BASE+3*86400000;
  const r=evaluate(p,null,10,now,{signals:{'signal-one':{signalId:'signal-one',status:'withdrawn',knownAt:now-1000,reason:'原始证据撤回'}}});
  assert.ok(r.alerts.some(a=>a.kind==='holding-expired-plan-one'));assert.ok(r.alerts.some(a=>a.kind==='signal-signal-one-withdrawn'));
});
test('private monitor saves recover exact risk lines; CAS, content conflict and corrupt files fail closed',t=>{
  const root=path.join(temp(t),'monitor'),options={root,clock:()=>BASE,canWrite:()=>true},store=createParticipationMonitorStore(options);
  store.update(s=>{s.positions[ID]=evaluate(input(),null,12);});
  const saved=createParticipationMonitorStore(options).read();assert.equal(saved.positions[ID].protectionLine,11.2);
  const command={positionId:ID,muted:true,locked:true,expectedRevision:saved.revision,requestId:'preference_001'};
  const changed=store.preferences(command,()=>true);assert.equal(changed.state.preferences[ID].muted,true);
  assert.equal(store.preferences(command,()=>true).reused,true);
  assert.throws(()=>store.preferences({...command,muted:false},()=>true),/冲突/);
  assert.throws(()=>store.preferences({...command,requestId:'preference_002'},()=>true),/另一端更新/);
  fs.writeFileSync(path.join(root,'participation-monitor.json'),'{}',{mode:0o600});
  assert.throws(()=>store.read(),/损坏/);assert.throws(()=>store.update(()=>{}),/损坏/);
});

function runtimeHarness(t,{reply}={}){
  const root=temp(t),manualRoot=path.join(root,'manual'),plan=P.createParticipationPlan(X);let now=BASE,price=X.quote.price,primary=true,configured=true,continuous=true;
  const frozen=Manual.execute(manualRoot,{action:'freeze-participation',requestId:'freeze_manual_1',expectedRevision:0,participationPlan:plan},{now});
  Manual.execute(manualRoot,{action:'fill',requestId:'actual_fill_001',expectedRevision:1,planId:frozen.recordId,
    fill:{reference:'user.trade.1',side:'buy',quantity:100,price:String(price),fee:'1.00',executedAt:new Date(now).toISOString()}},{now});
  const sends=[],opts={root:path.join(root,'runtime'),clock:()=>now,isPrimary:()=>primary,privateReady:()=>configured,session:()=>({continuous}),calendar:{isOpen:()=>true},
    readManual:async()=>Manual.view(manualRoot,{asOf:now}),readManualHead:()=>Manual.view(manualRoot,{asOf:now}).headHash,
    readQuotes:()=>({'600000':quote(price,now)}),readCandidates:()=>[plan],readSignals:()=>[],notificationAllowed:()=>({ok:true}),
    sendPrivate:(text,options)=>{sends.push({text,options});if(reply)options.onReceipt(reply);return true;}};
  return {root,manualRoot,plan,opts,sends,runtime:createParticipationLifecycleRuntime(opts),
    setPrice:v=>{price=v;},advance:v=>{now+=v;},setPrimary:v=>{primary=v;},setConfigured:v=>{configured=v;},setContinuous:v=>{continuous=v;}};
}
test('real manual journal -> stop -> private receipt; restart does not duplicate and gateway acceptance is not receipt',async t=>{
  const f=runtimeHarness(t,{reply:{ok:true}});f.setPrice(f.plan.risk.initialStop-.3);
  const r=await f.runtime.tick();assert.equal(r.monitor.status,'observed');assert.equal(f.sends.length,1);
  assert.ok(f.sends[0].options.private);assert.equal(f.sends[0].options.public,false);assert.match(f.sends[0].text,/不代表已成交/);
  const view=await f.runtime.read();assert.equal(view.monitor.deliveries[0].status,'gateway-accepted');assert.equal(view.monitor.deliveries[0].receiverConfirmed,false);
  const restarted=createParticipationLifecycleRuntime(f.opts);f.advance(1000);await restarted.tick();assert.equal(f.sends.length,1);
  const d=view.monitor.deliveries[0];f.advance(1000);
  const confirm=restarted.confirmReceived({deliveryId:d.deliveryId,receiptId:'manual-receipt-1',receivedAt:BASE+1000,confirmed:true},()=>true);
  assert.equal(confirm.status,'receiver-confirmed');
});
test('settings and preferences read back immediately, explicit disabled channel does not create an outbox claim',async t=>{
  const f=runtimeHarness(t);f.setConfigured(false);f.setPrice(f.plan.risk.initialStop-.1);await f.runtime.tick();assert.equal(f.sends.length,0);
  const r=await f.runtime.read(),p=r.manual.positions[0];assert.equal(r.monitor.deliveries.length,0);assert.equal(r.monitor.privateChannel,'unavailable');
  f.runtime.setPreferences({positionId:p.positionId,muted:true,locked:true,requestId:'mute_user_pos1',expectedRevision:r.monitor.revision},()=>true);
  const changed=await f.runtime.read();assert.equal(changed.monitor.positions[0].muted,true);assert.equal(changed.monitor.positions[0].locked,true);
  f.runtime.setSettings({action:'settings',requestId:'setting_user_1',expectedRevision:changed.monitor.revision,settings:{minNetRewardRisk:2}},()=>true);
  const fresh=await f.runtime.read();assert.equal(fresh.monitor.settings.minNetRewardRisk,2);assert.equal(fresh.monitor.settingsHistory.length,1);
  assert.equal(fresh.manual.plans[0].participationPlan.parameterSnapshot.minNetRewardRisk,undefined);
});
test('queued receipt stays unconfirmed on timeout; a later ordinary quote does not recreate the same send',async t=>{
  const f=runtimeHarness(t,{reply:{status:'unknown'}});f.setPrice(f.plan.risk.initialStop-.1);await f.runtime.tick();f.advance(2000);await f.runtime.tick();
  assert.equal(f.sends.length,1);assert.equal((await f.runtime.read()).monitor.deliveries[0].status,'unconfirmed');
});

test('a cleared non-permanent trigger drops its first at/price so re-trigger is fresh',()=>{
  const p=input();
  const near=evaluate(p,null,9.4,BASE);
  const first=near.alerts.find(a=>a.kind==='approaching-risk');
  assert.ok(first);assert.equal(first.price,9.4);assert.equal(first.at,BASE);
  const recovered=evaluate(p,near,10,BASE+1000);
  assert.ok(!recovered.alerts.some(a=>a.kind==='approaching-risk'));
  assert.equal(recovered.triggers['approaching-risk'],undefined,'explicit clear by usable quote drops retained trigger');
  const again=evaluate(p,recovered,9.3,BASE+2000);
  const second=again.alerts.find(a=>a.kind==='approaching-risk');
  assert.ok(second);assert.equal(second.price,9.3,'re-trigger uses the new price, not the first episode');
  assert.equal(second.at,BASE+2000);
  // An unusable quote is unknown, not a clear: the retained trigger survives.
  const degraded=evaluate(p,again,9.3,BASE+3000,{quote:{...quote(9.3,BASE+3000),canNotify:false}});
  assert.ok(degraded.triggers['approaching-risk'],'missing evidence never clears a trigger');
  // Permanent stop trigger is never cleared by recovery.
  const stopped=evaluate(p,recovered,8.9,BASE+4000);
  const repair=evaluate(p,stopped,10,BASE+5000);
  assert.ok(repair.alerts.some(a=>a.kind==='stop'&&a.historicalTrigger));
});
