'use strict';
// Local synthetic bars check the projection only. They are not live evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const {createAutomaticResearch}=require('../src/research/automatic-research');
const {fixture,at,dates}=require('./helpers/research-workspace-fixtures');

function setup({day=70,linked=false,publicReview,clock=()=>at(day)}={}){
 const {stock,observation}=fixture();
 const record={stock,...observation};
 const run=createAutomaticResearch({publicReview,paths:()=>({}),getDay:()=>dates[day],clock,defaultSymbol:()=>stock.symbol,
  calendar:()=>({tradeDates:dates}),readStored:(_root,_symbol,{provider})=>provider===stock.provider?record:null,
  readWorkspace:()=>null,fetchHistory:async()=>null,
  readBundle:()=>({hash:'f'.repeat(64),provider:stock.provider,symbol:stock.symbol,priceBasis:stock.priceBasis,
    decisionAt:at(70),recordedAt:at(70),observationHash:linked?observation.observationHash:'a'.repeat(64),
    sourceRefs:[{source:'test-local',sha256:'d'.repeat(64),receivedAt:at(70)}]})});
 return {run,record};
}

test('the same close observation drives family selection, system checks and evidence, without granting an independent vote',async()=>{
 const {run,record}=setup({linked:true});
 const r=await run(),s=r.synthesis;
 assert.ok(Object.isFrozen(s.evidence));
 assert.equal(s.observationHash,record.observationHash);
 assert.equal(s.inputHash,r.research36.inputHash);
 assert.equal(s.configHash,r.research36.configHash);
 assert.equal(s.tradeDate,dates[70]);
 assert.equal(s.knownAt,record.stock.bars.at(-1).knownAt);
 assert.deepEqual(s.basis,r.research36.labClose);
 assert.ok(s.basis&&s.representatives.length);
 assert.deepEqual(s.representatives.map(x=>x.id),r.research36.families.map(x=>x.selected).filter(Boolean));
 assert.equal(new Set(s.representatives.map(x=>x.family)).size,s.representatives.length);
 for(const row of s.representatives){
  const rule=r.research36.evaluations.find(x=>x.id===row.id);
  assert.deepEqual(row.checks,rule.checks);
  assert.equal(row.invalidation,rule.invalidation);
 }
 for(const group of r.systems)for(const rule of [...group.support,...group.opposition,...group.missing])
  for(const id of rule.evidenceIds)assert.ok(s.evidence.some(e=>e.id===id&&e.symbol===s.symbol&&e.receivedAt<=s.asOf));
 assert.equal(s.assessment.agreementIsIndependent,false);
 assert.equal(s.assessment.probability,null);
 assert.ok(!s.assessment.blockers.includes('原归档证据未绑定'));
 assert.ok(s.insufficient.length&&s.unmet.length);
 assert.deepEqual(s.disclosures,[]);
 assert.equal(s.canTrade,false);assert.equal(s.canNotify,false);assert.equal(s.canTrain,false);
 assert.equal((await run()).synthesis,s);
 assert.equal(run.reuseStats().decisionComputations,1);
});

test('late prior session and mismatched bundle retain the original day and uncertainty',async()=>{
 const {run}=setup({day:71}),r=await run();
 assert.equal(r.synthesis.tradeDate,dates[70]);
 assert.equal(r.synthesis.requestedDay,dates[71]);
 assert.ok(r.synthesis.assessment.blockers.includes('原归档证据未绑定'));
 assert.ok(r.synthesis.evidence.every(e=>e.bundleHash===null));
 assert.equal(r.synthesis.verifiedLive,false);
});
test('later public context invalidates only the correct current clock and does not re-date cached evidence',async()=>{
 let now=at(70);
 const {run}=setup({clock:()=>now}),old=await run();
 const report={source:'eastmoney',researchOnly:true,canTrade:false,canNotify:false,tradeDate:old.tradeDate,
  retrievedAt:++now,stockFlow:{symbol:old.symbol}};
 run.afterPublicCapture({...report,stockFlow:{symbol:'000999'}});
 assert.equal(await run(),old);
 run.afterPublicCapture({...report,retrievedAt:now+1});
 assert.equal(await run(),old);
 run.afterPublicCapture(report);
 const [a,b]=await Promise.all([run(),run()]);
 assert.equal(a.asOf,now);
 assert.equal(a,b);
 assert.equal(old.asOf,at(70));
 assert.equal(run.reuseStats().loads,2);
 assert.equal(run.reuseStats().historyAdapterCalls,0);
});
test('context arriving while loading does not let a late completion replace the new version',async()=>{
 let now=at(70);
 const {run,record}=setup({clock:()=>now});
 const first=run(record.stock.symbol);
 run.afterPublicCapture({source:'eastmoney',researchOnly:true,canTrade:false,canNotify:false,tradeDate:dates[70],
  retrievedAt:++now,stockFlow:{symbol:record.stock.symbol}});
 const later=run(record.stock.symbol);
 await first;
 const fresh=await later;
 assert.equal(fresh.asOf,now);
 assert.equal(run.reuseStats().loads,2);
 assert.equal(await run(record.stock.symbol),fresh);
});

test('an archived update isolates a failed previous load from all subsequent card readers',async()=>{
 let now=at(70),reads=0;
 const {run,record}=setup({clock:()=>now,publicReview:()=>{
  if(++reads===1)throw Error('old context unavailable');
  return null;
 }});
 const code=record.stock.symbol,old=run(code);
 const rejected=assert.rejects(old,/old context unavailable/);
 run.afterPublicCapture({source:'eastmoney',researchOnly:true,canTrade:false,canNotify:false,
  tradeDate:dates[70],retrievedAt:++now,stockFlow:{symbol:code}});
 const [a,b,c]=await Promise.all([run(code),run(code),run(code)]);
 await rejected;
 assert.equal(a,b);assert.equal(b,c);assert.equal(a.asOf,now);
 const stats=run.reuseStats();
 assert.equal(stats.loads,2);assert.equal(stats.loadFailures,1);assert.equal(stats.activeLoads,0);
 assert.equal(stats.historyAdapterCalls,0);assert.equal(stats.cachedResults,1);
});
