// WB-20261224-103 / WB-100 C4: governance.modelHistory.candidates is already
// validated field-by-field by the pure gate (model-history-readout.mjs:74-80)
// and projected into readout.candidates (:95-114). The intelligence center L2
// modelHistoryDetail used to print only the count; this test exercises the
// per-candidate read-only detail through the real consumer chain.
// The V6_BO root is resolved from import.meta.url, never from process.cwd()
// (WB-93 ENOENT precedent).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const V6_ROOT=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const {pairedFactorDiagnostics,buildGovernance}=require(path.join(V6_ROOT,'src/core/fayo-research-governance.js'));
const {buildIntelligenceResearch}=require(path.join(V6_ROOT,'src/core/intelligence-research.js'));
const view=await import(new URL('../public/nova/intelligence-view.mjs',import.meta.url));
const {modelHistoryReadoutView,MODEL_HISTORY_NOTE,MODEL_HISTORY_LIMITATIONS,
 MODEL_HISTORY_CANDIDATE_FIELDS,MODEL_HISTORY_FLAGS,MODEL_HISTORY_MAX}=await import(
 new URL('../public/nova/model-history-readout.mjs',import.meta.url));
// DOM harness reused verbatim from tests/intelligence-view-model-history-readout.test.mjs:13-45.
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
const RAW='原批准版本与归档候选原始回执';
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
// Fixtures reused from intelligence-view-model-history-readout.test.mjs:72-74.
const versions=[1,2,3].map(n=>({number:n,candidateId:'cand-'+n,
 approvedAt:new Date(now-(4-n)*86400000).toISOString(),
 reason:n===1?null:'原五关及人工批准',
 numericModel:{fingerprint:hex(n),trainingFingerprint:hex(n+20)}}));
const archivedCandidates=[{id:'cand-4',createdAt:new Date(now-86400000).toISOString(),
 status:'待人工审批',baseVersion:3,counts:{trades:3}}];
const validHistory=buildGovernance({archive:{versions},feedback:{archivedCandidates},now}).modelHistory;
assert.equal(validHistory.candidates.length,1);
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
const candidateDetail=block=>details(block,RAW).filter(d=>tags(d,'dl').length>0)[0];
function unknownCase(t,{name,mutate=()=>{},governance:mutateGovernance=()=>{},expect}){
 const value=structuredClone(validHistory);mutate(value);
 const report=make(value,mutateGovernance);
 assert.equal(modelHistoryReadoutView(report).status,'unknown',name+' 纯门未知');
 return render(t,report).then(({block,calls,root})=>{
  assert.ok(block,'整块仍显示：'+name);
  const text=block.textContent;
  assert.match(text,/原批准档案与归档候选未知/,name);
  assert.match(text,/可核原因：/,name);
  assert.match(text,/不生成指标、不补零/,name);
  assert.match(text,expect,name);
  assert.equal(tags(block,'table').length,0,name+' 不产逐版本表');
  assert.equal(candidateDetail(block),undefined,name+' 不产逐候选明细');
  assert.equal(details(block,RAW).length,0,name+' unknown 分支不产 raw 回执 detail');
  assert.doesNotMatch(text,/归档候选逐项只读对照|归档候选 \d+ 条；归档候选仅计入/,name+' 不把候选写成只读明细或版本行');
  assert.doesNotMatch(text,/计数 /,name+' 不展示逐候选计数');
  assert.doesNotMatch(text,/已认证权重|可升级结论|可信概率|已批准候选/,name);
  assert.deepEqual(calls.map(c=>c.url),CALLS,name+' 无额外请求');
  void root;
 });
}

test('1·合法逐候选明细：五键逐项回显、固定标注与只读约束',async t=>{
 const {root,calls,l2,block}=await render(t,make());
 assert.ok(l2&&block,'L2 与 WB-98 只读块仍在');
 const d=candidateDetail(block);
 assert.ok(d,'新增只读逐候选明细（红态 HEAD 无此节点）');
 assert.equal(details(block,RAW).length,2,'原 raw 回执 detail 保留 + 新增逐候选 detail');
 const projection=modelHistoryReadoutView(make());
 assert.equal(projection.status,'descriptive-unverified');
 assert.equal(projection.candidateCount,1);
 assert.deepEqual(projection.candidates,validHistory.candidates);
 assert.equal(projection.candidates.length<=MODEL_HISTORY_MAX,true);
 for(const [key,value] of Object.entries(MODEL_HISTORY_FLAGS))assert.equal(projection[key],value,'flag '+key);
 assert.deepEqual(Object.keys(projection.candidates[0]),[...MODEL_HISTORY_CANDIDATE_FIELDS]);
 const c=projection.candidates[0];
 assert.match(c.createdAt,/(?:Z|[+-]\d{2}:\d{2})$/,'createdAt 带时区');
 assert.ok(Date.parse(c.createdAt)<=now,'createdAt 不晚于 asOf');
 assert.equal(c.status,'待人工审批','status 原串');
 assert.equal(typeof c.baseVersion,'number');
 assert.equal(typeof c.counts,'object');
 const dt=tags(d,'dt').map(x=>x.textContent),dd=tags(d,'dd').map(x=>x.textContent);
 assert.equal(dt.length,projection.candidates.length,'逐候选一项一行');
 assert.equal(dd.length,dt.length);
 assert.ok(dt.some(x=>x.includes('cand-4')),'候选标识逐项');
 assert.ok(dd.some(x=>x.includes('待人工审批')),'status 原串逐项');
 assert.ok(dd.some(x=>x.includes('3')&&x.includes('trades 3')),'baseVersion 与 counts 逐项');
 assert.ok(dd.some(x=>x.includes('创建时点')),'createdAt 逐项');
 assert.ok(dd.every(x=>!x.includes('计数 0')),'计数不补零');
 const text=d.textContent;
 assert.match(text,/归档候选逐项只读对照（不超过 20 项）/);
 assert.match(text,/不补零、不写成已批准版本、不列收益排名、不产出晋级建议/);
 assert.match(text,/不改变权重、不代表可安装运行或可晋级/);
 assert.doesNotMatch(text,/已批准候选|晋级结论已出具|已认证权重|可信概率|收益排名：|立即审批|下单/);
 for(const name of ['button','a','form','input','select'])assert.equal(tags(d,name).length,0,'只读明细内没有 '+name);
 for(const limit of MODEL_HISTORY_LIMITATIONS)assert.ok(block.textContent.includes(limit),'固定标注 '+limit);
 assert.ok(block.textContent.includes(MODEL_HISTORY_NOTE),'只标注注不变');
 assert.match(block.textContent,/归档候选 1 条；归档候选仅计入只读对照条数/,'WB-98 条数段落逐字保留');
 assert.equal(tags(block,'table').length,1,'既有逐版本表不变');
 assert.deepEqual(calls.map(x=>x.url),CALLS,'无新增请求');
 void root;
});

test('2·候选伪装已批准版本 / 缺 counts / 超 20 / 非数组 / 字段缺失一律整块未知 · 可核原因',async t=>{
 const cases=[
  {name:'候选伪装成已批准版本',mutate:m=>{m.candidates[0]={...m.approved[0]};},expect:/候选字段结构/},
  {name:'候选缺 counts',mutate:m=>{delete m.candidates[0].counts;},expect:/候选字段结构/},
  {name:'候选缺 status',mutate:m=>{delete m.candidates[0].status;},expect:/候选字段结构/},
  {name:'候选多字段 canPromote',mutate:m=>{m.candidates[0].canPromote=true;},expect:/候选字段结构/},
  {name:'candidates 超过 20 项',mutate:m=>{while(m.candidates.length<=20)m.candidates.push(structuredClone(m.candidates[0]));},expect:/candidates/},
  {name:'candidates 不是数组',mutate:m=>{m.candidates='1';},expect:/candidates/},
  {name:'candidates 字段缺失',mutate:m=>{delete m.candidates;},expect:/candidates/},
  {name:'canTrade 被篡改',governance:g=>{g.canTrade=true;},expect:/canTrade/}
 ];
 for(const c of cases)await unknownCase(t,c);
});

test('3·unknown 不补零：candidates=[] / candidateCount=null，既不新增明细也不补零',async t=>{
 const report=make(null);
 const projection=modelHistoryReadoutView(report);
 assert.equal(projection.status,'unknown');
 assert.equal(projection.reason,'缺少 governance.modelHistory');
 assert.deepEqual(projection.candidates,[]);
 assert.equal(projection.candidateCount,null);
 assert.equal(projection.asOf,null);
 for(const [key,value] of Object.entries(MODEL_HISTORY_FLAGS))assert.equal(projection[key],value);
 const {root,block,calls,l2}=await render(t,report);
 assert.equal(block,undefined,'WB-98 条件渲染不变：字段不存在不新增块');
 assert.equal(details(root,RAW).length,0);
 assert.equal(candidateDetail(l2),undefined);
 assert.doesNotMatch(l2.textContent,/归档候选 0 条|归档候选逐项只读对照|计数 0/,'不补零');
 assert.deepEqual(calls.map(c=>c.url),CALLS);
 // 合法回执但零候选：不生成逐候选明细，也不把空数组写成 0 条明细。
 const empty=structuredClone(validHistory);empty.candidates=[];
 const zero=modelHistoryReadoutView(make(empty));
 assert.equal(zero.status,'descriptive-unverified');
 assert.equal(zero.candidateCount,0);
 assert.deepEqual(zero.candidates,[]);
 const shown=await render(t,make(empty));
 assert.equal(candidateDetail(shown.block),undefined,'零候选不生成逐候选表');
 assert.equal(details(shown.block,RAW).length,1,'仅原 raw 回执 detail');
 assert.equal(tags(shown.block,'table').length,1,'既有逐版本表不变');
 for(const limit of MODEL_HISTORY_LIMITATIONS)assert.ok(shown.block.textContent.includes(limit));
 assert.ok(shown.block.textContent.includes(MODEL_HISTORY_NOTE));
});

test('4·切片 <=20：恰好 20 项逐项全显，21 项整块未知',async t=>{
 assert.equal(MODEL_HISTORY_MAX,20);
 const atCap=structuredClone(validHistory);
 while(atCap.candidates.length<20)atCap.candidates.push({...structuredClone(atCap.candidates[0]),
  id:'cand-cap-'+atCap.candidates.length});
 assert.equal(atCap.candidates.length,20);
 const report=make(atCap),projection=modelHistoryReadoutView(report);
 assert.equal(projection.status,'descriptive-unverified');
 assert.equal(projection.candidates.length,20);
 const {block,calls}=await render(t,report);
 const d=candidateDetail(block);
 assert.ok(d);
 const dt=tags(d,'dt').map(x=>x.textContent);
 assert.equal(dt.length,20,'逐项不截断到条数');
 assert.ok(dt.length<=MODEL_HISTORY_MAX,'切片不超过 20');
 for(const c of projection.candidates)assert.ok(dt.some(x=>x.includes(c.id)),'逐项 '+c.id);
 assert.equal(tags(block,'table').length,1,'不新增 table');
 assert.deepEqual(calls.map(x=>x.url),CALLS);
 const over=structuredClone(atCap);
 over.candidates.push(structuredClone(over.candidates[0]));
 assert.equal(over.candidates.length,21);
 await unknownCase(t,{name:'21 项候选',mutate:m=>{m.candidates=over.candidates;},expect:/candidates/});
});

test('5·WB-98 既有 facts/table/paragraph/evidenceDetails/limits 与条件渲染语义逐字不变',async t=>{
 const {root,l2,block,calls}=await render(t,make());
 const d=candidateDetail(block);
 assert.ok(d);
 // The original raw-receipt evidenceDetails keeps its <pre> JSON verbatim.
 const raw=details(block,RAW).filter(x=>tags(x,'pre').length)[0];
 assert.ok(raw);
 assert.equal(tags(raw,'pre')[0].textContent,
  JSON.stringify({facts:modelHistoryReadoutView(make()).facts,limits:modelHistoryReadoutView(make()).limits},null,2));
 assert.deepEqual(factLabels(block).filter(x=>/诊断状态|回执时点|原批准版本|归档候选条数/.test(x)),
  ['诊断状态','回执时点','原批准版本','归档候选条数'],'facts 不变');
 assert.equal(tags(tags(block,'tbody')[0],'tr').length,3,'逐版本表仍为第一张 tbody');
 assert.deepEqual(tags(l2,'details').map(x=>x.children[0]?.textContent)
  .filter(label=>label!==RAW),[
  '配对漂移诊断（只读）',TITLE,'模型资料库：源码、权重与数据许可分列','原目录及逐项许可声明',
  '同口径因子体检','当前模型与前瞻候选对照','原模型版本、费用压力与逐日对照',
  '原市场环境与适用范围','环境、情绪与适用范围原始统计','费用、净结算与尚未归因项目',
  '概率展示合同'],'L2 details 标题列表与 WB-98 绿态逐字一致');
 assert.equal(textWithout(l2,block),textWithout((await render(t,make(null))).l2,undefined),
  '剔除 WB-98 只读块后 L2 整树文本与无字段时一致');
 assert.deepEqual(calls.map(c=>c.url),CALLS);
 void root;
});

test('6·真实研究链：buildGovernance → intelligence-research → L2 逐候选明细',async t=>{
 const real=buildIntelligenceResearch({day,now,archive:{scope:'live',dictionaryVersion:'v1',
  versions,candidates:[{id:'cand-4',createdAt:new Date(now-86400000).toISOString(),status:'待人工审批',baseVersion:3,counts:{trades:3}}],
  catalog:[],checks:[],plans:[],trades:[],market:[],marketHistory:[],bars:[],explanations:[],signals:[]}});
 const receipt=real.governance.modelHistory;
 assert.equal(receipt.candidates.length,1);
 assert.deepEqual(Object.keys(receipt.candidates[0]),[...MODEL_HISTORY_CANDIDATE_FIELDS]);
 const projection=modelHistoryReadoutView(real);
 assert.equal(projection.status,'descriptive-unverified');
 assert.deepEqual(projection.candidates,receipt.candidates);
 const {root,block,calls}=await render(t,real);
 const d=candidateDetail(block);
 assert.ok(d,'真实消费者链也逐项展示候选');
 assert.match(d.textContent,/cand-4/);
 assert.match(d.textContent,/待人工审批/);
 assert.match(d.textContent,/trades 3/);
 assert.deepEqual(calls.map(c=>c.url),CALLS);
 void root;
});

test('7·前端复核口径：五 flags、createdAt/asOf、status 原串与只标注注',async t=>{
 const report=make(),before=JSON.stringify(report);
 const projection=modelHistoryReadoutView(report,{now});
 assert.equal(JSON.stringify(report),before,'纯只读投影不修改报告');
 for(const [key,value] of Object.entries(MODEL_HISTORY_FLAGS)){
  assert.equal(report.governance[key],value,'governance.'+key);
  assert.equal(projection[key],value,'view.'+key);
 }
 assert.equal(projection.asOf,now);
 for(const c of projection.candidates){
  assert.deepEqual(Object.keys(c),[...MODEL_HISTORY_CANDIDATE_FIELDS],'精确键');
  assert.ok(Number.isSafeInteger(c.createdAt)&&c.createdAt>0||/(?:Z|[+-]\d{2}:\d{2})$/.test(c.createdAt),'createdAt 形状');
  assert.ok((typeof c.createdAt==='number'?c.createdAt:Date.parse(c.createdAt))<=projection.asOf,'createdAt<=asOf');
  assert.equal(typeof c.status,'string');
  assert.doesNotMatch(c.status,/已批准版本|已晋级|可安装运行/,'status 不伪装成已批准版本');
  assert.equal(typeof c.baseVersion,'number');
  assert.equal(typeof c.counts,'object');
  assert.equal(Array.isArray(c.counts),false);
 }
 const {block}=await render(t,report);
 const d=candidateDetail(block);
 assert.ok(d);
 assert.match(block.textContent,new RegExp(MODEL_HISTORY_NOTE.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(block.textContent,/版本晋级仍需原五关及人工批准/);
 assert.match(block.textContent,/不构成交易或通知依据/);
 assert.doesNotMatch(d.textContent,/收益排名榜|晋级建议：可|已批准候选|已认证权重|可信概率|立即审批|下单|晋级结论已出具/);
 assert.equal(tags(d,'button').length+tags(d,'a').length+tags(d,'form').length,0,'不生成审批或交易入口');
});
