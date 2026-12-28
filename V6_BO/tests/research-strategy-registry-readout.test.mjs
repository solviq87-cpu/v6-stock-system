import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {projectMarketJudgment} from '../public/nova/market-judgment-view.mjs';
import {projectSixPatternReadout} from '../public/nova/native-pattern-readout.mjs';

const require=createRequire(import.meta.url);
// Explicit V6_BO root from import.meta.url; NEVER process.cwd() (WB-93 ENOENT).
const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'..');
const researchSource=fs.readFileSync(path.join(root,'public/nova/research.js'),'utf8');
const {runCompleteWorkbench}=require(path.join(root,'src/core/complete-workbench'));
const {declaredLeaves,strategyRegistryEvidenceConsistent,STRATEGY_REGISTRY_EVIDENCE_KEYS,
  projectStrategyRegistryEvidence}=require(path.join(root,'src/core/strategy-registry-coverage'));
const {diagnosticImplementationManifest}=require(path.join(root,'src/core/evolution-diagnostic-version'));

// Real historical fixture, identical to research-environment-strategy-registry-readout.test.mjs:20
// and final-evaluation-80de-projections.test.js:9. No cwd dependency.
const make=(n=65)=>({source:'fixture',asOf:'2026-04-30',stocks:[{symbol:'000001',market:'main',
 volumeUnit:'shares',bars:Array.from({length:n},(_,i)=>{const p=10+i*.03;
  return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:p,high:p+.2,low:p-.2,
   close:p+.05,volume:100000,amount:1000000};})}]});
const backend=runCompleteWorkbench({history:make()});
const strategies=backend.strategies;
const projection=Object.fromEntries(STRATEGY_REGISTRY_EVIDENCE_KEYS.map(k=>[k,strategies[k]]));
const conditions=['27.a','27.b','28.a','31.a','31.b','51.a','51.b','51.c','51.d'];
const identity=strategies.strategyRegistry.gptSubStrategies[0].identity;
const fp=strategies.subStrategyEvidenceFingerprint;
const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';

// Isolated DOM harness over the real helper/comparisonCoverage/renderReport body
// of research.js, following research-environment-strategy-registry-readout.test.mjs:45-90.
const helpers=researchSource.slice(researchSource.indexOf('const arr=value'),researchSource.indexOf('function n(tag,text,classes)'));
const coverage=researchSource.slice(researchSource.indexOf('function comparisonCoverage('),researchSource.indexOf('function renderReport('));
const body=researchSource.slice(researchSource.indexOf('function renderReport('),researchSource.indexOf('\nfunction workbench('));
const slice=helpers+coverage+body;
const val=x=>x===null||x===undefined||x===''?'未知':typeof x==='boolean'?(x?'是':'否'):String(x);
const arr=x=>Array.isArray(x)?x:[];
class El{
 constructor(...values){this.values=values;this.text='';}
 append(...children){this.values.push(...children);}
 setAttribute(){}
 get classList(){return {add(){}};}
 get textContent(){return this.text+this.values.flat(Infinity).map(x=>x&&typeof x==='object'&&'textContent'in x?x.textContent:String(x??'')).join(' ');}
 set textContent(value){this.text=String(value??'');this.values=[];}
}
const cellText=x=>x instanceof El?x.textContent:val(x);
const flatText=x=>{if(x===null||x===undefined)return '未知';if(typeof x!=='object')return val(x);
 try{return JSON.stringify(x).slice(0,4000);}catch{return '未知';}};
function render(result){
 const boxes=[],facts=[],metrics=[],tables=[],evidence=[],buttons=[],downloads=[],events=[];
 let fetches=0,timers=0;
 const node=(...values)=>new El(...values);
 const append=(parent,...children)=>{parent.append(...children.flat(Infinity).filter(x=>x!==null&&x!==undefined));return parent;};
 const c=vm.createContext({Object,Array,Number,Set,Date,URL,Blob:()=>({}),
  setTimeout:()=>{timers++;},fetch:()=>{fetches++;return Promise.resolve({json:async()=>({})});},
  projectSixPatternReadout,projectMarketJudgment,append,labels:{},clock:undefined,
  n:(tag,text,classes)=>Object.assign(node(),{tag,textContent:text??'',classes}),
  box:(...x)=>{const el=node(...x);boxes.push({args:x,node:el});events.push({kind:'box',label:x[0]});return el;},
  facts:rows=>{facts.push(rows);return node(...rows.map(([label,value])=>String(label)+' '+val(value)));},
  metrics:rows=>{metrics.push(rows);events.push({kind:'metrics'});return node(...rows.map(([label,value])=>String(label)+' '+val(value)));},
  dataTable:(columns,rows)=>{const table={headers:columns.map(([label])=>label),cells:arr(rows).map(row=>columns.map(([,get])=>get(row)))};
   tables.push(table);const el=node();el.textContent=[table.headers.join(' '),...table.cells.map(cells=>cells.map(cellText).join(' '))].join(' ');return el;},
  toolbar:node,btn:(label,action)=>{buttons.push({label,action});return node(label);},
  download:(...x)=>{downloads.push(x);},readingLayer:x=>x,detail:node,professionalDetail:node,
  evidenceTree:x=>{evidence.push(x);return node(flatText(x));},empty:node,
  marketExpansionView:()=>null,turnoverCrowdingView:()=>null,issuerNote:()=>node(),
  nativeSignalPages:()=>node(),strategyParameters:()=>node(),researchDisplayPhase:()=>node(),
  researchBreadthScope:()=>node(),renderStrategyComparison:()=>node(),
  renderHoldingPeriodComparison:()=>node(),renderBacktestScopeReview:()=>node(),
  projectLearningProgress:()=>null,projectLearningFusion:()=>null,projectLearningRuntime:()=>null,
  learningRuntimeRefusal:()=>null,renderManualLearning:()=>node(),renderKlineLearning:()=>node()});
 vm.runInContext(slice,c);
 const rootNode=c.renderReport(result,{});
 return {root:rootNode,all:rootNode.textContent,boxes,facts,metrics,tables,evidence,buttons,downloads,events,fetches,timers,c};
}
const title=t=>page=>page.boxes.find(b=>b.args[0]===t);
const segment=title('策略注册清单与子策略证据 · 只读回执');
const unknownSegment=title('策略注册清单与子策略证据 · 整段未知');
const wb96=title('80.d/80.e 注册策略矩阵与全策略评价 · 只读回执');
const wb90=title('80.d 环境矩阵与研究路径覆盖 · 只读回执');
const wb86=title('80.j 数据与因子增量评价 · 只读回执');
const identityTable=page=>page.tables.find(t=>t.headers.includes('身份'));
const leafTable=page=>page.tables.find(t=>t.headers.includes('接入状态'));
const FIXED=/注册清单仅枚举源码可无歧义导出的原生叶与 GPT 子策略；completeness 仍 pending-owner-ruling（待 C\/QS 裁定，未裁定），不签内容成熟、独立验证完成或验收完成；共同分母基准状态待 QS 裁定、排名状态受公平基准门控，本层只逐身份回显已判定\/未知\/通过\/未通过，不列收益排名；unknown 不补零、不换算为已判定；指纹与 scope 由上游产物供给，本层不认证来源；不产出晋级、交易或通知结论/;
function assertNoNewIO(page){
 assert.equal(page.fetches,0,'只读回执不得新增请求');
 assert.equal(page.timers,0,'只读回执不得新增定时器');
 assert.deepEqual(page.buttons.map(x=>x.label),['导出本次证据'],'不得新增可操作控件');
 assert.deepEqual(page.downloads,[]);
}
const mutate=fn=>{const copy=structuredClone(backend);fn(copy);return copy;};

test('真实业务链产出的五键投影：形状、算术与一致性口径先于接线核实',()=>{
 assert.equal(backend.mode,'integrated-research');
 assert.deepEqual(STRATEGY_REGISTRY_EVIDENCE_KEYS,
  ['strategyRegistry','subStrategyCoverage','subStrategyEvidenceFingerprint','subStrategyCellCount','subStrategyRowCount']);
 for(const key of STRATEGY_REGISTRY_EVIDENCE_KEYS)assert.ok(Object.hasOwn(strategies,key),key);
 assert.deepEqual(Object.keys(strategies).sort(),
  ['coverage','details','replay','subStrategyDetails',...STRATEGY_REGISTRY_EVIDENCE_KEYS].sort());
 assert.deepEqual(projection,projectStrategyRegistryEvidence({
  details:strategies.details,subStrategyDetails:strategies.subStrategyDetails,...projection}));
 assert.equal(strategyRegistryEvidenceConsistent(projection,strategies.subStrategyDetails),true);
 const r=projection.strategyRegistry,c=projection.subStrategyCoverage;
 assert.equal(r.schemaVersion,1);
 assert.equal(r.kind,'dtl-strategy-registry-coverage-contract');
 assert.deepEqual(r.originalConditions,conditions);
 assert.equal(r.registryScope,'source-enumerable-native-only');
 assert.equal(r.completeness,'pending-owner-ruling');
 assert.deepEqual(r.duplicateIdentities,[]);
 assert.equal(r.declaredLeafCount,54);
 assert.equal(r.wiredLeafCount+r.engineWiredLeafCount+r.notWiredLeafCount,r.declaredLeafCount);
 assert.equal(r.declaredLeafCount,r.entries.length);
 assert.equal(r.entries.length,declaredLeaves().length);
 assert.equal(r.commonDenominator.benchmarkStatus,'unknown-pending-qs');
 assert.equal(r.commonDenominator.rankingStatus,'descriptive-only-fair-basis-gated');
 assert.match(projection.subStrategyEvidenceFingerprint,/^[a-f0-9]{64}$/);
 assert.ok(Number.isSafeInteger(projection.subStrategyCellCount)&&projection.subStrategyCellCount>=0);
 assert.ok(Number.isSafeInteger(projection.subStrategyRowCount)&&projection.subStrategyRowCount>=0);
 assert.equal(projection.subStrategyRowCount,projection.subStrategyCellCount*r.gptSubStrategies.length);
 assert.equal(c.byIdentity[identity].evaluated,c.byIdentity[identity].pass+c.byIdentity[identity].fail);
 assert.equal(c.byIdentity[identity].evaluated+c.byIdentity[identity].unknown,projection.subStrategyCellCount);
 const manifest=diagnosticImplementationManifest({root});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,FINGERPRINT);
 }
});

test('合法正例：五键纯投影按原件只读展示，不列收益排名、不产出晋级/交易/通知结论',()=>{
 const page=render({result:backend}),seg=segment(page),all=seg.node.textContent;
 assert.ok(seg,'新只读回执必须出现在原研究页');
 assert.equal(unknownSegment(page),undefined);
 assert.equal(page.all.includes('策略注册清单与子策略证据 · 整段未知'),false);
 assert.match(all,/结果模式 integrated-research/);
 assert.match(all,/注册清单 kind dtl-strategy-registry-coverage-contract/);
 assert.match(all,/原条件（9 项） 27\.a、27\.b、28\.a、31\.a、31\.b、51\.a、51\.b、51\.c、51\.d/);
 assert.match(all,/注册清单范围 source-enumerable-native-only/);
 assert.match(all,/注册清单完整性 pending-owner-ruling（待 C\/QS 裁定，未裁定）/);
 assert.match(all,/基准状态 unknown-pending-qs/);
 assert.match(all,/排名状态 descriptive-only-fair-basis-gated/);
 assert.match(all,/交易资格（canTrade） 否/);
 assert.match(all,/声明叶 \/ 接入 \/ 引擎接入 \/ 未接入 54 \/ 8 \/ 3 \/ 43/);
 assert.match(all,/逐日格 \/ 逐身份行 65 \/ 325/);
 assert.ok(all.includes(fp),'证据指纹原样回显');
 assert.match(all,/待 C 裁定|待 C\/QS 裁定|待 QS 裁定/,'completeness 明写待 C/QS 裁定');
 assert.match(all,FIXED);
 assert.doesNotMatch(all,/收益排名第一|可排名|晋级通过|交易已放行|发送通知|提交订单|已裁定|全部策略已独立验证|已验收/);
 const ids=identityTable(page),leaves=leafTable(page);
 assert.ok(ids&&leaves);
 assert.equal(ids.headers.join('|'),'身份|名称|已判定|未知|通过|未通过');
 assert.equal(ids.cells.length,5);
 assert.equal(ids.cells[0][3],65,'unknown 原样列示，不补零');
 assert.equal(ids.cells[0][2],0);
 assert.equal(leaves.headers.join('|'),'叶标识|来源标识|身份基准|接入状态');
 assert.equal(leaves.cells.length,54);
 assert.ok(leaves.cells.some(row=>row[3]==='not-wired'));
 assert.match(all,/逐身份 unknown 为未判定，不写成 0 或通过\/未通过/);
 assert.match(all,/not-wired 逐叶保持未知，不补零/);
 assert.ok(wb96(page)&&wb90(page)&&wb86(page),'既有段落不受影响');
 assertNoNewIO(page);
});

test('既有渲染顺序不变，非 integrated 报告不新增段落',()=>{
 const page=render({result:backend});
 const labels=page.events.filter(e=>e.kind==='box').map(e=>e.label);
 const at=t=>labels.indexOf(t);
 assert.ok(at('市场判断链待核验')<at('策略可比性'));
 assert.ok(at('策略可比性')<at('80.j 数据与因子增量评价 · 只读回执'));
 assert.ok(at('80.j 数据与因子增量评价 · 只读回执')<at('80.d 环境矩阵与研究路径覆盖 · 只读回执'));
 assert.ok(at('80.d 环境矩阵与研究路径覆盖 · 只读回执')<at('80.d 注册策略环境矩阵 · 只读回执'));
 assert.ok(at('80.e 全策略评价汇编 · 只读回执')<at('80.d/80.e 注册策略矩阵与全策略评价 · 只读回执'));
 assert.ok(at('80.d/80.e 注册策略矩阵与全策略评价 · 只读回执')<at('策略注册清单与子策略证据 · 只读回执'));
 assertNoNewIO(page);
 const nonIntegrated=render({result:mutate(c=>{c.mode='native-daily-research';})});
 assert.equal(segment(nonIntegrated),undefined,'非 integrated-research 不渲染该只读回执');
 assert.equal(unknownSegment(nonIntegrated),undefined);
 assert.equal(identityTable(nonIntegrated),undefined);
 assertNoNewIO(nonIntegrated);
 const other=render({result:{phenomena:undefined,breadthDaily:undefined}});
 assert.equal(segment(other),undefined);
 assert.equal(unknownSegment(other),undefined);
 assert.equal(identityTable(other),undefined);
 assert.ok(other.events.some(e=>e.kind==='box'&&e.label==='市场判断链待核验'));
 assertNoNewIO(other);
});

test('64hex / 算术 / 白名单 / 多余键 / 排名伪造等负例：整段未知且可核，不补零、不列明细',()=>{
 const cases=[
  ['subStrategyEvidenceFingerprint 不是 64 位十六进制指纹',c=>{c.strategies.subStrategyEvidenceFingerprint='z'.repeat(64);}],
  ['subStrategyEvidenceFingerprint 不是 64 位十六进制指纹',c=>{c.strategies.subStrategyEvidenceFingerprint='A'.repeat(64);}],
  ['subStrategyEvidenceFingerprint 不是 64 位十六进制指纹',c=>{c.strategies.subStrategyEvidenceFingerprint='abcd';}],
  ['strategyRegistry 算术与 entries.length 不一致',c=>{c.strategies.strategyRegistry.declaredLeafCount=53;}],
  ['strategyRegistry 算术不自洽',c=>{c.strategies.strategyRegistry.wiredLeafCount=9;}],
  ['strategyRegistry notWiredLeafCount 与逐叶不符',c=>{c.strategies.strategyRegistry.notWiredLeafCount=42;}],
  ['subStrategyCoverage declaredLeafCount 与声明叶不符',c=>{c.strategies.subStrategyCoverage.declaredLeafCount=53;}],
  ['subStrategyCoverage wiredLeafCount 与注册清单不符',c=>{c.strategies.subStrategyCoverage.wiredLeafCount=7;}],
  ['逐身份行与逐日格/注册身份数不自洽',c=>{c.strategies.subStrategyRowCount=324;}],
  ['subStrategyCellCount 非负安全整数不符',c=>{c.strategies.subStrategyCellCount=-1;}],
  ['subStrategyRowCount 非负安全整数不符',c=>{c.strategies.subStrategyRowCount=NaN;}],
  ['strategies 白名单键缺项',c=>{delete c.strategies.subStrategyCoverage;}],
  ['strategies 白名单键缺项',c=>{delete c.strategies.strategyRegistry;}],
  ['strategies 携带多余键',c=>{c.strategies.extraField='x';}],
  ['strategies 携带多余键',c=>{c.strategies.profitRanking=['a','b'];},'排名伪造'],
  ['commonDenominator rankingStatus 不符',c=>{c.strategies.strategyRegistry.commonDenominator.rankingStatus='ranked';},'排名伪造'],
  ['commonDenominator benchmarkStatus 不符',c=>{c.strategies.strategyRegistry.commonDenominator.benchmarkStatus='ready';}],
  ['strategyRegistry commonDenominator 缺失',c=>{delete c.strategies.strategyRegistry.commonDenominator;}],
  ['strategyRegistry kind 不符',c=>{c.strategies.strategyRegistry.kind='dtl-other';}],
  ['strategyRegistry schemaVersion 不符',c=>{c.strategies.strategyRegistry.schemaVersion=2;}],
  ['strategyRegistry originalConditions 不符',c=>{c.strategies.strategyRegistry.originalConditions.pop();}],
  ['strategyRegistry originalConditions 不符',c=>{c.strategies.strategyRegistry.originalConditions.reverse();}],
  ['strategyRegistry registryScope 不符',c=>{c.strategies.strategyRegistry.registryScope='all-strategies';}],
  ['strategyRegistry completeness 非 pending-owner-ruling',c=>{c.strategies.strategyRegistry.completeness='ruled';},'裁定伪造'],
  ['strategyRegistry canTrade 不为 false',c=>{c.strategies.strategyRegistry.canTrade=true;}],
  ['strategyRegistry duplicateIdentities 非空或缺失',c=>{c.strategies.strategyRegistry.duplicateIdentities=['x'];}],
  ['subStrategyCoverage completeness 非 pending-owner-ruling',c=>{c.strategies.subStrategyCoverage.completeness='ruled';}],
  ['byIdentity evaluated 不等于 pass+fail：'+identity,c=>{c.strategies.subStrategyCoverage.byIdentity[identity].pass=1;}],
  ['byIdentity 未知与已判定不覆盖逐日格：'+identity,c=>{c.strategies.subStrategyCoverage.byIdentity[identity].unknown=64;}],
  ['byIdentity 计数非有限数值：'+identity,c=>{c.strategies.subStrategyCoverage.byIdentity[identity].fail=NaN;}],
  ['byIdentity 与逐日格证据不一致：'+identity,c=>{c.strategies.subStrategyDetails[0].subStrategies[0].verdict='pass';}],
  ['逐日格出现未注册身份',c=>{c.strategies.subStrategyDetails[0].subStrategies[0].identity='forged';}],
  ['逐日格身份集不完整',c=>{c.strategies.subStrategyDetails[0].subStrategies.pop();}],
  ['subStrategyCoverage notWired 与逐叶不符',c=>{c.strategies.subStrategyCoverage.notWired.pop();}],
  ['strategyRegistry 声明叶 declaredKey 重复',c=>{c.strategies.strategyRegistry.entries[1].declaredKey=c.strategies.strategyRegistry.entries[0].declaredKey;}],
  ['strategyRegistry 声明叶条目形状不符',c=>{c.strategies.strategyRegistry.entries[0].strategyId='forged-id';}],
  ['缺少 strategies 回执',c=>{delete c.strategies;}]
 ];
 assert.equal(cases.length,37);
 for(const [reason,apply]of cases){
  const page=render({result:mutate(apply)}),un=unknownSegment(page);
  assert.ok(un,'整段未知：'+reason);
  assert.ok(un.node.textContent.includes('可核原因 '+reason.split('；')[0])||
   un.node.textContent.includes(reason.split('；')[0]),'可核原因：'+reason);
  assert.equal(segment(page),undefined,'不得同时列正式回执：'+reason);
  assert.match(un.node.textContent,/可核原因/);
  assert.match(un.node.textContent,/注册清单完整性 未知/);
  assert.match(un.node.textContent,/逐身份覆盖 未知/);
  assert.match(un.node.textContent,/基准状态 \/ 排名状态 未知/);
  assert.match(un.node.textContent,/子策略证据指纹 未知/);
  assert.doesNotMatch(un.node.textContent,new RegExp('子策略证据指纹 [a-f0-9]{64}'));
  assert.match(un.node.textContent,FIXED);
  assert.match(un.node.textContent,/不补零、不把 unknown 写成 0 或已判定/);
  assert.doesNotMatch(un.node.textContent,/收益排名第一|晋级通过|交易已放行|发送通知|提交订单/);
  assert.equal(identityTable(page),undefined,'不得列逐身份明细：'+reason);
  assert.equal(leafTable(page),undefined,'不得列逐叶明细：'+reason);
  assert.ok(wb96(page)&&wb90(page)&&wb86(page),'既有段落不受影响：'+reason);
  assertNoNewIO(page);
 }
});

test('新增段落为纯投影：不含请求、定时器、可操作控件、innerHTML 或结论派生',()=>{
 const added=researchSource.slice(researchSource.indexOf('  // WB-100 C3:'),
  researchSource.indexOf("  if(r.mode==='integrated-research')el.append(strategyRegistryEvidenceReadout(r));"));
 assert.ok(added.length>1000);
 assert.doesNotMatch(added,/fetch\(|XMLHttpRequest|WebSocket|setTimeout|setInterval|btn\(|download\(|innerHTML|import\s|require\(/);
 assert.match(added,/facts\(|dataTable\(|detail\(|n\('p'/);
 assert.match(added,/hex64|unknown-pending-qs|descriptive-only-fair-basis-gated|不列收益排名/);
 assert.match(added,/strategiesKeys|projectionKeys|多余键/);
 const page=render({result:backend});
 assertNoNewIO(page);
 const manifest=diagnosticImplementationManifest({root});
 versions.verifyCurrent(manifest);
 {
   const manifest = versions.historical().diagnostic;
   assert.equal(manifest.files.length,456);
   assert.equal(manifest.fingerprint,FINGERPRINT);
 }
});
