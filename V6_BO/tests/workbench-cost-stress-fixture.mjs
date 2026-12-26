import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const path=require('node:path');
// Explicit V6_BO root: no cwd lookup, no relative manifest root.
const ROOT=path.resolve(import.meta.dirname,'..');
const read=relative=>fs.readFileSync(path.join(ROOT,relative),'utf8');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {costStress}=require('../src/strategy/cost-stress');
const {diagnosticImplementationManifest}=require('../src/core/evolution-diagnostic-version');
const {buildSignalRuleSourceManifest}=require('../src/core/signal-rule-manifest');
const FINGERPRINT='8cc07b4ad6c5ef8399408dfe5103a4f92daa3cc68a2796e369ba572292379c03';
const HEX64=/^[a-f0-9]{64}$/;
// Same in-memory fixture contract as
// tests/complete-workbench-multi-window-display.test.mjs:10 and
// tests/research-validation-suite.test.js (make(n)).
const make=(n=110)=>({source:'simulated',asOf:'2026-11-05',stocks:['600001','000001'].map((symbol,j)=>({symbol,bars:Array.from({length:n},(_,i)=>{const close=10+j+i*.02;return {date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),open:close,high:close*1.01,low:close*.99,close,volume:100000};})}))});
// Dated, factor-bearing history (preopen-cost-stress.test.js:5-11 contract)
// that produces real closed trades in the original ledger engine.
function factorHistory(slope=.4,n=40){
 const dates=[];
 for(let i=0;dates.length<n;i++){const d=new Date(Date.UTC(2025,2,3+i));if(d.getUTCDay()%6)dates.push(d.toISOString().slice(0,10));}
 const factors={trendScore:95,relativeStrength:99,volumeScore:99,capitalScore:98,amount:1e9,positionScore:95,breakoutScore:95,momentumScore:95};
 const bars=dates.map((date,i)=>{const close=10+i*slope;return {date,open:close,close,low:close*.98,high:close*1.02,volume:1e6,factors};});
 bars[29].volume=2e6;
 return {source:'simulated',asOf:'2026-11-05',splitDay:29,stocks:[{symbol:'000001',market:'main',bars}]};
}
const run=payload=>runCompleteWorkbench({history:make(),...payload});
const OBSERVED_KEYS=['schemaVersion','mode','status','canTrade','verifiedLive','weightsChanged',
 'autoModified','readOnly','source','strategyId','startDate','endDate','method','scenarios',
 'costStressPassed','scope','limitations'];
const UNAVAILABLE_KEYS=['schemaVersion','mode','status','canTrade','verifiedLive','weightsChanged','reason'];
const SCENARIO_KEYS=['name','feeBps','slippageBps','sellTaxBps','metrics','winners','losers','flat',
 'realizedNetPnl','openPositions','blockedSells','changeVsBasePctPoints'];
const NAMES=['baseline','doubleFee','doubleSlip','combined'];
const ANNOTATION='仅为当前留出样本在假设成本压力下的描述性重放，不等于真实交易成本、收益认证、策略准入或验收通过；未观察不等于正常；禁止缺失补零、禁止固定亏损承诺';
// Test-only require.cache stub: production code resolves the same cached module.
const enginePath=require.resolve('../src/strategy/cost-stress');
const engineModule=require.cache[enginePath];
function stubEngine(replacement){
 const original=engineModule.exports.costStress;
 engineModule.exports.costStress=replacement;
 return ()=>{engineModule.exports.costStress=original;};
}
function unavailable(readout,label){
 assert.equal(readout.mode,'offline-cost-stress-backtest',label);
 assert.equal(readout.status,'unavailable',label);
 assert.equal(readout.schemaVersion,1,label);
 assert.equal(readout.canTrade,false,label);
 assert.equal(readout.verifiedLive,false,label);
 assert.equal(readout.weightsChanged,false,label);
 assert.deepEqual(Object.keys(readout),UNAVAILABLE_KEYS,label);
 assert.equal(typeof readout.reason,'string',label);
 assert.ok(readout.reason.length>0&&readout.reason.length<=180,label);
 for(const key of ['scenarios','costStressPassed','scope','limitations','source','strategyId','method'])
  assert.equal(Object.hasOwn(readout,key),false,label+' 不得补零或伪造 '+key);
}
function invariants(readout,label){
 assert.equal(readout.canTrade,false,label);
 assert.equal(readout.verifiedLive,false,label);
 assert.equal(readout.weightsChanged,false,label);
 assert.equal(readout.autoModified,false,label);
 assert.equal(readout.readOnly,true,label);
 assert.equal(readout.status,'observed',label);
 assert.equal(readout.schemaVersion,1,label);
 assert.equal(readout.mode,'offline-cost-stress-backtest',label);
 assert.equal(readout.scope,'offline-cost-stress-readonly',label);
}
function scenariosVerbatim(readout,direct,label){
 assert.equal(readout.scenarios.length,4,label);
 assert.deepEqual(readout.scenarios.map(s=>s.name),NAMES,label);
 for(let i=0;i<4;i++){
  assert.deepEqual(Object.keys(readout.scenarios[i]),SCENARIO_KEYS,label);
  assert.deepEqual(readout.scenarios[i],direct.scenarios[i],label+' 逐项原样');
  const m=readout.scenarios[i].metrics;
  for(const key of ['initialCash','finalEquity','returnPct','maxDrawdownPct','riskPauseDays','closedTrades'])
   assert.equal(typeof m[key],'number',label+' metrics.'+key);
  assert.equal(readout.scenarios[i].winners+readout.scenarios[i].losers+readout.scenarios[i].flat,
   m.closedTrades,label);
 }
}

export {require, path, ROOT, read, FINGERPRINT, HEX64, make, factorHistory, run, OBSERVED_KEYS, ANNOTATION, stubEngine, unavailable, invariants, scenariosVerbatim, assert, fs, runCompleteWorkbench, costStress, diagnosticImplementationManifest, buildSignalRuleSourceManifest};
