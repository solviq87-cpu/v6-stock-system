import test from 'node:test';
import {assert,require,factorHistory,runCompleteWorkbench} from './workbench-cost-stress-fixture.mjs';
const {buildSession,assertAppend}=require('../src/core/paper-session');
const {replayPaperAccount}=require('../src/core/paper-replay');
const {replayStrategyPortfolios,describeStrategyComparison}=require('../src/core/strategy-portfolio-lab');
const {evaluateResearchSuite}=require('../src/core/research-validation-suite');
const {tradingFees}=require('../src/core/trading-fees');

const run=history=>runCompleteWorkbench({history,includeStrategyComparison:true,includeCostStress:true});
const signal=h=>({system:'fourteen',symbol:'000001',date:h.stocks[0].bars[31].date,
 observedThrough:h.stocks[0].bars[31].date,verdict:'pass',evaluatorVersion:'fixture',provenance:'isolated/native'});
const comparison=(h,config={})=>replayStrategyPortfolios(h,[signal(h)],{config});
const purchases=report=>report.orders.filter(o=>o.side==='buy'&&o.status==='filled');
const policy={version:'single-1-percent',maxPositionPct:1};
const fees=[{version:'dated-min',effectiveFrom:'2025-01-01',feeBps:1,minFee:88,sellTaxBps:5,transferBps:1}];

test('FN096 history policy reaches the ledger, stress, paper and independent strategy entry decisions',()=>{
 const h=factorHistory();
 assert.ok(purchases(replayPaperAccount(h)).length);
 assert.ok(purchases(comparison(h).systems.fourteen).length);
 h.riskPolicy=policy;
 const before=structuredClone(h),r=run(h),portfolios=comparison(h);
 assert.deepEqual(h,before);
 assert.deepEqual(r.paper.config.riskPolicy,policy);
 assert.deepEqual(r.strategyComparison.executionEvidence.config.riskPolicy,policy);
 assert.equal(r.backtest.metrics.closedTrades,0);
 for(const scenario of r.costStress.scenarios)assert.equal(scenario.metrics.closedTrades,0);
 for(const report of [r.paper,portfolios.systems.fourteen]){
  assert.equal(purchases(report).length,0);
  const denied=report.orders.find(o=>o.reason.includes('SINGLE_POSITION_LIMIT'));
  assert.equal(denied.entryRisk.policyVersion,policy.version);
  assert.equal(denied.entryRisk.allowed,false);
  assert.ok(denied.entryRisk.exposure.single>1000);
 }
 assert.equal(r.paper.provenanceAudit.ok,true);
 assert.equal(r.paper.canTrade,false);
});

test('FN096 lower-level settings cannot erase or substitute a historical policy, fee table or capacity limit',()=>{
 const h={...factorHistory(),riskPolicy:policy,feeSchedules:fees,maxParticipationPct:2,minPriorTurnover:300};
 for(const config of [{riskPolicy:null},{riskPolicy:{...policy,maxPositionPct:100}},{feeSchedules:null},
    {feeSchedules:[{...fees[0],minFee:0}]},{maxParticipationPct:3},{minPriorTurnover:1}]){
  assert.throws(()=>replayPaperAccount(h,config),/历史/);
  assert.throws(()=>comparison(h,config),/历史/);
 }
 const p=comparison(h);
 delete p.config.riskPolicy;
 p.inputFingerprints.config=require('node:crypto').createHash('sha256').update(JSON.stringify(p.config)).digest('hex');
 assert.throws(()=>describeStrategyComparison(h,{signals:[signal(h)]},p),/历史/);
});

test('FN096 independently check reported volume units, prior turnover and dated commissions on each fill',()=>{
 for(const control of [{minPriorTurnover:1e10},{maxParticipationPct:.001}]){
  const h={...factorHistory(),...control};
  for(const report of [replayPaperAccount(h),comparison(h).systems.fourteen]){
   assert.equal(purchases(report).length,0);
   assert.ok(report.orders.some(o=>o.side==='buy'&&o.status==='blocked'));
  }
 }
 const h={...factorHistory(),feeSchedules:fees},p=replayPaperAccount(h),c=comparison(h);
 for(const report of [p,c.systems.fourteen]){
  assert.ok(purchases(report).length);
  for(const o of report.orders.filter(o=>o.status==='filled')){
   const calculated=tradingFees({price:o.feeEvidence.gross/o.qty,quantity:o.qty,side:o.side,tradeDate:o.day||o.date,schedules:fees});
   assert.equal(o.feeEvidence.version,fees[0].version);
   assert.equal(o.fees,calculated.total);
   assert.equal(o.feeEvidence.commission,88);
  }
 }
 assert.ok(p.accountReconciliation.ok);
});

test('FN096 historical single-position sizing survives optional comparisons, cost stress and every rolling fold',()=>{
 const h={...factorHistory(.4,60),maxPositionPct:1,feeBps:3,sellTaxBps:1,slippageBps:4};
 const r=run(h);
 assert.equal(purchases(r.paper).length,0);
 assert.equal(purchases(comparison(h).systems.fourteen).length,0);
 assert.equal(r.costStress.scenarios[0].feeBps,3);
 assert.equal(r.costStress.scenarios[0].sellTaxBps,1);
 assert.equal(r.costStress.scenarios[0].slippageBps,4);
 for(const s of r.costStress.scenarios)assert.equal(s.metrics.closedTrades,0);
 const suite=evaluateResearchSuite(h,{windows:2,testDays:10,maxPositionPct:100});
 assert.equal(suite.configuration.maxPositionPct,1);
 assert.equal(suite.configuration.feeBps,3);
 assert.equal(suite.configuration.slippageBps,4);
});

test('STR08 historical entry settings stay frozen across append without rewriting stored orders',()=>{
 const previous={...factorHistory(),riskPolicy:policy,maxParticipationPct:2,slippageBps:3};
 const next={...factorHistory(.4,41),riskPolicy:{...policy},maxParticipationPct:2,slippageBps:3};
 const prior=buildSession(previous).session,copy=structuredClone(prior);
 assert.equal(buildSession(next,{},prior).session.revision,2);
 for(const changed of [{riskPolicy:null},{riskPolicy:{...policy,maxPositionPct:2}},{maxParticipationPct:3},{slippageBps:0}])
  assert.throws(()=>assertAppend(previous,{...next,...changed}),/历史/);
 assert.deepEqual(prior,copy);
});

test('FN096 self-consistent legacy risk conflicts cannot be read, appended, auto-restored or copied to a backup',t=>{
 const fs=require('node:fs'),path=require('node:path');
 const {saveSession,loadSession,recoverSession}=require('../src/core/paper-session');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'fayo-replay-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'paper.json'),history={...factorHistory(),riskPolicy:policy};
 const {session}=buildSession(history,{riskPolicy:policy});
 saveSession(file,session);
 const good=fs.readFileSync(file);
 fs.writeFileSync(file+'.bak',good);
 const altered=structuredClone(session);
 altered.report.orders[0].reason='unverified earlier policy';
 altered.reportHash=require('node:crypto').createHash('sha256').update(JSON.stringify(altered.report)).digest('hex');
 fs.writeFileSync(file,JSON.stringify(altered));
 const prior=fs.readFileSync(file),conflict=e=>e.code==='PAPER_SESSION_REPLAY_CONFLICT';
 for(const op of [()=>loadSession(file),()=>buildSession(history,session.config,altered),
  ()=>saveSession(file,session),()=>recoverSession(file),()=>recoverSession(file,{dryRun:false})]){
  assert.throws(op,conflict);
  assert.deepEqual(fs.readFileSync(file),prior);
  assert.deepEqual(fs.readFileSync(file+'.bak'),good);
 }
 fs.writeFileSync(file+'.bak',prior);
 fs.writeFileSync(file,'invalid');
 assert.throws(()=>recoverSession(file,{dryRun:false}),conflict);
 assert.equal(fs.readFileSync(file,'utf8'),'invalid');
 assert.deepEqual(fs.readdirSync(dir).filter(f=>f.includes('.corrupt.')),[]);
});
