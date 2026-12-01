'use strict';

// Read a pinned application checkout. Each case is a separate local process.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const root = path.resolve(process.argv[2]);
const scenario = process.argv[3];
const app = name => path.join(root, 'V6_BO', name);
const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function setup(temp) {
  if (scenario === 'open-market') {
    const driver = app('scripts/benchmark-cloud-market-publication.js');
    // The "changed" mode always executes the server source in the selected checkout.
    const result = JSON.parse(execFileSync(process.execPath, [driver, '--case', 'changed'], {encoding:'utf8'}));
    return {alreadyMeasured:result};
  }
  if (scenario === 'multi-model') {
    const {fixture} = require(app('tests/helpers/adaptive-fixture.js'));
    const {runAdaptiveJob} = require(app('src/server/adaptive-research-job.js'));
    const {runPublicFactorJob} = require(app('src/server/public-factor-job.js'));
    const input = fixture(65);
    const dates = input.tradingCalendar.sessions.map(row => row.date);
    const factorInput = {schemaVersion:1, asOf:input.asOf, observedAt:input.decisionAt, tradingDates:dates,
      stocks:input.stocks.map(stock => ({symbol:stock.symbol,
        factorMetadata:{source:'synthetic-local', datasetVersion:'v1', priceAdjustment:'split-dividend-adjusted',
          volumeAdjustment:'split-adjusted', adjustmentAsOf:input.decisionAt, volumeUnit:'shares'},
        bars:stock.bars.map((bar,i)=>({...bar,complete:true,volume:100000+i*314,availableAt:bar.knownAt}))
      }))};
    return {input:[input,factorInput], run:async()=>{
      const [adaptive,factor,duplicate] = await Promise.all([
        runAdaptiveJob(input),runPublicFactorJob(factorInput),runAdaptiveJob(input)
      ]);
      assert.equal(adaptive.ok,true); assert.equal(factor.ok,true); assert.equal(duplicate.ok,false);
      assert.equal(adaptive.result.canTrade,false); assert.equal(factor.result.canTrade,false);
      const indices = Object.keys(adaptive.result.indexModels);
      assert.equal(indices.length,4);
      const factors = factor.result.observations.map(row=>row.factors.filter(x=>Number.isFinite(x.value)).length);
      assert.ok(factors.every(n=>n>0));
      return {attempted:3,completed:2,admissionRejected:1,indices,factors};
    }};
  }
  if (scenario === 'backtest' || scenario === 'learning-rows') {
    const dir = app('public/nova/shortline');
    const native = await import(pathToFileURL(path.join(dir,'backtest.mjs')).href);
    const csv = fs.readFileSync(path.join(dir,'sample-kline.csv'),'utf8');
    const catalog = JSON.parse(fs.readFileSync(path.join(dir,'catalog.json'),'utf8'));
    const bars = native.parseKCsv(csv);
    const dates = [...new Set(bars.map(b=>b.date))].sort();
    const cutoffs = dates.slice(-4);
    return {input:{csv,catalog,cutoffs}, run:async()=>{
      const counts=[], hashes=[];
      for (const cutoff of cutoffs) {
        const state={catalog,bars,market:[],corrections:[]};
        const rows=scenario==='backtest' ? native.signals(state,cutoff) : native.kLearningRows(state,cutoff,{includeTests:true});
        counts.push(rows.length); hashes.push(fingerprint(rows));
      }
      assert.ok(counts.every(n=>n>0));
      return {inputBars:bars.length,cutoffs,counts,hashes};
    }};
  }
  if (scenario === 'notice-text') {
    const journal = require(app('src/core/news-evidence-journal.js'));
    const now = Date.parse('2026-11-10T16:00:00+08:00');
    const input=Array.from({length:32},(_,i)=>({schemaVersion:1,source:'synthetic-local',
      eventId:'event-'+i,sourceRevisionId:'revision-1',kind:'original',supersedes:null,
      url:'https://example.invalid/announcement/'+i,title:'Fixture '+i,body:'Synthetic filing text '+i,
      securities:['600000'],publishedAt:now-60000,receivedAt:now,revisedAt:null}));
    return {input,run:async n=>{
      const dir=path.join(temp,'batch-'+n);
      const first=journal.appendBatch(dir,input,{now}),repeat=journal.appendBatch(dir,input,{now});
      const read=journal.query(dir,{symbol:'600000',now,limit:50});
      assert.equal(read.total,input.length); assert.equal(repeat.results.filter(x=>x.reused).length,input.length);
      return {appended:first.results.length,reused:input.length,read:read.total,headHash:read.headHash};
    }};
  }
  if (scenario === 'closing-freeze') {
    const {publish}=require(app('scripts/freeze-quant-picks.js'));
    const day='2026-11-09', at=t=>Date.parse(day+'T'+t+'+08:00'), now=at('16:04:00');
    const codes=Array.from({length:24},(_,i)=>String(600000+i));
    const market={schemaVersion:1,feed:{source:'imported',provider:'synthetic-local',datasetId:'fixture-close',priceBasis:'unadjusted'},
      asOf:day,observedAt:at('16:03:30'),calendar:['2026-11-06',day],stocks:codes.map((symbol,i)=>({symbol,corporateActions:[],
        bars:[{date:'2026-11-06',close:10+i,volume:100,suspended:false},{date:day,close:11+i,volume:200,suspended:false}]}))};
    const candidates={asOf:at('16:03:00'),board:'all',totalScanned:codes.length,count:codes.length,
      items:codes.map(code=>({code,name:'合成',hit:[{id:1,text:'条件1：合成样本'}],hitIds:[1]}))};
    const candidatesFile=path.join(temp,'candidates.json'),marketFile=path.join(temp,'market.json');
    fs.writeFileSync(candidatesFile,JSON.stringify(candidates));fs.writeFileSync(marketFile,JSON.stringify(market));
    return {input:[candidates,market,now],run:async n=>{
      const report=publish({candidatesFile,marketFile,outFile:path.join(temp,'frozen-'+n+'.json'),now});
      assert.equal(report.signalCount,codes.length);assert.equal(report.canTrade,false);
      return report;
    }};
  }
  throw Error('Unsupported case');
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-real-load-'));
  try {
    const prepared = await setup(dir);
    if (prepared.alreadyMeasured) {
      process.stdout.write(JSON.stringify({scenario,result:prepared.alreadyMeasured}));
      return;
    }
    const inputSha256=fingerprint(prepared.input), samples=[];
    let result;
    for (let n=0;n<4;n++) { // one warm-up, three measured repetitions
      const before=process.resourceUsage(),at=performance.now();
      result=await prepared.run(n);
      const durationMs=performance.now()-at,after=process.resourceUsage();
      if(n) samples.push({durationMs,cpuMs:(after.userCPUTime+after.systemCPUTime-before.userCPUTime-before.systemCPUTime)/1000,
        inputBlocks:after.fsRead-before.fsRead,outputBlocks:after.fsWrite-before.fsWrite,resultHash:fingerprint(result)});
    }
    assert.equal(new Set(samples.map(row=>row.resultHash)).size,1);
    process.stdout.write(JSON.stringify({scenario,node:process.version,platform:process.platform,inputSha256,samples,
      peakRssKiB:process.resourceUsage().maxRSS,completedSamples:samples.length,result}));
  } finally {
    fs.rmSync(dir,{recursive:true,force:true});
  }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
