import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),dirname=path.dirname(fileURLToPath(import.meta.url));
const repoRoot=path.resolve(dirname,'../..'),recordsPath=path.resolve(dirname,'../public/nova/research-records.js');
const A=require('../src/core/research-workspace-analytics'),D=require('../src/core/research-workspace-decision'),
 C=require('../src/core/research-workspace-diagnostics'),P=require('../src/core/research-problem-intake'),
 S=require('../src/core/research-workspace-store'),{fixture,at,event}=require('./helpers/research-workspace-fixtures');
const {verifyArchiveView}=await import('../public/nova/research-card-archive.mjs');
const {forecastHorizonView}=await import('../public/nova/forecast-horizon-view.mjs');
const {renderRecords,costStressReadout}=await import('../public/nova/research-records.js');
const fixed=fs.readFileSync(recordsPath,'utf8');
const baseline=execFileSync('git',['show','HEAD:V6_BO/public/nova/research-records.js'],{cwd:repoRoot,encoding:'utf8'});

// prefix + vm DOM harness from tests/fayo-r-forecast-coverage-view.test.js:1-20
class Element{
 constructor(tag){this.tagName=String(tag).toUpperCase();this.children=[];this.dataset={};this.attrs={};this.text='';this.listeners={};
  this.classList={add(){},remove(){},contains(){return false;}};this.open=false;this.value='';this.disabled=false;this.className='';this.parentElement=null;}
 append(...items){for(const x of items.filter(Boolean)){if(x instanceof Element){x.parentElement=this;this.children.push(x);}else this.children.push(String(x));}}
 replaceChildren(...items){this.children=[];this.text='';this.append(...items);}
 addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
 dispatch(name,event={}){for(const fn of this.listeners[name]??[])fn({currentTarget:this,target:this,preventDefault(){},...event});}
 setAttribute(k,v){this.attrs[k]=String(v);}getAttribute(k){return this.attrs[k];}
 get textContent(){return this.text+this.children.map(c=>c instanceof Element?c.textContent:String(c)).join('');}
 set textContent(v){this.text=String(v);this.children=[];}
 querySelector(){return null;}querySelectorAll(){return [];}contains(){return false;}matches(){return false;}focus(){}
 get selectedOptions(){return [];}get isConnected(){return true;}
}
function walk(node,visit){(function go(n){if(!(n instanceof Element))return;visit(n);for(const c of n.children||[])go(c);})(node);}
function articles(body){const out=[];walk(body,n=>{if(n.tagName==='ARTICLE')out.push(n);});return out;}
function findCard(body,title){const found=articles(body).filter(a=>a.children.some(c=>c instanceof Element&&c.tagName==='H3'&&c.textContent===title));assert.equal(found.length,1,`${title} 应恰好出现一次`);return found[0];}
function factsText(node){return node.textContent;}
function harnessDocument(){return {createElement:tag=>new Element(tag),activeElement:null,hidden:false};}

// The readout fixture is built from the real evaluators, not an invented receipt.
const asOf=at(75),data=D.buildWorkspaceDecision(fixture()),events=[event(data,1,data.asOf)];
const scorecard=A.scorecards(events,{asOf});
const costs=[{feeBps:16,slippageBps:30,sellTaxBps:5},{feeBps:32,slippageBps:50,sellTaxBps:5}];
const freshStress=()=>costs.map(cost=>({assumptions:{...cost},groups:A.scorecards(events,{asOf,...cost}).groups}));
const stress=freshStress();
const unmatched=C.pairedComparison(data,{...data,provider:'eastmoney'});
const matched=C.pairedComparison(data,{...data,conditions:data.conditions.slice(1)});
const intake=P.reviewDetectionSignalIntake(null,{cases:[{type:'unknown',code:'600000'}]},{asOf,events:[]});
const unavailable={status:'unavailable',reason:'旧记录结构不完整，不能比较数值',...S.FLAGS};
function view(mutate=()=>{}){
 const v={schemaVersion:1,mode:'research-workspace',asOf,researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false,
  selectedRun:null,runs:{total:0,offset:0,limit:20,rows:[]},
  scorecard:{...A.scorecards(events,{asOf}),scope:{groups:'supported-shape-retained-visible-analyses',quarantinedAnalyses:0,rowsSymbol:null,rows:'original-attempts-paginated',asOf},offset:0,limit:20,stress:freshStress()},
  pairedComparison:unmatched,detectionSignalIntake:intake,
  forecastEvaluation:{status:'not-evaluated',inputComparison:'unknown',groupTotal:0,total:0,groups:[],pairs:{rows:[]},rows:[],limitations:[]}};
 mutate(v);return v;
}
// The original scorecard statements are extracted verbatim from each source and
// rendered in the same vm scope, so an unchanged whole-tree text is provable.
const scorecardStatements=source=>{
 const branch=source.slice(source.indexOf("}else if(activeTab==='scorecard'){"),source.indexOf("}else if(activeTab==='defense'){"));
 const match=branch.match(/body\.append\(card\('策略前向成绩'[\s\S]*?\)\);\n\s*const f=view\.forecastEvaluation\|\|\{\};body\.append\(card\('模型前向评测'[\s\S]*?\n\s*body\.append\(forecastHorizonView\(f\.horizonContexts\)\);/);
 assert.ok(match,'原 scorecard 分支语句未定位');return match[0].replace(/\n\s*body\.append\(costStressReadout\(view\)\);/,'');
};
function originalTrees(source,v){
 const prefix=source.split('export function renderRecords')[0].replace(/^import .*$/gm,'').replace(/^export /gm,'');
 const body=new Element('div'),doc=harnessDocument(),saved=globalThis.document;
 const scope={view:v,body,document:doc,forecastHorizonView,verifyArchiveView,
  createResearchReplay:()=>new Element('div'),createModelTools:()=>({node:new Element('div'),reset(){}}),renderComparableSamples:()=>new Element('div'),
  questions:[],explainSealedResearch:()=>({}),onResearchRead:()=>{},projectNativeExperimentSummary:()=>({}),researchCutoffInput:()=>''};
 globalThis.document=doc;
 try{vm.runInNewContext(prefix+'\n'+scorecardStatements(source)+'\nglobalThis.out=body.children.slice();',scope);}
 finally{globalThis.document=saved;}
 return scope.out.map(n=>n.textContent);
}
// Full real consumer path: renderRecords -> onResearchRead/read() -> /api/research/workspace -> render().
async function consume(v){
 const saved={document:globalThis.document,addEventListener:globalThis.addEventListener};
 globalThis.document=harnessDocument();globalThis.addEventListener=()=>{};
 const calls=[],ctx={role:'edit',stock:'600000',state:{},signal:new AbortController().signal,
  api:async(url,options={})=>{calls.push({url,method:options.method||'GET'});
   return url.startsWith('/api/research/workspace?')?{ok:true,result:v}:{ok:false,error:'isolated optional evidence unavailable'};}};
 try{
  const root=renderRecords(ctx);
  await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));
  const tabs=[];walk(root,n=>{if(n.dataset.recordTab==='scorecard')tabs.push(n);});
  assert.equal(tabs.length,1);tabs[0].dispatch('click');
  const body=[];walk(root,n=>{if(n.className==='fy-record-detail')body.push(n);});
  assert.equal(body.length,1);
  return {root,body:body[0],calls,statusText:root.children.map(c=>c.textContent).join('')};
 }finally{globalThis.document=saved.document;globalThis.addEventListener=saved.addEventListener;}
}
const prefixOf=source=>source.split('export function renderRecords')[0].replace(/^import .*$/gm,'').replace(/^export /gm,'');
function readoutText(v){
 const scope={document:harnessDocument(),verifyArchiveView,forecastHorizonView,view:v};
 vm.runInNewContext(prefixOf(fixed)+'\nglobalThis.node=costStressReadout(view);',scope);
 return scope.node.textContent;
}

test('真实消费者链把两组假设成本压力敏感性按原字段接回 scorecard 分支',async()=>{
 const {body,calls}=await consume(view()),card=findCard(body,'成本压力敏感性与同口径配对比较（只读）'),text=factsText(card);
 assert.match(fixed,/body\.append\(card\('策略前向成绩'[\s\S]*?\)\);\n\s*body\.append\(costStressReadout\(view\)\);/,'必须接在既有策略前向成绩之后');
 assert.match(text,/假设成本压力敏感性（evaluationMode='sensitivity'），非真实成本、不与原 groups 相加或共分母、不改变正式权重或交易资格/);
 for(const c of costs){assert.ok(text.includes(`手续费 ${c.feeBps}bps / 滑点 ${c.slippageBps}bps / 卖出税 ${c.sellTaxBps}bps`));
  assert.ok(text.includes(`假设手续费 bps${c.feeBps}`)&&text.includes(`假设滑点 bps${c.slippageBps}`));}
 const g=stress[0].groups[0];
 assert.match(text,/评估模式sensitivity/);assert.ok(text.includes('规格摘要'+g.specificationHash));
 assert.match(text,/平均价格变化 %未知/);assert.match(text,/成本后估计 %未知/);assert.match(text,/同口径超额 %未知/);
 for(const k of ['原始','通过','拒绝','未知','待到期','缺少后续证据','受阻'])assert.ok(text.includes(k));
 assert.ok(text.includes('本假设分组数'+stress[0].groups.length));
 assert.ok(text.includes('十四条'),'system/version/regime/horizon/provider 走既有 value 投影');
 assert.equal(calls.length,1);assert.match(calls[0].url,/^\/api\/research\/workspace\?/);assert.equal(calls[0].method,'GET');
 assert.doesNotMatch(text,/已认证增益|胜率|可成交/);
});

test('缺失压力数组、伪造假设、非有限值、伪造规格摘要与未来时点一律未知且不补零',()=>{
 const cases=[
  [v=>delete v.scorecard.stress,'原回执未提供成本压力敏感性数组'],
  [v=>{v.scorecard.stress='sensitivity';},'原回执未提供成本压力敏感性数组'],
  [v=>{v.scorecard.stress=[{assumptions:null,groups:[]}];},'假设成本 bps'],
  [v=>{v.scorecard.stress[0].assumptions.feeBps=NaN;},'假设成本 bps'],
  [v=>{v.scorecard.stress[0].assumptions.slippageBps=Infinity;},'假设成本 bps'],
  [v=>{v.scorecard.stress[0].assumptions.sellTaxBps=1001;},'假设成本 bps'],
  [v=>{v.scorecard.stress[0].assumptions.feeBps=-1;},'假设成本 bps'],
  [v=>{v.scorecard.stress[0].groups=[null];},'压力 groups'],
  [v=>{v.scorecard.stress[0].groups[0].specificationHash='f'.repeat(63)+'z';},'specificationHash 非法'],
  [v=>{v.scorecard.stress[0].groups[0].evaluationMode=7;},'evaluationMode 或 specificationHash 非法'],
  [v=>{v.scorecard.stress[0].groups[0].averageNetReturnPct=NaN;},'不补零'],
  [v=>{v.scorecard.stress[0].groups[0].excessReturnPct=Infinity;},'不补零'],
  [v=>{delete v.scorecard.stress[0].groups[0].total;},'不补零'],
  [v=>{v.scorecard.stress[0].asOf=asOf+1;},'时点晚于本截点'],
  [v=>{v.scorecard.stress[0].groups[0].asOf=asOf+1;},'时点晚于本截点'],
  [v=>{v.scorecard.scope.asOf=asOf+1;},'时点晚于本截点']];
 for(const [change,reason] of cases){
  const v=view(change),text=readoutText(v);
  assert.match(text,new RegExp('未知：[^。]*'+reason.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),reason);
  assert.match(text,/假设成本压力敏感性（evaluationMode='sensitivity'）/);
  assert.doesNotMatch(text,/(成本后估计 %|平均价格变化 %|同口径超额 %)0(?![.\d])/);
 }
 const forged=view(v=>{v.scorecard.stress[0].groups[0].specificationHash='f'.repeat(63)+'z';});
 assert.doesNotMatch(readoutText(forged),new RegExp('f'.repeat(63)+'z'));
});

test('同口径配对比较 unavailable 保留旧记录结构不完整语义且不推断增益',async()=>{
 const {body}=await consume(view(v=>{v.pairedComparison=unavailable;})),text=factsText(findCard(body,'成本压力敏感性与同口径配对比较（只读）'));
 assert.match(text,/状态unavailable/);assert.match(text,/可核原因旧记录结构不完整，不能比较数值/);
 assert.match(text,/旧记录结构不完整，不能比较数值/);
 assert.match(text,/比较状态未知/);assert.match(text,/业绩归因未知/);
 assert.doesNotMatch(text,/已认证增益|增益 \d|胜率|可成交/);
 assert.equal(unavailable.status,'unavailable');
 assert.equal(unmatched.status,'unmatched-inputs');
 assert.equal(matched.status,'matched-frozen-input');
});

test('同口径配对比较 matched-frozen-input 仅展示既有字段，缺项保持未知',()=>{
 const text=readoutText(view(v=>{v.pairedComparison=matched;}));
 assert.match(text,/状态matched-frozen-input/);assert.match(text,/业绩归因unknown-until-paired-forward-outcomes/);
 assert.match(text,/比较状态compared/);assert.match(text,/变化说明字段和证据变化，不推断股票涨跌原因/);
 assert.ok(text.includes('体系对照条目'+matched.systems.length));
 for(const s of matched.systems)assert.ok(text.includes(valueOf(s.system)));
 assert.ok(text.includes(' → '));
 assert.doesNotMatch(text,/已认证增益|胜率|可成交/);
});
const valueOf=x=>x==null?'未知':({'pass':'满足','fail':'未满足','unknown':'未知','fourteen':'十四条','bazi':'八字口诀','gpt':'GPT 五策略','python':'Python 三轮'})[x]||String(x);

test('检测信号摄入只按原字段描述性列举状态、计数与原因',()=>{
 const text=readoutText(view());
 assert.match(text,/状态no-eligible-signal/);assert.match(text,/摄入截点/);
 assert.match(text,/计数 · 被拒绝1/);assert.match(text,/计数 · 已接受0/);
 assert.ok(text.includes('case-type-unknown-not-learning-eligible'));
 assert.match(text,/采纳状态pending-owner-ruling/);assert.match(text,/待裁定条目6/);
 assert.match(text,/已写入false/);assert.match(text,/自动晋级false/);
 assert.match(text,/不生成阈值、晋级、通知或交易入口/);
 assert.doesNotMatch(text,/已认证增益|胜率|可成交/);
 const d=view().detectionSignalIntake;
 assert.equal(d.kind,'dtl-detection-signal-intake-readiness');assert.equal(d.counts.rejected,1);
});

test('配对比较与检测信号摄入结构不符或缺失均整块未知并给出可核原因',()=>{
 const cases=[
  [v=>delete v.pairedComparison,'原回执未提供同口径配对比较'],
  [v=>{v.pairedComparison={status:'invented-status'};},'同口径配对比较状态不可核'],
  [v=>{v.pairedComparison={...unavailable,reason:42};},'同口径配对比较原因不可核'],
  [v=>{v.pairedComparison={...matched,changes:'not-object'};},'同口径变化结构不可核'],
  [v=>{v.pairedComparison={...matched,systems:{}};},'同口径体系对照结构不可核'],
  [v=>delete v.detectionSignalIntake,'原回执未提供检测信号摄入'],
  [v=>{v.detectionSignalIntake={...intake,kind:'forged'};},'检测信号摄入身份或状态不可核'],
  [v=>{v.detectionSignalIntake={...intake,signals:null};},'检测信号摄入条目不是数组'],
  [v=>{v.detectionSignalIntake={...intake,asOf:asOf+1};},'检测信号摄入时点晚于本截点'],
  [v=>{v.detectionSignalIntake={...intake,counts:{...intake.counts,rejected:NaN}};},'检测信号摄入计数存在非有限数值，不补零'],
  [v=>{v.detectionSignalIntake={...intake,adoption:7};},'检测信号摄入采纳清单不可核']];
 for(const [change,reason] of cases){const text=readoutText(view(change));assert.ok(text.includes('未知：'+reason),reason);assert.match(text,/假设成本压力敏感性（evaluationMode='sensitivity'）/);}
});

test('原策略前向成绩、模型前向评测与多期限上下文整树文本与 HEAD 基线 IDENTICAL',()=>{
 assert.deepEqual(originalTrees(fixed,view()),originalTrees(baseline,view()),'原有三处整树文本不得变化');
 assert.equal(scorecardStatements(fixed),scorecardStatements(baseline),'原 scorecard 三处语句逐字不变');
 assert.equal(fixed.split('export function renderRecords')[1].split('}else if(activeTab===\'scorecard\'){')[0],
  baseline.split('export function renderRecords')[1].split('}else if(activeTab===\'scorecard\'){')[0],'scorecard 之前所有分支逐字不变');
});

test('read() 的请求、分页、鉴权与 verifyArchiveView 合同逐字不变，且不新增 fetch',async()=>{
 const section=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b));
 for(const [a,b] of [[' async function read('," async function write("],[' function query('," async function read("]]){
  assert.equal(section(fixed,a,b),section(baseline,a,b),a);
 }
 assert.equal(fixed.split('\n').filter(l=>l.startsWith('import ')).join('\n'),baseline.split('\n').filter(l=>l.startsWith('import ')).join('\n'));
 assert.equal(fixed.includes('verifyArchiveView(result.result,requested)'),baseline.includes('verifyArchiveView(result.result,requested)'));
 const added=fixed.slice(fixed.indexOf('const boundedScalar='),fixed.indexOf('export function renderRecords'));
 assert.doesNotMatch(added,/fetch\(|ctx\.api|URLSearchParams|WebSocket|EventSource/);
 const {calls}=await consume(view());assert.equal(calls.length,1);assert.deepEqual(calls.map(c=>c.method),['GET']);
});

test('新增只读展示无 DOM 组件、innerHTML 与认证增益措辞',()=>{
 const added=fixed.slice(fixed.indexOf('const boundedScalar='),fixed.indexOf('export function renderRecords'));
 assert.doesNotMatch(added,/innerHTML|insertAdjacentHTML|createElement\(|new Element|setAttribute/);
 assert.doesNotMatch(added,/已认证增益|胜率|可成交/);
 assert.equal(typeof costStressReadout,'function');
 const saved=globalThis.document;globalThis.document=harnessDocument();
 try{const first=costStressReadout(view()),second=costStressReadout(view());
  assert.equal(first.textContent,second.textContent,'同一回执只读投影幂等');}
 finally{globalThis.document=saved;}
});
