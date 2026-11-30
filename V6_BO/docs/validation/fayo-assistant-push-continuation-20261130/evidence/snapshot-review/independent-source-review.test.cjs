'use strict';

// Independent regression probe kept outside the repository. It executes the
// actual server snapshot/review functions, actual center, original market
// reader and original risk lifecycle. All files/accounts are disposable.
// The isolated policy allow below only reaches the new source-review layer;
// it is never a production approval, rules change or sender capability.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createRequire}=require('node:module');
const root=process.env.FAYO_AUDIT_ROOT||'/workspace/scratch/fe6b8063ab0c/fayo-push/V6_BO';
const fromRoot=createRequire(path.join(root,'server.js'));
const {createDabankeReview}=fromRoot('./src/research/dabanke-review');
const {buildAssistantCenter,buildAssistantScheduledReport}=fromRoot('./src/core/investment-assistant-center');
const {readAssistantPreferences}=fromRoot('./src/core/investment-assistant-preferences');
const {createRiskAlertLifecycle}=fromRoot('./src/core/risk-alert-lifecycle');
const {createRiskWorkbenchRuntime}=fromRoot('./src/server/risk-workbench-runtime');
const {accountEpochOf}=fromRoot('./src/core/account-equity-evidence');
const {fixture:accountFixture}=fromRoot('./tests/helpers/account-equity-fixture');
const serverSource=fs.readFileSync(path.join(root,'server.js'),'utf8');
const NOW=Date.parse('2026-11-30T11:35:00+08:00'),DAY='2026-11-30',CLOSE_DAY='2026-11-27';
const CLOSE_AT=Date.parse(CLOSE_DAY+'T15:00:00+08:00');
const PLAN={key:'noon',day:DAY,dueAt:NOW,expiresAt:NOW+300000};

function actual(name,deps){
  const start=serverSource.indexOf('function '+name+'('),end=serverSource.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start,'actual server function '+name);
  return new Function(...Object.keys(deps),serverSource.slice(start,end)+'\nreturn '+name+';')(...Object.values(deps));
}
function report(){
  const distribution={kind:'market-distribution',scope:'沪深京 A 股（含 ST）',source:'打板客收盘涨跌分布',day:CLOSE_DAY,
    quoteAt:CLOSE_AT,knownAt:CLOSE_AT+60000,total:5000,observed:4500,adv:2500,dec:1500,flat:500,upLimit:100,downLimit:50,
    buckets:{limit_up:100,over_7:200,up_5_7:300,up_3_5:400,up_0_3:1500,flat:500,
      limit_down:50,below_7:100,down_5_7:200,down_3_5:300,down_0_3:850}};
  return {version:1,day:CLOSE_DAY,mode:'收盘',knownAt:distribution.knownAt,revision:'a'.repeat(16),
    index:{day:CLOSE_DAY,knownAt:distribution.knownAt,distribution}};
}
function harness({reader,riskRuntime=null}={}){
  const prefs=readAssistantPreferences({enabled:true});
  const deps={require:fromRoot,Date,S:{candidatePool:[],sectors:[],news:{},auction:null},HD:{raw:{items:[]}},
    fastStockWatch:{read:()=>[]},taskState:()=>({}),newsDecisionAllowsItem:()=>false,
    investmentAssistantSession:at=>({day:DAY,minute:Math.floor((at+28800000)%86400000/60000),openDay:true,calendarKnown:true}),
    dabankeReview:reader,previousResearchDay:()=>CLOSE_DAY,learningOperation:null,_riskWorkbenchRuntime:riskRuntime,
    investmentAssistantPolicy:{review(event,context){return {decision:'allow',ruleVersion:'isolated-independent-source-probe',
      eventId:event.eventId,category:'B',priority:'P3',expiresAt:context.report.expiresAt,privacy:'private',reasonCodes:[]};}}};
  const snapshot=actual('investmentAssistantSnapshot',deps),review=actual('reviewInvestmentAssistantEvent',deps);
  const capture=()=>{
    const value=snapshot(NOW,prefs);
    const built=buildAssistantScheduledReport(PLAN,{...value.input,preferences:prefs,
      subscriptionHoldings:value.holdings,subscriptionWatchlist:value.watchlist});
    assert.equal(built.ready,true,'original source contributes an actual final body');
    return built;
  };
  return {capture,snapshot:()=>snapshot(NOW,prefs),review:(built,event=built.event,at=NOW)=>
    review(event,{now:at,report:PLAN,text:built.text,eventId:event.eventId})};
}
function marketFixture(t){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'independent-assistant-close-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const file=path.join(directory,CLOSE_DAY+'.json'),original=report();
  fs.writeFileSync(file,JSON.stringify(original));
  let providerRequests=0;
  const reader=createDabankeReview({directory,clock:()=>NOW,request:()=>{providerRequests++;throw Error('provider request forbidden');}});
  // Deliberately preserve an already cached close record. The new source path
  // must prove its durable record separately without changing legacy peek.
  assert.ok(reader.peek(CLOSE_DAY,'收盘'));
  const h=harness({reader});
  return {...h,reader,file,original,providerRequests:()=>providerRequests};
}
function denied(result){
  assert.equal(result.decision,'deny');
  assert.deepEqual(result.reasonCodes,['ORIGINAL_SOURCE_CHANGED_OR_UNAVAILABLE']);
}

test('the actual server rechecks an unchanged original close source without writes or provider requests',t=>{
  const h=marketFixture(t),before=fs.readFileSync(h.file),built=h.capture();
  assert.match(built.text,/涨2500.*跌1500.*平500/);
  assert.match(built.text,/2026-11-27/);
  assert.equal(h.review(built).decision,'allow');
  assert.equal(built.event.originalSourceEvidence.length,1);
  assert.equal(built.event.originalSourceEvidence[0].sourceAt,CLOSE_AT);
  assert.equal(built.authorizesDelivery,false);assert.equal(built.canTrade,false);
  assert.deepEqual(fs.readFileSync(h.file),before);assert.equal(h.providerRequests(),0);
});

test('same-revision durable close replacement invalidates the old final body while legacy cache remains intact',t=>{
  const h=marketFixture(t),built=h.capture(),replacement=structuredClone(h.original);
  const d=replacement.index.distribution;d.adv++;d.flat--;d.buckets.up_0_3++;d.buckets.flat--;
  assert.equal(replacement.revision,h.original.revision);
  fs.writeFileSync(h.file,JSON.stringify(replacement));const changed=fs.readFileSync(h.file);
  assert.equal(h.reader.peek(CLOSE_DAY,'收盘').index.distribution.adv,2500,'legacy cached display remains unchanged');
  denied(h.review(built));
  const fresh=h.snapshot().input.market;
  assert.ok(fresh);assert.equal(fresh.sourceFacts.adv,2501,'a new snapshot reads the original replacement');
  assert.equal(fresh.sourceAt,CLOSE_AT,'new reads never renew source time');
  assert.notEqual(fresh.originalSourceEvidence.fingerprint,built.event.originalSourceEvidence[0].fingerprint);
  assert.deepEqual(fs.readFileSync(h.file),changed);assert.equal(h.providerRequests(),0);
});

test('deleted durable close revokes the old final body and new snapshot cannot silently fall back to cached close',t=>{
  const h=marketFixture(t),built=h.capture();fs.unlinkSync(h.file);
  assert.ok(h.reader.peek(CLOSE_DAY,'收盘'),'the stale cache is deliberately present');
  denied(h.review(built));
  const fresh=h.snapshot();assert.equal(fresh.input.market,null);
  assert.equal(buildAssistantCenter(fresh.input).cards.find(row=>row.id==='market').ready,false);
  assert.equal(fs.existsSync(h.file),false,'a read cannot recreate the deleted source');
  assert.equal(h.providerRequests(),0);
});

test('corrupt durable close is unavailable even when a clean original object remains cached',t=>{
  const h=marketFixture(t),built=h.capture();fs.writeFileSync(h.file,'{broken');
  denied(h.review(built));assert.equal(h.snapshot().input.market,null);
  assert.equal(fs.readFileSync(h.file,'utf8'),'{broken');assert.equal(h.providerRequests(),0);
});

function originalRisk(id,fact){
  return {id:'independent-risk-'+id,rootCauseId:'independent/'+id,category:'data',
    object:{type:'security',id:'600000',label:'隔离原持仓'},severity:'warning',evidenceStatus:'available',executionStatus:'blocked',
    status:'active',source:'tencent',sourceAt:NOW-1000,facts:[fact],impact:'原观察待核',restrictions:['保留原独立风险限制'],
    checks:['核对原来源'],releaseConditions:['取得同一原风险新证据'],priceDependent:true};
}
function riskFixture(t){
  const f=accountFixture(t);f.setNow(NOW);f.buy();
  const rootPath=path.join(f.root,'risk'),key={accountId:'pool',accountEpoch:accountEpochOf(f.service.read(),'pool')};
  const store=createRiskAlertLifecycle({root:path.join(rootPath,'notifications'),clock:()=>f.now,canWrite:()=>true});
  const first=originalRisk('first','第一条原风险事实'),second=originalRisk('second','第二条原风险事实');
  store.observe({...key,risks:[first,second],observedAt:NOW});
  const sideEffects={quotes:0,plans:0,sends:0};
  const runtime=createRiskWorkbenchRuntime({root:rootPath,clock:()=>f.now,isPrimary:()=>true,
    readBook:id=>{if(id!=='pool')throw Error('no second isolated account');return f.service.read();},
    readQuotes:()=>{sideEffects.quotes++;throw Error('valuation forbidden');},
    readPlans:()=>{sideEffects.plans++;throw Error('research forbidden');},
    sendPrivate:()=>{sideEffects.sends++;throw Error('sending forbidden');}});
  const h=harness({riskRuntime:runtime});
  const built=h.capture();
  assert.equal(built.event.originalSourceEvidence.length,2);
  assert.equal(built.event.sourceRefs.length,2);
  assert.deepEqual(built.event.sourceRefs[0],built.event.sourceRefs[1],'the exact ambiguity under review is present');
  assert.match(built.text,/第一条原风险事实/);assert.match(built.text,/第二条原风险事实/);assert.match(built.text,/模拟账户/);
  const secondRecord=built.event.originalSourceEvidence.find(row=>row.recordId===second.id);
  assert.ok(secondRecord);
  const missing=structuredClone(built.event);
  missing.originalSourceEvidence=missing.originalSourceEvidence.filter(row=>row.recordId!==second.id);
  return {...h,built,missing,f,store,key,second,sideEffects};
}

test('two real lifecycle risks with identical source references require both distinct receipts',t=>{
  const h=riskFixture(t);
  assert.equal(h.review(h.built).decision,'allow');
  denied(h.review(h.built,h.missing));
  const reversed=structuredClone(h.built.event);reversed.originalSourceEvidence.reverse();
  assert.equal(h.review(h.built,reversed).decision,'allow','coverage is one-to-one but not positional');
  assert.deepEqual(h.sideEffects,{quotes:0,plans:0,sends:0});
});

test('removing one same-time receipt cannot conceal a changed original lifecycle risk',t=>{
  const h=riskFixture(t);h.f.setNow(NOW+1);
  // Only the second original group changes; the first group's receipt remains
  // identical, so rejection cannot be credited to an unrelated time change.
  h.store.observe({...h.key,risks:[{...h.second,facts:['第二条原风险事实已变化']}],observedAt:NOW+1,complete:false});
  denied(h.review(h.built,h.built.event,NOW+1));
  denied(h.review(h.built,h.missing,NOW+1));
  assert.deepEqual(h.sideEffects,{quotes:0,plans:0,sends:0});
});
