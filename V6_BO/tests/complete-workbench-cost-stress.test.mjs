import versions from './versioned-source.cjs';
import test from 'node:test';
import {require, path, ROOT, read, FINGERPRINT, HEX64, make, factorHistory, run, OBSERVED_KEYS, ANNOTATION, stubEngine, invariants, scenariosVerbatim, assert, fs, runCompleteWorkbench, costStress, diagnosticImplementationManifest, buildSignalRuleSourceManifest} from './workbench-cost-stress-fixture.mjs';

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

test('456 文件诊断闭包、冻结指纹与四份名单实测不变（显式 ROOT）',()=>{
 const manifest=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,FINGERPRINT);
 }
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
