'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const view=import(pathToFileURL(require.resolve('../public/nova/participation-lifecycle.js')).href);
const clone=value=>structuredClone(value);
const frozenId='a'.repeat(64);
const response=()=>({ok:true,result:{candidates:[],manual:{revision:4,plans:[],positions:[],summary:{}},
  monitor:{revision:7,status:'degraded',positions:[],plans:[],alerts:[],deliveries:[],preferences:{}}}});

class Element{
  constructor(tag='div',value=''){this.tag=tag;this.children=[];this.attrs={};this.handlers={};this.value=value;this.disabled=false;this.checked=false;}
  append(...children){this.children.push(...children.flat());}
  replaceChildren(...children){this.children=[];this.append(...children);}
  querySelector(){return null;}
  setAttribute(name,value){this.attrs[name]=String(value);}
  addEventListener(name,run){this.handlers[name]=run;}
  fire(name){return this.handlers[name]?.({target:this,preventDefault(){}});}
  get textContent(){return this.valueText||this.children.map(n=>typeof n==='string'?n:n.textContent).join('');}
  set textContent(value){this.valueText=String(value);this.children=[];}
}
function dom(t){
  const oldNode=global.Node,oldDoc=global.document;
  global.Node=Element;global.document={createElement:tag=>new Element(tag),createTextNode:value=>String(value)};
  t.after(()=>{global.Node=oldNode;global.document=oldDoc;});
}
const all=(node,predicate)=>[...(predicate(node)?[node]:[]),...node.children.filter(x=>x instanceof Element).flatMap(x=>all(x,predicate))];
const button=(node,label)=>all(node,x=>x.tag==='button'&&x.textContent===label)[0];
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('gateway acceptance, unknown receipts and user receipt confirmation keep distinct labels',async()=>{
  const {lifecycleDeliveryLabel}=await view;
  for(const status of ['accepted','gateway-accepted']){
    const label=lifecycleDeliveryLabel({status,receiverConfirmed:true});
    assert.match(label,/网关.*用户尚未确认/);assert.doesNotMatch(label,/用户已确认/);
  }
  assert.match(lifecycleDeliveryLabel({status:'unconfirmed'}),/未知.*未自动重发/);
  assert.match(lifecycleDeliveryLabel({status:'reserved'}),/已预留.*未确认入队/);
  assert.equal(lifecycleDeliveryLabel({status:'not-queued'}),'本次未入队');
  assert.equal(lifecycleDeliveryLabel({status:'receiver-confirmed'}),'用户已确认收到');
  assert.doesNotMatch(lifecycleDeliveryLabel({status:'made-up'}),/已确认收到/);
});

test('expired plans or stale original quote and confirmation cannot retain a participating label',async()=>{
  const {participationPlanState}=await view,now=Date.parse('2026-11-30T10:00:00+08:00');
  assert.equal(participationPlanState({stateLabel:'满足参与条件',expiresAt:now},now),'计划失效');
  const plan={state:'ready',stateLabel:'满足参与条件',expiresAt:now+60000,
    quoteQuality:{quoteAt:now,canNotify:true},confirmation:{observedAt:now,satisfied:true}};
  assert.equal(participationPlanState(plan,now),'满足参与条件');
  assert.equal(participationPlanState(plan,now+15001),'仅观察（监测降级）');
  assert.equal(participationPlanState({...plan,quoteQuality:{quoteAt:now+1,canNotify:true}},now),'仅观察（监测降级）');
  assert.equal(participationPlanState({stateLabel:'满足参与条件',expiresAt:now+1},now),'仅观察（监测降级）');
  assert.equal(participationPlanState({},now),'仅观察');
});

test('unknown freeze outcome keeps its request identity and never sends browser price parameters',async()=>{
  const {createParticipationActions}=await view,stored=response(),sent=[];let failure=true,ids=0;
  const session=createParticipationActions({requestId:()=>`request-${++ids}`,authorized:()=>true,
    write:async body=>{sent.push(clone(body));if(failure)throw Error('network timeout');
      stored.result.manual.plans=[{id:frozenId}];return {ok:true,result:{recordId:frozenId}};},
    read:async()=>clone(stored)});
  const input={action:'freeze',candidateKey:'candidate-1'};
  await assert.rejects(session.submit(input,4),/network timeout/);
  await assert.rejects(session.submit({...input,candidateKey:'candidate-2'},4),/上一笔/);
  failure=false;const saved=await session.submit(input,4);
  assert.equal(saved.recordId,frozenId);assert.equal(sent.length,2);assert.equal(ids,1);
  assert.deepEqual(sent[0],sent[1]);assert.deepEqual(Object.keys(sent[0]).sort(),['action','candidateKey','expectedRevision','requestId']);
});

test('confirmed freeze with failed readback retries only the GET and retains its original manual plan ID',async()=>{
  const {createParticipationActions}=await view,stored=response();let writes=0,failRead=true;
  stored.result.manual.plans=[{id:frozenId}];
  const session=createParticipationActions({requestId:()=> 'one-request',write:async()=>{writes++;return {ok:true,result:{recordId:frozenId}};},
    read:async()=>{if(failRead)throw Error('readback-failed');return stored;}});
  const input={action:'freeze',candidateKey:'candidate-1',shares:200};
  await assert.rejects(session.submit(input,4),/readback-failed/);failRead=false;
  const saved=await session.submit(input,4);assert.equal(writes,1);assert.equal(saved.recordId,frozenId);
});

test('position preference save requires a matching persisted readback',async()=>{
  const {createParticipationActions}=await view,stored=response();stored.result.monitor.positions=[{positionId:'position-1',muted:false,locked:true}];
  let sent;
  const session=createParticipationActions({requestId:()=> 'preference-1',write:async body=>{sent=body;return {ok:true};},read:async()=>stored});
  await assert.rejects(session.submit({action:'preferences',positionId:'position-1',muted:true},7),/回读不一致/);
  assert.equal(sent.expectedRevision,7);assert.equal(sent.locked,undefined,'a mute change does not overwrite lock preference');
  stored.result.monitor.positions[0].muted=true;
  assert.equal((await session.submit({action:'preferences',positionId:'position-1',muted:true},7)).snapshot.monitor.positions[0].locked,true);
});

test('research settings use monitor revision and require persisted readback before claiming saved',async()=>{
  const {createParticipationActions}=await view,stored=response();stored.result.monitor.settings={minNetRewardRisk:1.5};
  let sent,writes=0;
  const session=createParticipationActions({requestId:()=> 'settings-1',write:async body=>{sent=body;writes++;return {ok:true};},read:async()=>stored});
  const input={action:'settings',settings:{minNetRewardRisk:2}};
  await assert.rejects(session.submit(input,7),/参数与回读不一致/);
  assert.equal(sent.expectedRevision,7);assert.deepEqual(sent.settings,{minNetRewardRisk:2});
  stored.result.monitor.settings.minNetRewardRisk=2;
  await session.submit(input,7);assert.equal(writes,1,'a readback retry does not repeat an acknowledged settings write');
});

test('settings controls do not invent cost or position assumptions and keep existing unseen configuration',async t=>{
  dom(t);const {renderParticipationLifecycle}=await view,stored=response(),writes=[];
  stored.result.monitor.settings={minNetRewardRisk:1.8,customFutureField:'preserve'};
  const node=renderParticipationLifecycle({role:'edit',api:async(path,options)=>{
    if(options?.method==='POST'){
      writes.push(clone(options.body));Object.assign(stored.result.monitor.settings,options.body.settings);
      stored.result.monitor.settingsHistory=[{at:Date.now(),before:{minNetRewardRisk:1.8},after:{minNetRewardRisk:2}}];return {ok:true};
    }return stored;
  },navigate(){}},{scope:'candidates'});await settle();
  const control=name=>all(node,x=>x.tag==='input'&&x.attrs.name===name)[0];
  assert.equal(control('lookbackBars').value,'');assert.equal(control('minNetRewardRisk').value,'1.8');
  assert.match(node.textContent,/缺少成本假设/);assert.match(node.textContent,/不会自动改动已冻结计划/);
  control('lookbackBars').value='10';await button(node,'保存计划参数').fire('click');assert.equal(writes.length,0);
  control('lookbackBars').value='';control('minNetRewardRisk').value='2';await button(node,'保存计划参数').fire('click');
  assert.equal(writes.length,1);assert.deepEqual(writes[0].settings,{minNetRewardRisk:2});assert.equal(writes[0].expectedRevision,7);
  for(const key of ['costAssumptions','shares','cash','maxPosition','customFutureField'])assert.equal(writes[0].settings[key],undefined);
  assert.equal(stored.result.monitor.settings.customFutureField,'preserve');assert.match(node.textContent,/1.8 → 2/);
});

test('research cost fields have no invented defaults and partial entries cannot be saved implicitly with calculation settings',async t=>{
  dom(t);const {renderParticipationLifecycle}=await view,stored=response(),writes=[];
  stored.result.monitor.settings={};
  const node=renderParticipationLifecycle({role:'edit',api:async(path,options)=>{
    if(options?.method==='POST'){writes.push(clone(options.body));Object.assign(stored.result.monitor.settings,options.body.settings);return {ok:true};}
    return clone(stored);
  },navigate(){}},{scope:'candidates'});await settle();
  const costs=all(node,x=>x.tag==='input'&&x.attrs.name?.startsWith('cost_'));
  assert.equal(costs.length,10);assert.ok(costs.every(input=>input.value===''));
  assert.match(node.textContent,/研究成本假设（不是个人仓位）/);assert.match(node.textContent,/不提供默认费率/);
  await button(node,'保存研究成本假设').fire('click');assert.equal(writes.length,0);
  costs.find(input=>input.attrs.name==='cost_referenceQuantity').value='1000';
  await button(node,'保存研究成本假设').fire('click');assert.equal(writes.length,0);
  assert.equal(costs.find(input=>input.attrs.name==='cost_referenceQuantity').value,'1000','failed validation retains the draft');
  all(node,x=>x.tag==='input'&&x.attrs.name==='minNetRewardRisk')[0].value='2';
  await button(node,'保存计划参数').fire('click');
  assert.equal(writes.length,1);assert.deepEqual(writes[0].settings,{minNetRewardRisk:2});
  assert.equal(stored.result.monitor.settings.costAssumptions,undefined);
});

test('cost assumptions use structural persisted readback and a differing nested fee cannot be mistaken for a successful save',async()=>{
  const {createParticipationActions}=await view,stored=response();let writes=0;
  const cost={source:'用户费用文件',knownAt:'2026-11-01T09:00:00+08:00',referenceQuantity:1000,slippageBps:0,
    feePolicy:{version:'user-cost-v1',feeBps:0,minFee:0,sellTaxBps:0,knownAt:'2026-11-01T09:00:00+08:00'}};
  stored.result.monitor.settings={costAssumptions:{...clone(cost),feePolicy:{...cost.feePolicy,minFee:1}}};
  const session=createParticipationActions({requestId:()=> 'cost_readback',write:async()=>{writes++;return {ok:true};},read:async()=>clone(stored)});
  const input={action:'settings',settings:{costAssumptions:cost}};
  await assert.rejects(session.submit(input,7),/参数与回读不一致/);
  stored.result.monitor.settings.costAssumptions=clone(cost);
  const result=await session.submit(input,7);assert.equal(writes,1);
  assert.deepEqual(result.snapshot.monitor.settings.costAssumptions,cost);
  assert.notEqual(result.snapshot.monitor.settings.costAssumptions,cost,'readback is a distinct deserialized object');
});

test('the actual cost form saves complete explicit assumptions to the real monitor store and restores them without modifying a frozen plan',async t=>{
  dom(t);const os=require('node:os'),path=require('node:path'),M=require('../src/core/manual-decision-loop');
  const P=require('../src/core/participation-plan'),{createParticipationLifecycleRuntime}=require('../src/server/participation-lifecycle-runtime');
  const f=require('./helpers/participation-plan-fixture').fixture(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-cost-form-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const journal=path.join(dir,'manual'),frozen=P.createParticipationPlan(f),writes=[];
  M.execute(journal,{action:'freeze-participation',requestId:'cost_form_frozen',expectedRevision:0,participationPlan:frozen},{now:f.now});
  const createRuntime=()=>createParticipationLifecycleRuntime({root:path.join(dir,'lifecycle'),clock:()=>f.now,isPrimary:()=>true,
    readManual:async()=>M.view(journal,{asOf:f.now})});
  const runtime=createRuntime();runtime.setSettings({settings:{lookbackBars:60},requestId:'cost_form_initial',expectedRevision:0},()=>true);
  const {renderParticipationLifecycle}=await view;
  const node=renderParticipationLifecycle({role:'edit',api:async(path,options)=>{
    if(options?.method==='POST'){writes.push(clone(options.body));const saved=runtime.setSettings(options.body,()=>true);return {ok:true,result:{revision:saved.state.revision}};}
    return JSON.parse(JSON.stringify({ok:true,result:await runtime.read()}));
  },navigate(){}},{scope:'candidates'});await settle();
  const control=name=>all(node,x=>x.tag==='input'&&x.attrs.name==='cost_'+name)[0];
  for(const [name,value] of Object.entries({referenceQuantity:'1200',slippageBps:'7.5',feeBps:'3',minFee:'5',sellTaxBps:'5',
    source:'用户提供的费率文件与滑点研究假设',version:'user-research-fee-v2',knownAt:'2999-01-01T09:00:00'}))control(name).value=value;
  const save=button(node,'保存研究成本假设');await save.fire('click');assert.equal(writes.length,0);assert.match(node.textContent,/不能留空或晚于现在/);
  control('knownAt').value='2026-11-01T09:00:00';control('feeKnownAt').value='2026-11-01T10:00:00';
  await save.fire('click');assert.equal(writes.length,0);assert.match(node.textContent,/不能早于其使用费率/);
  control('feeKnownAt').value='';await save.fire('click');assert.equal(writes.length,1);
  assert.deepEqual(Object.keys(writes[0].settings),['costAssumptions']);assert.equal(writes[0].expectedRevision,1);
  const restored=await createRuntime().read(),cost=restored.monitor.settings.costAssumptions;
  assert.equal(cost.referenceQuantity,1200);assert.equal(cost.slippageBps,7.5);assert.equal(cost.feePolicy.minFee,5);
  assert.equal(cost.knownAt,'2026-11-01T09:00:00+08:00');assert.equal(cost.feePolicy.knownAt,cost.knownAt);
  assert.equal(Object.hasOwn(cost.feePolicy,'transferBps'),false,'an omitted optional rate is not written as zero');
  assert.equal(restored.monitor.settings.lookbackBars,60);assert.equal(restored.monitor.settingsHistory.length,2);
  assert.deepEqual(restored.manual.plans[0].participationPlan,frozen);assert.equal(restored.manual.revision,1);
  assert.match(node.textContent,/已保存，服务端回读一致/);assert.match(node.textContent,/研究成本假设：参考 1200 股/);
});

test('editing explicit research costs preserves pre-existing fee metadata and only the changed settings branch is submitted',async t=>{
  dom(t);const {renderParticipationLifecycle}=await view,stored=response(),writes=[];
  stored.result.monitor.settings={lookbackBars:70,costAssumptions:{source:'已有用户成本来源',knownAt:'2026-11-01T09:00:00+08:00',referenceQuantity:600,slippageBps:5,
    feePolicy:{version:'existing-fees',feeBps:3,minFee:5,sellTaxBps:5,transferBps:.1,commissionScope:'order-day',effectiveFrom:'2026-10-01',knownAt:'2026-10-01T09:00:00+08:00'}}};
  const node=renderParticipationLifecycle({role:'edit',api:async(path,options)=>{
    if(options?.method==='POST'){writes.push(clone(options.body));Object.assign(stored.result.monitor.settings,clone(options.body.settings));return {ok:true};}
    return clone(stored);
  },navigate(){}},{scope:'candidates'});await settle();
  const control=name=>all(node,x=>x.tag==='input'&&x.attrs.name==='cost_'+name)[0];
  assert.equal(control('referenceQuantity').value,'600');assert.equal(control('feeBps').value,'3');
  await button(node,'保存研究成本假设').fire('click');assert.equal(writes.length,0,'unchanged displayed costs do not create a history entry');
  control('slippageBps').value='7';await button(node,'保存研究成本假设').fire('click');assert.equal(writes.length,1);
  const saved=writes[0].settings.costAssumptions;
  assert.equal(saved.feePolicy.commissionScope,'order-day');assert.equal(saved.feePolicy.effectiveFrom,'2026-10-01');
  assert.equal(saved.feePolicy.transferBps,.1);assert.equal(saved.feePolicy.knownAt,'2026-10-01T09:00:00+08:00');
  assert.equal(saved.referenceQuantity,600);assert.equal(saved.slippageBps,7);assert.equal(writes[0].settings.lookbackBars,undefined);
});

test('revoked identity prevents writes and prevents a private readback from being returned',async()=>{
  const {createParticipationActions}=await view;let authorized=false,writes=0;
  const session=createParticipationActions({authorized:()=>authorized,requestId:()=> 'private-1',
    write:async()=>{writes++;authorized=false;return {ok:true};},read:async()=>response()});
  await assert.rejects(session.submit({action:'preferences',positionId:'p',muted:true},7),/编辑身份/);
  assert.equal(writes,0);authorized=true;
  await assert.rejects(session.submit({action:'preferences',positionId:'p',muted:true},7),/保存期间编辑身份/);
  assert.equal(writes,1);
});

test('private panel makes no request for viewers and ignores a response after revocation',async t=>{
  dom(t);const {renderParticipationLifecycle}=await view;let calls=0;
  const viewer=renderParticipationLifecycle({role:'view',api:async()=>{calls++;return response();}});
  assert.match(viewer.textContent,/编辑权限/);assert.equal(calls,0);
  let release;const ctx={role:'edit',api:()=>new Promise(resolve=>{release=resolve;})};
  const node=renderParticipationLifecycle(ctx);ctx.role='view';
  const privateResponse=response();privateResponse.result.manual.positions=[{userConfirmed:true,name:'PRIVATE-POSITION',positionId:'p'}];
  release(privateResponse);await settle();
  assert.doesNotMatch(node.textContent,/PRIVATE-POSITION/);
});

test('only confirmed fill positions appear and missing monetary or sellable values stay unknown',async t=>{
  dom(t);const {renderParticipationLifecycle}=await view,stored=response();
  stored.result.manual.positions=[{positionId:'p1',symbol:'600000',name:'确认持仓',userConfirmed:true,quantity:100,availableToSell:null,costPrice:null,costCents:null,realizedPnlCents:null},
    {positionId:'observation',name:'观察不是真实盈利',userConfirmed:false,quantity:100,costPrice:8,realizedPnlCents:99999}];
  const node=renderParticipationLifecycle({role:'edit',api:async()=>stored,navigate(){}},{scope:'positions'});await settle();
  assert.match(node.textContent,/确认持仓/);assert.doesNotMatch(node.textContent,/观察不是真实盈利/);
  assert.match(node.textContent,/可卖数量待核对/);assert.match(node.textContent,/当前成本价未知/);assert.match(node.textContent,/已实现盈亏未知/);
  assert.equal(button(node,'静音该持仓提醒').disabled,true,'no preference is offered before the first server monitor record');
});

test('candidate freeze submits only the candidate identity and routes to the original manual plan',async t=>{
  dom(t);const {renderParticipationLifecycle,consumeParticipationManualPlan}=await view,stored=response(),writes=[],routes=[];
  stored.result.candidates=[{candidateKey:'candidate-1',code:'600000',name:'样例',stateLabel:'等待突破确认',entry:{low:9,high:10,noChase:10},risk:{initialStop:8},missing:[]}];
  const node=renderParticipationLifecycle({role:'edit',api:async(path,options)=>{
    assert.equal(path,'/api/participation-lifecycle');
    if(options?.method==='POST'){writes.push(options.body);stored.result.manual.plans=[{id:frozenId}];return {ok:true,result:{recordId:frozenId}};}
    return stored;},navigate:(...route)=>routes.push(route),selectStock(){}},{scope:'candidates'});
  await settle();await button(node,'保存此版本计划').fire('click');
  assert.equal(writes.length,1);assert.equal(writes[0].expectedRevision,4);assert.equal(writes[0].candidateKey,'candidate-1');
  for(const key of ['entry','price','stop','participationPlan','shares'])assert.equal(writes[0][key],undefined);
  assert.deepEqual(routes,[['assets','closure']]);assert.equal(consumeParticipationManualPlan(),frozenId);
});

test('revision requires an original same-strategy plan and reason, saves server candidate identity, and opens the original manual record',async t=>{
  dom(t);const {renderParticipationLifecycle,consumeParticipationManualPlan}=await view,stored=response(),writes=[],routes=[];
  const oldPlan={planId:'business-original',planVersion:1,code:'600000',strategyId:'structure',strategyName:'结构策略',termsHash:'old-terms',entry:{low:9,high:10,noChase:10},risk:{initialStop:8}};
  const candidate={candidateKey:'candidate-1',planId:'business-candidate',planVersion:3,code:'600000',name:'样例',signalId:'signal-new',strategyId:'structure',strategyName:'结构策略',entry:{low:9,high:9.8,noChase:9.8},risk:{initialStop:8.2}};
  const revisedEvent='b'.repeat(64),row={id:frozenId,symbol:'600000',name:'样例',participationPlan:oldPlan,planVersions:[{recordId:frozenId,reason:'首次冻结',plan:oldPlan}]};
  stored.result.candidates=[candidate];stored.result.manual.plans=[row,{id:'unrelated',symbol:'600000',participationPlan:{...oldPlan,strategyId:'another-strategy'}}];
  const node=renderParticipationLifecycle({role:'edit',api:async(path,options)=>{
    if(options?.method==='POST'){
      writes.push(clone(options.body));
      const next={...candidate,planId:oldPlan.planId,planVersion:2,termsHash:'new-terms',revision:{previousVersion:1,reason:options.body.reason,
        sourceCandidatePlanId:candidate.planId,sourceCandidateVersion:candidate.planVersion}};
      row.participationPlan=next;row.planVersions.push({recordId:revisedEvent,reason:options.body.reason,plan:next});
      return {ok:true,result:{recordId:revisedEvent}};
    }return stored;
  },navigate:(...route)=>routes.push(route)},{scope:'candidates'});await settle();
  const select=all(node,x=>x.tag==='select'&&x.attrs.name==='revisePlan')[0];
  assert.deepEqual(select.children.map(option=>option.value),['',frozenId]);
  const save=button(node,'保存新版本（按此候选）');await save.fire('click');assert.equal(writes.length,0);
  select.value=frozenId;await select.fire('change');assert.match(node.textContent,/1 → 2/);
  const reason=all(node,x=>x.tag==='textarea'&&x.attrs.name==='revisionReason')[0];reason.value='太短';await save.fire('click');assert.equal(writes.length,0);
  reason.value='结构证据更新，收紧参与上限';await save.fire('click');
  assert.equal(writes.length,1);assert.equal(writes[0].action,'revise');assert.equal(writes[0].planId,frozenId);assert.equal(writes[0].expectedRevision,4);
  assert.deepEqual(Object.keys(writes[0]).sort(),['action','candidateKey','expectedRevision','planId','reason','requestId']);
  assert.deepEqual(routes,[['assets','closure']]);assert.equal(consumeParticipationManualPlan(),frozenId,'route uses manual plan id, not the new revision event id');
});

test('a revision is not reported saved until its exact revision event, reason and current version read back',async()=>{
  const {createParticipationActions}=await view,stored=response(),eventId='b'.repeat(64);let writes=0;
  const plan={planId:'business-old',planVersion:1,termsHash:'old'},row={id:frozenId,participationPlan:plan,planVersions:[]};stored.result.manual.plans=[row];
  const session=createParticipationActions({requestId:()=> 'revision-readback',write:async()=>{writes++;return {ok:true,result:{recordId:eventId}};},read:async()=>stored});
  const input={action:'revise',candidateKey:'candidate-1',planId:frozenId,reason:'核验结构后收紧风险'},expected={previousVersion:1,candidatePlanId:'candidate-business',candidateVersion:2};
  await assert.rejects(session.submit(input,4,expected),/新版本与服务端/);
  const next={planId:plan.planId,planVersion:2,termsHash:'next',revision:{previousVersion:1,reason:input.reason,sourceCandidatePlanId:'candidate-business',sourceCandidateVersion:2}};
  row.planVersions.push({recordId:eventId,reason:input.reason,plan:next});
  await assert.rejects(session.submit(input,4,expected),/已出现后续版本/);
  row.participationPlan=next;await session.submit(input,4,expected);assert.equal(writes,1);
});

test('explicit user withdrawal keeps its identity on uncertain retry and never sends a forged strategy source',async t=>{
  dom(t);const {renderParticipationLifecycle}=await view,stored=response(),writes=[];let fail=true;
  const candidate={candidateKey:'candidate-1',planId:'business-1',planVersion:1,signalId:'signal-1',code:'600000',name:'样例',state:'wait-pullback',stateLabel:'等待回调'};
  stored.result.candidates=[candidate];
  const node=renderParticipationLifecycle({role:'edit',api:async(path,options)=>{
    if(options?.method==='POST'){
      writes.push(clone(options.body));if(fail)throw Error('network timeout');
      stored.result.monitor.signalUpdates={'signal-1':{signalId:'signal-1',status:'withdrawn',source:'authenticated-user-plan-withdrawal',
        reason:options.body.reason,evidence:[{requestId:options.body.requestId}]}};return {ok:true};
    }return stored;
  },navigate(){}},{scope:'candidates'});await settle();
  const withdraw=button(node,'保存我的撤回');await withdraw.fire('click');assert.equal(writes.length,0);
  const reason=all(node,x=>x.tag==='textarea'&&x.attrs.name==='withdrawReason')[0];reason.value='个人风险预算已变化';
  await withdraw.fire('click');assert.equal(writes.length,1);assert.equal(reason.value,'个人风险预算已变化');
  assert.match(node.textContent,/当前输入保留/);fail=false;await withdraw.fire('click');
  assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);assert.equal(writes[1].expectedRevision,7);
  assert.deepEqual(Object.keys(writes[1]).sort(),['action','candidateKey','expectedRevision','reason','requestId']);
  assert.match(node.textContent,/用户本人已撤回/);assert.match(node.textContent,/计划失效/);
  assert.match(node.textContent,/策略研究方的原始信号来源仍单独保留/);
});

test('another source or another withdrawal request cannot satisfy this users persisted withdrawal readback',async()=>{
  const {createParticipationActions}=await view,stored=response();let writes=0;
  const input={action:'withdraw-plan',candidateKey:'candidate-1',reason:'不再参与该信号'},expected={signalId:'signal-1'};
  const signal={signalId:'signal-1',status:'withdrawn',source:'strategy-engine',reason:input.reason,evidence:[{requestId:'withdraw-1'}]};
  stored.result.monitor.signalUpdates={'signal-1':signal};
  const session=createParticipationActions({requestId:()=> 'withdraw-1',write:async()=>{writes++;return {ok:true};},read:async()=>stored});
  await assert.rejects(session.submit(input,7,expected),/本次用户撤回/);
  signal.source='authenticated-user-plan-withdrawal';signal.evidence=[{requestId:'another-request'}];
  await assert.rejects(session.submit(input,7,expected),/本次用户撤回/);
  signal.evidence=[{requestId:'withdraw-1'}];await session.submit(input,7,expected);assert.equal(writes,1);
});

test('revision and withdrawal UI readback contracts match the actual persisted manual and monitor projections',async t=>{
  const os=require('node:os'),path=require('node:path'),M=require('../src/core/manual-decision-loop');
  const P=require('../src/core/participation-plan'),{createParticipationLifecycleRuntime}=require('../src/server/participation-lifecycle-runtime');
  const f=require('./helpers/participation-plan-fixture').fixture(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-ui-real-store-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const journal=path.join(dir,'manual'),old=P.createParticipationPlan(f);
  const manualId=M.execute(journal,{action:'freeze-participation',requestId:'ui_projection_freeze',expectedRevision:0,participationPlan:old},{now:f.now}).recordId;
  const now=f.now+1000,candidate=P.createParticipationPlan({...f,now,signal:{...f.signal,signalId:'same-strategy-new-signal',dataAt:now-1},
    quote:{...f.quote,quoteAt:now,receivedAt:now}});
  const createRuntime=()=>createParticipationLifecycleRuntime({root:path.join(dir,'lifecycle'),clock:()=>now,isPrimary:()=>true,
    readManual:async()=>M.view(journal,{asOf:now}),readCandidates:()=>[candidate]});
  const runtime=createRuntime(),initial=await runtime.read(),candidateKey=initial.candidates[0].candidateKey;
  const {createParticipationActions}=await view;let sequence=0;
  const actions=createParticipationActions({requestId:()=> 'ui_projection_'+(++sequence),read:async()=>({ok:true,result:await runtime.read()}),write:async body=>{
    if(body.action==='withdraw-plan')return {ok:true,result:runtime.withdraw(body,candidate,()=>true)};
    const saved=M.view(journal,{asOf:now}).plans.find(p=>p.id===body.planId);
    const revised=P.reviseParticipationPlanFromCandidate(candidate,saved.participationPlan,{reason:body.reason,now});
    return {ok:true,result:M.execute(journal,{action:'revise-plan',planId:body.planId,reason:body.reason,requestId:body.requestId,
      expectedRevision:body.expectedRevision,participationPlan:revised},{now})};
  }});
  const changed=await actions.submit({action:'revise',candidateKey,planId:manualId,reason:'核验较晚结构信号后重新观察'},initial.manual.revision,
    {previousVersion:1,candidatePlanId:candidate.planId,candidateVersion:1});
  assert.notEqual(changed.recordId,manualId);assert.equal(changed.snapshot.manual.plans[0].participationPlan.planVersion,2);
  const withdrawn=await actions.submit({action:'withdraw-plan',candidateKey,reason:'个人风险预算变化，撤回参与'},changed.snapshot.monitor.revision,{signalId:candidate.signalId});
  assert.equal(withdrawn.snapshot.monitor.signalUpdates[candidate.signalId].source,'authenticated-user-plan-withdrawal');
  const restored=await createRuntime().read();assert.equal(restored.manual.plans[0].planVersions.length,2);
  assert.equal(restored.monitor.signalUpdates[candidate.signalId].status,'withdrawn');assert.equal(restored.candidates[0].state,'invalid');
});

test('server invalidation overrides a saved candidate label for the exact plan version',async t=>{
  dom(t);const {renderParticipationLifecycle}=await view,stored=response(),now=Date.now();
  stored.result.candidates=[{candidateKey:'candidate-1',planId:'plan-1',planVersion:1,code:'600000',name:'样例',state:'ready',stateLabel:'满足参与条件',
    quoteQuality:{quoteAt:now,canNotify:true},confirmation:{observedAt:now,satisfied:true},expiresAt:now+60000}];
  stored.result.monitor.plans=[{planId:'plan-1',planVersion:1,state:'invalid',stateLabel:'计划失效',reason:'风险线已触发，此版本须重新建立'}];
  const node=renderParticipationLifecycle({role:'edit',api:async()=>stored,navigate(){}},{scope:'candidates'});await settle();
  assert.match(node.textContent,/计划失效/);assert.match(node.textContent,/风险线已触发/);assert.doesNotMatch(node.textContent,/满足参与条件/);
});

test('local expiry clears live eligibility and valuation without fetching or destroying a user draft',async t=>{
  dom(t);let now=Date.parse('2026-11-30T10:00:00+08:00'),reads=0;const scheduled=new Map();let timerId=0;
  t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'setTimeout',fn=>{const id={id:++timerId,unref(){}};scheduled.set(id,fn);return id;});
  t.mock.method(globalThis,'clearTimeout',id=>scheduled.delete(id));
  const {renderParticipationLifecycle}=await view,stored=response();stored.result.monitor.status='observed';
  stored.result.candidates=[{candidateKey:'candidate-1',planId:'plan-1',planVersion:1,code:'600000',name:'样例',state:'ready',stateLabel:'满足参与条件',
    quoteQuality:{quoteAt:now,canNotify:true},confirmation:{observedAt:now,satisfied:true},expiresAt:now+60000}];
  stored.result.manual.positions=[{positionId:'p1',symbol:'600000',quantity:100,userConfirmed:true,costPrice:10}];
  stored.result.monitor.positions=[{positionId:'p1',quoteStatus:'current',currentQuoteAt:now,currentPrice:11,unrealizedPnlCents:10000}];
  const signal=new AbortController();t.after(()=>signal.abort());
  const node=renderParticipationLifecycle({role:'edit',signal:signal.signal,api:async()=>{reads++;return stored;},navigate(){}},{scope:'all'});await settle();
  assert.match(node.textContent,/满足参与条件/);assert.match(node.textContent,/当前观察价11.00 元/);
  const draft=all(node,x=>x.tag==='input'&&x.attrs.name==='lookbackBars')[0];draft.value='34';await node.fire('input');
  now+=15001;const [key,callback]=scheduled.entries().next().value;scheduled.delete(key);callback();
  assert.equal(reads,1);assert.equal(draft.value,'34');assert.match(node.textContent,/仅观察（监测降级）/);
  assert.match(node.textContent,/当前观察价未知（监测降级）/);assert.match(node.textContent,/持仓浮动盈亏未知（监测降级）/);
});

test('receipt confirmation needs explicit user selection and uses the specific delivery ID',async t=>{
  dom(t);const {renderParticipationLifecycle}=await view,stored=response(),writes=[];
  stored.result.monitor.deliveries=[{deliveryId:'delivery-1',status:'gateway-accepted',eventId:'risk-1'}];
  const node=renderParticipationLifecycle({role:'edit',api:async(path,options)=>{
    if(options?.method==='POST'){writes.push(options.body);stored.result.monitor.deliveries[0].status='receiver-confirmed';return {ok:true};}return stored;
  },navigate(){}},{scope:'positions'});await settle();
  const confirm=button(node,'保存我的接收确认');await confirm.fire('click');assert.equal(writes.length,0);
  all(node,x=>x.tag==='input'&&x.attrs.name==='received')[0].checked=true;await confirm.fire('click');
  assert.equal(writes.length,1);assert.equal(writes[0].action,'confirm-received');assert.equal(writes[0].deliveryId,'delivery-1');
  assert.equal(writes[0].confirmed,true);
  assert.equal(writes[0].requestId,undefined,'receiver receipt uses its explicit receiptId, matching the HTTP allowlist');
  assert.match(node.textContent,/用户已确认收到/);
});

test('delivery reservation has a reservation time and cannot masquerade as confirmed queue admission or receipt',async t=>{
  dom(t);const {renderParticipationLifecycle}=await view,stored=response(),now=Date.now();
  stored.result.monitor.deliveries=[{deliveryId:'reserved-1',status:'reserved',eventId:'risk-1',reservedAt:now,queuedAt:null,queueAdmittedAt:null},
    {deliveryId:'queued-1',status:'queued',eventId:'risk-2',reservedAt:now-1000,queuedAt:now,queueAdmittedAt:now}];
  const node=renderParticipationLifecycle({role:'edit',api:async()=>stored,navigate(){}},{scope:'positions'});await settle();
  const reserved=all(node,x=>x.attrs['data-lifecycle-delivery']==='reserved-1')[0],queued=all(node,x=>x.attrs['data-lifecycle-delivery']==='queued-1')[0];
  assert.match(reserved.textContent,/已预留，尚未确认入队/);assert.match(reserved.textContent,/预留时间/);assert.doesNotMatch(reserved.textContent,/入队时间/);
  assert.match(queued.textContent,/已确认入队/);assert.match(queued.textContent,/入队时间/);
  assert.equal(button(node,'保存我的接收确认'),undefined);
});

test('an outdated cross-plan review remains historical and cannot be used to propose or validate a new candidate',async t=>{
  dom(t);
  const {renderManualLoop}=await import(pathToFileURL(require.resolve('../public/nova/manual-loop.js')).href);
  const {h,button:action,field,note:notice,section:panel,table}=await import(pathToFileURL(require.resolve('../public/nova/ui.js')).href);
  const p={id:'manual-1',symbol:'600000',name:'样例',frozenAt:Date.now(),status:'review-outdated',shares:null,limitPriceUnits:null,
    risk:{policy:{},reason:'保留原风控'},roles:{selection:[],regime:'unknown'},totals:{quantity:0,buyCents:10000,sellCents:11000,netPnlCents:1000,deviations:[]},
    fills:[],reconciliation:{matched:true},reconciliationCurrent:false,reviewCurrent:false,history:[],
    review:{id:'old-review',recordedAt:Date.now(),note:'旧结论',result:{netPnlCents:1000,outcome:'closed-user-reconciled'}},
    candidates:[{reviewId:'old-review',hypothesis:'旧假设',protocol:{holdoutEnd:'2026-12-31'}}]};
  const loop={revision:1,summary:{frozen:1,notExecuted:0,reviewed:0},plans:[p]};
  const ui={el:h,action,panel,field,notice,input:(name,value,type,attrs)=>h('input',{name,value,type,...attrs}),
    select:(name,choices,value)=>h('select',{name,value},choices.map(([key,label])=>h('option',{value:key},label))),
    table:(columns,rows)=>table(columns.map(([label,value])=>({label,value})),rows),
    privateView:()=>notice('需编辑身份'),request:async()=>({result:loop}),
    form:(title,description,fields,label)=>panel(title,description,fields,action(label,()=>{})),
    asyncRegion:(ctx,read,paint)=>{const host=h('div');void read().then(value=>host.append(paint(value,async()=>{})));return host;}};
  const node=renderManualLoop({role:'edit'},ui);await settle();
  assert.match(node.textContent,/原复盘依据已变化，请重开核对/);assert.match(node.textContent,/历史复盘/);
  assert.match(node.textContent,/原对账依据已有变化/);assert.match(node.textContent,/候选失效/);
  assert.equal(button(node,'冻结候选与协议'),undefined);assert.equal(button(node,'运行冻结验证'),undefined);
  assert.ok(button(node,'追加重开记录'));
});

test('original plan, holdings and manual execution routes import the lifecycle panel and preserve old entry points',()=>{
  const operations=fs.readFileSync(require.resolve('../public/nova/operations.js'),'utf8');
  const market=fs.readFileSync(require.resolve('../public/nova/market.js'),'utf8');
  const manual=fs.readFileSync(require.resolve('../public/nova/manual-loop.js'),'utf8');
  assert.match(operations,/renderParticipationLifecycle\(ctx,\{scope:'positions'\}\)/);
  assert.match(operations,/renderParticipationLifecycle\(ctx,\{scope:'plans'\}\)/);
  assert.match(operations,/renderManualLoop\(ctx/);assert.match(operations,/request\(ctx,'\/api\/holdings\?view=declared'\)/);
  const server=fs.readFileSync(require.resolve('../server.js'),'utf8');
  const start=server.indexOf("if (p === '/api/holdings' && req.method === 'GET')");
  const end=server.indexOf("if (p === '/api/holdings' && req.method === 'POST')",start);
  assert.ok(start>=0&&end>start);
  const read=server.slice(start,end);
  assert.ok(read.includes("HD.readForDisplay({waitForValuation:u.searchParams.get('view')!=='declared'})"));
  assert.ok(read.includes('const version=HD.declarationRevision()'));
  assert.ok(read.includes('...r,declarationRevision:version'));
  const holdings=fs.readFileSync(require.resolve('../holdings.js'),'utf8');
  assert.match(holdings,/waitForValuation\s*\?\s*await compute\(\)\s*:\s*await Promise\.race\(\[\s*compute\(\)/);
  assert.match(market,/sub==='plans'.*renderParticipationLifecycle\(ctx,\{scope:'candidates'\}\)/);
  assert.match(manual,/endpoint = '\/api\/research\/manual-loop'/);assert.match(manual,/onParticipationManualPlan/);
  assert.doesNotMatch(fs.readFileSync(require.resolve('../public/nova/participation-lifecycle.js'),'utf8'),/innerHTML|localStorage|sessionStorage|setInterval/);
});

test('native holdings show independently sourced passive estimates only in the editor view',async t=>{
  dom(t);
  const {renderOperations}=await import(pathToFileURL(require.resolve('../public/nova/operations.js')).href);
  const route={view:'assets',sub:'holdings'};
  const endpoint='/api/holdings?view=declared';
  const observedAt=Date.parse('2026-11-30T10:02:00+08:00');
  const observation={code:'600000',source:'ths',fundsMethod:'vendor-active-order-estimate',
    netAmt:0,activePct:null,providerTradeDate:'2026-11-30',providerUpdatedAt:observedAt,
    providerTimePrecision:'minute',retrievedAt:observedAt+12000,sourceTimestamp:null,canNotify:false,canTrade:false};
  const items=[
    {code:'600000',name:'零额估算',mainIn:800000,proxy:true,activeOrderObservation:observation},
    {code:'600001',name:'主力零额',mainIn:0,activeOrderObservation:observation},
    {code:'600002',name:'旧估算口径',mainIn:900000,fundsQuality:{mode:'vendor-active-order-estimate'}},
    {code:'600003',name:'净卖观察',mainIn:null,activeOrderObservation:{...observation,code:'600003',
      netAmt:-1200,activePct:0,providerTimePrecision:'second',providerUpdatedAt:observedAt+8000}},
  ];
  const calls=[];
  const ctx={workspaceNavigation:true,api:async(path,options)=>{
    calls.push([path,options?.method||'GET']);
    if(path===endpoint)return {ok:true,items,declarationRevision:'b'.repeat(64)};
    assert.equal(path,'/api/participation-lifecycle');
    return response();
  }};
  const viewer=renderOperations(route,{...ctx,role:'view'});
  await settle();
  assert.deepEqual(calls,[]);
  assert.match(viewer.textContent,/私人工作区/);
  assert.doesNotMatch(viewer.textContent,/同花顺|零额估算/);

  const unversioned=renderOperations(route,{...ctx,role:'edit',
    api:async path=>path===endpoint?{ok:true,items}:response()});
  await settle();
  assert.match(unversioned.textContent,/未取得账户版本，暂不能修改/);
  assert.equal(all(unversioned,node=>node.attrs['data-holding-code']!=null).length,0);

  const editor=renderOperations(route,{...ctx,role:'edit'});
  await settle();
  assert.deepEqual(calls.sort(),[[endpoint,'GET'],['/api/participation-lifecycle','GET']]);
  const card=code=>all(editor,node=>node.attrs['data-holding-code']===code)[0];
  const active=code=>all(card(code),node=>Object.hasOwn(node.attrs,'data-holding-active-orders'))[0].textContent;
  const main=code=>all(card(code),node=>node.tag==='dt'&&node.textContent==='主力净额')[0];
  const mainValue=code=>all(card(code),node=>node.children.includes(main(code)))[0].children[1].textContent;
  assert.equal(mainValue('600000'),'未知');
  assert.match(active('600000'),/同花顺主动买卖估算.*主动净买额 ¥ 0\.00.*主动净买占比 未知/);
  assert.match(active('600000'),/仅供观察.*交易日 2026-11-30.*来源更新 .*10:02 · 系统接收 .*10:02:12/);
  assert.equal(mainValue('600001'),'¥ 0.00');
  assert.match(active('600001'),/暂无可核对的估算/);
  assert.equal(mainValue('600002'),'未知');
  assert.match(active('600002'),/暂无可核对的估算/);
  assert.match(active('600003'),/主动净买额 ¥ -1,200\.00.*主动净买占比 0\.00%/);
  assert.match(active('600003'),/来源更新 .*10:02:08/);
});
