import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {projectMarketJudgment} from '../public/nova/market-judgment-view.mjs';
import {projectSixPatternReadout} from '../public/nova/native-pattern-readout.mjs';

const require=createRequire(import.meta.url);
// Explicit V6_BO root from import.meta.url; NEVER process.cwd() (WB-93 ENOENT).
const ROOT=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const REPO=path.resolve(ROOT,'..');
const researchSource=fs.readFileSync(path.join(ROOT,'public/nova/research.js'),'utf8');
const {runCompleteWorkbench}=require(path.join(ROOT,'src/core/complete-workbench'));
const {diagnosticImplementationManifest,SEEDS}=require(path.join(ROOT,'src/core/evolution-diagnostic-version'));
const {buildSignalRuleSourceManifest}=require(path.join(ROOT,'src/core/signal-rule-manifest'));

const FINGERPRINT='76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525';
const ANNOTATION='差集一致仅为只读描述性回执，不等于正式验收通过或台账可改；不自动修改 accepted、不构成交易或通知依据';
const SCOPE='dtl-80-ledger-remaining-diff-readonly';
const LEGAL_KEYS=['schemaVersion','kind','totalConditions','unacceptedConditions','remainingRows',
  'missingFromRemaining','extraInRemaining','issues','consistent','autoModified','canTrade',
  'readOnly','status','scope','limitations'];
const UNKNOWN_KEYS=['schemaVersion','kind','status','reason','readOnly','autoModified',
  'canTrade','acceptanceRegistered','scope','limitations'];
const UNKNOWN_SHAPE=reason=>({schemaVersion:1,kind:'dtl-remaining-ledger-diff-readout',status:'unknown',
  reason,readOnly:true,autoModified:false,canTrade:false,acceptanceRegistered:false,
  scope:SCOPE,limitations:[ANNOTATION]});

// Same real history fixture as final-evaluation-ledger-diff-readout.test.js:38.
const make=(n=65)=>({source:'fixture',asOf:'2026-04-30',stocks:[{symbol:'000001',market:'main',
 volumeUnit:'shares',bars:Array.from({length:n},(_,i)=>{const p=10+i*.03;
  return {date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:p,high:p+.2,low:p-.2,
   close:p+.05,volume:100000,amount:1000000};})}]});
const backend=runCompleteWorkbench({history:make()});
const legal=backend.finalEvaluation80.ledgerDiffReadout;
const mutate=fn=>{const copy=structuredClone(backend);fn(copy);return copy;};
const mutateDiff=fn=>mutate(c=>fn(c.finalEvaluation80.ledgerDiffReadout));

// Isolated DOM harness over the real helper/comparisonCoverage/renderReport body
// of research.js, following research-strategy-registry-readout.test.mjs:37-80.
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
// Independently testable pure projection: evaluate ONLY the added projection
// block in a fresh context with no DOM, no fetch and no timers.
const pureStart=researchSource.indexOf('/* WB-112: strictly allowlisted');
const pureSource=pureStart<0?'':researchSource.slice(pureStart,researchSource.indexOf('function workbench('));
const pureContext=vm.createContext({Object,Array,Number,Set});
if(pureSource)vm.runInContext(pureSource,pureContext);
const project=report=>{
 assert.equal(typeof pureContext.projectLedgerDiffReadout,'function','独立可测纯投影必须存在');
 return pureContext.projectLedgerDiffReadout(report);
};
const title=t=>page=>page.boxes.find(b=>b.args[0]===t);
const segment=title('80 台账剩余差集 · 只读回执');
const unknownSegment=title('80 台账剩余差集 · 整段未知');
const wb86=title('80.j 数据与因子增量评价 · 只读回执');
const wb90=title('80.d 环境矩阵与研究路径覆盖 · 只读回执');
const wb96=title('80.d/80.e 注册策略矩阵与全策略评价 · 只读回执');
const wb102=title('策略注册清单与子策略证据 · 只读回执');
const diffTables=page=>page.tables.filter(t=>String(t.headers[0]).includes('剩余（')||t.headers.includes('issues 代码'));
function assertNoNewIO(page){
 assert.equal(page.fetches,0,'只读回执不得新增请求');
 assert.equal(page.timers,0,'只读回执不得新增定时器');
 assert.deepEqual(page.buttons.map(x=>x.label),['导出本次证据'],'不得新增可操作控件');
 assert.deepEqual(page.downloads,[]);
}

test('真实消费链与合法 15 键投影：452 / 51 / 51、两差集、issues、固定标注原样只读回显',()=>{
 const src=file=>fs.readFileSync(path.join(ROOT,file),'utf8');
 assert.ok(src('src/core/complete-workbench.js').includes("readLedgerProjection()"));
 assert.ok(src('src/core/complete-workbench.js').includes('ledgerDiffReadout'));
 assert.ok(src('src/core/acceptance-ledger-validator.js').includes('function readLedgerProjection'));
 assert.ok(src('src/server/research-job.js').includes("require.resolve('./research-worker')"));
 assert.ok(src('server.js').includes("p === '/api/research/complete-run'"));
 assert.ok(researchSource.includes('function renderReport(result,ctx,includeRules=true)'));
 assert.ok(researchSource.includes("ledgerDiffReadout(r)"));
 assert.equal(backend.mode,'integrated-research');
 assert.deepEqual(Object.keys(legal),LEGAL_KEYS);
 assert.equal(legal.kind,'dtl-remaining-ledger-diff');
 assert.equal(legal.schemaVersion,1);
 assert.equal(legal.totalConditions,452);
 assert.equal(legal.unacceptedConditions,51);
 assert.equal(legal.remainingRows,51);
 assert.equal(legal.consistent,true);
 assert.equal(legal.status,'consistent-descriptive');
 assert.equal(legal.scope,SCOPE);
 assert.deepEqual(legal.limitations,[ANNOTATION]);
 assert.equal(legal.autoModified,false);
 assert.equal(legal.canTrade,false);
 assert.equal(legal.readOnly,true);
 assert.deepEqual(legal.missingFromRemaining,[]);
 assert.deepEqual(legal.extraInRemaining,[]);
 assert.deepEqual(legal.issues,[]);
 const projected=project(backend);
 assert.equal(projected.gate,'legal');
 assert.deepEqual(Object.keys(projected.readout),LEGAL_KEYS);
 assert.deepEqual(JSON.parse(JSON.stringify(projected.readout)),legal);
 const page=render({result:backend}),seg=segment(page);
 assert.ok(seg,'台账差集只读回执必须出现在原研究页');
 const all=seg.node.textContent;
 assert.match(all,/条件总数（totalConditions） 452/);
 assert.match(all,/未验收条件（unacceptedConditions） 51/);
 assert.match(all,/剩余行（remainingRows） 51/);
 assert.match(all,/状态（status） consistent-descriptive/);
 assert.match(all,/差集一致（consistent） 是/);
 assert.match(all,/自动修改台账（autoModified） 否/);
 assert.match(all,/交易资格（canTrade） 否/);
 assert.match(all,/只读（readOnly） 是/);
 assert.match(all,/范围（scope） dtl-80-ledger-remaining-diff-readonly/);
 assert.ok(all.includes(ANNOTATION),'固定限制标注原样列示');
 assert.match(all,/缺失于剩余（missingFromRemaining） · 0 项（原样列示）/);
 assert.match(all,/多出于剩余（extraInRemaining） · 0 项（原样列示）/);
 assert.match(all,/issues 代码 · 0 项（原样列示）/);
 assert.equal(diffTables(page).length,3);
 assert.equal(unknownSegment(page),undefined);
 assert.doesNotMatch(all,/已验收通过|验收完成|立即交易|提交订单|发送通知|晋级通过|收益排名/);
 assert.ok(wb86(page)&&wb90(page)&&wb96(page)&&wb102(page),'既有段落全部保留');
 assertNoNewIO(page);
});

test('合法 15 键的 unknown status 仍按原件只读列示 issues，不补零、不写整段未知',()=>{
 const withIssue=mutateDiff(d=>{d.consistent=false;d.status='unknown';
  d.issues=['ledger-file-unreadable:acceptance-80.json'];d.extraInRemaining=['80.x'];});
 const projected=project(withIssue);
 assert.equal(projected.gate,'legal');
 assert.deepEqual(Object.keys(projected.readout),LEGAL_KEYS);
 assert.equal(projected.readout.status,'unknown');
 const page=render({result:withIssue}),seg=segment(page);
 assert.ok(seg,'status=unknown 的合法回执仍应只读列示');
 assert.equal(unknownSegment(page),undefined);
 const all=seg.node.textContent;
 assert.match(all,/状态（status） unknown/);
 assert.match(all,/issues 代码 · 1 项（原样列示）/);
 assert.ok(all.includes('ledger-file-unreadable:acceptance-80.json'));
 assert.match(all,/多出于剩余项数 1/);
 assert.ok(all.includes('80.x'));
 assert.match(all,/条件总数（totalConditions） 452/);
 assert.match(all,/差集一致（consistent） 否/);
 assert.doesNotMatch(all,/已验收通过|立即交易|晋级通过/);
 assert.equal(diffTables(page).length,3);
 assertNoNewIO(page);
});

test('unknown 10 键形状逐项过门：整段未知保留可核原因，不补零、不伪造差集一致',()=>{
 const reason='projection-contract-violation:top-level-allowlist';
 const shaped=mutate(c=>{c.finalEvaluation80.ledgerDiffReadout=UNKNOWN_SHAPE(reason);});
 const shapedReceipt=shaped.finalEvaluation80.ledgerDiffReadout;
 assert.deepEqual(Object.keys(shapedReceipt),UNKNOWN_KEYS);
 assert.equal(shapedReceipt.acceptanceRegistered,false);
 const projected=project(shaped);
 assert.equal(projected.gate,'unknown');
 assert.equal(projected.reason,reason);
 const page=render({result:shaped}),unknown=unknownSegment(page);
 assert.ok(unknown,'unknown 回执必须显示整段未知');
 assert.equal(segment(page),undefined);
 const all=unknown.node.textContent;
 assert.ok(all.includes('可核原因 '+reason),'可核原因');
 assert.match(all,/条件总数（totalConditions） 未知/);
 assert.match(all,/未验收条件（unacceptedConditions） 未知/);
 assert.match(all,/剩余行（remainingRows） 未知/);
 assert.match(all,/差集一致（consistent） 未知/);
 assert.match(all,/交易资格（canTrade） 未知/);
 assert.match(all,/自动修改台账（autoModified） 未知/);
 assert.match(all,/状态（status） unknown/);
 assert.ok(all.includes(ANNOTATION));
 assert.equal(diffTables(page).length,0,'不得列两差集或 issues 表');
 assert.doesNotMatch(all,/452|51 项|差集一致（consistent） 是|可核原因 0/);
 assertNoNewIO(page);
});

test('缺字段 / 非法值 / 数组形状 / 标志位取反 / 两种 status 负例：整段未知且门不符不补零',()=>{
 const cases=[
  ['结果 mode 非 integrated-research',c=>{c.mode='native-daily-research';}],
  ['缺少 finalEvaluation80 回执',c=>{delete c.finalEvaluation80;}],
  ['最终评价 mode 不符',c=>{c.finalEvaluation80.mode='other-mode';}],
  ['最终评价 schemaVersion 不符',c=>{c.finalEvaluation80.schemaVersion=2;}],
  ['最终评价 dataFingerprint 不是 64 位十六进制指纹',c=>{c.finalEvaluation80.dataFingerprint='Z'.repeat(64);}],
  ['最终评价 canTrade 不为 false',c=>{c.finalEvaluation80.canTrade=true;}],
  ['最终评价 autoPromotion 不为 false',c=>{c.finalEvaluation80.autoPromotion=true;}],
  ['最终评价 contributionVerified 不为 false',c=>{c.finalEvaluation80.contributionVerified=true;}],
  ['缺少 ledgerDiffReadout 回执',c=>{delete c.finalEvaluation80.ledgerDiffReadout;}],
  ['ledgerDiffReadout 键白名单不符',c=>{delete c.finalEvaluation80.ledgerDiffReadout.limitations;}],
  ['ledgerDiffReadout 键白名单不符',c=>{c.finalEvaluation80.ledgerDiffReadout.extraKey='x';}],
  ['回执 schemaVersion 不符',c=>{c.finalEvaluation80.ledgerDiffReadout.schemaVersion=2;}],
  ['回执 kind 不符',c=>{c.finalEvaluation80.ledgerDiffReadout.kind='forged-kind';}],
  ['totalConditions 非负安全整数不符',c=>{c.finalEvaluation80.ledgerDiffReadout.totalConditions=-1;}],
  ['totalConditions 非负安全整数不符',c=>{c.finalEvaluation80.ledgerDiffReadout.totalConditions=NaN;}],
  ['totalConditions 非负安全整数不符',c=>{c.finalEvaluation80.ledgerDiffReadout.totalConditions=1.5;}],
  ['unacceptedConditions 非负安全整数不符',c=>{c.finalEvaluation80.ledgerDiffReadout.unacceptedConditions=Infinity;}],
  ['remainingRows 非负安全整数不符',c=>{c.finalEvaluation80.ledgerDiffReadout.remainingRows=NaN;}],
  ['missingFromRemaining 数组形状不符',c=>{c.finalEvaluation80.ledgerDiffReadout.missingFromRemaining=null;}],
  ['missingFromRemaining 数组形状不符',c=>{c.finalEvaluation80.ledgerDiffReadout.missingFromRemaining=['80.a','80.a'];}],
  ['missingFromRemaining 数组形状不符',c=>{c.finalEvaluation80.ledgerDiffReadout.missingFromRemaining=['  '];}],
  ['missingFromRemaining 数组形状不符',c=>{c.finalEvaluation80.ledgerDiffReadout.missingFromRemaining=[3];}],
  ['extraInRemaining 数组形状不符',c=>{c.finalEvaluation80.ledgerDiffReadout.extraInRemaining=[null];}],
  ['issues 数组形状不符',c=>{c.finalEvaluation80.ledgerDiffReadout.issues=null;}],
  ['issues 数组形状不符',c=>{c.finalEvaluation80.ledgerDiffReadout.issues=['forged-issue'];}],
  ['issues 数组形状不符',c=>{c.finalEvaluation80.ledgerDiffReadout.issues=[3];}],
  ['consistent 非布尔',c=>{c.finalEvaluation80.ledgerDiffReadout.consistent='true';}],
  ['consistent 与逐项证据矛盾',c=>{c.finalEvaluation80.ledgerDiffReadout.consistent=false;}],
  ['空输入却声称差集一致',c=>{c.finalEvaluation80.ledgerDiffReadout.totalConditions=0;
   c.finalEvaluation80.ledgerDiffReadout.remainingRows=0;}],
  ['autoModified 不为 false',c=>{c.finalEvaluation80.ledgerDiffReadout.autoModified=true;}],
  ['canTrade 不为 false',c=>{c.finalEvaluation80.ledgerDiffReadout.canTrade=true;}],
  ['readOnly 不为 true',c=>{c.finalEvaluation80.ledgerDiffReadout.readOnly=false;}],
  ['status 非原枚举',c=>{c.finalEvaluation80.ledgerDiffReadout.status='ready';}],
  ['status 与 consistent 不符',c=>{c.finalEvaluation80.ledgerDiffReadout.status='unknown';}],
  ['status 与 consistent 不符',c=>{const d=c.finalEvaluation80.ledgerDiffReadout;
   d.consistent=false;d.status='consistent-descriptive';d.issues=['ledger-file-unreadable:acceptance-80.json'];}],
  ['scope 不符',c=>{c.finalEvaluation80.ledgerDiffReadout.scope='other-scope';}],
  ['固定 limitations 标注不符',c=>{c.finalEvaluation80.ledgerDiffReadout.limitations=[];}],
  ['固定 limitations 标注不符',c=>{c.finalEvaluation80.ledgerDiffReadout.limitations=['伪造标注'];}],
  ['unknown 回执 kind 不符',c=>{c.finalEvaluation80.ledgerDiffReadout={...UNKNOWN_SHAPE('x'),kind:'forged'};}],
  ['unknown 回执可核原因不符',c=>{c.finalEvaluation80.ledgerDiffReadout={...UNKNOWN_SHAPE('x'),reason:''};}],
  ['unknown 回执 readOnly 不为 true',c=>{c.finalEvaluation80.ledgerDiffReadout={...UNKNOWN_SHAPE('x'),readOnly:false};}],
  ['unknown 回执 autoModified 不为 false',c=>{c.finalEvaluation80.ledgerDiffReadout={...UNKNOWN_SHAPE('x'),autoModified:true};}],
  ['unknown 回执 canTrade 不为 false',c=>{c.finalEvaluation80.ledgerDiffReadout={...UNKNOWN_SHAPE('x'),canTrade:true};}],
  ['unknown 回执 acceptanceRegistered 不为 false',c=>{c.finalEvaluation80.ledgerDiffReadout={...UNKNOWN_SHAPE('x'),acceptanceRegistered:true};}],
  ['unknown 回执 scope 不符',c=>{c.finalEvaluation80.ledgerDiffReadout={...UNKNOWN_SHAPE('x'),scope:'other'};}],
  ['unknown 回执固定 limitations 标注不符',c=>{c.finalEvaluation80.ledgerDiffReadout={...UNKNOWN_SHAPE('x'),limitations:['x']};}],
  ['unknown 回执 status 不符',c=>{c.finalEvaluation80.ledgerDiffReadout={...UNKNOWN_SHAPE('x'),status:'consistent-descriptive'};}],
  ['缺少 ledgerDiffReadout 回执',c=>{c.finalEvaluation80.ledgerDiffReadout='forged';}]
 ];
 assert.equal(cases.length,48);
 for(const [reason,apply]of cases){
  const result=mutate(apply),projected=project(result);
  assert.equal(projected.gate,'unknown','门必须拦截：'+reason);
  assert.ok(projected.reason.includes(reason),'可核原因：'+reason+' / '+projected.reason);
  assert.equal(projected.readout,undefined,'门不符不得投影原件');
  const page=render({result}),unknown=unknownSegment(page),text=unknown?.node.textContent||'';
  assert.equal(segment(page),undefined,'不得同时显示正式只读回执：'+reason);
  if(reason==='结果 mode 非 integrated-research'){
   assert.equal(unknown,undefined,'非 integrated-research 不渲染该段');
   assert.equal(diffTables(page).length,0);
   assertNoNewIO(page);
   continue;
  }
  assert.ok(unknown,'整段未知必须出现：'+reason);
  assert.ok(text.includes('可核原因'),'可核原因：'+reason);
  assert.match(text,/条件总数（totalConditions） 未知/,'不补零：'+reason);
  assert.match(text,/未验收条件（unacceptedConditions） 未知/,'不补零：'+reason);
  assert.match(text,/剩余行（remainingRows） 未知/,'不补零：'+reason);
  assert.match(text,/差集一致（consistent） 未知/,'不伪造差集一致：'+reason);
  assert.doesNotMatch(text,/条件总数（totalConditions） 452|差集一致（consistent） 是/);
  assert.equal(diffTables(page).length,0,'不得列两差集或 issues 表：'+reason);
  const labels=page.events.filter(e=>e.kind==='box').map(e=>e.label);
  assert.ok(labels.indexOf('市场判断链待核验')<labels.indexOf('策略可比性'),'既有段落顺序不受影响：'+reason);
  assertNoNewIO(page);
 }
});

test('源码门：纯追加、既有调用与渲染顺序逐字未动、无请求/定时器/innerHTML/新参数',()=>{
 const head=execFileSync('git',['-C',REPO,'show','cd7751090e8a3344eba55b50e156fba23448cd6e:V6_BO/public/nova/research.js'],
  {encoding:'utf8',maxBuffer:20*1024*1024});
 const marker="  if(r.mode==='integrated-research')el.append(ledgerDiffReadout(r));\n";
 const startA=researchSource.indexOf('  // WB-112: finalEvaluation80.ledgerDiffReadout');
 const endA=researchSource.indexOf(marker);
 const addA=startA>=0&&endA>startA?researchSource.slice(startA,endA+marker.length):'';
 const startB=researchSource.indexOf('/* WB-112: strictly allowlisted');
 const endB=researchSource.indexOf('function workbench(');
 const addB=startB>=0&&endB>startB?researchSource.slice(startB,endB):'';
 const addC='export {projectLedgerDiffReadout,LEDGER_DIFF_LEGAL_KEYS,LEDGER_DIFF_UNKNOWN_KEYS,LEDGER_DIFF_ANNOTATION,LEDGER_DIFF_SCOPE};\n';
 assert.ok(addA.length>1000,'新增只读 box/detail 段必须存在');
 assert.ok(addB.length>1000,'新增纯投影函数必须存在');
 assert.ok(researchSource.endsWith(addC),'命名导出为纯追加');
 let stripped=execFileSync('git',['-C',REPO,'show','9a2b967988f0beea951891687000e91307dde2de:V6_BO/public/nova/research.js'],{encoding:'utf8',maxBuffer:20*1024*1024});
 for(const added of [addA,addB,addC]){
  assert.equal(researchSource.split(added).length-1,1,'候选保留原新增块且唯一');
  assert.equal(stripped.split(added).length-1,1,'新增块必须唯一');
  stripped=stripped.replace(added,'');
 }
 assert.equal(stripped,head,'除三处纯追加外，原文件必须逐字未动');
 const appends=src=>src.split('\n').filter(x=>x.startsWith("  if(r.mode==='integrated-research')el.append("));
 const headAppends=appends(head),fixedAppends=appends(researchSource);
 assert.deepEqual(fixedAppends.filter(x=>!x.includes('ledgerDiffReadout')),headAppends,
  '既有调用与渲染顺序逐字未动');
 assert.equal(fixedAppends.filter(x=>x===marker.trimEnd()).length,1,'仅一次条件调用');
 assert.equal(researchSource.split('function renderReport(result,ctx,includeRules=true)').length-1,1);
 assert.equal(researchSource.match(/function renderReport\([^)]*\)/g).length,1,'不得新增参数');
 for(const added of [addA,addB]){
  assert.doesNotMatch(added,/fetch\(|XMLHttpRequest|WebSocket|setTimeout|setInterval|btn\(|download\(|innerHTML|import\s|require\(/);
 }
 assert.match(addA,/facts\(|dataTable\(|detail\(|n\('p'/);
 assert.match(addB,/LEDGER_DIFF_LEGAL_KEYS|LEDGER_DIFF_UNKNOWN_KEYS|Number\.isSafeInteger|issueCode/);
 const page=render({result:backend});
 const labels=page.events.filter(e=>e.kind==='box').map(e=>e.label);
 assert.ok(labels.indexOf('80.j 数据与因子增量评价 · 只读回执')<labels.indexOf('80.d 环境矩阵与研究路径覆盖 · 只读回执'));
 assert.ok(labels.indexOf('80.d 环境矩阵与研究路径覆盖 · 只读回执')<labels.indexOf('80 台账剩余差集 · 只读回执'));
 assert.ok(labels.indexOf('80 台账剩余差集 · 只读回执')<labels.indexOf('策略注册清单与子策略证据 · 只读回执'));
 assertNoNewIO(page);
 const nonIntegrated=render({result:mutate(c=>{c.mode='native-daily-research';})});
 assert.equal(segment(nonIntegrated),undefined,'非 integrated-research 不渲染该段');
 assert.equal(unknownSegment(nonIntegrated),undefined);
 assert.equal(diffTables(nonIntegrated).length,0);
 assertNoNewIO(nonIntegrated);
});

test('命名导出可独立调用；456 闭包、固定指纹、四份名单与 25 文件源码清单零代价',async()=>{
 const mod=await import('../public/nova/research.js');
 assert.equal(typeof mod.projectLedgerDiffReadout,'function');
 assert.deepEqual(mod.LEDGER_DIFF_LEGAL_KEYS,LEGAL_KEYS);
 assert.deepEqual(mod.LEDGER_DIFF_UNKNOWN_KEYS,UNKNOWN_KEYS);
 assert.equal(mod.LEDGER_DIFF_ANNOTATION,ANNOTATION);
 assert.equal(mod.LEDGER_DIFF_SCOPE,SCOPE);
 const projected=mod.projectLedgerDiffReadout(backend);
 assert.equal(projected.gate,'legal');
 assert.deepEqual(Object.keys(projected.readout),LEGAL_KEYS);
 assert.equal(mod.projectLedgerDiffReadout({}).gate,'unknown');
 const m=diagnosticImplementationManifest({root:ROOT});
 versions.verifyCurrent(m);
 {
   const m = versions.historical().diagnostic;
   assert.equal(m.files.length,456);
   assert.equal(m.fingerprint,FINGERPRINT);
 }
 assert.match(m.fingerprint,/^[a-f0-9]{64}$/);
 assert.equal(m.files.some(f=>String(f.path).includes('public/nova/research.js')),false,
  'public/nova/research.js 不在 456 闭包');
 const count=(file,pattern)=>{
  const source=fs.readFileSync(path.join(ROOT,file),'utf8');
  const match=source.match(pattern);assert.ok(match,file);
  return match[1].split(',').filter(x=>x.trim()).length;
 };
 assert.equal(count('src/core/factor-candidate-prereg.js',/const policyFiles=\[([\s\S]*?)\];/),16);
 assert.equal(count('src/core/evolution-diagnostic-version.js',/const SEEDS=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),26);
 assert.equal(count('src/core/research-workspace.js',/const files=\[([\s\S]*?)\];/),24);
 assert.equal(count('src/core/signal-rule-manifest.js',/const FILES=Object\.freeze\(\[([\s\S]*?)\]\.sort\(\)\)/),25);
 assert.equal(SEEDS.length,26);
 const s=buildSignalRuleSourceManifest(ROOT);
 assert.equal(s.status,'complete');
 assert.equal(s.files.length,25);
 assert.ok(s.files.every(f=>f.status==='known'));
 assert.equal(s.files.some(f=>String(f.path).includes('public/nova/research.js')),false);
});
