import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {pairedFactorDiagnostics}=require('../src/core/fayo-research-governance');
const view=await import('../public/nova/intelligence-view.mjs');
// Element/DOM harness pattern from runtime-acceptance-view.test.mjs:1-19.
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.text='';this.listeners={};this.nodeType=1;
  this.classList={add(){},remove(){}};}
 get nodeName(){return this.tagName;}
 get firstChild(){return this.children[0]??null;}
 get childNodes(){return this.children;}
 get lastChild(){return this.children.at(-1)??null;}
 get attributes(){return Object.entries(this.attrs).map(([name,value])=>({name,value}));}
 replaceChildren(...nodes){this.children=nodes;this.text='';}
 addEventListener(name,handler){this.listeners[name]=handler;}
 dispatch(name){this.listeners[name]?.({currentTarget:this,target:this});}
 append(...nodes){this.children.push(...nodes);}
 setAttribute(key,value){this.attrs[key]=String(value);}
 getAttribute(key){return Object.hasOwn(this.attrs,key)?this.attrs[key]:null;}
 hasAttribute(key){return Object.hasOwn(this.attrs,key);}
 removeAttribute(key){delete this.attrs[key];}
 matches(){return false;}
 insertBefore(node,ref){const i=ref?this.children.indexOf(ref):-1;if(i<0)this.children.push(node);else this.children.splice(i,0,node);}
 get textContent(){return this.text+this.children.map(child=>child instanceof Element?child.textContent:String(child)).join(' ');}
 set textContent(value){this.text=String(value);this.children=[];}
}
function walk(node,visit){(function go(n){if(!(n instanceof Element))return;visit(n);for(const c of n.children||[])go(c);})(node);}
function tags(node,name){const out=[];walk(node,n=>{if(n.tagName===name)out.push(n);});return out;}
function details(node,label){return tags(node,'details').filter(d=>d.children[0]?.tagName==='summary'&&d.children[0].textContent===label);}
function panels(root,title){return tags(root,'section').filter(s=>s.children[0]?.tagName==='h3'&&s.children[0].textContent===title);}
function textWithout(node,exclude){
 if(node===exclude)return null;
 if(!(node instanceof Element))return String(node);
 return node.text+node.children.map(c=>textWithout(c,exclude)).filter(part=>part!==null).join(' ');
}
const TITLE='配对漂移诊断（只读）',PANEL='L2 · 策略健康与模型治理';
// Whole-tree text of the original HEAD L2 panel for this fixed report. Removing
// the single added detail must reproduce it byte for byte.
const HEAD_L2_TEXT='L2 · 策略健康与模型治理 研究诊断不改变原生产参数。独立样本、连续权益或执行依据不足时保持未验证。 衰减线索：独立窗口 IC 下滑，仅为因子表现复核线索 模型资料库：源码、权重与数据许可分列 源码固定版本 2 项；权重及训练数据许可尚未独立认证，不代表可安装或运行。 原目录及逐项许可声明 {\n  "codeVersionPinned": 2\n} 同口径因子体检 因子 训练 IC 时间外 IC 样本外 IC 样本外交易日 覆盖 冗余 复核状态 F-01 0.500 0.300 -1.000 10 100.0% 未确认 复核关联下降 当前模型与前瞻候选对照 原批准版本 3 · 已结算配对 12 条 · 增益未建立 未成交、未平仓与无效引用计入覆盖缺口。完整队列、固定试验收口与原风险回执未齐时保留当前版本。 升级证据：尚未齐备 原模型版本、费用压力与逐日对照 {\n  "currentVersion": 3,\n  "pairedRows": 12,\n  "descriptiveGain": false,\n  "approvalEligible": false\n} 原市场环境与适用范围 沿原冻结计划的环境与策略标签分组。不同分组不是同一队列的因果对照，也不改变原风险阈值。 尚无可核对的同环境原结算样本。 环境、情绪与适用范围原始统计 {\n  "byRegime": {},\n  "byStrategy": {}\n} 费用、净结算与尚未归因项目 {} 规则分不是概率；历史频率与模型事件估计分别标注。无独立校准认证不得显示为可信概率。 概率展示合同 {}';
const now=Date.parse('2026-03-01T00:00:00+08:00');
const markets=['SH','SZ'];
const codes={SH:['600001','600002','600003','600004','600005'],SZ:['000001','000002','000003','000004','000005']};
const days=(start,n)=>Array.from({length:n},(_,i)=>new Date(Date.parse(start+'T00:00:00Z')+i*86400000).toISOString().slice(0,10));
const nextDay=day=>new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);
// The original backend projector builds the drift receipt, not a hand-written
// look-alike: two disjoint evaluated test windows, ten identical symbols in
// two markets, ten complete days per window, one same-definition factor.
function drift(){
 const samples=[];
 for(const [start,offset,sign] of [['2026-01-05',0,1],['2026-02-02',3,-1]])
  for(const day of days(start,10))for(const market of markets)codes[market].forEach((code,i)=>{
   samples.push({day,market,code,targetDay:nextDay(day),labelKnownAt:Date.parse(day+'T16:00:00+08:00'),
    values:{'F-01':i+1+offset},returnPct:sign*(i+1)/100,definitionFingerprints:{'F-01':'same-definition-v1'}});
  });
 const walkforward={folds:[
  {status:'evaluated',ranges:{test:{start:'2026-01-05',end:'2026-01-16'}}},
  {status:'evaluated',ranges:{test:{start:'2026-02-02',end:'2026-02-13'}}}]};
 return pairedFactorDiagnostics(samples,walkforward,{now});
}
function governance(d){
 return {schemaVersion:1,mode:'fayo-research-governance-readonly',asOf:now,
  decay:{status:'unverified',reasons:[{code:'FACTOR_IC_DETERIORATION',meaning:'独立窗口 IC 下滑，仅为因子表现复核线索'}],verifiedDecay:false,drift:d},
  factors:[{factorId:'F-01',trainingIC:.5,validationIC:.3,holdoutIC:-1,holdoutDays:10,coverage:1,reviewCandidate:'review-decay'}],
  modelLibraryRights:{codeVersionPinned:2},modelComparison:{currentVersion:3,pairedRows:12,descriptiveGain:false,approvalEligible:false},
  environments:{byRegime:{},byStrategy:{}},executionAttribution:{},probability:{},
  canTrade:false,canApprove:false,canNotify:false,productionWeightsChanged:false};
}
function make(mutateDrift=()=>{},mutateGovernance=()=>{}){
 const d=drift(),g=governance(d);mutateDrift(d);mutateGovernance(g);
 return {authority:'fayo-intelligence-research',day:'2026-03-01',generatedAt:now,governance:g,
  quality:{},factors:{},walkforward:{},feedback:{},templates:{}};
}
function setDom(t){
 const saved={document:globalThis.document,Node:globalThis.Node,fetch:globalThis.fetch};
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{nodeType:3,textContent:text})};
 globalThis.fetch=()=>{throw Error('unexpected fetch');};
 t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;globalThis.fetch=saved.fetch;});
}
// Walks the real consumer path: createIntelligenceCenter -> load -> api ->
// researchPanels -> L2 panel. Only the two original api calls are recorded.
async function render(t,data){
 setDom(t);
 const calls=[],ctx={canEdit:true,api:async(url,options)=>{
  calls.push({url,options});
  return url.startsWith('/api/decision-center/research')?{ok:true,authority:'fayo-intelligence-research',result:data}:null;
 }};
 const root=view.createIntelligenceCenter(ctx);
 root.open=true;root.dispatch('toggle');
 await new Promise(resolve=>setTimeout(resolve,0));
 return {root,calls,l2:panels(root,PANEL)[0],block:details(root,TITLE)[0]};
}

test('matched-window-diagnostics 时窗口、市场、逐因子 IC 变化与标准化位移及限制确实渲染',async t=>{
 const {root,calls,l2,block}=await render(t,make());
 assert.ok(l2,'原 L2 面板仍存在');assert.equal(details(root,TITLE).length,1,'只读展示只出现一次');
 assert.equal(tags(block,'table').length,1);
 const text=block.textContent;
 assert.match(text,/配对漂移诊断（只读）/);
 assert.match(text,/前序测试窗口 2026-01-05 至 2026-01-16/);
 assert.match(text,/近期测试窗口 2026-02-02 至 2026-02-13/);
 assert.match(text,/matched-window-diagnostics/);
 assert.match(text,/verifiedDecay:false（衰减未验证）/);
 assert.match(text,/canTrade:false（不授予交易权限）/);
 assert.match(text,/最少 10 个有效交易日 \/ 每市场最少 5 只证券/);
 assert.match(text,/日覆盖门槛 80\.0%/);assert.match(text,/IC 下滑阈值 0\.050/);assert.match(text,/标准化位移阈值 1\.000/);
 assert.match(text,/市场：SH、SZ · 配对证券数 10/);
 assert.match(text,/配对样本行 前序 100 \/ 近期 100/);
 assert.match(text,/配对日覆盖 前序 100\.0% \/ 近期 100\.0%/);
 for(const label of ['IC 变化（描述性）','标准化位移','定义相容','IC 下滑提示','分布变化提示',
  '前序平均 IC','近期平均 IC','前序均值','近期均值','前序标准差','近期标准差','前序有效日','近期有效日','前序样本数','近期样本数'])
  assert.match(text,new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),'列 '+label);
 assert.match(text,/F-01 是 descriptive-matched -2\.000 2\.121 是 是 1\.000 -1\.000 3\.000 6\.000 1\.414 1\.414 10 10 100 100/);
 assert.match(text,/描述性未验证配对诊断/);
 assert.match(text,/不构成因果归因、衰减认证或策略晋级/);
 assert.match(text,/独立样本、同定义、日覆盖与有效交易日门槛/);
 assert.match(text,/缺项一律未知，不补零、不推算/);
 assert.doesNotMatch(root.textContent,/已认证衰减/);
 assert.doesNotMatch(text,/复核结论|已认证|可晋级|批准交易/);
 assert.deepEqual(calls.map(c=>c.url),['/api/decision-center/visuals?','/api/decision-center/research'],'无额外请求');
 for(const name of ['button','a','form','input','select'])assert.equal(tags(block,name).length,0,'只读块内没有 '+name);
});

test('状态不符、权限标志或非有限字段一律整块未知且给出可核原因',async t=>{
 const cases=[
  ['insufficient-disjoint-windows',(d)=>{d.status='insufficient-disjoint-windows';}],
  ['insufficient-factor-coverage',(d)=>{d.status='insufficient-factor-coverage';}],
  ['duplicate-or-invalid-symbol-day',(d)=>{d.status='duplicate-or-invalid-symbol-day';}],
  ['status 缺失',(d)=>{delete d.status;}],
  ['decay.verifiedDecay:true',()=>{},g=>{g.decay.verifiedDecay=true;}],
  ['governance.verifiedDecay 非 false',()=>{},g=>{g.decay.verifiedDecay=undefined;}],
  ['governance.canTrade:true',()=>{},g=>{g.canTrade=true;}],
  ['governance.canApprove:true',()=>{},g=>{g.canApprove=true;}],
  ['governance.canNotify:true',()=>{},g=>{g.canNotify=true;}],
  ['productionWeightsChanged:true',()=>{},g=>{g.productionWeightsChanged=true;}],
  ['schemaVersion:2',()=>{},g=>{g.schemaVersion=2;}],
  ['mode 不符',()=>{},g=>{g.mode='other';}],
  ['缺少 governance',()=>{},g=>{delete g.decay.drift;}],
  ['drift.canTrade:true',d=>{d.canTrade=true;}],
  ['drift.verifiedDecay:true',d=>{d.verifiedDecay=true;}],
  ['非有限 icChange:Infinity',d=>{d.factors[0].icChange=Infinity;}],
  ['非有限 icChange:NaN',d=>{d.factors[0].icChange=NaN;}],
  ['非有限 icChange 字符串',d=>{d.factors[0].icChange='-2';}],
  ['icChange 字段缺失',d=>{delete d.factors[0].icChange;}],
  ['非有限 standardizedMeanShift',d=>{d.factors[0].standardizedMeanShift=Infinity;}],
  ['standardizedMeanShift 字段缺失',d=>{delete d.factors[0].standardizedMeanShift;}],
  ['前序 meanIC 非有限',d=>{d.factors[0].previous.meanIC=NaN;}],
  ['observations 字段缺失',d=>{delete d.factors[0].recent.observations;}],
  ['performanceWarning 非布尔',d=>{d.factors[0].performanceWarning='true';}],
  ['definitionCompatible 非布尔',d=>{d.factors[0].definitionCompatible=1;}],
  ['policy 非有限',d=>{d.policy.minCoverage=NaN;}],
  ['policy 字段缺失',d=>{delete d.policy.standardizedShift;}],
  ['markets 空数组',d=>{d.markets=[];}],
  ['markets 含非字符串',d=>{d.markets=['SH',7];}],
  ['matchedSymbols 非整数',d=>{d.matchedSymbols='10';}],
  ['matchedRows 非整数',d=>{d.matchedRows.recent=1.5;}],
  ['matchedDayCoverage 非有限',d=>{d.matchedDayCoverage.previous=Infinity;}],
  ['窗口日期非法',d=>{d.recent.start='2026-02-99';}],
  ['窗口相交',d=>{d.recent.start='2026-01-10';}],
  ['factors 为空',d=>{d.factors=[];}]
 ];
 for(const [name,mutateDrift,mutateGovernance=()=>{}] of cases){
  const {block,calls,root}=await render(t,make(mutateDrift,mutateGovernance));
  assert.ok(block,'整块仍显示：'+name);
  const text=block.textContent;
  assert.match(text,/配对漂移诊断未知/,name);
  assert.match(text,/可核原因：/,name);
  assert.match(text,/不生成指标、不补零/,name);
  assert.doesNotMatch(text,/2026-01-05|2\.121|-2\.000|100\.0%|descriptive-matched|F-01/,name);
  assert.equal(tags(block,'table').length,0,name+' 不产指标表');
  for(const tag of ['button','a','form','input'])assert.equal(tags(block,tag).length,0,name+' 不渲染 '+tag);
  assert.deepEqual(calls.map(c=>c.url),['/api/decision-center/visuals?','/api/decision-center/research'],name+' 无额外请求');
  assert.doesNotMatch(root.textContent,/已认证衰减/,name);
 }
});

test('既有 L2 面板其余段落整树文本与 detail 顺序逐字不变',async t=>{
 const base=await render(t,make());
 const baseline=textWithout(base.l2,base.block);
 assert.equal(baseline,HEAD_L2_TEXT,'剔除新增 detail 后与 HEAD 原版 L2 整树文本逐字一致');
 assert.match(baseline,/研究诊断不改变原生产参数/);
 assert.match(baseline,/衰减线索：独立窗口 IC 下滑，仅为因子表现复核线索/);
 assert.match(baseline,/模型资料库：源码、权重与数据许可分列/);
 assert.match(baseline,/同口径因子体检/);
 assert.match(baseline,/概率展示合同/);
 assert.deepEqual(tags(base.l2,'details').map(d=>d.children[0]?.textContent),[
  TITLE,'模型资料库：源码、权重与数据许可分列','原目录及逐项许可声明','同口径因子体检',
  '当前模型与前瞻候选对照','原模型版本、费用压力与逐日对照','原市场环境与适用范围',
  '环境、情绪与适用范围原始统计','费用、净结算与尚未归因项目','概率展示合同']);
 const variants=[
  [()=>{}],
  [d=>{d.status='insufficient-disjoint-windows';}],
  [d=>{d.status='insufficient-factor-coverage';}],
  [d=>{d.status='duplicate-or-invalid-symbol-day';}],
  [d=>{d.factors[0].icChange=Infinity;}],
  [()=>{},g=>{g.decay.verifiedDecay=true;}],
  [()=>{},g=>{g.canTrade=true;}]
 ];
 for(const [mutateDrift,mutateGovernance=()=>{}] of variants){
  const r=await render(t,make(mutateDrift,mutateGovernance));
  assert.equal(textWithout(r.l2,r.block),baseline,'剔除新增 detail 后整树文本 IDENTICAL');
  assert.equal(details(r.root,TITLE).length,1);
 }
});

test('governanceDriftReadout 是原治理报告的纯只读投影',t=>{
 assert.equal(typeof view.governanceDriftReadout,'function','新增导出的纯投影');
 setDom(t);
 const freeze=x=>{if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
 const data=freeze(make()),node=view.governanceDriftReadout(data);
 assert.ok(node instanceof Element);
 assert.match(node.textContent,/F-01 是 descriptive-matched -2\.000 2\.121/);
 assert.match(node.textContent,/描述性未验证配对诊断/);
 assert.equal(tags(node,'table').length,1);
 assert.match(view.governanceDriftReadout({}).textContent,/配对漂移诊断未知/);
 assert.match(view.governanceDriftReadout({governance:{decay:{drift:{status:'insufficient-factor-coverage'}}}}).textContent,/可核原因：/);
});
