'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Module=require('node:module'),fs=require('node:fs'),path=require('node:path');
const {digest}=require('../src/core/research-workspace-store');
const dedupAudit=require('../src/core/notification-dedup-audit');
const lifecycle=require('../src/core/risk-alert-lifecycle');
const equityEvidence=require('../src/core/account-equity-evidence');
const riskWorkbench=require('../src/core/risk-workbench');
const {aShareCalendarDate}=require('../src/core/a-share-calendar');

const RUNTIME=require.resolve('../src/server/risk-workbench-runtime');
const SOURCE=fs.readFileSync(RUNTIME,'utf8');
const now=Date.parse('2026-12-15T10:00:00+08:00');
const EPOCH='original-ledger-period-1';
const UNKNOWN_REASONS=['NOTIFICATION_DEDUP_AUDIT_VIEW_UNAVAILABLE','NOTIFICATION_DEDUP_AUDIT_ROWS_UNAVAILABLE',
  'NOTIFICATION_DEDUP_AUDIT_UNAVAILABLE','NOTIFICATION_DEDUP_AUDIT_CONTRACT_INVALID',
  'NOTIFICATION_DEDUP_AUDIT_SUMMARY_INVALID','NOTIFICATION_DEDUP_AUDIT_VERDICT_INVALID'];
// Measured on HEAD 9ac1290 with the same stubs: the projection must not add a
// single clock sample, reader call, authority check or outbound request.
const BASE_CALLS={readBook:1,readQuotes:1,readResearch:1,readPlans:1,readObservations:1,
  readAutomaticPolicy:1,readOriginalExitChecks:1,readMarket:1,readSystem:1,readStrategy:1,
  isPrimary:2,privateReady:1,session:1};
const BASE_RUNTIME_KEYS=['lastObservedAt','lastAttemptAt','running','attemptSequence','completedSequence',
  'lastError','accountErrors','accountChecks','privateChannel','readOnly','plansObservedAt',
  'observationsReadAt','notificationSource'];

function lifecycleRow(i,bound=true){
  const eventId=digest(['wb88-event',i]);
  return {eventId,kind:i===0?'first-seen':'escalated',eventRecordedAt:now-10000+i*1000,
    status:bound?'queued':'not-queued',deliveryId:bound?digest([eventId,'private-original-queue']):null,
    reservedAt:bound?now-9000+i*1000:null,reservationDelayMs:1000};
}
const viewOf=rows=>({schemaVersion:1,accountId:'pool',accountEpoch:EPOCH,revision:1,updatedAt:now,
  groups:[{rootCauseId:'quote:600001',events:[],notificationReview:{rows}}],canTrade:false});
const rowsOf=alertView=>alertView.groups.flatMap(group=>group.notificationReview.rows);

// Pure-JS harness: compile the runtime source with stubbed constructors/builders
// so no 0700/fsync/symlink/lock environment gate is involved. Every reader is a
// counter, which makes a second read or a new request directly observable.
function compile(source){
  const m=new Module(RUNTIME,module);
  m.filename=RUNTIME;m.paths=Module._nodeModulePaths(path.dirname(RUNTIME));
  m._compile(source,RUNTIME);
  return m.exports.createRiskWorkbenchRuntime;
}
function harness(state){
  const original=Module._load;
  Module._load=function(request,parent,isMain){
    if(parent&&parent.filename===RUNTIME){
      if(request==='../core/risk-alert-lifecycle')return {...lifecycle,
        createRiskAlertLifecycle:()=>({read:input=>{state.lifecycleReads.push(input);return state.alertView;}})};
      if(request==='../core/account-equity-evidence')return {...equityEvidence,
        createAccountEquityEvidenceStore:()=>({read:()=>{state.equityStoreReads++;return null;}}),
        buildAccountEquityEvidence:()=>state.equity};
      if(request==='../core/risk-workbench')return {...riskWorkbench,
        buildRiskWorkbench:input=>{state.buildInputs.push(input);return state.report;},
        filterRiskWorkbench:(report,code)=>{state.filterCalls.push({report,code});
          return riskWorkbench.filterRiskWorkbench(report,code);}};
    }
    return original.apply(this,arguments);
  };
  return ()=>{Module._load=original;};
}
function stateOf({alertView=viewOf([lifecycleRow(0),lifecycleRow(1),lifecycleRow(2,false)]),code=null,actor=null}={}){
  const state={alertView,code,actor,calls:{},lifecycleReads:[],buildInputs:[],filterCalls:[],
    clockCalls:0,equityStoreReads:0,equity:{accountEpoch:EPOCH,status:'unknown',positions:[]},
    report:{risks:[],summary:{},actions:null,runtime:null}};
  const calls=state.calls,bump=name=>(...args)=>{calls[name]=(calls[name]||0)+1;return args;};
  state.options={root:path.join(__dirname,'..','__risk_runtime_no_fs_root__'),
    clock:()=>{state.clockCalls++;return now;},
    isPrimary:()=>{bump('isPrimary')();return true;},
    readBook:()=>{bump('readBook')();return null;},
    readQuotes:()=>{bump('readQuotes')();return {};},
    readResearch:()=>{bump('readResearch')();return {};},
    readPlans:async()=>{bump('readPlans')();return {ok:true,state:{plans:[]}};},
    readObservations:async()=>{bump('readObservations')();return {records:[],alerts:[],day:aShareCalendarDate(now)};},
    readAutomaticPolicy:()=>{bump('readAutomaticPolicy')();return null;},
    readOriginalExitChecks:()=>{bump('readOriginalExitChecks')();return {};},
    readMarket:()=>{bump('readMarket')();return {};},
    readSystem:()=>{bump('readSystem')();return {};},
    readStrategy:()=>{bump('readStrategy')();return null;},
    readHistoricalQuotes:()=>{bump('readHistoricalQuotes')();return [];},
    privateReady:()=>{bump('privateReady')();return true;},
    sendPrivate:()=>{bump('sendPrivate')();return true;},
    planEnabled:()=>{bump('planEnabled')();return false;},
    session:()=>{bump('session')();return {continuous:true};},
    calendar:{isOpen:()=>true}};
  return state;
}
const run=async(state,source=SOURCE)=>{const restore=harness(state);
  try{const create=compile(source);
    return await create(state.options).read({accountId:'pool',code:state.code,actor:state.actor});}
  finally{restore();}};
function assertUnknown(block){
  assert.ok(UNKNOWN_REASONS.includes(block.reason),'verifiable reason required: '+block.reason);
  assert.equal(block.status,'unknown');
  assert.equal(block.schemaVersion,1);
  assert.equal(block.kind,'notification-dedup-audit');
  assert.equal(block.diagnosticOnly,true);
  assert.equal(block.canNotify,false);
  assert.equal(block.canTrade,false);
  assert.equal(block.cooldownCoverage,'unknown');
  assert.equal(block.verdict,'unknown');
  assert.equal(block.summary,null,'no zero-filled summary');
  assert.equal(block.rows,null,'no zero-filled rows');
}
function assertRuntimeIntact(report,state){
  assert.deepEqual(Object.keys(report.runtime).sort(),[...BASE_RUNTIME_KEYS,'notificationDedupAudit'].sort());
  assert.equal(report.runtime.notificationSource,'original-private-push-queue');
  assert.equal(report.runtime.privateChannel,'configured');
  assert.equal(report.runtime.readOnly,true);
  assert.equal(report.runtime.plansObservedAt,now);
  assert.equal(report.runtime.observationsReadAt,now);
  assert.equal(state.calls.sendPrivate,undefined,'no notification entry');
  assert.equal(state.calls.readHistoricalQuotes,undefined,'no extra read');
  assert.deepEqual(state.calls,BASE_CALLS,'no new request, read or authority check');
  assert.equal(state.clockCalls,6,'the SAME clock sample, no extra clock() calls');
}

test('源码字面接线：只读审计复用同一次 alertView 与同一 now，无第二读取或预留来源',()=>{
  const runtimeBlock=SOURCE.slice(SOURCE.indexOf('report.runtime={'),SOURCE.indexOf('return filterRiskWorkbench'));
  assert.match(runtimeBlock,/notificationDedupAudit:notificationDedupAuditReadout\(alertView,now\)/);
  assert.match(SOURCE,/const dedupAudit=require\('\.\.\/core\/notification-dedup-audit'\)/);
  assert.match(SOURCE,/dedupAudit\.auditNotificationDedup\(\{events,now\}\)/);
  const readout=SOURCE.slice(SOURCE.indexOf('function notificationDedupAuditReadout'),SOURCE.indexOf('// A timestamp from an unusable row'));
  assert.match(readout,/alertView\.groups/);
  assert.match(readout,/notificationReview\?\.rows/);
  assert.ok(!/reservedKeys|readBook|readQuotes|readPlans|readObservations|readSystem|readMarket|fetch|http|sendPrivate|reserveDelivery|clock\(\)/.test(readout),
    'the projection must not open a second reader, request or clock sample');
  assert.ok(!/fetch|https?:\/\/|sendPrivate|canTrade:\s*true|canNotify:\s*true/.test(runtimeBlock));
});

test('report.runtime 投影同一次生命周期视图上的预留去重审计，形状与枚举严格合法',async()=>{
  const state=stateOf(),alertView=state.alertView,events=rowsOf(alertView),report=await run(state);
  const audit=report.runtime.notificationDedupAudit;
  assert.ok(audit,'the risk workbench read-only view must project the reserved-dedup audit');
  assert.deepEqual(audit,dedupAudit.auditNotificationDedup({events,now}));
  assert.equal(audit.schemaVersion,1);
  assert.equal(audit.kind,'notification-dedup-audit');
  assert.equal(audit.diagnosticOnly,true);
  assert.equal(audit.canNotify,false);
  assert.equal(audit.canTrade,false);
  assert.equal(audit.cooldownCoverage,'unknown');
  assert.deepEqual(Object.keys(audit),['schemaVersion','kind','diagnosticOnly','canTrade','canNotify','cooldownCoverage','summary','rows']);
  assert.deepEqual(Object.keys(audit.summary),['inputEvents','events','invalid','reservedKeys','reservationObserved','unknown']);
  assert.deepEqual(audit.summary.reservedKeys,{supplied:null,invalid:0,duplicate:0},'no second reserved-key source was read');
  assert.equal(audit.summary.inputEvents,events.length);
  assert.equal(audit.summary.events,audit.rows.length);
  assert.equal(audit.summary.invalid,0);
  assert.equal(audit.summary.reservationObserved,2);
  assert.equal(audit.summary.unknown,1);
  assert.deepEqual(audit.rows.map(row=>row.verdict),['reservation-observed','reservation-observed','unknown']);
  assert.deepEqual(audit.rows.map(row=>row.index),[0,1,2]);
  assert.ok(audit.rows.every(row=>['unknown','reservation-observed'].includes(row.verdict)));
  assert.ok(!JSON.stringify(audit).includes('verified'),'unknown cooldown coverage is never written as verified');
  assert.ok(!JSON.stringify(report.runtime).includes('"canTrade":true')&&!JSON.stringify(report.runtime).includes('"canNotify":true'));
  assert.equal(state.buildInputs[0].alerts,alertView,'buildRiskWorkbench still receives the same lifecycle view');
  assert.equal(state.buildInputs[0].now,now);
  assertRuntimeIntact(report,state);
});

test('无预留数据时 verdict 全 unknown；无审计视图时整块未知且不补零',async()=>{
  const unbound=stateOf({alertView:viewOf([lifecycleRow(0,false),lifecycleRow(1,false)])});
  const plain=await run(unbound),audit=plain.runtime.notificationDedupAudit;
  assert.ok(audit.rows.every(row=>row.verdict==='unknown'));
  assert.equal(audit.summary.reservationObserved,0);
  assert.equal(audit.summary.unknown,2);
  assert.equal(audit.summary.reservedKeys.supplied,null);
  assert.equal(audit.cooldownCoverage,'unknown');
  assert.equal(audit.canNotify,false);
  assert.equal(audit.canTrade,false);
  assertRuntimeIntact(plain,unbound);
  const empty=stateOf({alertView:viewOf([])}),emptyReport=await run(empty);
  assert.deepEqual(emptyReport.runtime.notificationDedupAudit.rows,[]);
  assert.equal(emptyReport.runtime.notificationDedupAudit.summary.inputEvents,0);
  assert.equal(emptyReport.runtime.notificationDedupAudit.cooldownCoverage,'unknown');
  const noView=stateOf({alertView:null}),missing=await run(noView);
  assertUnknown(missing.runtime.notificationDedupAudit);
  assert.equal(missing.runtime.notificationDedupAudit.reason,'NOTIFICATION_DEDUP_AUDIT_VIEW_UNAVAILABLE');
  assertRuntimeIntact(missing,noView);
  const noRows=stateOf({alertView:{schemaVersion:1,groups:[{rootCauseId:'quote:600001'}]}}),broken=await run(noRows);
  assertUnknown(broken.runtime.notificationDedupAudit);
  assert.equal(broken.runtime.notificationDedupAudit.reason,'NOTIFICATION_DEDUP_AUDIT_ROWS_UNAVAILABLE');
  assertRuntimeIntact(broken,noRows);
});

test('伪造 flags/枚举/非有限值一律整块未知 + 可核原因，不生成通知或交易入口',async t=>{
  const base=dedupAudit.auditNotificationDedup({events:rowsOf(stateOf().alertView),now});
  const original=dedupAudit.auditNotificationDedup;
  let tamper=report=>report;
  t.mock.method(dedupAudit,'auditNotificationDedup',(...args)=>tamper(original(...args)));
  const s=base.summary,r=base.rows;
  const patches=[
    {diagnosticOnly:false},{canNotify:true},{canTrade:true},{cooldownCoverage:'verified'},
    {schemaVersion:2},{kind:'notification-delivery'},{status:'verified'},{status:'observed'},
    {canSend:true},{summary:{...s,reservationObserved:NaN}},{summary:{...s,unknown:Infinity}},
    {summary:{...s,inputEvents:999}},{summary:{...s,events:-1}},{summary:{...s,invalid:NaN}},
    {summary:{...s,unknown:-1}},{summary:{...s,reservedKeys:{supplied:1,invalid:0,duplicate:0}}},
    {rows:[{...r[0],verdict:'observed'}]},{rows:[{...r[2],verdict:'reservation-observed'}]},
    {rows:[{...r[0],index:NaN}]},{rows:[{...r[0],kind:'promo'}]},
    {rows:[{...r[0],verdict:'reservation-observed',index:2}]},{rows:[{},...r.slice(1)]},
    {rows:[{...r[0],key:'20261215:600000:risk:1',hypotheticalVerdict:'eligible'}]},
  ];
  for(const patch of patches){
    tamper=report=>({...report,...patch});
    const state=stateOf();
    try{
      const report=await run(state);
      assertUnknown(report.runtime.notificationDedupAudit);
      assertRuntimeIntact(report,state);
      assert.ok(!JSON.stringify(report.runtime.notificationDedupAudit).includes('verified'));
      assert.equal(report.runtime.notificationDedupAudit.rows,null,JSON.stringify(patch));
    }catch(error){throw Error(JSON.stringify(patch)+': '+error.message);}
  }
});

test('伪造视图里的非有限时点或非法绑定只能留 unknown，不能冒充已观察预留',async()=>{
  const rows=rowsOf(stateOf().alertView);
  const forged=viewOf([{...rows[0],eventRecordedAt:NaN},{...rows[1],reservedAt:Infinity},
    {...rows[2],deliveryId:digest(['forged']),reservedAt:now-8000}]);
  const state=stateOf({alertView:forged}),report=await run(state),audit=report.runtime.notificationDedupAudit;
  assert.ok(audit.rows.every(row=>row.verdict==='unknown'),'forged or non-finite inputs never become reservation-observed');
  assert.equal(audit.summary.reservationObserved,0);
  assert.equal(audit.cooldownCoverage,'unknown');
  assert.equal(audit.canNotify,false);
  assert.equal(audit.canTrade,false);
  assertRuntimeIntact(report,state);
});

test('既有 notifications.read 与 filterRiskWorkbench 合同、runtime 字段与请求数不受影响',async()=>{
  const state=stateOf({code:'600001',actor:'reviewer'}),alertView=state.alertView;
  const report=await run(state);
  assert.equal(state.lifecycleReads.length,1);
  assert.deepEqual(state.lifecycleReads[0],{accountId:'pool',accountEpoch:EPOCH,actor:'reviewer'});
  assert.equal(state.filterCalls.length,1);
  assert.equal(state.filterCalls[0].code,'600001');
  assert.equal(state.filterCalls[0].report,state.report);
  assert.equal(report.selectedCode,'600001');
  assert.equal(report.runtime,state.report.runtime,'filterRiskWorkbench keeps the original runtime object');
  assert.equal(state.buildInputs.length,1);
  assert.equal(state.buildInputs[0].alerts,alertView);
  assert.equal(state.buildInputs[0].includeOriginalReadFacts,true);
  assert.deepEqual(state.calls,{...BASE_CALLS,readHistoricalQuotes:1,isPrimary:3});
  assert.equal(state.clockCalls,6);
  const minimal={risks:[],summary:{},actions:null,runtime:{notificationDedupAudit:{status:'unknown'}}};
  assert.equal(riskWorkbench.filterRiskWorkbench(minimal,'600000').runtime,minimal.runtime);
  assert.equal(riskWorkbench.filterRiskWorkbench(minimal,null),minimal);
});
