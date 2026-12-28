'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');

test('original radar keeps the public batch distinct from later private observation',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-radar-scan-'));
  let now=Date.parse('2026-12-04T02:30:00Z');
  const day='2026-12-04';
  try{
    const radar=createOpportunityRadar({root,clock:()=>now});
    radar.setWork({pending:3,scope:'coalesced-original-public-input'});
    radar.observe({publicOnly:true,quotes:[{code:'600001'}]});
    now+=1000;
    radar.observe({publicOnly:false,quotes:[{code:'600002'},{code:'600003'}]});
    const r=radar.view({day,now,publicOnly:false,actor:'edit'});
    assert.equal(r.scanReceipt.received,2);
    assert.equal(radar.view({day,now,publicOnly:true}).scanReceipt.received,1);
    assert.equal(r.scanProgress.lastBatch.received,1);
    assert.equal(r.scanProgress.work.pending,3);
    assert.equal(r.scanProgress.progressPercent,null);
    assert.equal(r.scanProgress.canTrade,false);
    const historical=radar.view({day:'2026-12-03',now});
    assert.equal(historical.scanProgress.lastBatch,null);
    assert.equal(historical.scanProgress.work.pending,null);
    assert.equal(historical.system.publicWork,null);
    assert.equal(historical.status,'not-yet-observed');
    now+=15000;
    assert.equal(radar.view({day,now}).scanProgress.work.status,'pending-unconfirmed');
    assert.equal(radar.view({day,now}).status,'data-unavailable');
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('original radar publishes only same-day original listing coverage; later private reads cannot inflate it',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-radar-coverage-'));
  const {createRadarPublicationCoverage}=require('../src/core/radar-publication-coverage');
  let now=Date.parse('2026-12-04T02:30:00Z');const day='2026-12-04',at=now;
  const groups=new Map([['600001',[{code:'600001'}]],['600002',[{code:'600002'}]]]);
  const c=createRadarPublicationCoverage({receivedAt:at,snapshotVersion:'b'.repeat(64),roster:{day,receivedAt:at-1000,sha256:'a'.repeat(64),codes:new Set(['600001','600002','600003'])},groups});
  const radar=createOpportunityRadar({root,clock:()=>now});
  try{
    radar.setWork({pending:2,scope:'coalesced-original-public-input',publicationCoverage:c.receipt()});
    assert.equal(radar.view({day,now}).scanProgress.publicationCoverage.counts.pending,2);
    now+=1;c.record('600001',groups.get('600001'),'evaluated',now);
    c.record('600002',groups.get('600002'),'superseded',now);
    radar.setWork({pending:0,scope:'coalesced-original-public-input',publicationCoverage:c.receipt()});
    radar.observe({publicOnly:false,quotes:[{code:'600003'}],now});
    const v=radar.view({day,now}).scanProgress.publicationCoverage;
    assert.equal(v.evaluatedPct,33.33);assert.equal(v.counts.superseded,1);assert.equal(v.missingListed,1);assert.equal(v.fullMarketCertified,false);
    assert.equal(radar.view({day:'2026-12-03',now}).scanProgress.publicationCoverage,null);
    radar.setWork({pending:0,scope:'coalesced-original-public-input',publicationCoverage:{...c.receipt(),checkedAt:now+1}});
    assert.equal(radar.view({day,now}).scanProgress.publicationCoverage,null);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('original public runtime log excludes private batches and historical view cannot change live log',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-radar-run-log-'));
 let now=Date.parse('2026-12-04T02:30:00Z');const day='2026-12-04';
 try{
  const radar=createOpportunityRadar({root,clock:()=>now});
  radar.setWork({pending:2,scope:'coalesced-original-public-input'});
  now++;radar.observe({publicOnly:true,quotes:[{code:'600001'}]});
  now++;radar.observe({publicOnly:false,quotes:[{code:'600002'},{code:'600003'}]});
  now++;radar.setWork({pending:0,scope:'coalesced-original-public-input'});
  const events=radar.view({day,now}).scanProgress.runtimeLog;
  assert.deepEqual(events.entries.map(e=>e.kind),['queue','public-batch','queue']);
  assert.equal(events.entries[1].received,1);assert.equal(events.entries[2].pending,0);
  assert.equal(radar.view({day:'2026-12-03',now}).scanProgress.runtimeLog,null);
  assert.deepEqual(radar.view({day,now}).scanProgress.runtimeLog,events);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('six-pattern execution reaches the original public readout without leaking private batches or promoting signals',async()=>{
 const {createOpportunityEvaluator}=require('../src/strategy/opportunity-observations');
 const {createRuleChecks,createRadarRuleBatch}=require('../src/core/radar-rule-execution');
 const {scanReadout}=await import('../public/nova/radar-receipt-view.mjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-radar-six-public-'));
 let now=Date.parse('2026-12-04T02:30:00Z');const day='2026-12-04';
 const quotes=['600001','600002'].map(code=>({code,name:'原形态研究样本',price:12,pct:1,volume:100000,
  amount:3e8,turnover:5,floatCap:50e8,quoteAt:now-200,receivedAt:now,quoteSource:'tencent',
  quoteMode:'public-live-unverified',priceBasis:'unadjusted',canNotify:true,canTrade:true}));
 try{
  const evaluate=createOpportunityEvaluator({quotes,now}),checks=quotes.map(()=>createRuleChecks());
  quotes.forEach((q,i)=>evaluate(q,checks[i]));
  const batch=createRadarRuleBatch(2);batch.record(quotes[0].code,'evaluated',checks[0]);batch.record(quotes[1].code,'reused',checks[1]);
  const radar=createOpportunityRadar({root,clock:()=>now});
  radar.observe({publicOnly:true,quotes,ruleExecution:batch.finish()});
  const view=radar.view({day,now,publicOnly:true}),patterns=view.scanProgress.lastBatch.ruleExecution.patternExecution;
  assert.equal(patterns.evaluated,1);assert.equal(patterns.reused,1);assert.equal(patterns.patterns.length,6);
  assert.equal(patterns.canTrade,false);assert.equal(patterns.canNotify,false);assert.equal(view.items.length,0);
  for(const p of patterns.patterns){
   assert.equal(p.matched,0);assert.equal(p.checkedNoHit,0);assert.equal(p.notChecked,1);
   assert.equal(p.reusedNotChecked,1);assert.equal(p.reusedUnknown,0);
   assert.deepEqual(p.missingReasons,[{reason:'history-missing',evaluated:1,reused:1}]);
  }
  const text=scanReadout(view,now).join('\n');
  assert.ok(text.includes('N字反转（实验定义）'));assert.ok(text.includes('倍量过左峰（原第13条）'));
  assert.ok(text.includes('未取得原日线（实算 1 / 缓存 1）'));
  now+=1000;
  radar.observe({publicOnly:false,quotes:[{...quotes[0],code:'600003',quoteAt:now}],ruleExecution:batch.finish()});
  assert.deepEqual(radar.view({day,now,publicOnly:true}).scanProgress.lastBatch.ruleExecution.patternExecution,patterns);
  assert.equal(radar.view({day:'2026-12-03',now,publicOnly:true}).scanProgress.lastBatch,null);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
