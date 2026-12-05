'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {createDecisionCenterBackground}=require('../src/server/decision-center-background');
const {buildSystemReadiness}=require('../src/core/system-readiness');
const {fixtureProviders}=require('./helpers/function-integration-fixture.cjs');
const start=Date.parse('2026-12-01T10:00:00+08:00');
const symbol='600000';
const providers=fixtureProviders(require('../src/core/public-stock-financials').parseFinancials,()=>start);
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('original scheduler validates capture clocks, revisions, permission and current archive diagnostics',async()=>{
  const financials=await providers.fetchFinancials({symbol});
  const at=financials.datasets.period.receivedAt;
  for(const [scenario,expected] of [
    ['pending','FINANCIAL_ARCHIVE_VALIDATION_PENDING'],['conflict','FINANCIAL_ARCHIVE_CONFLICT'],
    ['staleValidation','FINANCIAL_ARCHIVE_VALIDATION_UNAVAILABLE'],['oldRevision','FINANCIAL_ARCHIVE_RECEIPT_MISMATCH'],
    ['changeRole','COLLECTION_CONTEXT_CHANGED'],['busy','COLLECTION_QUEUE_BUSY'],['workerDenied','COLLECTION_PERMISSION_DENIED'],
    ['validationQueue','FINANCIAL_ARCHIVE_QUEUE_FULL'],
  ]){
    let phase=0,authority=1,now=at,collections=0;
    const bg=createDecisionCenterBackground({clock:()=>now,session:()=>({day:'20261201',openDay:true,trading:true,minute:600}),
      getAuthorityVersion:()=>authority,isPrimary:()=>true,enabled:()=>true,candidates:()=>[symbol],
      collectFinancials:async()=>{collections++;return scenario==='busy'?{ok:false,code:'WORKSPACE_BUSY'}:
        scenario==='workerDenied'?{ok:false,httpStatus:403}:{ok:true,result:{marketContext:{financials}}};},
      readExistingFinancials:async()=>{
        phase++;
        const validation={status:'ready',asOf:now,completedAt:now,expiresAt:now+30000};
        const result={byCode:{},missingByCode:{[symbol]:'尚无已封存的原始财报回执'},validationByCode:{[symbol]:validation}};
        if(phase===1)return result;
        if(scenario==='validationQueue'){delete result.validationByCode[symbol];result.missingByCode[symbol]='原始财报校验队列已满，请稍后重试';}
        if(scenario==='pending')validation.status='pending';
        if(scenario==='conflict')result.missingByCode[symbol]='相同时点的财报档案冲突';
        if(scenario==='staleValidation')validation.asOf=now-1;
        if(scenario==='oldRevision'){
          result.byCode[symbol]=structuredClone(financials);
          result.byCode[symbol].datasets.period.receivedAt--;
        }
        if(scenario==='changeRole')authority+=2;
        return result;
      }});
    const last=await bg.tick();
    assert.equal(last.reasonCode,expected,scenario);
    assert.equal(bg.status().lastSuccessAt,null);
    assert.equal(collections,1);
    const ready=background=>buildSystemReadiness({now,background}).components.find(x=>x.id==='history-financial');
    assert.deepEqual(ready(bg.status()).reasonCodes,[expected]);
    assert.ok(!['normal',...(scenario==='busy'?['missing-data']:[])].includes(ready(bg.status()).status));
    assert.ok(!ready({...bg.status(),lastAttempt:{...last,at:now-1}}).reasonCodes.includes(expected),'stale attempt diagnostics excluded');
    assert.ok(!ready({...bg.status(),lastResult:{...last,reasonCode:'PRIVATE_TEXT'}}).reasonCodes.includes('PRIVATE_TEXT'));
  }
});

test('an outstanding original capture follows delayed validation, withdrawal and repair without collecting again',async()=>{
  const {rawEvidence,...financials}=await providers.fetchFinancials({symbol});
  let now=start,phase='missing',calls=0;
  const bg=createDecisionCenterBackground({clock:()=>now,session:()=>({day:'20261201',openDay:true,trading:true,minute:600}),
    enabled:()=>true,isPrimary:()=>true,candidates:()=>[symbol],readExistingFinancials:async()=>{
      const ready={status:phase==='pending'?'pending':'ready',asOf:now,completedAt:now,expiresAt:now+30000};
      return {validationByCode:{[symbol]:ready},byCode:phase==='verified'?{[symbol]:financials}:{},
        missingByCode:phase==='verified'?{}:{[symbol]:phase==='missing'?'尚无已封存的原始财报回执':'原始财报响应未通过完整性校验'}};
    },collectFinancials:async()=>{calls++;phase='pending';return {ok:true,result:{marketContext:{financials}}};}});
  await bg.tick();
  assert.equal(bg.status().lastResult.reasonCode,'FINANCIAL_ARCHIVE_VALIDATION_PENDING');
  for(const [next,expected] of [['verified','normal'],['withdrawn','failed'],['verified','normal']]){
    now+=60000;phase=next;
    await bg.tick();
    const state=bg.status(),component=buildSystemReadiness({now,background:state}).components.find(x=>x.id==='history-financial');
    assert.equal(component.status,expected,next);assert.equal(state.lastResult.archiveRecheckedAt,now);
    assert.equal(state.lastAttempt.at,start,'a validation is not a new supplier capture');
  }
  assert.equal(calls,1);
});

test('native background, raw archive worker and original HTTP decision agree after successful and damaged captures',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-loop-clock-')),clock=path.join(dir,'clock');
  fs.writeFileSync(clock,String(start));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=path.resolve(__dirname,'..');
  const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
  const source=fs.readFileSync(path.join(root,'server.js'),'utf8');
  assert.ok(source.includes(anchor));
  // Wake the existing scheduler on demand, using a private fixture control file.
  // User GETs remain reads. No fixture route is added, even to the temporary server.
  const drive=`let fixtureTick=0;setInterval(async()=>{
    const file=path.join(__dirname,'loop-request.json');
    if(!fs.existsSync(file))return;
    const req=JSON.parse(fs.readFileSync(file));
    if(req.serial<=fixtureTick)return;fixtureTick=req.serial;
    S.candidatePool=[{code:req.symbol,name:'隔离样本',score:50}];
    try{const receipt=await decisionBackground().tick();
      fs.writeFileSync(path.join(__dirname,'loop-finished-'+req.serial+'.json'),JSON.stringify(receipt));}
    catch(e){console.error(e);}
  },50).unref();`;
  const f=await createFixture({count:0,clockFile:clock,serverSource:source.replace(anchor,drive+anchor)});
  t.after(()=>f.close());
  fs.copyFileSync(require.resolve('./helpers/function-integration-fixture.cjs'),path.join(f.tmp,'fixture-providers.cjs'));
  const archiveWorker=path.join(f.tmp,'src/core/stock-observation-research.js');
  // This wrapper controls two transport results, then delegates to the original observeStock.
  fs.appendFileSync(archiveWorker,`
    const fixtureProviders=require('../../fixture-providers.cjs').fixtureProviders(require('./public-stock-financials').parseFinancials);
    module.exports.observeStock=async(payload,opts)=>{
      const result=await observeStock(payload,{...opts,...fixtureProviders});
      const damage=require('node:fs').existsSync(require('node:path').join(__dirname,'../../damage-fixture'));
      if(damage&&result.marketContext?.financials){
        const hash=result.marketContext.financials.datasets.period.rawHash;
        require('node:fs').writeFileSync(require('node:path').join(opts.observationRoot,'source-responses',hash+'.json'),'damaged isolated bytes');
      }
      return result;
    };\n`);
  fs.writeFileSync(path.join(f.tmp,'config/intelligence-center.json'),JSON.stringify({enabled:true}));
  async function tick(serial,code){
    fs.writeFileSync(clock,String(start+serial*60000));
    const control=path.join(f.tmp,'loop-request.json');
    fs.writeFileSync(control+'.tmp',JSON.stringify({serial,symbol:code}));
    fs.renameSync(control+'.tmp',control);
    const done=path.join(f.tmp,'loop-finished-'+serial+'.json'),timeout=Date.now()+20000;
    while(!fs.existsSync(done)&&Date.now()<timeout)await wait(30);
    assert.ok(fs.existsSync(done),'isolated native tick completed');
    const response=await f.request('/api/system/readiness');
    assert.equal(response.status,200);
    const health=response.body.result.components.find(x=>x.id==='history-financial');
    const decision=await f.request('/api/decision-center');
    assert.equal(decision.status,200);
    assert.equal(decision.body.ok,true);
    return {receipt:JSON.parse(fs.readFileSync(done)),health,fact:decision.body.evidenceByCode?.[code]?.fundamental};
  }
  const ok=await tick(1,symbol);
  fs.writeFileSync(path.join(f.tmp,'damage-fixture'),'1');
  const damaged=await tick(2,'600001');
  for(const [name,out] of [['intact',ok],['damaged',damaged]]){
    t.diagnostic(JSON.stringify({case:name,scheduler:out.receipt?.status,health:out.health.status,
      reason:out.health.reasonCodes,score:out.fact?.score,missing:out.fact?.missing?.length}));
  }
  assert.equal(ok.receipt?.status,'collected',JSON.stringify(ok.receipt));
  assert.equal(ok.health.status,'normal');
  assert.equal(ok.fact?.score,100);
  assert.equal(ok.fact.missing.length,0);
  assert.equal(damaged.receipt?.reasonCode,'FINANCIAL_ARCHIVE_REJECTED',JSON.stringify(damaged.receipt));
  assert.equal(damaged.health.status,'failed');
  assert.deepEqual(damaged.health.reasonCodes,['FINANCIAL_ARCHIVE_REJECTED']);
  assert.equal(damaged.fact?.score,null);
});
