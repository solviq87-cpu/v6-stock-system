'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {buildFinancialHealthEvidence}=require('../src/core/evolution-market-evidence');
const {createDecisionFinancialReader}=require('../src/core/decision-evidence');
const {buildDecisionCenter}=require('../src/core/decision-center');
const {commandConditionContext}=require('../src/core/command-selection-view');
const {financialFixtureRoots}=require('./helpers/financial-linkage-fixture');
const {DAY,NOW,CODE,completeFinancialExtras,archiveSelectionFinancials,completeCandidate,createSelectionFixture,readSelectionReady}=require('./helpers/financial-selection-fixture');
const health=(financials,asOf=NOW)=>buildFinancialHealthEvidence({financials,code:CODE,asOf});
const audit=result=>result.disclosures.categories.find(c=>c.id==='audit');
const own=(t)=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-financial-repair-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return financialFixtureRoots(root);};

test('A12/A21 a withdrawn typed disclosure is unknown and cannot revive the older same disclosure',()=>{
 const first=completeFinancialExtras({receivedAt:NOW-1000}).disclosures[0];
 const changes=[{withdrawn:true},{retracted:true},{revoked:true},{invalidated:true},{superseded:true},
  {sourceConflict:true},{status:'withdrawn'},{evidenceStatus:'retracted'},{withdrawnAt:NOW-100},{retracted:'true'}];
 for(const change of changes){
  const latest={...first,...change,receivedAt:NOW-100,availableAt:NOW-100,revisionId:'withdrawal'};
  for(const disclosures of [[latest],[first,latest],[latest,first]]){
   const result=health({symbol:CODE,disclosures});
   assert.equal(audit(result).status,'unknown',JSON.stringify(change));
   assert.deepEqual(audit(result).items,[]);assert.ok(result.missing.includes('审计意见'));
   assert.ok(!result.risks.some(r=>r.id==='audit'),'withdrawn opinion is not an observed risk either');
  }
  assert.equal(audit(health({symbol:CODE,disclosures:[first,latest]},NOW-500)).items[0].auditOpinion,'unmodified');
 }
});

test('A12 typed metric and valuation withdrawals suppress older values while preserving another metric',()=>{
 const first=completeFinancialExtras({receivedAt:NOW-1000});
 for(const patch of [{withdrawn:true},{retracted:true}]){
  const later=structuredClone(first);
  later.features.receivableGrowthPct={...first.features.receivableGrowthPct,...patch,receivedAt:NOW-100,availableAt:NOW-100,revisionId:'withdrawal'};
  later.valuationObservations[0]={...first.valuationObservations[0],...patch,receivedAt:NOW-100,availableAt:NOW-100,revisionId:'withdrawal'};
  const financials={symbol:CODE,versions:[{symbol:CODE,...first},{symbol:CODE,...later}]},before=JSON.stringify(financials),result=health(financials);
  assert.equal(result.metrics.find(m=>m.id==='receivableGrowthPct').value,null);
  assert.equal(result.valuation.metrics[0].value,null);
  assert.equal(result.metrics.find(m=>m.id==='inventoryGrowthPct').value,8);
  assert.equal(result.valuation.metrics[1].value,1.2);
  assert.equal(health(financials,NOW-500).valuation.metrics[0].value,12);
  assert.equal(JSON.stringify(financials),before);
 }
});

test('L18 the original verified raw reader feeds complete candidates and council with the same full financial risks',async t=>{
 const roots=own(t),first=archiveSelectionFinancials(roots,{risk:true});
 const reader=createDecisionFinancialReader({...roots,ttlMs:0}),verified=reader.read([CODE],{now:NOW});
 assert.equal(verified.byCode[CODE].datasets.period.rawHash,first.financials.datasets.period.rawHash);
 const source=JSON.stringify(verified),state=completeCandidate(verified),board=await buildDecisionCenter(state,{now:NOW}),card=board.cards[0];
 assert.equal(board.cards.length,1);assert.equal(card.plan.complete,true);assert.equal(card.fundamentalEvidence.score,100);
 const original=health(verified.byCode[CODE]);
 for(const id of ['debtAssetsPct','operatingCashToProfit','operatingCashPerShare','audit'])assert.ok(original.risks.some(r=>r.id===id));
 assert.deepEqual(card.financialHealth,original);
 assert.equal(card.financialReview.status,'risk-review');assert.equal(card.financialReview.requiresReview,true);
 assert.deepEqual(card.financialReview.risks,original.risks);
 assert.deepEqual(card.council.financialReview,card.financialReview);
 assert.deepEqual(card.factorScores.risk.financialReview,card.financialReview);
 assert.deepEqual(board.evidenceByCode[CODE].financialHealth,card.financialHealth);
 assert.match(card.council.conclusion,/财务风险待复核/);
 assert.match(card.council.views[0].evidence.at(-1).text,/原规则风险/);
 const command=commandConditionContext({candidatePool:state.pool},{day:DAY,now:NOW,financials:codes=>reader.read(codes,{now:NOW})});
 assert.deepEqual(command.financialByCode[CODE].financialReview,card.financialReview);
 assert.equal(card.financialReview.canTrade,false);assert.equal(card.financialReview.canNotify,false);
 assert.equal(card.financialReview.productionWeightsChanged,false);assert.equal(card.council.affectsExistingTradingRules,false);
 assert.equal(JSON.stringify(verified),source);
});

test('L18 original private HTTP worker updates withdrawn financial evidence and retains historical reader facts',{timeout:120000},async t=>{
 const app=await createSelectionFixture();t.after(()=>app.close());
 const original=archiveSelectionFinancials(app.roots,{risk:true});archiveSelectionFinancials(app.roots,{code:'600001'});
 const raw=path.join(app.roots.observationRoot,'source-responses',original.financials.datasets.period.rawHash+'.json'),bytes=fs.readFileSync(raw);
 const first=await readSelectionReady(app,c=>c.financialReview?.status==='risk-review');
 assert.equal(first.card.plan.complete,true);assert.equal(first.card.fundamentalEvidence.score,100);
 assert.ok(first.card.financialReview.risks.some(r=>r.id==='audit'));
 assert.equal(first.card.financialReview.evidenceHash,first.card.council.financialReview.evidenceHash);
 const readEvolution=async(asOf=app.now)=>{
  const r=await app.request('/api/research/evolution?symbol='+CODE+'&asOf='+asOf);
  assert.equal(r.status,200,r.raw);assert.equal(r.body.ok,true,r.raw);return r.body.result.market.financialHealth;
 };
 const historical=await readEvolution();assert.deepEqual(historical.risks,first.card.financialHealth.risks);
 app.advance(NOW+1000);
 const extra=completeFinancialExtras({receivedAt:app.now-1,risk:true});extra.disclosures[0].withdrawn=true;
 archiveSelectionFinancials(app.roots,{at:app.now,risk:true,extra});
 const revised=await readSelectionReady(app,c=>c.financialReview?.missing.includes('审计意见'));
 assert.equal(audit(revised.card.financialHealth).status,'unknown');assert.equal(audit(await readEvolution()).status,'unknown');
 assert.ok(!revised.card.financialReview.risks.some(r=>r.id==='audit'));
 assert.notEqual(revised.card.financialReview.evidenceHash,first.card.financialReview.evidenceHash);
 assert.deepEqual(await readEvolution(NOW),historical);
 assert.equal(revised.card.financialReview.canTrade,false);assert.equal(revised.card.financialReview.requiresOriginalExecutionGate,true);
 for(const token of ['',app.viewerToken]){
  const denied=await app.request('/api/decision-center','GET',null,token);
  if(denied.body?.ok){
   assert.deepEqual(denied.body.cards,[],'the original public projection cannot obtain a private account plan');
   for(const row of Object.values(denied.body.evidenceByCode||{})){
    assert.equal(row.financialHealth.coverage.observed,0);assert.equal(row.financialHealth.disclosures.coverage.observed,0);
    assert.deepEqual(row.financialReview.risks,[]);assert.equal(row.financialReview.status,'evidence-incomplete');
   }
  }
  assert.ok(!denied.raw.includes(original.financials.datasets.period.rawHash),'private raw identity is not exposed by public projections');
  const evolution=await app.request('/api/research/evolution?symbol='+CODE,'GET',null,token);assert.notEqual(evolution.body?.ok,true);
 }
 assert.deepEqual(fs.readFileSync(raw),bytes);
 assert.equal(fs.existsSync(path.join(app.tmp,'data/shortline-research/execution-reports')),false);
});

test('L18 complete, incomplete and risk evidence preserve original scores, plans and execution gates',async t=>{
 const roots=own(t);archiveSelectionFinancials(roots);
 const financials=createDecisionFinancialReader({...roots,ttlMs:0}).read([CODE],{now:NOW});
 const state=completeCandidate(financials),normal=(await buildDecisionCenter(state,{now:NOW})).cards[0];
 assert.equal(normal.financialReview.status,'no-rule-risk-observed');assert.equal(normal.financialReview.requiresReview,false);
 assert.deepEqual(normal.financialReview.missing,[]);assert.deepEqual(normal.financialReview.risks,[]);
 const unavailable=(await buildDecisionCenter({...state,decisionFinancials:{byCode:{},missingByCode:{[CODE]:'原档案已撤回'}}},{now:NOW})).cards[0];
 assert.equal(unavailable.financialReview.status,'evidence-incomplete');assert.equal(unavailable.fundamentalEvidence.score,null);
 assert.ok(unavailable.financialReview.missing.includes('原档案已撤回'));
 assert.equal(unavailable.decisionId,normal.decisionId);assert.deepEqual(unavailable.plan,normal.plan);
 assert.equal(unavailable.score,normal.score);assert.equal(unavailable.factorScores.risk.value,normal.factorScores.risk.value);
 for(const change of [s=>s.pool[0].quoteAt=NOW-16000,s=>s.pool[0].canTrade=false,s=>s.decisionAccountEvidence=null]){
  const blocked=structuredClone(state);change(blocked);assert.deepEqual((await buildDecisionCenter(blocked,{now:NOW})).cards,[]);
 }
 const {decisionFinancialReadout}=await import('../public/nova/decision-view.mjs');
 assert.equal(decisionFinancialReadout(normal).review,normal.financialReview);
 for(const change of [c=>c.financialReview.code='600001',c=>c.financialReview.asOf++,c=>c.council.financialReview.evidenceHash='0'.repeat(64),
  c=>c.financialHealth.code='600001',c=>c.factorScores.risk.financialReview=null]){
  const damaged=JSON.parse(JSON.stringify(normal));change(damaged);assert.equal(decisionFinancialReadout(damaged),null);
 }
});
