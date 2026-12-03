'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync,spawnSync}=require('node:child_process');
const [before,after,realInput]=process.argv.slice(2);
if(!before||!after)throw Error('Specify the baseline and candidate worktrees and optionally the previous private four-stock input.');
const rev=root=>execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const sha=x=>createHash('sha256').update(x).digest('hex');
const future='2026-01-02T19:00:00+08:00';
function fixture(){
  const dates=[];
  for(let i=0;dates.length<95;i++){
    const d=new Date(Date.UTC(2025,0,2+i));if(d.getUTCDay()%6!==0)dates.push(d.toISOString().slice(0,10));
  }
  const stocks=Array.from({length:12},(_,j)=>{
    const bars=dates.map((date,i)=>{
      const open=10+j+i*.03+.15*Math.sin(i/3+j),close=open+.03*Math.cos(i+j);
      return {date,open,high:Math.max(open,close)+.1,low:Math.min(open,close)-.1,close,volume:10000+i*13+100*Math.sin(i/2+j),
        [j===11?'knownAt':'availableAt']:date+'T15:10:00+08:00',marketCap:1e8*(j+1),
        financials:{ttmProfit:5e6,publishedAt:'2024-12-01T09:00:00+08:00',receivedAt:future,revisedAt:future}};
    });
    const factorHistory={metadataByDate:Object.fromEntries(dates.map(date=>[date,{source:'isolated-logic-test',
      datasetVersion:'point-in-time-test',priceAdjustment:'split-dividend-adjusted',volumeAdjustment:'split-adjusted',
      volumeUnit:'shares',adjustmentAsOf:date+'T15:00:00+08:00'}])),
      bars:bars.map(b=>({date:b.date,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume,
        complete:true,availableAt:b.date+'T15:01:00+08:00',receivedAt:future,revisedAt:future}))};
    return {symbol:String(600000+j),market:'main',bars,factorHistory};
  });
  return {source:'simulated',models:['ridge'],featureSet:'public-trend-path-v1',tradingDates:dates,stocks,splitDay:88};
}
function baselineFeatures(cfg){
  cfg.featureSet='baseline-v1';
  for(const stock of cfg.stocks)delete stock.factorHistory;
}
function run(root,file){
  const p=spawnSync(process.execPath,['V6_BO/tools/research-runner.js','models',file],{cwd:root,encoding:'utf8',timeout:60000});
  if(p.error)throw p.error;
  if(p.status===1){
    const m=/实际训练 (\d+)\/(\d+) 行、\d+ 日，评估 (\d+)\/(\d+) 行/.exec(p.stderr);
    assert.ok(m,p.stderr);
    return {exit:1,train:Number(m[1]),evaluation:Number(m[3]),reason:p.stderr.trim()};
  }
  assert.equal(p.status,0,p.stderr);
  const r=JSON.parse(p.stdout);
  return {exit:0,train:r.trainingRows,evaluation:r.sampleAudit.evaluation.accepted,
    valueRows:r.latest.filter(x=>Number.isFinite(x.scores.chinaValue)).length,
    trainingRejected:r.sampleAudit.training.rejected,evaluationRejected:r.sampleAudit.evaluation.rejected,sklearn:r.sklearn};
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-model-consumer-replay-'));
const result={baseline:rev(before),candidate:rev(after),node:process.version,source:'isolated generated fixture',scenarios:{}};
function compare(name,bytes,expected){
  const file=path.join(root,name+'.json');fs.writeFileSync(file,bytes,{mode:0o600});
  const a=run(before,file),b=run(after,file);
  assert.deepEqual([a.train,a.evaluation,a.valueRows??null,b.train,b.evaluation,b.valueRows??null],expected,name);
  result.scenarios[name]={inputSha256:sha(bytes),before:a,after:b};
}
try {
  let cfg=fixture();
  compare('lateAdjusted',JSON.stringify(cfg),[286,77,8,0,0,null]);
  cfg=fixture();baselineFeatures(cfg);
  compare('lateFinancial',JSON.stringify(cfg),[312,84,9,312,84,0]);
  for(const stock of cfg.stocks)for(const b of stock.bars){b.complete=false;b.retracted=true;}
  compare('invalidatedDaily',JSON.stringify(cfg),[312,84,9,0,0,null]);
  cfg=fixture();
  for(const stock of cfg.stocks){
    for(const b of stock.bars){b.knownAt=b.date+'T15:10:00+08:00';delete b.availableAt;}
    for(const b of stock.factorHistory.bars){b.firstKnownAt=b.availableAt;delete b.availableAt;delete b.receivedAt;delete b.revisedAt;}
  }
  compare('nativeTimely',JSON.stringify(cfg),[0,0,null,312,84,0]);
  cfg=fixture();baselineFeatures(cfg);
  for(const stock of cfg.stocks)for(const b of stock.bars){
    delete b.availableAt;delete b.knownAt;delete b.financials.revisedAt;delete b.financials.receivedAt;
    Object.assign(b,{simulated:true,source:'simulated'});
  }
  for(const b of cfg.stocks[0].bars)b.knownAt=null;
  compare('legacyAndNull',JSON.stringify(cfg),[286,77,8,286,77,8]);
  if(realInput){
    const bytes=fs.readFileSync(realInput),original=require('./receipt.json');
    assert.equal(sha(bytes),original.requestSha256);
    compare('previousFourBankArchive',bytes,[0,4,null,0,4,null]);
    result.scenarios.previousFourBankArchive.source='same real unadjusted public archives, first locally received 2026-12-03';
  }
  console.log(JSON.stringify(result,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}
