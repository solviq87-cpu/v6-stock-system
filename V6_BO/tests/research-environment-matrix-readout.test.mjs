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
const researchSource=fs.readFileSync(path.join(here,'../public/nova/research.js'),'utf8');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');

// The same real history used by research-data-factor-increment-readout.test.mjs:17
// and complete-workbench-multi-window-display.test.mjs:10.
const make=(n=110)=>({source:'simulated',asOf:'2026-11-05',stocks:['600001','000001'].map((symbol,j)=>({symbol,bars:Array.from({length:n},(_,i)=>{const close=10+j+i*.02;return {date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),open:close,high:close*1.01,low:close*.99,close,volume:100000};})}))});
const fp='a'.repeat(64);
const cell=(key,env,metric)=>({declaredKey:key,environment:env,status:'observed',
 windowStart:'2025-01-01',windowEnd:'2025-04-01',benchmarkId:'bm-native',executionBasis:'native-daily',
 dataFingerprint:fp,sampleCount:60,metric});
// Real finalEvaluation80 receipts from the original workbench entry: the
// unknown formation (no supplied cell) and the observed-descriptive formation
// (two caller-supplied cells bound before this history's asOf).
const backend=runCompleteWorkbench({history:make()});
const observedBackend=runCompleteWorkbench({history:make(),environmentMatrix:{
 environments:['牛','熊'],cells:[cell('native:fourteen','牛',1.23),cell('native:bazi','牛',1.10)]}});
const matrix=backend.finalEvaluation80.environmentMatrix80d;
const observedMatrix=observedBackend.finalEvaluation80.environmentMatrix80d;
const paths=backend.finalEvaluation80.existingResearchPaths;
const proofLimit=backend.finalEvaluation80.proofLimit;

// Isolated DOM harness over the real helper/comparisonCoverage/renderReport body
// of research.js, following research-data-factor-increment-readout.test.mjs:33-77.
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
const flatText=x=>{if(x===null||x===undefined)return '未知';if(typeof x!=='object')return val(x);try{return JSON.stringify(x).slice(0,4000);}catch{return '未知';}};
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
 const root=c.renderReport(result,{});
 return {root,all:root.textContent,boxes,facts,metrics,tables,evidence,buttons,downloads,events,fetches,timers,c};
}
const segment=page=>page.boxes.find(b=>b.args[0]==='80.d 环境矩阵与研究路径覆盖 · 只读回执');
const unknownSegment=page=>page.boxes.find(b=>b.args[0]==='80.d 环境矩阵与研究路径覆盖 · 整段未知');
const wb86Segment=page=>page.boxes.find(b=>b.args[0]==='80.j 数据与因子增量评价 · 只读回执');
function assertNoNewIO(page){
 assert.equal(page.fetches,0,'只读回执不得新增请求');
 assert.equal(page.timers,0,'只读回执不得新增定时器');
 assert.deepEqual(page.buttons.map(x=>x.label),['导出本次证据'],'不得新增可操作控件');
 assert.deepEqual(page.downloads,[]);
}

test('真实 80.d unknown 态按原字段接入原研究页：形成状态、待裁定、路径与证明边界',()=>{
 assert.equal(backend.mode,'integrated-research');
 assert.equal(matrix.status,'unknown');
 assert.equal(matrix.reason,'no-observed-cell');
 assert.equal(matrix.observedCells,0);
 assert.equal(matrix.completeness,'pending-owner-ruling');
 assert.equal(matrix.registryScope,'source-enumerable-native-only');
 assert.equal(paths.publicAudit.status,'not-run');
 assert.equal(paths.adaptive.status,'not-run');
 const page=render({result:backend}),seg=segment(page);
 assert.ok(seg,'80.d 只读回执必须出现在原研究页');
 const all=seg.node.textContent;
 assert.match(all,/最终评价模式 dtl-final-evaluation-80dej/);
 assert.ok(all.includes(backend.finalEvaluation80.dataFingerprint),'数据指纹');
 assert.match(all,/80\.d 形成状态 unknown/);
 assert.match(all,/no-observed-cell/);
 assert.match(all,/pending-owner-ruling（待归属方裁定，未裁定）/);
 assert.match(all,/source-enumerable-native-only/);
 assert.match(all,/未知（未取得可核验观测，不等于零）/);
 assert.doesNotMatch(all,/已观测环境格 0/);
 assert.match(all,/公平排名门（rankingAllowed） 否（逐环境均为 false，不产出排名）/);
 assert.match(all,/逐环境公平排名门 · 7 项/);
 assert.match(all,/fewer-than-two-observed-leaves-share-identical-window-benchmark-execution-data/);
 assert.match(all,/逐叶环境格状态 · 54 叶 × 7 环境/);
 assert.match(all,/unknown-not-supplied|unsupported-not-wired/);
 assert.doesNotMatch(all,/已裁定|收益排名第一|可买入|提交订单|立即交易|发送通知|已晋级|可排名/);
 assertNoNewIO(page);
});

test('observed-descriptive 态回显观测格、门原因与逐叶环境格，不产出排名或晋级',()=>{
 assert.equal(observedMatrix.status,'observed-descriptive');
 assert.equal(observedMatrix.reason,null);
 assert.equal(observedMatrix.observedCells,2);
 assert.equal(observedMatrix.rankingGate['牛'].rankingAllowed,false);
 assert.equal(observedMatrix.rankingGate['牛'].declaredBasisMatches,true);
 const page=render({result:observedBackend}),seg=segment(page);
 assert.ok(seg);
 const all=seg.node.textContent;
 assert.match(all,/80\.d 形成状态 observed-descriptive/);
 assert.match(all,/已观测环境格 2/);
 assert.match(all,/已观测环境格为描述性，不构成独立贡献或公平可比裁定/);
 assert.match(all,/review-observed-cells/);
 assert.match(all,/caller-basis-not-verified-against-native-run/);
 assert.match(all,/逐环境公平排名门 · 2 项/);
 assert.match(all,/逐叶环境格状态 · 54 叶 × 2 环境/);
 assert.match(all,/native:fourteen/);
 assert.ok(page.tables.some(t=>t.headers.includes('叶标识')&&t.headers.includes('牛')&&t.cells.length===54),'逐叶环境格表');
 assert.ok(page.tables.some(t=>t.headers.includes('rankingAllowed')&&t.cells.length===2),'逐环境门表');
 assert.doesNotMatch(all,/可排名|收益排名第一|晋级通过|交易已放行|已裁定/);
 assertNoNewIO(page);
});

test('existingResearchPaths 与 proofLimit 按原字段回显，不补基准、不改写状态枚举',()=>{
 const page=render({result:backend}),seg=segment(page),all=seg.node.textContent;
 assert.ok(all.includes(proofLimit),'proofLimit 全文');
 assert.match(all,/公开规则审计状态 not-run/);
 assert.match(all,/自适应研究路径状态 not-run/);
 assert.match(all,/公平比较已验证 否/);
 assert.match(all,/交易资格（canTrade） 否/);
 assert.match(all,/已并入叶矩阵 否/);
 assert.match(all,/既有研究路径 · 公开规则审计（not-run）/);
 assert.match(all,/既有研究路径 · 自适应研究（not-run）/);
 assert.match(all,/V6_BO\/src\/strategy\/public-rule-forward-audit\.js/);
 assert.match(all,/V6_BO\/src\/core\/adaptive-market-lab\.js/);
 assert.match(all,/未取得，不设基准/);
 for(const rule of paths.publicAudit.rules)assert.ok(all.includes(rule.sourceId),rule.sourceId);
 for(const rule of paths.adaptive.rules)assert.ok(all.includes(rule.declaredKey),rule.declaredKey);
 assert.ok(page.tables.some(t=>t.headers.includes('结果状态')&&t.cells.length===paths.publicAudit.rules.length),'公开规则逐条');
 assert.ok(page.tables.some(t=>t.headers.includes('声明键')&&t.cells.length===paths.adaptive.rules.length),'自适应规则逐条');
 assert.match(all,/环境定义 · 原样列示/);
 assert.ok(page.evidence.some(x=>x&&x.version==='dtl80d-env-v1'&&x.declaredBeforeRun===true),'环境定义原件原样列示');
 assertNoNewIO(page);
});

test('rankingGate 逐环境回显 rankingAllowed=false、可比组原因与范围说明，不把待裁定写成已裁定',()=>{
 const page=render({result:observedBackend}),seg=segment(page),all=seg.node.textContent;
 assert.match(all,/公平排名门（rankingAllowed） 否（逐环境均为 false，不产出排名）/);
 assert.match(all,/pending-owner-ruling（待归属方裁定，未裁定）/);
 assert.match(all,/ranking covers source-enumerable leaves only; not all formal\/research strategies until C\/QS ruling/);
 assert.match(all,/可比组（仅描述）/);
 assert.match(all,/caller-basis-not-verified-against-native-run/);
 assert.doesNotMatch(all,/已裁定|排名已获准|可排名|晋级结论/);
 const gateTable=page.tables.find(t=>t.headers.includes('rankingAllowed'));
 assert.ok(gateTable);
 for(const row of gateTable.cells)assert.equal(row[1],'否','逐环境 rankingAllowed 必须回显否');
 assertNoNewIO(page);
});

test('伪造 64hex、枚举、flags、非有限值或形状一律整段未知并给出可核原因',()=>{
 const mutate=f=>{const copy=structuredClone(backend);f(copy);return copy;};
 const mutateObserved=f=>{const copy=structuredClone(observedBackend);f(copy);return copy;};
 const cases=[
  ['最终评价 mode 不符',mutate(c=>{c.finalEvaluation80.mode='other-mode';})],
  ['最终评价 schemaVersion 不符',mutate(c=>{c.finalEvaluation80.schemaVersion=2;})],
  ['最终评价 dataFingerprint 不是 64 位十六进制指纹',mutate(c=>{c.finalEvaluation80.dataFingerprint='Z'.repeat(64);})],
  ['最终评价 canTrade 不为 false',mutate(c=>{c.finalEvaluation80.canTrade=true;})],
  ['最终评价 autoPromotion 不为 false',mutate(c=>{c.finalEvaluation80.autoPromotion=true;})],
  ['最终评价 contributionVerified 不为 false',mutate(c=>{c.finalEvaluation80.contributionVerified=true;})],
  ['80.d status 非原枚举',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.status='ready';})],
  ['80.d completeness 非 pending-owner-ruling',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.completeness='ruled';})],
  ['80.d registryScope 非 source-enumerable-native-only',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.registryScope='all-strategies';})],
  ['80.d nextAction 非原枚举',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.nextAction='rank-now';})],
  ['80.d 计数非有限数值',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.leafCount=NaN;})],
  ['缺少 80.d rankingGate 回执',mutate(c=>{delete c.finalEvaluation80.environmentMatrix80d.rankingGate;})],
  ['rankingGate.rankingAllowed 不为 false',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.rankingGate['牛'].rankingAllowed=true;})],
  ['rankingGate allDeclaredLeavesComparable 非 false',mutateObserved(c=>{c.finalEvaluation80.environmentMatrix80d.rankingGate['牛'].allDeclaredLeavesComparable=true;})],
  ['rankingGate basisGroups 逐项不符',mutateObserved(c=>{c.finalEvaluation80.environmentMatrix80d.rankingGate['牛'].basisGroups[0].dataFingerprint='bad';})],
  ['80.d rows 缺失或与叶数不一致',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.rows.pop();})],
  ['80.d 环境格状态非原枚举',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.rows[0].cells['牛'].status='fake';})],
  ['80.d sampleCount 非有限计数',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.rows[0].cells['牛'].sampleCount=NaN;})],
  ['80.d metric 非有限数值',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.rows[0].cells['牛'].metric=Infinity;})],
  ['80.d 环境格 dataFingerprint 不是 64 位十六进制指纹',mutateObserved(c=>{c.finalEvaluation80.environmentMatrix80d.rows[0].cells['牛'].dataFingerprint='zz';})],
  ['80.d rejectedCells 缺失',mutate(c=>{delete c.finalEvaluation80.environmentMatrix80d.rejectedCells;})],
  ['缺少 80.d observedEvidence 回执',mutate(c=>{delete c.finalEvaluation80.environmentMatrix80d.observedEvidence;})],
  ['observedEvidence 逐格计数或状态不符',mutate(c=>{c.finalEvaluation80.environmentMatrix80d.observedEvidence.rows[0].cells['up'].evaluated=Infinity;})],
  ['缺少 existingResearchPaths 回执',mutate(c=>{delete c.finalEvaluation80.existingResearchPaths;})],
  ['existingResearchPaths fairComparisonVerified 非 false',mutate(c=>{c.finalEvaluation80.existingResearchPaths.fairComparisonVerified=true;})],
  ['existingResearchPaths canTrade 非 false',mutate(c=>{c.finalEvaluation80.existingResearchPaths.canTrade=true;})],
  ['existingResearchPaths addedToLeafMatrices 非 false',mutate(c=>{c.finalEvaluation80.existingResearchPaths.addedToLeafMatrices=true;})],
  ['publicAudit status 非原枚举',mutate(c=>{c.finalEvaluation80.existingResearchPaths.publicAudit.status='ready';})],
  ['publicAudit rule.status 非原枚举',mutate(c=>{c.finalEvaluation80.existingResearchPaths.publicAudit.rules[0].status='x';})],
  ['publicAudit datasetFingerprint 不是 64 位十六进制指纹',mutate(c=>{c.finalEvaluation80.existingResearchPaths.publicAudit.datasetFingerprint='z';})],
  ['adaptive status 非 not-run',mutate(c=>{c.finalEvaluation80.existingResearchPaths.adaptive.status='audited';})],
  ['proofLimit 缺失或类型不符',mutate(c=>{delete c.finalEvaluation80.proofLimit;})],
  ['缺少 environmentMatrix80d 回执',mutate(c=>{delete c.finalEvaluation80.environmentMatrix80d;})]
 ];
 assert.equal(cases.length,33);
 for(const [reason,result]of cases){
  const page=render({result}),unknown=unknownSegment(page),seg=unknown?.node.textContent||'';
  assert.ok(unknown,'整段未知必须出现：'+reason);
  assert.ok(seg.includes('可核原因 '+reason),'可核原因：'+reason);
  assert.equal(segment(page),undefined,'不得同时显示正式只读回执：'+reason);
  assert.ok(!page.tables.some(t=>t.headers.includes('rankingAllowed')),'不得列逐环境门表：'+reason);
  assert.ok(!page.tables.some(t=>t.headers.includes('结果状态')),'不得列既有研究路径：'+reason);
  assert.match(seg,/不补零、不列公平排名/);
  assert.match(seg,/公平排名门（rankingAllowed） 未知/);
  assert.match(seg,/注册清单完整性 未知/);
  assert.match(seg,/证明边界（proofLimit） 未知/);
  assert.doesNotMatch(seg,/最终评价模式 dtl-final-evaluation-80dej|pending-owner-ruling（待归属方裁定，未裁定）/);
  assertNoNewIO(page);
 }
});

test('既有 comparisonCoverage 与 WB-86 段文案及渲染顺序不变',()=>{
 const page=render({result:backend});
 const labels=page.events.filter(e=>e.kind==='box').map(e=>e.label);
 assert.ok(labels.includes('市场判断链待核验'),'WB-68 market-judgment 段落');
 assert.ok(labels.includes('策略可比性'),'原 comparisonCoverage 段落');
 assert.ok(labels.indexOf('市场判断链待核验')<labels.indexOf('策略可比性'));
 assert.ok(labels.indexOf('策略可比性')<labels.indexOf('80.j 数据与因子增量评价 · 只读回执'));
 assert.ok(labels.indexOf('80.j 数据与因子增量评价 · 只读回执')<labels.indexOf('80.d 环境矩阵与研究路径覆盖 · 只读回执'));
 const coverageBox=page.boxes.find(b=>b.args[0]==='策略可比性');
 assert.match(coverageBox.node.textContent,/仅核对原评价器覆盖。缺少共同基准和可成交证据，不作收益排名。/);
 assert.match(coverageBox.node.textContent,new RegExp(backend.finalEvaluation80.dataFingerprint));
 const wb86=wb86Segment(page);
 assert.ok(wb86,'WB-86 段仍存在');
 assert.match(wb86.node.textContent,/按最终评价原件回显，不认证独立贡献、不补零、不显示概率，不生成交易、通知或晋级入口。/);
 assert.match(wb86.node.textContent,/80\.j 形成状态 formed-with-gaps/);
 assertNoNewIO(page);
 // Non-integrated reports keep their original paragraphs and must not show the readout.
 const other=render({result:{phenomena:undefined,breadthDaily:undefined}});
 assert.equal(segment(other),undefined);
 assert.equal(unknownSegment(other),undefined);
 assert.ok(other.events.some(e=>e.kind==='box'&&e.label==='市场判断链待核验'));
 assertNoNewIO(other);
});

test('新增段落不含请求、定时器、可操作控件或 innerHTML 注入',()=>{
 const added=researchSource.slice(researchSource.indexOf('  function environmentMatrixReadout('),
  researchSource.indexOf("  if(r.mode==='integrated-research')el.append(environmentMatrixReadout(r));"));
 assert.ok(added.length>1000);
 assert.doesNotMatch(added,/fetch\(|XMLHttpRequest|WebSocket|setTimeout|setInterval|btn\(|download\(|innerHTML|import\s|require\(/);
 assert.match(added,/textContent|n\('p'|facts\(|dataTable\(|detail\(/);
 const page=render({result:backend});
 assertNoNewIO(page);
});
