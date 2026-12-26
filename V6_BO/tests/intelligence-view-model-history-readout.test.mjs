import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {pairedFactorDiagnostics,buildGovernance}=require('../src/core/fayo-research-governance');
const {buildIntelligenceResearch}=require('../src/core/intelligence-research');
const view=await import('../public/nova/intelligence-view.mjs');
const {modelHistoryReadoutView,MODEL_HISTORY_NOTE,MODEL_HISTORY_VERSION_FIELDS,
 MODEL_HISTORY_CANDIDATE_FIELDS,MODEL_HISTORY_MAX}=await import('../public/nova/model-history-readout.mjs');
// Element/DOM harness pattern from tests/intelligence-view-attempt-coverage-readout.test.mjs:13-45
// (originally tests/intelligence-view-industry-horizon-readout.test.mjs:13-45).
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
const factLabels=node=>tags(node,'dt').map(d=>d.textContent);
function textWithout(node,...exclude){
 if(exclude.includes(node))return null;
 if(!(node instanceof Element))return String(node);
 return node.text+node.children.map(c=>textWithout(c,...exclude)).filter(part=>part!==null).join(' ');
}
const TITLE='原批准档案与归档候选（只读）',PANEL='L2 · 策略健康与模型治理';
const day='2026-03-01',now=Date.parse(day+'T00:00:00+08:00');
const hex=n=>n.toString(16).padStart(64,'0');
const markets=['SH','SZ'];
const codes={SH:['600001','600002','600003','600004','600005'],SZ:['000001','000002','000003','000004','000005']};
const days=(start,n)=>Array.from({length:n},(_,i)=>new Date(Date.parse(start+'T00:00:00Z')+i*86400000).toISOString().slice(0,10));
const nextDay=d=>new Date(Date.parse(d+'T00:00:00Z')+86400000).toISOString().slice(0,10);
function drift(){
 const samples=[];
 for(const [start,offset,sign] of [['2026-01-05',0,1],['2026-02-02',3,-1]])
  for(const d of days(start,10))for(const market of markets)codes[market].forEach((code,i)=>{
   samples.push({day:d,market,code,targetDay:nextDay(d),labelKnownAt:Date.parse(d+'T16:00:00+08:00'),
    values:{'F-01':i+1+offset},returnPct:sign*(i+1)/100,definitionFingerprints:{'F-01':'same-definition-v1'}});
  });
 const walkforward={folds:[
  {status:'evaluated',ranges:{test:{start:'2026-01-05',end:'2026-01-16'}}},
  {status:'evaluated',ranges:{test:{start:'2026-02-02',end:'2026-02-13'}}}]};
 return pairedFactorDiagnostics(samples,walkforward,{now});
}
// Real producer chain: buildGovernance({archive,feedback,now}).modelHistory,
// the same shape intelligence-research.js:1041-1045 attaches to governance.
const versions=[1,2,3].map(n=>({number:n,candidateId:'cand-'+n,
 approvedAt:new Date(now-(4-n)*86400000).toISOString(),
 reason:n===1?null:'原五关及人工批准',
 numericModel:{fingerprint:hex(n),trainingFingerprint:hex(n+20)}}));
const archivedCandidates=[{id:'cand-4',createdAt:new Date(now-86400000).toISOString(),
 status:'待人工审批',baseVersion:3,counts:{trades:3}}];
const validHistory=buildGovernance({archive:{versions},feedback:{archivedCandidates},now}).modelHistory;
assert.equal(validHistory.approved.length,3);
assert.equal(validHistory.candidates.length,1);
assert.deepEqual(Object.keys(validHistory.approved[0]),[...MODEL_HISTORY_VERSION_FIELDS]);
assert.deepEqual(Object.keys(validHistory.candidates[0]),[...MODEL_HISTORY_CANDIDATE_FIELDS]);
function governance(h){
 return {schemaVersion:1,mode:'fayo-research-governance-readonly',asOf:now,
  decay:{status:'unverified',reasons:[{code:'FACTOR_IC_DETERIORATION',meaning:'独立窗口 IC 下滑，仅为因子表现复核线索'}],verifiedDecay:false,drift:drift()},
  factors:[{factorId:'F-01',trainingIC:.5,validationIC:.3,holdoutIC:-1,holdoutDays:10,coverage:1,reviewCandidate:'review-decay'}],
  modelLibraryRights:{codeVersionPinned:2},modelComparison:{currentVersion:3,pairedRows:12,descriptiveGain:false,approvalEligible:false},
  environments:{byRegime:{},byStrategy:{}},executionAttribution:{},probability:{},
  ...(h?{modelHistory:h}:{}),
  canTrade:false,canApprove:false,canNotify:false,productionWeightsChanged:false,writesAccount:false};
}
function make(history=structuredClone(validHistory),mutateGovernance=()=>{}){
 const g=governance(history);mutateGovernance(g);
 return {authority:'fayo-intelligence-research',day,generatedAt:now,governance:g,
  quality:{},factors:{},walkforward:{},feedback:{},templates:{}};
}
function setDom(t){
 const saved={document:globalThis.document,Node:globalThis.Node,fetch:globalThis.fetch};
 globalThis.Node=Element;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{nodeType:3,textContent:text})};
 globalThis.fetch=()=>{throw Error('unexpected fetch');};
 t.after(()=>{globalThis.document=saved.document;globalThis.Node=saved.Node;globalThis.fetch=saved.fetch;});
}
// Real consumer: createIntelligenceCenter -> load -> api -> researchPanels -> L2.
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
const CALLS=['/api/decision-center/visuals?','/api/decision-center/research'];
// Whole-tree text of the L2 panel at HEAD (WB-72 drift + WB-79/WB-82 details),
// with the WB-98 detail absent. Kept verbatim as the non-regression contract.
const HEAD_L2_TEXT="L2 · 策略健康与模型治理 研究诊断不改变原生产参数。独立样本、连续权益或执行依据不足时保持未验证。 衰减线索：独立窗口 IC 下滑，仅为因子表现复核线索 配对漂移诊断（只读） 前序测试窗口 2026-01-05 至 2026-01-16 · 近期测试窗口 2026-02-02 至 2026-02-13。两窗口不相交；诊断状态 matched-window-diagnostics · verifiedDecay:false（衰减未验证） · canTrade:false（不授予交易权限）。 政策门槛：最少 10 个有效交易日 / 每市场最少 5 只证券 · 日覆盖门槛 80.0% · IC 下滑阈值 0.050 · 标准化位移阈值 1.000。 市场：SH、SZ · 配对证券数 10 · 配对样本行 前序 100 / 近期 100 · 配对日覆盖 前序 100.0% / 近期 100.0%。 因子 定义相容 诊断状态 IC 变化（描述性） 标准化位移 IC 下滑提示 分布变化提示 前序平均 IC 近期平均 IC 前序均值 近期均值 前序标准差 近期标准差 前序有效日 近期有效日 前序样本数 近期样本数 F-01 是 descriptive-matched -2.000 2.121 是 是 1.000 -1.000 3.000 6.000 1.414 1.414 10 10 100 100 两独立测试窗、同一因子定义与覆盖门槛下的描述性未验证配对诊断；IC 变化与标准化位移只是复核线索，不构成因果归因、衰减认证或策略晋级。 独立样本、同定义、日覆盖与有效交易日门槛只用于界定可比口径；缺项一律未知，不补零、不推算，也不改变原风险阈值、生产权重或审批与交易权限。 模型资料库：源码、权重与数据许可分列 源码固定版本 2 项；权重及训练数据许可尚未独立认证，不代表可安装或运行。 原目录及逐项许可声明 {\n  \"codeVersionPinned\": 2\n} 同口径因子体检 因子 训练 IC 时间外 IC 样本外 IC 样本外交易日 覆盖 冗余 复核状态 F-01 0.500 0.300 -1.000 10 100.0% 未确认 复核关联下降 当前模型与前瞻候选对照 原批准版本 3 · 已结算配对 12 条 · 增益未建立 未成交、未平仓与无效引用计入覆盖缺口。完整队列、固定试验收口与原风险回执未齐时保留当前版本。 升级证据：尚未齐备 原模型版本、费用压力与逐日对照 {\n  \"currentVersion\": 3,\n  \"pairedRows\": 12,\n  \"descriptiveGain\": false,\n  \"approvalEligible\": false\n} 原市场环境与适用范围 沿原冻结计划的环境与策略标签分组。不同分组不是同一队列的因果对照，也不改变原风险阈值。 尚无可核对的同环境原结算样本。 环境、情绪与适用范围原始统计 {\n  \"byRegime\": {},\n  \"byStrategy\": {}\n} 费用、净结算与尚未归因项目 {} 规则分不是概率；历史频率与模型事件估计分别标注。无独立校准认证不得显示为可信概率。 概率展示合同 {}";
async function unknownCase(t,{name,mutate=()=>{},governance:mutateGovernance=()=>{},expect}){
 const value=structuredClone(validHistory);mutate(value);
 const base=textWithout((await render(t,make(null,mutateGovernance))).l2);
 const {root,block,calls}=await render(t,make(value,mutateGovernance));
 assert.ok(block,'整块仍显示：'+name);
 const text=block.textContent;
 assert.match(text,/原批准档案与归档候选未知/,name);
 assert.match(text,/可核原因：/,name);
 assert.match(text,/不生成指标、不补零/,name);
 assert.match(text,expect,name);
 assert.equal(tags(block,'table').length,0,name+' 不产逐版本表');
 assert.doesNotMatch(text,/归档候选 \d+ 条；归档候选仅计入/,name+' 不把候选写成版本行');
 assert.doesNotMatch(text,new RegExp(hex(1)),name+' 不展示逐版本指纹');
 assert.doesNotMatch(text,/已认证权重|可升级结论|可信概率/,name);
 assert.equal(textWithout(panels(root,PANEL)[0],block),base,name+' 既有 L2 逐字不变');
 assert.deepEqual(calls.map(c=>c.url),CALLS,name+' 无额外请求');
 return {block,text};
}

test('1·合法结构化回执：逐版本行、归档候选条数与固定标注只读渲染',async t=>{
 const {root,calls,l2,block}=await render(t,make());
 assert.ok(l2,'原 L2 面板仍存在');
 assert.equal(details(root,TITLE).length,1,'只读展示只出现一次');
 assert.equal(tags(block,'table').length,1);
 const text=block.textContent;
 assert.match(text,/原批准档案与归档候选只读对照：版本 3 条 · 归档候选 1 条/);
 assert.match(text,/诊断状态 descriptive-unverified/);
 assert.match(text,/原批准版本 3/);
 assert.match(text,/归档候选条数 1/);
 assert.match(text,/归档候选 1 条；归档候选仅计入只读对照条数/);
 for(const label of ['版本','候选标识','批准时点','前序版本','模型指纹','训练指纹','原批准原因'])
  assert.match(text,new RegExp(label),'列 '+label);
 const body=tags(block,'tbody')[0];
 assert.ok(body);
 assert.equal(tags(body,'tr').length,validHistory.approved.length,'逐版本逐项');
 for(const row of validHistory.approved){
  assert.match(body.textContent,new RegExp('cand-'+row.number),'候选标识 '+row.number);
  assert.match(body.textContent,new RegExp(row.modelFingerprint),'模型指纹 '+row.number);
  assert.match(body.textContent,new RegExp(row.trainingFingerprint),'训练指纹 '+row.number);
  assert.match(body.textContent,new RegExp(String(row.previousVersion)),'前序版本 '+row.number);
 }
 assert.match(body.textContent,/原五关及人工批准/);
 assert.match(text,new RegExp(MODEL_HISTORY_NOTE.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(text,/版本晋级仍需原五关及人工批准/);
 assert.match(text,/不构成交易或通知依据/);
 assert.match(text,/原批准版本与归档候选原始回执/);
 assert.match(text,/不生成已认证权重或可升级结论/);
 assert.doesNotMatch(text,/权重已认证|晋级结论已出具|可信概率|已批准候选/);
 assert.deepEqual(calls.map(c=>c.url),CALLS,'无额外请求');
 for(const name of ['button','a','form','input','select'])assert.equal(tags(block,name).length,0,'只读块内没有 '+name);
 const report=make(),before=JSON.stringify(report);
 const projection=modelHistoryReadoutView(report);
 assert.equal(JSON.stringify(report),before,'纯只读投影不修改原治理报告');
 assert.equal(projection.status,'descriptive-unverified');
 assert.equal(projection.rows.length,3);
 assert.equal(projection.candidateCount,1);
 assert.deepEqual(Object.keys(projection.rows[0]).sort(),[...MODEL_HISTORY_VERSION_FIELDS].sort());
 assert.equal(projection.canTrade,false);
 assert.ok(projection.facts.every(f=>typeof f.label==='string'&&typeof f.value!=='function'));
 // The real research chain attaches the same receipt to report.governance.
 const real=buildIntelligenceResearch({day,now,archive:{scope:'live',dictionaryVersion:'v1',
  versions,candidates:[{id:'cand-4',createdAt:new Date(now-86400000).toISOString(),status:'待人工审批',baseVersion:3,counts:{trades:3}}],
  catalog:[],checks:[],plans:[],trades:[],market:[],marketHistory:[],bars:[],explanations:[],signals:[]}});
 assert.equal(real.governance.modelHistory.approved.length,3);
 assert.equal(modelHistoryReadoutView(real).status,'descriptive-unverified');
 const full=await render(t,real);
 assert.ok(details(full.root,TITLE)[0],'真实研究链回执也渲染');
});

test('2·版本字段（number / candidateId / previousVersion / reason / 结构）伪造一律整块未知',async t=>{
 const cases=[
  {name:'number 改成字符串',mutate:m=>{m.approved[1].number='2';},expect:/number/},
  {name:'number 非有限数',mutate:m=>{m.approved[1].number=NaN;},expect:/number/},
  {name:'candidateId 缺失',mutate:m=>{delete m.approved[1].candidateId;},expect:/candidateId|字段结构/},
  {name:'candidateId 为空串',mutate:m=>{m.approved[1].candidateId='';},expect:/candidateId/},
  {name:'previousVersion 不自洽',mutate:m=>{m.approved[1].previousVersion=7;},expect:/previousVersion/},
  {name:'reason 伪造为对象',mutate:m=>{m.approved[1].reason={};},expect:/reason/},
  {name:'多余版本字段',mutate:m=>{m.approved[1].canPromote=true;},expect:/字段结构|canPromote/},
  {name:'候选伪装成已批准版本',mutate:m=>{m.candidates[0]={...m.approved[0]};},expect:/候选字段结构/},
  {name:'候选缺 counts',mutate:m=>{delete m.candidates[0].counts;},expect:/候选字段结构/}
 ];
 for(const c of cases)await unknownCase(t,c);
});

test('3·64hex 指纹伪造一律整块未知',async t=>{
 const cases=[
  {name:'modelFingerprint 非 16 进制',mutate:m=>{m.approved[0].modelFingerprint='z'.repeat(64);},expect:/modelFingerprint/},
  {name:'modelFingerprint 长度不足',mutate:m=>{m.approved[0].modelFingerprint='a'.repeat(32);},expect:/modelFingerprint/},
  {name:'modelFingerprint 大写',mutate:m=>{m.approved[0].modelFingerprint='A'.repeat(64);},expect:/modelFingerprint/},
  {name:'trainingFingerprint 非 16 进制',mutate:m=>{m.approved[2].trainingFingerprint='x'.repeat(64);},expect:/trainingFingerprint/},
  {name:'trainingFingerprint 对象',mutate:m=>{m.approved[2].trainingFingerprint={};},expect:/trainingFingerprint/}
 ];
 for(const c of cases)await unknownCase(t,c);
 // null 是合法的原档缺指纹，不做补零或补造指纹。
 const nullable=structuredClone(validHistory);
 nullable.approved[0].modelFingerprint=null;nullable.approved[0].trainingFingerprint=null;
 const {block}=await render(t,make(nullable));
 assert.equal(tags(block,'table').length,1);
 assert.match(block.textContent,/未知/);
 assert.equal(modelHistoryReadoutView(make(nullable)).status,'descriptive-unverified');
});

test('4·批准时点、回执时点与读取时钟不合法一律整块未知',async t=>{
 const cases=[
  {name:'未来批准时点',mutate:m=>{m.approved[1].approvedAt=new Date(now+86400000).toISOString();},expect:/approvedAt/},
  {name:'批准时点无时区',mutate:m=>{m.approved[1].approvedAt='2026-02-27 16:00:00';},expect:/approvedAt/},
  {name:'批准时点非法字符串',mutate:m=>{m.approved[1].approvedAt='not-a-time';},expect:/approvedAt/},
  {name:'批准时点为 null',mutate:m=>{m.approved[1].approvedAt=null;},expect:/approvedAt/},
  {name:'批准时点为负整数',mutate:m=>{m.approved[1].approvedAt=-1;},expect:/approvedAt/},
  {name:'治理回执 asOf 未来',governance:g=>{g.asOf=Date.now()+86400000;},expect:/asOf/},
  {name:'治理回执 asOf 字符串',governance:g=>{g.asOf='2026-02-28T16:00:00Z';},expect:/asOf/}
 ];
 for(const c of cases)await unknownCase(t,c);
 const badDay=make();badDay.day='not-a-day';
 const {block}=await render(t,badDay);
 assert.match(block.textContent,/可核原因：报告日不是合法日期/);
 assert.equal(tags(block,'table').length,0);
 const projection=modelHistoryReadoutView(make(),{now:0});
 assert.equal(projection.status,'unknown');
 assert.match(projection.reason,/读取时钟/);
});

test('5·approved / candidates 上限 20 与非数组一律整块未知',async t=>{
 assert.equal(MODEL_HISTORY_MAX,20);
 const over=()=>{const m=structuredClone(validHistory);while(m.approved.length<=20)m.approved.push(structuredClone(m.approved[0]));return m;};
 const cases=[
  {name:'approved 超过 20 项',mutate:m=>{while(m.approved.length<=20)m.approved.push(structuredClone(m.approved[0]));},expect:/approved/},
  {name:'approved 不是数组',mutate:m=>{m.approved={};},expect:/approved/},
  {name:'approved 字段缺失',mutate:m=>{delete m.approved;},expect:/approved/},
  {name:'candidates 超过 20 项',mutate:m=>{while(m.candidates.length<=20)m.candidates.push(structuredClone(m.candidates[0]));},expect:/candidates/},
  {name:'candidates 不是数组',mutate:m=>{m.candidates='1';},expect:/candidates/},
  {name:'candidates 字段缺失',mutate:m=>{delete m.candidates;},expect:/candidates/}
 ];
 for(const c of cases)await unknownCase(t,c);
 assert.equal(over().approved.length,21);
 // 恰好 20 项仍是合法上限，不截断、不补造记录。
 const atCap=structuredClone(validHistory);
 while(atCap.approved.length<20)atCap.approved.push(structuredClone(atCap.approved[0]));
 const {block}=await render(t,make(atCap));
 assert.equal(tags(tags(block,'tbody')[0],'tr').length,20);
});

test('6·governance 五 flags / mode / schemaVersion 与 modelHistory 额外字段一律整段未知且不补零',async t=>{
 const flagCases=[
  {name:'canTrade:true',governance:g=>{g.canTrade=true;},expect:/canTrade/},
  {name:'canApprove:true',governance:g=>{g.canApprove=true;},expect:/canApprove/},
  {name:'canNotify:true',governance:g=>{g.canNotify=true;},expect:/canNotify/},
  {name:'productionWeightsChanged:true',governance:g=>{g.productionWeightsChanged=true;},expect:/productionWeightsChanged/},
  {name:'writesAccount:true',governance:g=>{g.writesAccount=true;},expect:/writesAccount/},
  {name:'治理 mode 不符',governance:g=>{g.mode='other';},expect:/治理模式/},
  {name:'治理 schemaVersion:2',governance:g=>{g.schemaVersion=2;},expect:/schemaVersion/},
  {name:'modelHistory.schemaVersion:2',mutate:m=>{m.schemaVersion=2;},expect:/schemaVersion/},
  {name:'modelHistory 臆造 kind',mutate:m=>{m.kind='certified-weights';},expect:/kind/},
  {name:'modelHistory 臆造 scope',mutate:m=>{m.scope='upgrade';},expect:/scope/},
  {name:'modelHistory 携带 canTrade',mutate:m=>{m.canTrade=true;},expect:/canTrade/}
 ];
 for(const c of flagCases)await unknownCase(t,c);
 // 按 WB-79 先例，modelHistory 缺省或 ===1 的 schemaVersion 均合法。
 for(const schema of [undefined,1]){
  const m=structuredClone(validHistory);
  if(schema!==undefined)m.schemaVersion=schema;
  assert.equal(modelHistoryReadoutView(make(m)).status,'descriptive-unverified');
 }
 const {block}=await unknownCase(t,{name:'权限标志篡改',governance:g=>{g.canTrade=true;},expect:/canTrade/});
 assert.deepEqual(factLabels(block).filter(x=>/原批准版本|归档候选条数|回执时点/.test(x)),[],'未知段不显示版本或候选指标');
 assert.doesNotMatch(block.textContent,/版本 3 条/);
 const projection=modelHistoryReadoutView(make(structuredClone(validHistory)),{now});
 assert.equal(projection.status,'descriptive-unverified');
 const unknownProjection=modelHistoryReadoutView(make(null));
 assert.equal(unknownProjection.status,'unknown');
 assert.equal(unknownProjection.reason,'缺少 governance.modelHistory');
 assert.deepEqual(unknownProjection.rows,[]);
 assert.deepEqual(unknownProjection.approved,[]);
 assert.equal(unknownProjection.candidateCount,null,'未知不补零');
 assert.equal(unknownProjection.asOf,null);
});

test('7·条件渲染与既有 L2 段落、WB-79/WB-82 条件渲染语义逐字不变',async t=>{
 const absent=await render(t,make(null));
 assert.equal(absent.block,undefined,'WB-98 字段不存在时不新增块');
 assert.equal(absent.l2.textContent,HEAD_L2_TEXT,'旧夹具整树文本与 HEAD 逐字一致');
 const baseText=textWithout(absent.l2);
 assert.deepEqual(tags(absent.l2,'details').map(d=>d.children[0]?.textContent),[
  '配对漂移诊断（只读）','模型资料库：源码、权重与数据许可分列','原目录及逐项许可声明',
  '同口径因子体检','当前模型与前瞻候选对照','原模型版本、费用压力与逐日对照',
  '原市场环境与适用范围','环境、情绪与适用范围原始统计','费用、净结算与尚未归因项目',
  '概率展示合同']);
 const variants=[
  structuredClone(validHistory),
  (()=>{const m=structuredClone(validHistory);m.approved[0].modelFingerprint='z'.repeat(64);return m;})(),
  (()=>{const m=structuredClone(validHistory);m.approved[0].previousVersion=9;return m;})()
 ];
 for(const history of variants){
  const {root,block,calls,l2}=await render(t,make(history));
  assert.equal(details(root,TITLE).length,1);
  assert.ok(block.textContent.length>0,'新增 detail 有内容');
  assert.equal(textWithout(l2,block),baseText,'剔除新增 detail 后整树文本 IDENTICAL');
  assert.deepEqual(tags(l2,'details').map(d=>d.children[0]?.textContent)
   .filter(label=>label!=='原批准版本与归档候选原始回执'),[
   '配对漂移诊断（只读）',TITLE,'模型资料库：源码、权重与数据许可分列','原目录及逐项许可声明',
   '同口径因子体检','当前模型与前瞻候选对照','原模型版本、费用压力与逐日对照',
   '原市场环境与适用范围','环境、情绪与适用范围原始统计','费用、净结算与尚未归因项目',
   '概率展示合同']);
  assert.deepEqual(calls.map(c=>c.url),CALLS);
 }
 // WB-79 / WB-82 的相邻条件渲染：字段存在时各自 detail 仍出现，缺省时不出现。
 const adjacent=buildIntelligenceResearch({day,now}).governance;
 const withBoth=make(null,g=>{g.industryHorizonReadout=adjacent.industryHorizonReadout;
  g.factorAttemptCoverageReadout=adjacent.factorAttemptCoverageReadout;});
 const both=await render(t,withBoth);
 assert.equal(details(both.root,'行业多期限 IC 冻结诊断（只读）').length,1,'WB-79 条件渲染不变');
 assert.equal(details(both.root,'描述性研究尝试覆盖（只读）').length,1,'WB-82 条件渲染不变');
 assert.equal(both.block,undefined,'WB-98 仍按自身字段条件渲染');
 const three=make(structuredClone(validHistory),g=>{g.industryHorizonReadout=adjacent.industryHorizonReadout;
  g.factorAttemptCoverageReadout=adjacent.factorAttemptCoverageReadout;});
 const all=await render(t,three);
 assert.equal(details(all.root,TITLE).length,1);
 assert.deepEqual(tags(all.l2,'details').map(d=>d.children[0]?.textContent)
  .filter(label=>label!=='一致性、批次数、指纹与限制原始回执'&&
   label!=='尝试、对齐、排除原因与限制原始回执'&&label!=='原批准版本与归档候选原始回执'),[
  '配对漂移诊断（只读）','行业多期限 IC 冻结诊断（只读）','描述性研究尝试覆盖（只读）',TITLE,
  '模型资料库：源码、权重与数据许可分列','原目录及逐项许可声明','同口径因子体检',
  '当前模型与前瞻候选对照','原模型版本、费用压力与逐日对照','原市场环境与适用范围',
  '环境、情绪与适用范围原始统计','费用、净结算与尚未归因项目','概率展示合同']);
 assert.deepEqual(all.calls.map(c=>c.url),CALLS);
});
