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

// The same real history used by complete-workbench-multi-window-display.test.mjs:10.
const make=(n=110)=>({source:'simulated',asOf:'2026-11-05',stocks:['600001','000001'].map((symbol,j)=>({symbol,bars:Array.from({length:n},(_,i)=>{const close=10+j+i*.02;return {date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),open:close,high:close*1.01,low:close*.99,close,volume:100000};})}))});
// Real 80.j / incrementalStudy / runEvidence80p receipts from the original workbench entry.
const backend=runCompleteWorkbench({history:make()});
const sample=backend.finalEvaluation80.dataFactorIncrement80j;
const trace=backend.finalEvaluation80.runEvidence80p;
// Caller-supplied paired with/without originals, bound before this history's asOf.
const fp='b'.repeat(64);
const pair=(i,withValuePct,withoutValuePct)=>({pairId:'p'+i,symbol:String(600000+i),
 signalDate:'2025-02-06',targetDate:'2025-02-13',outcomeKnownAt:Date.parse('2025-02-13T16:00:00+08:00'),
 receiptHash:fp,withValuePct,withoutValuePct});
const arms=[{dataKind:'market-quote',scope:'with-vs-without-data-kind',cohortFingerprint:fp,
 windowFingerprint:'c'.repeat(64),costFingerprint:fp,horizonDays:5,source:'archive',
 pairs:[pair(1,3,2),pair(2,4,2)]}];
const descriptiveBackend=runCompleteWorkbench({history:make(),dataKindArms:arms,dataKindQs:{minPairs:2}});
const descriptiveStudy=descriptiveBackend.finalEvaluation80.dataFactorIncrement80j.incrementalStudy;

// Isolated DOM harness over the real helper/comparisonCoverage/renderReport body
// of research.js, following market-phenomena-breadth-daily-display.test.mjs:38-66.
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
const segment=page=>page.boxes.find(b=>b.args[0]==='80.j 数据与因子增量评价 · 只读回执');
const unknownSegment=page=>page.boxes.find(b=>b.args[0]==='80.j 数据与因子增量评价 · 整段未知');
function assertNoNewIO(page){
 assert.equal(page.fetches,0,'只读回执不得新增请求');
 assert.equal(page.timers,0,'只读回执不得新增定时器');
 assert.deepEqual(page.buttons.map(x=>x.label),['导出本次证据'],'不得新增可操作控件');
 assert.deepEqual(page.downloads,[]);
}

test('真实 80.j 回执按原字段接入原研究页：原件、权限 flags、unknown 原因与缺项',()=>{
 assert.equal(backend.mode,'integrated-research');
 assert.equal(sample.status,'formed-with-gaps');
 assert.equal(sample.incrementalStudy.status,'unknown');
 assert.equal(sample.artifacts.length,4);
 assert.equal(trace.status,'unknown');
 const page=render({result:backend}),seg=segment(page);
 assert.ok(seg,'80.j 只读回执必须出现在原研究页');
 const all=seg.node.textContent;
 assert.match(all,/最终评价模式 dtl-final-evaluation-80dej/);
 assert.match(all,/80\.j 形成状态 formed-with-gaps/);
 assert.match(all,/80\.j 可核原因 allowlisted-artifacts-read-and-sha256-verified-independent-contribution-not-proved/);
 assert.match(all,/增量研究状态 unknown/);
 assert.match(all,/paired-with-without-originals-not-supplied/);
 assert.match(all,/缺项 market-quote、technical-pattern/);
 assert.match(all,/配对原件供给 not-supplied/);
 assert.match(all,/独立贡献 unknown-not-proved/);
 assert.match(all,/贡献已认证 否/);
 assert.match(all,/80\.p 运行证据状态 unknown/);
 assert.match(all,/80\.p 完整性 incomplete/);
 for(const a of sample.artifacts){
  assert.ok(all.includes(a.id),a.id);
  assert.ok(all.includes(a.sha256),a.id+' sha256');
  assert.ok(all.includes('是'),'原件已核验');
 }
 assert.ok(page.evidence.some(x=>x&&typeof x==='object'&&x.bars===500&&x.causalGainVerified===false),'原件摘要原样列示');
 assert.ok(page.tables.some(t=>t.headers.includes('原件标识')&&t.cells.length===4));
 assert.ok(page.tables.some(t=>t.headers.includes('数据种类')&&t.headers.includes('独立贡献')));
 assert.ok(page.tables.some(t=>t.headers.includes('条件')&&t.cells.length===15));
 const flags=page.facts.flat().filter(([label])=>/canTrade|autoPromotion|productionWeightsChanged/.test(label));
 assert.ok(flags.length>=3);
 for(const [label,value]of flags)assert.equal(value,'否',label+' 权限 flag 必须回显为否（false）');
 assert.doesNotMatch(all,/概率值|胜率|已认证增益|提交订单|立即交易|发送通知|可买入/);
 assert.doesNotMatch(all,/配对样本 0|平均配对差（%） 0/);
 assertNoNewIO(page);
});

test('descriptive-only 增量研究列 kinds 的配对样本、平均配对差、verdict 与 limitations',()=>{
 assert.equal(descriptiveStudy.status,'descriptive-only');
 const page=render({result:descriptiveBackend}),seg=segment(page);
 assert.ok(seg);
 const all=seg.node.textContent;
 assert.match(all,/增量研究状态 descriptive-only/);
 assert.match(all,/增量研究 · 描述性配对对照/);
 assert.match(all,/caller-supplied-paired-originals-not-source-authenticated/);
 assert.match(all,/缺失数据种类 technical-pattern/);
 const kinds=descriptiveStudy.kinds.filter(k=>k.status==='descriptive-only');
 assert.ok(kinds.length>0);
 for(const k of kinds){
  assert.ok(all.includes(String(k.pairedSamples)),'配对样本');
  assert.ok(all.includes(k.meanPairedDifferencePct.toLocaleString('zh-CN',{maximumFractionDigits:3})),'平均配对差');
  assert.ok(all.includes(k.verdict),'verdict');
 }
 for(const limit of descriptiveStudy.limitations)assert.ok(all.includes(limit),limit);
 assert.match(all,/交易资格（canTrade） 否/);
 assert.match(all,/自动晋级（autoPromotion） 否/);
 assert.match(all,/正式权重已改（productionWeightsChanged） 否/);
 assert.doesNotMatch(all,/概率值|胜率|独立贡献已认证/);
 assertNoNewIO(page);
});

test('80.j unknown 分支保留可核原因与缺项，不把未知写成零或肯定结论',()=>{
 const copy=structuredClone(backend),j=copy.finalEvaluation80.dataFactorIncrement80j;
 j.status='unknown';j.reason='allowlisted-artifact-missing-or-sha256-mismatch';j.ablationSummary=null;
 j.artifacts=j.artifacts.map(a=>({...a,verified:false,reason:'artifact-file-missing',summary:null,bytes:undefined}));
 const page=render({result:copy}),seg=segment(page);
 assert.ok(seg);
 const all=seg.node.textContent;
 assert.match(all,/80\.j 形成状态 unknown/);
 assert.match(all,/allowlisted-artifact-missing-or-sha256-mismatch/);
 assert.match(all,/缺项 market-quote、technical-pattern/);
 assert.match(all,/ablation500 否/);
 assert.match(all,/增量研究状态 unknown/);
 assert.match(all,/交易资格（canTrade） 否/);
 assert.doesNotMatch(all,/字节 0|配对样本 0|平均配对差（%） 0/);
 assert.doesNotMatch(all,/独立贡献 proved|贡献已认证 是/);
 assertNoNewIO(page);
});

test('伪造 canTrade:true / 非法指纹 / 非有限数值 / 枚举或字段不符一律整段未知',()=>{
 const mutate=f=>{const copy=structuredClone(backend);f(copy);return copy;};
 const mutateDescriptive=f=>{const copy=structuredClone(descriptiveBackend);f(copy);return copy;};
 const cases=[
  ['incrementalStudy canTrade 不为 false',mutate(c=>{c.finalEvaluation80.dataFactorIncrement80j.incrementalStudy.canTrade=true;})],
  ['最终评价 canTrade 不为 false',mutate(c=>{c.finalEvaluation80.canTrade=true;})],
  ['incrementalStudy productionWeightsChanged 不为 false',mutate(c=>{c.finalEvaluation80.dataFactorIncrement80j.incrementalStudy.productionWeightsChanged=true;})],
  ['artifact.sha256 不是 64 位十六进制指纹',mutate(c=>{c.finalEvaluation80.dataFactorIncrement80j.artifacts[0].sha256='z'.repeat(64);})],
  ['artifact.sha256 不是 64 位十六进制指纹',mutate(c=>{c.finalEvaluation80.dataFactorIncrement80j.artifacts[2].sha256='abcd';})],
  ['最终评价 dataFingerprint 不是 64 位十六进制指纹',mutate(c=>{c.finalEvaluation80.dataFingerprint='Z'.repeat(64);})],
  ['80.p evidenceHash 不是 64 位十六进制指纹',mutate(c=>{c.finalEvaluation80.runEvidence80p.rows[0].evidenceHash='bad-hash';})],
  ['最终评价 mode 不符',mutate(c=>{c.finalEvaluation80.mode='other-mode';})],
  ['incrementalStudy kind 不符',mutate(c=>{c.finalEvaluation80.dataFactorIncrement80j.incrementalStudy.kind='other-kind';})],
  ['runEvidence80p kind 不符',mutate(c=>{c.finalEvaluation80.runEvidence80p.kind='other-kind';})],
  ['80.j status 非原枚举',mutate(c=>{c.finalEvaluation80.dataFactorIncrement80j.status='ready';})],
  ['incrementalStudy missingKinds 不符',mutate(c=>{delete c.finalEvaluation80.dataFactorIncrement80j.incrementalStudy.missingKinds;})],
  ['缺少 runEvidence80p 回执',mutate(c=>{delete c.finalEvaluation80.runEvidence80p;})],
  ['kind.meanPairedDifferencePct 非有限数值',mutateDescriptive(c=>{c.finalEvaluation80.dataFactorIncrement80j.incrementalStudy.kinds[0].meanPairedDifferencePct=Infinity;})],
  ['kind.pairedSamples 非有限计数',mutateDescriptive(c=>{c.finalEvaluation80.dataFactorIncrement80j.incrementalStudy.kinds[0].pairedSamples=NaN;})],
  ['增量研究 limitations 缺失',mutateDescriptive(c=>{delete c.finalEvaluation80.dataFactorIncrement80j.incrementalStudy.limitations;})]
 ];
 assert.equal(cases.length,16);
 for(const [reason,result]of cases){
  const page=render({result}),unknown=unknownSegment(page),seg=unknown?.node.textContent||'';
  assert.ok(unknown,'整段未知必须出现：'+reason);
  assert.ok(seg.includes('可核原因 '+reason),'可核原因：'+reason);
  assert.equal(segment(page),undefined,'不得同时显示正式只读回执：'+reason);
  assert.ok(!page.tables.some(t=>t.headers.includes('原件标识')),'不得列原件：'+reason);
  assert.ok(!page.tables.some(t=>t.headers.includes('配对样本')),'不得列配对数值：'+reason);
  assert.doesNotMatch(seg,/最终评价模式 dtl-final-evaluation-80dej|独立贡献 unknown-not-proved/);
  assert.match(seg,/不补零、不显示概率，不生成交易、通知或晋级入口/);
  assert.match(seg,/缺失数据种类 未知/);
  assert.match(seg,/交易资格（canTrade） 未知/);
  assert.doesNotMatch(seg,/配对样本|平均配对差|胜率|概率值/);
  assertNoNewIO(page);
 }
});

test('既有 comparisonCoverage 与 market-judgment 段落文案与渲染顺序不变',()=>{
 const page=render({result:backend});
 const labels=page.events.filter(e=>e.kind==='box').map(e=>e.label);
 assert.ok(labels.includes('市场判断链待核验'),'WB-68 market-judgment 段落');
 assert.ok(labels.includes('策略可比性'),'原 comparisonCoverage 段落');
 assert.ok(labels.indexOf('市场判断链待核验')<labels.indexOf('策略可比性'));
 assert.ok(labels.indexOf('策略可比性')<labels.indexOf('80.j 数据与因子增量评价 · 只读回执'));
 const coverageBox=page.boxes.find(b=>b.args[0]==='策略可比性');
 assert.match(coverageBox.node.textContent,/仅核对原评价器覆盖。缺少共同基准和可成交证据，不作收益排名。/);
 assert.match(coverageBox.node.textContent,new RegExp(backend.finalEvaluation80.dataFingerprint));
 const judgmentBox=page.boxes.find(b=>b.args[0]==='市场判断链待核验');
 assert.match(judgmentBox.node.textContent,/同源采样现象或日广度积累的标志、模式或指纹未通过核验/);
 assertNoNewIO(page);
 // Non-integrated reports keep their original paragraphs and must not show the readout.
 const other=render({result:{phenomena:undefined,breadthDaily:undefined}});
 assert.equal(segment(other),undefined);
 assert.equal(unknownSegment(other),undefined);
 assert.ok(other.events.some(e=>e.kind==='box'&&e.label==='市场判断链待核验'));
 assertNoNewIO(other);
});

test('新增段落不含请求、定时器、可操作控件或 innerHTML 注入',()=>{
 const added=researchSource.slice(researchSource.indexOf('  function dataFactorIncrementReadout('),
  researchSource.indexOf("  if(r.mode==='integrated-research')el.append(dataFactorIncrementReadout(r));"));
 assert.ok(added.length>1000);
 assert.doesNotMatch(added,/fetch\(|XMLHttpRequest|WebSocket|setTimeout|setInterval|btn\(|download\(|innerHTML|import\s|require\(/);
 assert.match(added,/textContent|n\('p'|facts\(|dataTable\(|detail\(/);
 const page=render({result:backend});
 assertNoNewIO(page);
});
