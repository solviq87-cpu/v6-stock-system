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
const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'..');
const researchSource=fs.readFileSync(path.join(root,'public/nova/research.js'),'utf8');
const {runCompleteWorkbench}=require(path.join(root,'src/core/complete-workbench'));
const {projectAllStrategyEvaluation,declaredLeaves}=require(path.join(root,'src/core/strategy-registry-coverage'));

// Same real history as final-evaluation-80de-projections.test.js:5 and
// research-environment-matrix-readout.test.mjs:17. Nothing depends on cwd.
const make=(n=65)=>({source:'fixture',asOf:'2026-04-30',stocks:[{symbol:'000001',market:'main',
 volumeUnit:'shares',bars:Array.from({length:n},(_,i)=>{const p=10+i*.03;
  return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:p,high:p+.2,low:p-.2,
   close:p+.05,volume:100000,amount:1000000};})}]});
const fp='a'.repeat(64),leaves=declaredLeaves();
const backend=runCompleteWorkbench({history:make()});
const matrix=backend.finalEvaluation80.environmentStrategyMatrix80d;
const evaluation=backend.finalEvaluation80.allStrategyEvaluation80e;
// Real caller-supplied cells reach BOTH the original 80.d matrix and the new
// 80.d registry projection: one legal supplied-descriptive cell, rest unknown.
const descriptiveBackend=runCompleteWorkbench({history:make(),environmentMatrix:{
 environments:['up','down'],cells:[{declaredKey:leaves[0].declaredKey,environment:'up',
  evidenceHash:fp,scope:'supplied-history-window',samples:10,meanNetReturnPct:1.5}]}});
const descriptiveMatrix=descriptiveBackend.finalEvaluation80.environmentStrategyMatrix80d;
// No real workbench chain supplies an 'evaluated' leaf evaluation, so the
// descriptive-only 80.e display is exercised with the ORIGINAL upstream
// projector over synthetic evaluations (never a hand-forged receipt).
const descriptiveEvaluation=projectAllStrategyEvaluation({evaluations:leaves.slice(0,3).map(l=>({
 declaredKey:l.declaredKey,status:'evaluated',evidenceHash:fp,scope:'supplied-history',samples:7}))});
const descriptiveEvalBackend=(()=>{const copy=structuredClone(descriptiveBackend);
 copy.finalEvaluation80.allStrategyEvaluation80e=descriptiveEvaluation;return copy;})();
// The empty-environment short path produces WB-93's unknown readout with a
// checkable reason; the projection itself never supplies a matrixFingerprint.
const readoutBackend=runCompleteWorkbench({history:make(),environmentMatrix:{environments:[],cells:[]}});

// Isolated DOM harness over the real helper/comparisonCoverage/renderReport body
// of research.js, following research-environment-matrix-readout.test.mjs:32-77.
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
const outer=title('80.d/80.e 注册策略矩阵与全策略评价 · 只读回执');
const matrixSegment=title('80.d 注册策略环境矩阵 · 只读回执');
const evaluationSegment=title('80.e 全策略评价汇编 · 只读回执');
const matrixUnknown=title('80.d 注册策略环境矩阵 · 整段未知');
const evaluationUnknown=title('80.e 全策略评价汇编 · 整段未知');
const wb90=title('80.d 环境矩阵与研究路径覆盖 · 只读回执');
const wb90Unknown=title('80.d 环境矩阵与研究路径覆盖 · 整段未知');
const wb86=title('80.j 数据与因子增量评价 · 只读回执');
const FIXED=/形成矩阵\/评价汇编不等于内容成熟或全部策略已独立验证；缺格为 unknown-not-supplied；completeness 仍 pending-owner-ruling（待归属方裁定，未裁定）；cell\/证据 hash 与 scope 由上游产物供给，本层不认证来源；不产出排名\/晋级\/交易或通知结论/;
function assertNoNewIO(page){
 assert.equal(page.fetches,0,'只读回执不得新增请求');
 assert.equal(page.timers,0,'只读回执不得新增定时器');
 assert.deepEqual(page.buttons.map(x=>x.label),['导出本次证据'],'不得新增可操作控件');
 assert.deepEqual(page.downloads,[]);
}
const matrixTable=page=>page.tables.find(t=>t.headers.includes('格状态'));
const evaluationTable=page=>page.tables.find(t=>t.headers.includes('行状态'));

test('默认态：两字段合法形成物逐字段只读展示，不补零、不列明细、不产出结论',()=>{
 assert.equal(backend.mode,'integrated-research');
 assert.equal(matrix.kind,'dtl-environment-strategy-matrix');
 assert.equal(matrix.formed,true);
 assert.equal(matrix.status,'unknown');
 assert.equal(matrix.strategies,54);
 assert.equal(matrix.totalCells,378);
 assert.equal(matrix.suppliedCells,0);
 assert.equal(matrix.unknownCells,378);
 assert.ok(matrix.matrix.every(r=>Object.values(r.cells).every(c=>c.status==='unknown-not-supplied')));
 assert.equal(evaluation.kind,'dtl-all-strategy-evaluation');
 assert.equal(evaluation.formed,true);
 assert.equal(evaluation.status,'unknown');
 assert.equal(evaluation.evaluated,0);
 assert.equal(evaluation.pendingOwnerRuling,43);
 assert.equal(evaluation.unknownNotSupplied,11);
 const page=render({result:backend}),m=matrixSegment(page),a=evaluationSegment(page);
 assert.ok(outer(page)&&m&&a,'新只读回执必须出现在原研究页');
 assert.equal(matrixUnknown(page),undefined);
 assert.equal(evaluationUnknown(page),undefined);
 for(const seg of [m,a]){
  const all=seg.node.textContent;
  assert.match(all,/最终评价模式 dtl-final-evaluation-80dej/);
  assert.ok(all.includes(backend.finalEvaluation80.dataFingerprint));
  assert.match(all,/pending-owner-ruling（待归属方裁定，未裁定）/);
  assert.match(all,/source-enumerable-native-only/);
  assert.match(all,FIXED,'固定标注');
  assert.match(all,/内容成熟（contentMature） 否|全部策略已独立验证 否/);
  assert.match(all,/交易资格（canTrade） 否/);
  assert.doesNotMatch(all,/可排名|收益排名第一|晋级通过|交易已放行|已裁定|发送通知|提交订单/);
 }
 assert.match(m.node.textContent,/80\.d 形成状态 unknown/);
 assert.match(m.node.textContent,/未取得可核验所供格，不列计数、逐格数值或排名/);
 assert.match(a.node.textContent,/80\.e 形成状态 unknown/);
 assert.match(a.node.textContent,/不等于全部策略已独立验证；未知不写成 0 或已评价/);
 assert.equal(matrixTable(page),undefined,'unknown 态不得列逐格明细');
 assert.equal(evaluationTable(page),undefined,'unknown 态不得列逐叶明细');
 assert.doesNotMatch(page.all,/所供格（suppliedCells） 0|已评价 0 \/ 54/);
 assertNoNewIO(page);
});

test('descriptive-only 矩阵合法回显计数、按 environments 分组的逐格明细与上游 hash/scope',()=>{
 assert.equal(descriptiveMatrix.status,'descriptive-only');
 assert.equal(descriptiveMatrix.suppliedCells,1);
 assert.equal(descriptiveMatrix.unknownCells,107);
 assert.equal(descriptiveMatrix.totalCells,108);
 const page=render({result:descriptiveBackend}),m=matrixSegment(page),all=m.node.textContent;
 assert.ok(m);
 assert.match(all,/80\.d 形成状态 descriptive-only/);
 assert.match(all,/声明策略 \/ 环境格 54 \/ 108/);
 assert.match(all,/所供格（suppliedCells） 1/);
 assert.match(all,/未知格（unknownCells） 107/);
 assert.match(all,/矩阵指纹/);
 assert.ok(all.includes(descriptiveMatrix.matrixFingerprint));
 assert.match(all,/逐格明细 · up 环境/);
 assert.match(all,/逐格明细 · down 环境/);
 assert.match(all,FIXED);
 assert.match(all,/缺格为 unknown-not-supplied，不补零、不换算为已评价/);
 assert.ok(all.includes(fp),'cell 证据 hash 原样回显');
 assert.match(all,/supplied-history-window/);
 assert.equal(page.tables.filter(t=>t.headers.includes('格状态')).length,2,'按 environments 分组');
 const up=page.tables.filter(t=>t.headers.includes('格状态'))[0];
 assert.equal(up.cells.length,54,'逐叶逐格原样列示');
 assert.equal(up.headers.join('|'),'叶标识|来源标识|支持状态|格状态|证据指纹|范围|样本|平均净收益（%）');
 assert.equal(up.cells[0][3],'supplied-descriptive');
 assert.equal(up.cells[0][4],fp);
 assert.equal(up.cells[1][3],'unknown-not-supplied');
 assert.doesNotMatch(all,/可排名|收益排名第一|晋级通过|已裁定|交易已放行/);
 // 80.e stays unknown on the same receipt; no zero-filling across fields.
 assert.match(evaluationSegment(page).node.textContent,/80\.e 形成状态 unknown/);
 assert.equal(evaluationTable(page),undefined);
 assertNoNewIO(page);
});

test('descriptive-only 评价汇编合法回显逐叶明细、计数与固定标注',()=>{
 assert.equal(descriptiveEvaluation.status,'descriptive-only');
 assert.equal(descriptiveEvaluation.evaluated,3);
 assert.equal(descriptiveEvaluation.pendingOwnerRuling,43);
 assert.equal(descriptiveEvaluation.unknownNotSupplied,8);
 const page=render({result:descriptiveEvalBackend}),a=evaluationSegment(page),all=a.node.textContent;
 assert.ok(a);
 assert.match(all,/80\.e 形成状态 descriptive-only/);
 assert.match(all,/声明叶 \/ 已评价 54 \/ 3/);
 assert.match(all,/待归属方裁定 \/ 未供给 43 \/ 8/);
 assert.match(all,/逐叶评价明细 · 按 declaredKey/);
 assert.match(all,/pending-owner-ruling 与 unknown-not-supplied 逐叶明列，不补零、不改写为已评价/);
 assert.match(all,FIXED);
 const table=evaluationTable(page);
 assert.ok(table);
 assert.equal(table.cells.length,54);
 assert.equal(table.headers.join('|'),'叶标识|来源标识|支持状态|行状态|证据指纹|范围|样本');
 assert.equal(table.cells[0][3],'evaluated-descriptive');
 assert.equal(table.cells[0][4],fp);
 assert.match(all,/evidenceHash|supplied-history/);
 assert.doesNotMatch(all,/全部策略已独立验证 是|晋级通过|已裁定|可排名|立即交易/);
 assertNoNewIO(page);
});

test('WB-93 unknown readout 显示可核原因，不列 matrix/rows、不把 unknown 写成 0',()=>{
 const f=readoutBackend.finalEvaluation80;
 assert.equal(f.environmentStrategyMatrix80d.formed,false);
 assert.equal(f.environmentStrategyMatrix80d.reason,'projection-contract-violation:matrixFingerprint');
 const page=render({result:readoutBackend}),m=matrixUnknown(page),all=m.node.textContent;
 assert.ok(m);
 assert.equal(matrixSegment(page),undefined);
 assert.match(all,/可核原因 projection-contract-violation:matrixFingerprint/);
 assert.match(all,/80\.d 形成状态 未知/);
 assert.match(all,/所供格（suppliedCells） 未知/);
 assert.match(all,/矩阵指纹 未知/);
 assert.match(all,/逐格明细 未知/);
 assert.match(all,/不补零、不把 unknown 写成 0 或已评价，不列 matrix\/rows/);
 assert.match(all,FIXED);
 assert.doesNotMatch(all,/矩阵指纹 [0-9a-f]{64}/);
 assert.equal(matrixTable(page),undefined);
 assert.ok(evaluationSegment(page),'另一字段独立过门，不相互补零');
 assertNoNewIO(page);
 // A legal 80.e readout shape (WB-93 unknown factory) is displayed with its reason.
 const copy=structuredClone(readoutBackend);
 copy.finalEvaluation80.allStrategyEvaluation80e={schemaVersion:1,kind:'dtl-all-strategy-evaluation-readout',
  originalConditions:['80.e'],formed:false,status:'unknown',reason:'projection-contract-violation:shape',
  canTrade:false,allStrategiesEvaluated:false,acceptanceRegistered:false,completeness:'pending-owner-ruling'};
 const other=render({result:copy}),a=evaluationUnknown(other);
 assert.ok(a);
 assert.match(a.node.textContent,/可核原因 projection-contract-violation:shape/);
 assert.equal(evaluationTable(other),undefined);
 assert.ok(matrixUnknown(other));
 assertNoNewIO(other);
});

test('伪造 kind/formed/flags/枚举/算术/64hex/去重一律该段未知且可核，另一段与既有段不受影响',()=>{
 const mutate=f=>{const copy=structuredClone(descriptiveEvalBackend);f(copy.finalEvaluation80);return copy;};
 const cases=[
  ['80.d kind 非原枚举',x=>{x.environmentStrategyMatrix80d.kind='dtl-other';},'matrix'],
  ['80.d originalConditions 不符',x=>{x.environmentStrategyMatrix80d.originalConditions=['80.e'];},'matrix'],
  ['80.d formed 非原布尔',x=>{x.environmentStrategyMatrix80d.formed='yes';},'matrix'],
  ['80.d canTrade 不为 false',x=>{x.environmentStrategyMatrix80d.canTrade=true;},'matrix'],
  ['80.d contentMature 不为 false',x=>{x.environmentStrategyMatrix80d.contentMature=true;},'matrix'],
  ['80.d allStrategiesEvaluated 不为 false',x=>{x.environmentStrategyMatrix80d.allStrategiesEvaluated=true;},'matrix'],
  ['80.d acceptanceRegistered 不为 false',x=>{x.environmentStrategyMatrix80d.acceptanceRegistered=true;},'matrix'],
  ['80.d completeness 非 pending-owner-ruling',x=>{x.environmentStrategyMatrix80d.completeness='ruled';},'matrix'],
  ['80.d registryScope 非 source-enumerable-native-only',x=>{x.environmentStrategyMatrix80d.registryScope='all';},'matrix'],
  ['80.d status 非原枚举',x=>{x.environmentStrategyMatrix80d.status='ready';},'matrix'],
  ['80.d matrixFingerprint 不是 64 位十六进制指纹',x=>{x.environmentStrategyMatrix80d.matrixFingerprint='z'.repeat(64);},'matrix'],
  ['80.d totalCells 与声明分母不一致',x=>{x.environmentStrategyMatrix80d.totalCells=107;},'matrix'],
  ['80.d 所供/未知格计数不自洽',x=>{x.environmentStrategyMatrix80d.unknownCells=106;},'matrix'],
  ['80.d matrix 与 strategies 不一致',x=>{x.environmentStrategyMatrix80d.matrix.pop();},'matrix'],
  ['80.d matrix 行 declaredKey 重复',x=>{x.environmentStrategyMatrix80d.matrix[1].declaredKey=x.environmentStrategyMatrix80d.matrix[0].declaredKey;},'matrix'],
  ['80.d 逐格环境清单不符',x=>{delete x.environmentStrategyMatrix80d.matrix[0].cells.down;},'matrix'],
  ['80.d 格状态非原枚举',x=>{x.environmentStrategyMatrix80d.matrix[0].cells.up.status='evaluated';},'matrix'],
  ['80.d 所供格 evidenceHash 不是 64 位十六进制指纹',x=>{x.environmentStrategyMatrix80d.matrix[0].cells.up.evidenceHash='bad';},'matrix'],
  ['80.d 所供格 scope 为空',x=>{x.environmentStrategyMatrix80d.matrix[0].cells.up.scope='';},'matrix'],
  ['80.d 所供格 samples 非有限计数',x=>{x.environmentStrategyMatrix80d.matrix[0].cells.up.samples=NaN;},'matrix'],
  ['80.d 所供格 meanNetReturnPct 非有限数值',x=>{x.environmentStrategyMatrix80d.matrix[0].cells.up.meanNetReturnPct=Infinity;},'matrix'],
  ['80.d 未知格携带证据',x=>{x.environmentStrategyMatrix80d.matrix[1].cells.up.evidenceHash=fp;},'matrix'],
  ['80.d 所供格数与逐格状态不一致',x=>{x.environmentStrategyMatrix80d.suppliedCells=2;x.environmentStrategyMatrix80d.unknownCells=106;},'matrix'],
  ['80.d limitations 缺失',x=>{delete x.environmentStrategyMatrix80d.limitations;},'matrix'],
  ['80.e kind 非原枚举',x=>{x.allStrategyEvaluation80e.kind='dtl-other';},'evaluation'],
  ['80.e originalConditions 不符',x=>{x.allStrategyEvaluation80e.originalConditions=['80.d'];},'evaluation'],
  ['80.e formed 非原布尔',x=>{x.allStrategyEvaluation80e.formed='yes';},'evaluation'],
  ['80.e canTrade 不为 false',x=>{x.allStrategyEvaluation80e.canTrade=true;},'evaluation'],
  ['80.e acceptanceRegistered 不为 false',x=>{x.allStrategyEvaluation80e.acceptanceRegistered=true;},'evaluation'],
  ['80.e allStrategiesIndependentlyVerified 不为 false',x=>{x.allStrategyEvaluation80e.allStrategiesIndependentlyVerified=true;},'evaluation'],
  ['80.e completeness 非 pending-owner-ruling',x=>{x.allStrategyEvaluation80e.completeness='ruled';},'evaluation'],
  ['80.e registryScope 非 source-enumerable-native-only',x=>{x.allStrategyEvaluation80e.registryScope='all';},'evaluation'],
  ['80.e status 非原枚举',x=>{x.allStrategyEvaluation80e.status='ready';},'evaluation'],
  ['80.e 行状态非原枚举',x=>{x.allStrategyEvaluation80e.rows[3].status='evaluated';},'evaluation'],
  ['80.e 行 declaredKey 重复',x=>{x.allStrategyEvaluation80e.rows[4].declaredKey=x.allStrategyEvaluation80e.rows[3].declaredKey;},'evaluation'],
  ['80.e 已评价行 evidenceHash 不是 64 位十六进制指纹',x=>{x.allStrategyEvaluation80e.rows[0].evidenceHash='zz';},'evaluation'],
  ['80.e 已评价行 scope 为空',x=>{x.allStrategyEvaluation80e.rows[0].scope='  ';},'evaluation'],
  ['80.e 计数与声明分母不一致',x=>{x.allStrategyEvaluation80e.evaluated=4;},'evaluation'],
  ['80.e rows 与 declaredLeaves 不一致',x=>{x.allStrategyEvaluation80e.rows.pop();},'evaluation'],
  ['80.e 待裁定数与逐行状态不一致',x=>{x.allStrategyEvaluation80e.pendingOwnerRuling=42;x.allStrategyEvaluation80e.unknownNotSupplied=9;},'evaluation'],
  ['80.e 未评价行携带证据',x=>{x.allStrategyEvaluation80e.rows[3].evidenceHash=fp;},'evaluation'],
  ['最终评价 mode 不符',x=>{x.mode='other';},'both'],
  ['最终评价 dataFingerprint 不是 64 位十六进制指纹',x=>{x.dataFingerprint='Z'.repeat(64);},'both'],
  ['最终评价 contributionVerified 不为 false',x=>{x.contributionVerified=true;},'both'],
  ['缺少 environmentStrategyMatrix80d 回执',x=>{delete x.environmentStrategyMatrix80d;},'matrix'],
  ['缺少 allStrategyEvaluation80e 回执',x=>{delete x.allStrategyEvaluation80e;},'evaluation']
 ];
 assert.equal(cases.length,46);
 for(const [reason,apply,scope]of cases){
  const page=render({result:mutate(apply)});
  if(scope!=='evaluation'){
   const un=matrixUnknown(page);
   assert.ok(un,'80.d 整段未知：'+reason);
   assert.ok(un.node.textContent.includes('可核原因 '+reason.split('；')[0]),'80.d 可核原因：'+reason);
   assert.equal(matrixSegment(page),undefined,'不得同时列 80.d 正式回执：'+reason);
   assert.equal(matrixTable(page),undefined,'不得列逐格明细：'+reason);
   assert.match(un.node.textContent,FIXED);
  }
  if(scope!=='matrix'){
   const un=evaluationUnknown(page);
   assert.ok(un,'80.e 整段未知：'+reason);
   assert.ok(un.node.textContent.includes('可核原因 '+reason.split('；')[0]),'80.e 可核原因：'+reason);
   assert.equal(evaluationSegment(page),undefined,'不得同时列 80.e 正式回执：'+reason);
   assert.equal(evaluationTable(page),undefined,'不得列逐叶明细：'+reason);
   assert.match(un.node.textContent,FIXED);
  }
  if(scope==='matrix')assert.ok(evaluationSegment(page),'另一字段不受影响：'+reason);
  if(scope==='evaluation')assert.ok(matrixSegment(page),'另一字段不受影响：'+reason);
  if(scope==='both')assert.ok(wb90Unknown(page),'最终评价门同步退回 WB-90 未知：'+reason);
  else{
   assert.ok(wb90(page),'WB-90 段不受影响：'+reason);
   assert.equal(wb90Unknown(page),undefined,'WB-90 门不受影响：'+reason);
  }
  if(scope==='both')assert.ok(title('80.j 数据与因子增量评价 · 整段未知')(page),'最终评价门同步退回 WB-86 未知：'+reason);
  else assert.ok(wb86(page),'WB-86 段不受影响：'+reason);
  assertNoNewIO(page);
 }
});

test('既有 comparisonCoverage / WB-86 / WB-90 段文案与渲染顺序不变，非 integrated 报告不新增段落',()=>{
 const page=render({result:descriptiveEvalBackend});
 const labels=page.events.filter(e=>e.kind==='box').map(e=>e.label);
 const at=t=>labels.indexOf(t);
 assert.ok(at('市场判断链待核验')>=0&&at('策略可比性')>=0);
 assert.ok(at('市场判断链待核验')<at('策略可比性'));
 assert.ok(at('策略可比性')<at('80.j 数据与因子增量评价 · 只读回执'));
 assert.ok(at('80.j 数据与因子增量评价 · 只读回执')<at('80.d 环境矩阵与研究路径覆盖 · 只读回执'));
 assert.ok(at('80.d 环境矩阵与研究路径覆盖 · 只读回执')<at('80.d 注册策略环境矩阵 · 只读回执'));
 assert.ok(at('80.d 注册策略环境矩阵 · 只读回执')<at('80.e 全策略评价汇编 · 只读回执'));
 assert.ok(at('80.e 全策略评价汇编 · 只读回执')<at('80.d/80.e 注册策略矩阵与全策略评价 · 只读回执'));
 const coverageBox=page.boxes.find(b=>b.args[0]==='策略可比性');
 assert.match(coverageBox.node.textContent,/仅核对原评价器覆盖。缺少共同基准和可成交证据，不作收益排名。/);
 assert.match(wb86(page).node.textContent,/不认证独立贡献、不补零、不显示概率，不生成交易、通知或晋级入口。/);
 assert.match(wb90(page).node.textContent,/pending-owner-ruling（待归属方裁定，未裁定）/);
 assertNoNewIO(page);
 const other=render({result:{phenomena:undefined,breadthDaily:undefined}});
 assert.equal(outer(other),undefined);
 assert.equal(matrixSegment(other),undefined);
 assert.equal(evaluationSegment(other),undefined);
 assert.equal(matrixUnknown(other),undefined);
 assert.equal(evaluationUnknown(other),undefined);
 assert.ok(other.events.some(e=>e.kind==='box'&&e.label==='市场判断链待核验'));
 assertNoNewIO(other);
});

test('新增段落不含请求、定时器、可操作控件或 innerHTML 注入',()=>{
 const added=researchSource.slice(researchSource.indexOf('  // WB-96:'),
  researchSource.indexOf("  if(r.mode==='integrated-research')el.append(environmentStrategyRegistryReadout(r));"));
 assert.ok(added.length>1000);
 assert.doesNotMatch(added,/fetch\(|XMLHttpRequest|WebSocket|setTimeout|setInterval|btn\(|download\(|innerHTML|import\s|require\(/);
 assert.match(added,/textContent|n\('p'|facts\(|dataTable\(|detail\(/);
 assert.match(added,/hex64|matrixFingerprint|unknown-not-supplied/);
 const page=render({result:backend});
 assertNoNewIO(page);
});
