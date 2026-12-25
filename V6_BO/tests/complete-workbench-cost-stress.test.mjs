import test from 'node:test';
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
const FINGERPRINT='43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e';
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

test('真实业务链：原 /api/research/complete-run → research-worker → runCompleteWorkbench → costStress',()=>{
 assert.match(read('server.js'),/if \(p === '\/api\/research\/complete-run'\)/);
 // WB-116 裁决 4=A：worker 复用同一 runCompleteWorkbench 生产链，options 首跑 + 回执二次跑。
 assert.match(read('src/server/research-worker.js'),/const \{runCompleteWorkbench\}=require\('\.\.\/core\/complete-workbench'\)/);
 assert.match(read('src/server/research-worker.js'),/let result=runCompleteWorkbench\(workerData,options\)/);
 assert.match(read('src/server/research-worker.js'),/if\(journal\)result=runCompleteWorkbench\(workerData,\{\.\.\.options,watchJournal:journal\}\)/);
 const source=read('src/core/complete-workbench.js');
 assert.match(source,/if\(payload\.includeCostStress===true\)\{/);
 assert.match(source,/require\('\.\.\/strategy\/cost-stress'\)\.costStress\(options\)/);
 assert.match(source,/\.\.\.\(payload\.includeCostStress===true\?\{costStress\}:\{\}\)/);
 assert.match(source,/costStressOptions\(payload\.costStressOptions\)/);
 // No second data read, request, timer or write in the new wiring.
 for(const forbidden of ['setTimeout','setInterval','fetch(','fs.write','http.request','axios'])
  assert.equal(source.includes(forbidden),false,'不得新增 '+forbidden);
 const result=run({includeCostStress:true,costStressOptions:{splitDay:27}});
 const readout=result.costStress;
 assert.ok(readout);
 assert.deepEqual(Object.keys(readout),OBSERVED_KEYS);
 invariants(readout,'real-chain');
 assert.equal(readout.source,'simulated');
 assert.equal(readout.strategyId,null);
 assert.match(readout.startDate,/^\d{4}-\d{2}-\d{2}$/);
 assert.match(readout.endDate,/^\d{4}-\d{2}-\d{2}$/);
 assert.equal(readout.method,'同一留出区间、策略与初始现金独立重放。收益含未平仓估值；胜率分母仅含平仓交易。');
 const direct=costStress({stocks:make().stocks,splitDay:27,end:109,
  tradingDates:make().stocks[0].bars.map(b=>b.date),source:'simulated'});
 scenariosVerbatim(readout,direct,'real-chain');
 assert.deepEqual(readout.limitations,[ANNOTATION]);
 for(const text of readout.limitations){
  assert.doesNotMatch(text,/验收分母|完成率|通过率|\/\d+|准入通过|已认证收益/);
 }
 assert.match(readout.limitations.join(''),/未观察不等于正常/);
 assert.match(readout.limitations.join(''),/禁止缺失补零/);
 assert.match(readout.limitations.join(''),/禁止固定亏损承诺/);
});

test('opt-in 缺省或显式 false 完全不新增字段，既有结果与键顺序逐字不变',()=>{
 const off=run({}),explicitOff=run({includeCostStress:false});
 assert.equal(Object.hasOwn(off,'costStress'),false);
 assert.equal(Object.hasOwn(explicitOff,'costStress'),false);
 assert.deepEqual(explicitOff,off);
 const on=run({includeCostStress:true,costStressOptions:{splitDay:27}});
 const original=Object.keys(off);
 assert.deepEqual(Object.keys(on).filter(k=>k!=='costStress'),original);
 assert.equal(Object.keys(on).at(-1),'externalAcceptance');
 assert.equal(Object.keys(on).at(-2),'costStress');
 for(const key of original)assert.deepEqual(on[key],off[key],'既有字段 '+key+' 不应改变');
 for(const key of ['backtest','paper','reconciliation','strategies','selectionEvidence','dataset',
  'calendar','eightPointFlow','finalEvaluation80','externalAcceptance'])
  assert.ok(Object.hasOwn(off,key),'原工作台字段 '+key+' 缺失');
 assert.deepEqual(on.eightPointFlow,off.eightPointFlow);
 assert.deepEqual(on.finalEvaluation80,off.finalEvaluation80);
 assert.deepEqual(on.externalAcceptance,off.externalAcceptance);
 assert.equal(off.canTrade,false);
 assert.equal(on.verifiedLive,false);
 assert.equal(Object.hasOwn(on,'strategyComparison'),false);
 assert.equal(Object.hasOwn(on,'publicRuleForwardAudit'),false);
});

test('四场景逐项原样、配置转发不编造默认值，且只转发已声明数值参数',()=>{
 const history=factorHistory(.4);
 const options={stocks:history.stocks,splitDay:29,end:39,
  tradingDates:history.stocks[0].bars.map(b=>b.date),source:'simulated'};
 const direct=costStress({...options,feeBps:3,slippageBps:4,sellTaxBps:2,initialCash:200000});
 const result=runCompleteWorkbench({history,includeCostStress:true,
  costStressOptions:{feeBps:3,slippageBps:4,sellTaxBps:2,initialCash:200000}});
 const readout=result.costStress;
 invariants(readout,'options-forward');
 scenariosVerbatim(readout,direct,'options-forward');
 assert.equal(readout.scenarios[0].feeBps,3);
 assert.equal(readout.scenarios[0].slippageBps,4);
 assert.equal(readout.scenarios[0].sellTaxBps,2);
 assert.equal(readout.scenarios[0].metrics.initialCash,200000);
 assert.equal(readout.scenarios[1].feeBps,6);
 assert.equal(readout.scenarios[2].slippageBps,8);
 assert.equal(readout.scenarios[3].feeBps,6);
 assert.equal(readout.scenarios[3].slippageBps,8);
 // Absent knobs stay absent: engine's own defaults must apply.
 const plain=runCompleteWorkbench({history,includeCostStress:true}).costStress;
 assert.equal(plain.scenarios[0].feeBps,8);
 assert.equal(plain.scenarios[0].slippageBps,10);
 assert.equal(plain.scenarios[0].sellTaxBps,5);
 assert.equal(plain.scenarios[0].metrics.initialCash,100000);
});

test('costStressPassed 三态：四场景全正 true、任一 <=0 false、缺项/不可核 null',()=>{
 assert.equal(runCompleteWorkbench({history:factorHistory(.4),includeCostStress:true}).costStress.costStressPassed,true);
 assert.equal(run({includeCostStress:true,costStressOptions:{splitDay:27}}).costStress.costStressPassed,false);
 assert.equal(runCompleteWorkbench({history:factorHistory(.02),includeCostStress:true}).costStress.costStressPassed,false);
 const history=make(),base=costStress({stocks:history.stocks,splitDay:27,end:109,
  tradingDates:history.stocks[0].bars.map(b=>b.date),source:'simulated'});
 for(const poison of [c=>{delete c.scenarios[2].realizedNetPnl;},
  c=>{c.scenarios[1].realizedNetPnl=NaN;},c=>{c.scenarios[3].realizedNetPnl=null;}]){
  const copy=structuredClone(base);poison(copy);
  const restore=stubEngine(()=>copy);
  try{
   const readout=run({includeCostStress:true,costStressOptions:{splitDay:27}}).costStress;
   assert.equal(readout.status,'observed');
   assert.equal(readout.costStressPassed,null);
   invariants(readout,'null-state');
  }finally{restore();}
 }
});

test('unavailable 不补零、不列虚假场景、不改变既有结果',()=>{
 const clean=run({includeCostStress:true,costStressOptions:{splitDay:27}});
 for(const [label,message] of [['引擎抛错','成本压力引擎不可用'],['空消息',''],['非 Error',null]]){
  const restore=stubEngine(()=>{if(message===null)throw {message:'结构化异常'};throw Error(message);});
  try{
   const result=run({includeCostStress:true,costStressOptions:{splitDay:27}});
   unavailable(result.costStress,label);
   if(label==='引擎抛错')assert.match(result.costStress.reason,/成本压力引擎不可用/);
   if(label==='空消息')assert.match(result.costStress.reason,/无法完成成本压力回测/);
   for(const key of ['backtest','paper','reconciliation','strategies','selectionEvidence',
    'eightPointFlow','finalEvaluation80','dataset','calendar','externalAcceptance'])
    assert.deepEqual(result[key],clean[key],label+' 降级不得改动 '+key);
  }finally{restore();}
 }
 unavailable(run({includeCostStress:true,costStressOptions:{evil:1}}).costStress,'配置非法');
 unavailable(run({includeCostStress:true,costStressOptions:{splitDay:26}}).costStress,'区间非法');
});

const badOptions=[
 ['not-an-object',42],['array',[1]],['null',null],
 ['unknown-key',{evil:true}],['unknown-strategyId',{strategyId:'platform_breakout'}],
 ['unknown-windows',{windows:2}],['string-value',{feeBps:'8'}],['NaN',{slippageBps:NaN}],
 ['infinite',{sellTaxBps:Infinity}],['negative',{feeBps:-1}],['boolean-value',{feeBps:true}],
 ['fee-over-budget',{feeBps:101}],['slippage-over-budget',{slippageBps:101}],
 ['sellTax-over-budget',{sellTaxBps:101}],['splitDay-under',{splitDay:26}],
 ['splitDay-over',{splitDay:1001}],['splitDay-fractional',{splitDay:27.5}],
 ['end-under',{end:28}],['end-over',{end:1001}],['end-fractional',{end:39.5}],
 ['initialCash-under',{initialCash:0}],['initialCash-over',{initialCash:1e10}],
 ['initialCash-fractional',{initialCash:100000.5}],['end-beyond-sample',{splitDay:27,end:110}],
 ['splitDay-beyond-sample',{splitDay:999}],['end-before-holdout',{splitDay:40,end:41}]
];
for(const [name,options] of badOptions){
 test('配置白名单/边界/未知键拒绝 '+name+' 降级为 unavailable',()=>{
  const result=run({includeCostStress:true,costStressOptions:options});
  unavailable(result.costStress,name);
  assert.equal(result.costStress.costStressPassed,undefined);
  assert.equal(result.costStress.scenarios,undefined);
 });
}

test('非布尔 opt-in 开关直接拒绝，非布尔选项与非法开关都不改既有结果',()=>{
 const plain=run({});
 for(const value of ['true',1,0,null,{},[]])
  assert.throws(()=>run({includeCostStress:value}),/成本压力回测开关必须是布尔值|布尔值/);
 assert.deepEqual(run({}),plain);
});

test('严格映射：同一份已验证 history，splitDay 优先、end 由样本推出、交易日期来自 bars',()=>{
 const cases=[
  ['history.splitDay 优先且 end 由 bars 长度推出',factorHistory(.4),{},29,39,true],
  ['配置 end 覆盖推导',factorHistory(.4),{end:36},29,36,true],
  ['配置 splitDay 生效',make(),{splitDay:30},30,109,true],
  ['非法 source 不传，交引擎默认 imported',{...make(),source:'fixture'},{splitDay:27},27,109,false]
 ];
 for(const [label,history,options,splitDay,end,expectSource] of cases){
  let captured=null;
  const restore=stubEngine(o=>{captured=o;return costStress(o);});
  try{
   const before=JSON.stringify(history);
   const result=runCompleteWorkbench({history,includeCostStress:true,costStressOptions:options});
   assert.equal(result.costStress.status,'observed',label);
   assert.ok(captured,label);
   assert.equal(captured.stocks,history.stocks,label+' 必须是同一份股票池');
   assert.equal(captured.splitDay,splitDay,label);
   assert.equal(captured.end,end,label);
   assert.deepEqual(captured.tradingDates,history.stocks[0].bars.map(b=>b.date),label);
   assert.ok(captured.end<Math.min(...history.stocks.map(s=>s.bars.length)),label);
   assert.equal(captured.end>=captured.splitDay+2,true,label);
   assert.equal(Object.hasOwn(captured,'source'),expectSource,label);
   assert.equal(Object.hasOwn(captured,'strategyId'),false,label);
   assert.equal(Object.hasOwn(captured,'start'),false,label);
   for(const key of ['feeBps','slippageBps','sellTaxBps','initialCash'])
    assert.equal(captured[key],options[key],label+' 仅转发已声明数值参数 '+key);
   assert.equal(JSON.stringify(history),before,label+' 不得修改 history');
   assert.equal(result.costStress.source,expectSource?history.source:'imported',label);
  }finally{restore();}
 }
});

test('已验证 history 的时点证据只在声明时复用，且不修改既有回测/纸面/策略',()=>{
 const history=make();history.provider='declared-source';history.priceBasis='unadjusted';
 let captured=null;
 const restore=stubEngine(o=>{captured=o;return costStress(o);});
 try{
  const plain=runCompleteWorkbench({history});
  const result=runCompleteWorkbench({history,includeCostStress:true,costStressOptions:{splitDay:27}});
  assert.equal(result.costStress.status,'observed');
  assert.ok(captured);
  for(const key of ['provider','priceBasis'])
   assert.deepEqual(captured[key],history[key],'时点证据 '+key);
  for(const key of ['riskPolicy','universeHistory','settlements','feeSchedules'])
   assert.equal(Object.hasOwn(captured,key),false,'未声明的时点证据不得编造 '+key);
  for(const key of ['backtest','paper','reconciliation','strategies','selectionEvidence','eightPointFlow'])
   assert.deepEqual(result[key],plain[key],'既有 '+key+' 不得改动');
 }finally{restore();}
});

test('引擎畸形回执与非法来源门诚实降级，不补零不列场景',()=>{
 const shapes=[
  ['null',null],['array',[]],['string','x'],['no-scenarios',{source:'simulated'}],
  ['scenarios-not-array',{scenarios:{}}],['three-scenarios',{scenarios:[{},{},{}]}],
  ['five-scenarios',{scenarios:[{},{},{},{},{}]}]
 ];
 for(const [label,value] of shapes){
  const restore=stubEngine(()=>value);
  try{unavailable(run({includeCostStress:true,costStressOptions:{splitDay:27}}).costStress,label);}
  finally{restore();}
 }
 // costStress's own source enum is inherited, never widened here.
 const engine=read('src/strategy/cost-stress.js');
 assert.match(engine,/!\['imported','simulated'\]\.includes\(source\)/);
 assert.equal(engine.includes('costStressPassed'),false);
 const observed=run({includeCostStress:true,costStressOptions:{splitDay:27}}).costStress;
 assert.ok(['imported','simulated'].includes(observed.source));
});

test('456 文件诊断闭包、冻结指纹与四份名单实测不变（显式 ROOT）',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 assert.equal(manifest.files.length,456);
 assert.equal(manifest.fingerprint,FINGERPRINT);
 assert.match(manifest.fingerprint,HEX64);
 assert.equal(manifest.files.some(f=>f.path==='src/core/complete-workbench.js'),false,'落点必须在闭包外');
 assert.equal(manifest.files.some(f=>f.path==='src/strategy/cost-stress.js'),false);
 const signal=buildSignalRuleSourceManifest(ROOT);
 assert.equal(signal.status,'complete');
 assert.equal(signal.files.length,25);
 const count=(file,pattern)=>{
  const source=read(file),match=source.match(pattern);
  assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
});
