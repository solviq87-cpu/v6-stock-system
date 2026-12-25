import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const RUNNER=path.join(ROOT,'tools/research-runner.js');
const MODE='launch-gap-holdout';
const {validateLaunchGapHoldout,REUSE}=require('../src/strategy/launch-gap-holdout-validation.js');

function dates(){
 const out=[];
 for(let i=0;out.length<40;i++){
  const d=new Date(Date.UTC(2026,0,1+i));
  if(d.getUTCDay()%6)out.push(d.toISOString().slice(0,10));
 }
 return out;
}
const TRADE_DATES=dates();
const bars=()=>TRADE_DATES.map(date=>({date,open:10,high:10.1,low:9.9,close:10,volume:1e6}));
function legal(extra={}){
 return {source:'imported',provider:'vendor-archive',
  priceAdjustment:{mode:'unadjusted',provider:'vendor-archive'},
  tradeDates:TRADE_DATES,splitDay:30,stocks:[{symbol:'000001',bars:bars()}],...extra};
}
function withFixture(payload,fn){
 const file=path.join(os.tmpdir(),`fayo-wb119-launch-gap-${process.pid}-${Math.random().toString(16).slice(2)}.json`);
 fs.writeFileSync(file,JSON.stringify(payload));
 try{return fn(file);}finally{fs.rmSync(file,{force:true});}
}
const METRIC_KEYS=['discoveryClock','confusionMatrix','breakoutFailureRate',
 'lowOpenBeyond3And5Pct','maxAdverseExcursion','tradingCostAndTradability'];

test('G1 模式注册：research-runner 既有 8 键逐字不动，新增只读入口可真实 CLI 执行',()=>{
 const src=read('tools/research-runner.js');
 for(const key of ['scan:scanUniverse','ledger:ledgerBacktest','holdout:holdoutBacktest','models:modelExperiment',
  "'public-factors':require('../src/server/public-factor-job').analyzePublicFactors",
  "preopen:require('../src/strategy/preopen-watch').preopenWatch",
  "stress:require('../src/strategy/cost-stress').costStress",
  "'walk-forward-v2':require('../src/strategy/research-v2-walk-forward-backtest').walkForward"])
  assert.ok(src.includes(key),key);
 assert.match(src,/'launch-gap-holdout':require\('\.\.\/src\/strategy\/launch-gap-holdout-validation'\)\.validateLaunchGapHoldout/);
 assert.match(src,/if\(!Object\.hasOwn\(commands,mode\)\|\|!file\)throw Error\('用法: node tools\/research-runner\.js '\+Object\.keys\(commands\)\.join\('\|'\)\+' 输入\.json'\)/);
 assert.equal((src.match(/'launch-gap-holdout'/g)||[]).length,1);
 withFixture(legal(),file=>{
  const r=spawnSync(process.execPath,[RUNNER,MODE,file],{encoding:'utf8',timeout:60000});
  assert.equal(r.status,0,r.stderr);
  const out=JSON.parse(r.stdout);
  assert.equal(out.mode,'launch-gap-holdout-validation');
  assert.equal(out.status,'descriptive-only');
  assert.equal(out.researchOnly,true);
  assert.equal(out.canTrade,false);
  assert.deepEqual(Object.keys(out.byHorizon),['1','5','20','60']);
 });
 const usage=spawnSync(process.execPath,[RUNNER],{encoding:'utf8',timeout:60000});
 assert.match(usage.stderr,/launch-gap-holdout/);
});

test('G2 严格门：模拟/夹具/合成来源标识一律拒绝',()=>{
 for(const bad of ['simulated','mock','fixture','synthetic','test-sample']){
  assert.throws(()=>validateLaunchGapHoldout(legal({source:bad})),/拒绝 mock\/simulated\/fixture\/synthetic/);
 }
 assert.throws(()=>validateLaunchGapHoldout(legal({provider:'fixture-vendor'})),/拒绝/);
 assert.throws(()=>validateLaunchGapHoldout(legal({stocks:[{symbol:'000001',source:'mock',bars:bars()}]})),/拒绝/);
});

test('G2 严格门：显式 tradeDates 与 bars 对齐、分割点在样本内',()=>{
 assert.throws(()=>validateLaunchGapHoldout(legal({tradeDates:undefined})),/显式交易日历/);
 assert.throws(()=>validateLaunchGapHoldout(legal({tradeDates:['2026-01-05','2026-01-05']})),/递增且无重复/);
 const misaligned=bars().map((b,i)=>i===5?{...b,date:'2026-02-30'}:b);
 assert.throws(()=>validateLaunchGapHoldout(legal({stocks:[{symbol:'000001',bars:misaligned}]})),/不对齐/);
 const nonContiguous=bars().filter((_,i)=>i!==5);
 assert.throws(()=>validateLaunchGapHoldout(legal({stocks:[{symbol:'000001',bars:nonContiguous}]})),/不对齐/);
 assert.throws(()=>validateLaunchGapHoldout(legal({splitDay:99})),/样本内/);
 assert.throws(()=>validateLaunchGapHoldout(legal({splitDay:39,stocks:[{symbol:'000001',bars:bars().slice(0,10)}]})),/样本内/);
});

test('G2 缺数据一律 status:unknown，不补零、不造概率',()=>{
 for(const input of [legal({stocks:[]}),legal({stocks:[{symbol:'000001',bars:[]}]}),legal({provider:undefined})]){
  const r=validateLaunchGapHoldout(input);
  assert.equal(r.status,'unknown');
  assert.ok(r.unknownReason);
  assert.equal(r.dataset,null);
  for(const key of METRIC_KEYS){
   assert.equal(r.metrics[key].status,'insufficient-evidence');
   assert.equal(r.metrics[key].evidenceSource,'insufficient-evidence');
   assert.equal(r.metrics[key].sampleSize,null);
   assert.equal(r.metrics[key].probability,null);
  }
  for(const row of Object.values(r.byHorizon)){
   assert.equal(row.winRatePct,null);
   assert.equal(row.averageNetReturnPct,null);
   assert.equal(row.worstNetReturnPct,null);
   assert.equal(row.realizedTradingReturn,false);
  }
 }
});

test('G2 六类指标并列、证据来源与样本量齐全，且与 byHorizon 同形',()=>{
 const r=validateLaunchGapHoldout(legal());
 assert.equal(r.status,'descriptive-only');
 assert.deepEqual(Object.keys(r.metrics),METRIC_KEYS);
 for(const key of METRIC_KEYS){
  const b=r.metrics[key];
  assert.equal(b.status,'insufficient-evidence',key);
  assert.equal(b.evidenceSource,'insufficient-evidence',key);
  assert.equal(b.sampleSize,null,key);
  assert.equal(b.probability,null,key);
  assert.equal(b.weight,null,key);
  assert.equal(b.returnPct,null,key);
 }
 assert.equal(r.byHorizon['1'].status,'insufficient-evidence');
 for(const h of [1,5,20,60])assert.deepEqual(Object.keys(r.byHorizon[h]).sort(),
  Object.keys(r.byHorizon[1]).sort());
 assert.equal(r.researchOnly,true);
 assert.equal(r.canTrade,false);
 assert.equal(r.canNotify,false);
 assert.equal(r.weightsChanged,false);
 assert.equal(r.prospective,false);
 assert.equal(r.forbiddenClaims.returnPromised,false);
 assert.equal(r.forbiddenClaims.upwardProbability,null);
 assert.ok(Array.isArray(r.limitations)&&r.limitations.length>=6);
 assert.equal(r.reused.length,5);
 assert.ok(Object.values(REUSE).every(x=>typeof x==='string'));
});

test('G2 不承诺收益/上涨概率：完整证据下仅给观测频率，不升级描述性假设',()=>{
 const facts={completeReviewUniverse:true,reviewUniverseSize:4,
  asOf:Date.parse('2026-03-01T00:00:00Z'),
  discoveries:[{symbol:'000001',signalDate:TRADE_DATES[30],firstKnownAt:TRADE_DATES[30]+'T15:10:00+08:00',evidenceId:'vendor-receipt'}],
  confusion:[{truePositive:2,falsePositive:1,falseNegative:0,trueNegative:1}],
  breakoutOutcomes:[1,2,3,4].map(i=>({signalDate:TRADE_DATES[29+i],failed:i%2===1,evidenceId:'false_breakout'})),
  lowOpenBands:[{date:TRADE_DATES[30],band:'low-open-beyond-3',evidenceId:'29:1'},
   {date:TRADE_DATES[31],band:'30:0',evidenceId:'30:0'},{date:TRADE_DATES[32],band:'30:3',evidenceId:'30:3'},
   {date:TRADE_DATES[33],band:'low-open-beyond-3',evidenceId:'29:1'}],
  adversePaths:[{date:TRADE_DATES[30],maxFadeFromOpenPct:-3.4,evidenceId:'market-mechanism-risk'}],
  costEvidence:{feeBps:8,slippageBps:10,sellTaxBps:5,blockedSessions:1,tradableObservations:3,
   costBasis:'net-after-fees-slippage',sampleSize:4}};
 const r=validateLaunchGapHoldout(legal({facts}));
 for(const key of METRIC_KEYS){
  assert.notEqual(r.metrics[key].evidenceSource,'insufficient-evidence',key);
  assert.notEqual(r.metrics[key].sampleSize,null,key);
  assert.equal(r.metrics[key].returnPct,null,key);
  assert.equal(r.metrics[key].weight,null,key);
 }
 assert.equal(r.metrics.breakoutFailureRate.observedFrequency,.5);
 assert.equal(r.metrics.lowOpenBeyond3And5Pct.buckets.beyond3Pct.observedFrequency,.5);
 assert.equal(r.metrics.lowOpenBeyond3And5Pct.buckets.beyond5Pct.observedFrequency,.5);
 assert.equal(r.metrics.lowOpenBeyond3And5Pct.upwardProbability,null);
 assert.equal(r.metrics.lowOpenBeyond3And5Pct.descriptiveHypothesisPromoted,false);
 assert.equal(r.metrics.lowOpenBeyond3And5Pct.noNewThreshold,true);
 assert.equal(r.metrics.tradingCostAndTradability.executionVerified,false);
 assert.ok(r.metrics.lowOpenBeyond3And5Pct.buckets.beyond3Pct.caliber.includes('recognize.mjs:89'));
 assert.ok(r.metrics.lowOpenBeyond3And5Pct.buckets.beyond5Pct.caliber.includes('stock-risk-evidence.mjs:623'));
 // 未来时点证据不能冒充首次可知时钟
 const future=validateLaunchGapHoldout(legal({facts:{...facts,asOf:Date.parse('2026-01-01T00:00:00Z')}}));
 assert.equal(future.metrics.discoveryClock.status,'unknown');
 assert.ok(future.metrics.discoveryClock.futureEvidenceRejected>0);
 // 复核范围不完整时不能声称无误报或零漏报
 const partial=validateLaunchGapHoldout(legal({facts:{...facts,completeReviewUniverse:false,reviewUniverseSize:undefined}}));
 assert.equal(partial.metrics.confusionMatrix.status,'insufficient-evidence');
 assert.equal(partial.metrics.lowOpenBeyond3And5Pct.buckets.beyond5Pct.observedFrequency,null);
});
